"""Read-only, bounded accounting of app-owned data on the state volume."""

import os
import shutil
import stat
from pathlib import Path
from typing import Any


def category_for(path: Path) -> str:
    parts = tuple(part.lower() for part in path.parts)
    if parts[:2] == ("logs", "terminal"):
        return "output"
    if parts[0] == "webview2":
        return "cache" if "cache" in parts or "code cache" in parts else "other"
    return {
        "db": "database",
        "logs": "logs",
        "worktrees": "worktrees",
        "cache": "cache",
        ".cache": "cache",
    }.get(parts[0], "other")


def storage_inventory(home: Path, *, limit: int = 250000) -> dict[str, Any]:
    volume = shutil.disk_usage(home)
    groups: dict[str, dict[str, Any]] = {
        name: {"category": name, "bytes": 0, "count": 0}
        for name in ("worktrees", "database", "output", "logs", "cache", "other")
    }
    device = home.stat().st_dev
    links: set[tuple[int, int]] = set()
    stack = [home]
    partial = False
    while stack and limit > 0:
        folder = stack.pop()
        try:
            with os.scandir(folder) as entries:
                for entry in entries:
                    limit -= 1
                    if limit <= 0:
                        partial = True
                        break
                    try:
                        info = entry.stat(follow_symlinks=False)
                        if getattr(info, "st_file_attributes", 0) & getattr(
                            stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0
                        ) or stat.S_ISLNK(info.st_mode):
                            continue
                        if os.name == "nt" and (stat.S_ISDIR(info.st_mode) or not info.st_ino):
                            info = os.lstat(entry.path)
                        if info.st_dev != device:
                            partial = True
                            continue
                        if stat.S_ISDIR(info.st_mode):
                            stack.append(Path(entry.path))
                        elif stat.S_ISREG(info.st_mode):
                            if info.st_nlink > 1:
                                key = info.st_dev, info.st_ino
                                if key in links:
                                    continue
                                links.add(key)
                            group = groups[category_for(Path(entry.path).relative_to(home))]
                            group["count"] += 1
                            group["bytes"] += info.st_size
                    except OSError:
                        partial = True
        except OSError:
            partial = True
    return dict(
        total_bytes=volume.total,
        used_bytes=volume.used,
        free_bytes=volume.free,
        categories=list(groups.values()),
        partial=partial,
    )
