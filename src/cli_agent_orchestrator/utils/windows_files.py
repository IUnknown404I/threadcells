"""Local Windows file primitives. Never use path-only checks as proof of identity."""

from __future__ import annotations

import sys

if sys.platform == "win32":
    import ctypes
    import msvcrt
    import os
    import stat
    from contextlib import ExitStack, contextmanager
    from pathlib import Path
    from typing import Iterator

    import ntsecuritycon
    import pywintypes
    import win32api
    import win32con
    import win32file
    import win32security

    # The Windows Modules Installer owns protected system directory trees,
    # including Program Files. Never trust an arbitrary service or file owner.
    _TRUSTED_INSTALLER = "S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464"

    def _user_sid() -> pywintypes.SIDType:
        token = win32security.OpenProcessToken(win32api.GetCurrentProcess(), win32con.TOKEN_QUERY)
        try:
            sid = win32security.GetTokenInformation(token, win32security.TokenUser)[0]
            if not isinstance(sid, pywintypes.SIDType):
                raise PermissionError("Cannot establish Windows runtime identity")
            return sid
        finally:
            win32api.CloseHandle(token)

    def _private_attributes() -> pywintypes.SECURITY_ATTRIBUTESType:
        user = _user_sid()
        permissions = win32security.ACL()
        permissions.AddAccessAllowedAce(
            win32security.ACL_REVISION, ntsecuritycon.FILE_ALL_ACCESS, user
        )
        security = win32security.SECURITY_DESCRIPTOR()
        security.SetSecurityDescriptorOwner(user, False)
        security.SetSecurityDescriptorDacl(True, permissions, False)
        protected = win32security.SE_DACL_PROTECTED
        security.SetSecurityDescriptorControl(protected, protected)
        attributes = win32security.SECURITY_ATTRIBUTES()
        attributes.SECURITY_DESCRIPTOR = security
        return attributes

    def _check_owner(handle: pywintypes.HANDLEType, *, private: bool) -> None:
        user = _user_sid()
        query = win32security.OWNER_SECURITY_INFORMATION
        if private:
            query |= win32security.DACL_SECURITY_INFORMATION
        security = win32security.GetSecurityInfo(int(handle), win32security.SE_FILE_OBJECT, query)
        if security.GetSecurityDescriptorOwner() != user:
            raise PermissionError("Unexpected runtime file owner")
        if not private:
            return
        trusted = (
            user,
            win32security.CreateWellKnownSid(win32security.WinLocalSystemSid),
            win32security.CreateWellKnownSid(win32security.WinBuiltinAdministratorsSid),
        )
        acl = security.GetSecurityDescriptorDacl()
        if acl is None:
            raise PermissionError("A private runtime file must have an explicit access list")
        for index in range(acl.GetAceCount()):
            ace = acl.GetAce(index)
            kind, flags = ace[0]
            if flags & win32con.INHERIT_ONLY_ACE or kind == win32con.ACCESS_DENIED_ACE_TYPE:
                continue
            if kind != win32con.ACCESS_ALLOWED_ACE_TYPE or ace[-1] not in trusted:
                raise PermissionError("Runtime file is accessible to another principal")

    def _check_operator_acl(handle: pywintypes.HANDLEType, *, volume_root: bool) -> None:
        """Only the trusted OS principals may be able to replace the verifier."""
        trusted = (
            win32security.CreateWellKnownSid(win32security.WinBuiltinAdministratorsSid),
            win32security.CreateWellKnownSid(win32security.WinLocalSystemSid),
            win32security.ConvertStringSidToSid(_TRUSTED_INSTALLER),
        )
        if any(win32security.CheckTokenMembership(0, sid) for sid in trusted):
            raise PermissionError("The runtime must be distinct from the provisioning principal")
        security = win32security.GetSecurityInfo(
            int(handle),
            win32security.SE_FILE_OBJECT,
            win32security.OWNER_SECURITY_INFORMATION | win32security.DACL_SECURITY_INFORMATION,
        )
        acl = security.GetSecurityDescriptorDacl()
        if security.GetSecurityDescriptorOwner() not in trusted or acl is None:
            raise PermissionError("Operator provisioning requires an OS-controlled path")
        mutable = (
            win32con.WRITE_DAC
            | win32con.WRITE_OWNER
            | win32con.DELETE
            | ntsecuritycon.FILE_DELETE_CHILD
            | ntsecuritycon.FILE_WRITE_ATTRIBUTES
            | ntsecuritycon.FILE_WRITE_EA
            | win32con.GENERIC_WRITE
            | win32con.GENERIC_ALL
        )
        # On the drive root, users can normally add new folders. This grants
        # no authority to remove/replace the protected, already existing child.
        if not volume_root:
            mutable |= ntsecuritycon.FILE_WRITE_DATA | ntsecuritycon.FILE_APPEND_DATA
        for index in range(acl.GetAceCount()):
            ace = acl.GetAce(index)
            kind, flags = ace[0]
            if flags & win32con.INHERIT_ONLY_ACE or kind == win32con.ACCESS_DENIED_ACE_TYPE:
                continue
            if kind != win32con.ACCESS_ALLOWED_ACE_TYPE or (
                ace[1] & mutable and ace[-1] not in trusted
            ):
                raise PermissionError("Untrusted write access to the operator verifier path")

    @contextmanager
    def _open(
        path: Path,
        *,
        directory: bool,
        access: int = 0,
        creation: int = win32con.OPEN_EXISTING,
        owned: bool = False,
        private: bool = False,
        single_link: bool = False,
        allow_symlink: bool = False,
        operator: bool = False,
    ) -> Iterator[pywintypes.HANDLEType]:
        reserved = (
            os.path.isreserved(path.name) if hasattr(os.path, "isreserved") else path.is_reserved()
        )
        if path.name.endswith((" ", ".")) or ":" in path.name or reserved:
            raise PermissionError("Invalid Windows runtime path")
        flags = win32file.FILE_FLAG_OPEN_REPARSE_POINT
        if directory:
            flags |= win32con.FILE_FLAG_BACKUP_SEMANTICS
        if owned or private or operator:
            access |= win32con.READ_CONTROL
        # Keep the handle open without FILE_SHARE_DELETE. A checked parent
        # cannot be renamed out from under a traversal or replaced by a junction.
        try:
            handle = win32file.CreateFile(
                str(path),
                access | ntsecuritycon.FILE_READ_ATTRIBUTES,
                win32con.FILE_SHARE_READ | win32con.FILE_SHARE_WRITE,
                _private_attributes() if private and creation == win32con.CREATE_NEW else None,
                creation,
                flags,
                None,
            )
            try:
                if win32file.GetFileType(int(handle)) != win32con.FILE_TYPE_DISK:
                    raise PermissionError("Expected a local disk file")
                info = win32file.GetFileInformationByHandle(int(handle))
                if info[0] & win32con.FILE_ATTRIBUTE_REPARSE_POINT and not (
                    allow_symlink and path.lstat().st_reparse_tag == stat.IO_REPARSE_TAG_SYMLINK
                ):
                    raise PermissionError("A runtime path contains a reparse point")
                if bool(info[0] & win32con.FILE_ATTRIBUTE_DIRECTORY) != directory:
                    raise PermissionError("Unexpected runtime file type")
                if (single_link or private) and info[7] != 1:
                    raise PermissionError("Unexpected runtime hard link")
                if owned or private:
                    _check_owner(handle, private=private)
                if operator:
                    _check_operator_acl(handle, volume_root=not path.name)
                yield handle
            finally:
                handle.Close()
        except pywintypes.error as exc:
            raise ctypes.WinError(exc.winerror) from exc

    @contextmanager
    def directory_guard(
        path: Path, *, owned: bool = False, create: bool = False, operator: bool = False
    ) -> Iterator[Path]:
        """Pin every local directory while working with children by name."""
        path = path.absolute()
        if (
            len(path.drive) != 2
            or ".." in path.parts
            or win32file.GetDriveType(path.anchor) != win32file.DRIVE_FIXED
        ):
            raise PermissionError("Expected a local absolute path")
        with ExitStack() as stack:
            for item in (*reversed(path.parents), path):
                if item.anchor == str(item) and not operator:
                    continue
                if create and not item.exists():
                    try:
                        item.mkdir(mode=0o700)
                    except FileExistsError:
                        pass
                stack.enter_context(
                    _open(item, directory=True, owned=owned and item == path, operator=operator)
                )
            yield path

    def read_operator_verifier(path: Path) -> bytes:
        """Read through a pinned and ACL-checked chain without reopening the file."""
        with (
            directory_guard(path.parent, operator=True),
            _open(
                path, directory=False, access=win32con.GENERIC_READ, single_link=True, operator=True
            ) as handle,
        ):
            _, payload = win32file.ReadFile(int(handle), 4097)
            return bytes(payload)

    def open_file(
        path: Path,
        *,
        append: bool = False,
        owned: bool = False,
        private: bool = False,
        create: bool = False,
        lock: bool = False,
    ) -> int:
        """Return a binary CRT descriptor for an existing or exclusively new file."""
        access = win32con.GENERIC_READ
        creation = win32con.OPEN_EXISTING
        flags = os.O_BINARY | os.O_NOINHERIT
        if lock:
            creation = win32con.OPEN_ALWAYS
            access |= win32con.GENERIC_WRITE
            flags |= os.O_RDWR
        elif create:
            creation = win32con.CREATE_NEW
            access = win32con.GENERIC_WRITE
            flags |= os.O_WRONLY
        elif append:
            access = ntsecuritycon.FILE_APPEND_DATA
            flags |= os.O_APPEND | os.O_WRONLY
        with (
            directory_guard(path.parent),
            _open(
                path,
                directory=False,
                access=access,
                creation=creation,
                owned=owned,
                private=private,
                single_link=append or lock,
            ) as handle,
        ):
            fd = msvcrt.open_osfhandle(int(handle), flags)
            handle.Detach()
            return fd

    def remove(
        path: Path,
        *,
        directory: bool = False,
        older_than: float | None = None,
        allow_symlink: bool = False,
    ) -> bool:
        """Delete only the verified file or empty directory using its open handle."""
        with (
            directory_guard(path.parent),
            _open(
                path,
                directory=directory,
                access=win32con.DELETE,
                owned=True,
                single_link=not directory,
                allow_symlink=allow_symlink,
            ) as handle,
        ):
            if older_than is not None:
                modified = win32file.GetFileInformationByHandle(int(handle))[3].timestamp()
                if modified >= older_than:
                    return False
            win32file.SetFileInformationByHandle(int(handle), win32file.FileDispositionInfo, True)
            return True

    def remove_desktop_state(home: Path) -> None:
        """Remove the stopped desktop store only. Never follow project paths or links."""
        if home.name not in ("State", "ThreadCellsData"):
            raise PermissionError("Unexpected desktop data folder")

        db = home / "db"
        marker = db / "cli-agent-orchestrator.db"

        def visit(path: Path, directory: bool, *, delete: bool) -> None:
            # Pin each parent throughout descent. Revalidate every handle on
            # the deletion pass, including file type, owner and link count.
            with _open(
                path,
                directory=directory,
                access=win32con.DELETE,
                owned=True,
                single_link=not directory,
            ) as handle:
                attributes = win32file.GetFileInformationByHandle(int(handle))[0]
                if attributes & win32con.FILE_ATTRIBUTE_READONLY and not directory:
                    raise PermissionError("Read-only desktop file")
                if directory:
                    # Keep the identity marker until the end so a transient
                    # failure (for example, a busy WebView cache) is retryable.
                    children = list(path.iterdir())
                    if path == home or path == db:
                        children.sort(key=lambda child: child in (db, marker))
                    for child in children:
                        visit(child, stat.S_ISDIR(child.lstat().st_mode), delete=delete)
                if delete:
                    win32file.SetFileInformationByHandle(
                        int(handle), win32file.FileDispositionInfo, True
                    )

        with directory_guard(home.parent):
            # A portable installation may have been placed next to unrelated
            # existing files. A folder name alone is not an ownership marker.
            with directory_guard(home, owned=True):
                if any(home.iterdir()):
                    with directory_guard(db, owned=True):
                        with _open(marker, directory=False, owned=True, single_link=True):
                            pass
            visit(home, True, delete=False)
            visit(home, True, delete=True)
