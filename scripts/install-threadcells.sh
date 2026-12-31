#!/usr/bin/env bash
# Install a local ThreadCells source candidate without changing system services.
set -euo pipefail

die() { echo "install-threadcells: $*" >&2; exit 1; }
usage() { echo "usage: $0 [--dry-run] [--source DIR] [--prefix ABSOLUTE_DIR]" >&2; exit 2; }

dry_run=false
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
source_dir="$(dirname "$script_dir")"
prefix="$PWD/.threadcells"
while (($#)); do
  case "$1" in
    --dry-run) dry_run=true ;;
    --source) (($# >= 2)) || usage; source_dir="$2"; shift ;;
    --prefix) (($# >= 2)) || usage; prefix="$2"; shift ;;
    -h|--help) usage ;;
    *) usage ;;
  esac
  shift
done

case "$(uname -s)" in Linux) ;; *) die "This installer requires Linux. For Windows use the ThreadCells setup executable.";; esac
for command in python3 git tmux uv; do command -v "$command" >/dev/null || die "missing required command: $command"; done
python3 -I -c 'import sys; sys.exit(sys.version_info < (3, 11))' || die "Python 3.11 or newer is required"
[[ "$(uv venv --help)" == *--relocatable* ]] || die "update uv to a version with 'uv venv --relocatable'"
source_dir="$(cd "$source_dir" && pwd -P)"
[[ -f "$source_dir/candidate-manifest.json" && -f "$source_dir/LICENSE" && -f "$source_dir/uv.lock" && -f "$source_dir/pyproject.toml" && -f "$source_dir/SHA256SUMS" ]] || die "source is not a built ThreadCells candidate"
shopt -s nullglob
wheels=("$source_dir"/packages/threadcells-*.whl)
(( ${#wheels[@]} == 1 )) || die "candidate must contain exactly one ThreadCells wheel"
case "$prefix" in /*) ;; *) die "--prefix must be an absolute path";; esac
[[ ! -L "$prefix" ]] || die "refusing to follow a symlink prefix"
prefix="$(realpath -m "$prefix")"
[[ "$prefix" != "/" ]] || die "refusing to use filesystem root as a prefix"
[[ "$prefix" != "$source_dir/"* ]] || die "use a prefix outside the verified candidate"
[[ ! -e "$prefix" ]] || die "refusing to overwrite existing prefix: $prefix"
parent="$(dirname "$prefix")"
[[ -d "$parent" ]] || die "prefix parent does not exist: $parent"

python3 -I "$script_dir/verify_local_candidate.py" --candidate "$source_dir" || die "candidate verification failed"

echo "source: $source_dir"
echo "candidate prefix: $prefix"
echo "no provider credentials, service manager, proxy, or network listener will be configured"
if "$dry_run"; then exit 0; fi

umask 077
base="$(basename "$prefix")"
stage="$(mktemp -d "$parent/.${base}.install.XXXXXX")"
cleanup() { [[ -d "$stage" ]] && rm -rf -- "$stage"; }
trap cleanup EXIT
# Pin both operations to the same interpreter. An inherited UV_PYTHON can
# otherwise make sync recreate the environment without --relocatable.
interpreter="$(realpath -- "$(command -v python3)")"
uv venv --python "$interpreter" --relocatable "$stage/venv"
(cd "$source_dir" && UV_PROJECT_ENVIRONMENT="$stage/venv" uv sync --python "$interpreter" --locked --no-dev --no-install-project)
uv pip install --python "$stage/venv/bin/python" --no-deps "${wheels[0]}"
for launcher in threadcells threadcells-server threadcells-mcp-server; do
  [[ -x "$stage/venv/bin/$launcher" ]] || die "missing launcher: $launcher"
  if grep -Fq -- "$stage/" "$stage/venv/bin/$launcher"; then
    die "$launcher still references the temporary installation directory. Update uv and retry."
  fi
done
mkdir -p "$stage/state" "$stage/etc"
cp -- "$source_dir/candidate-manifest.json" "$stage/etc/"
mv -T --no-clobber -- "$stage" "$prefix"
[[ ! -d "$stage" ]] || die "refusing to overwrite existing prefix: $prefix"
trap - EXIT
echo "Installed local candidate at $prefix"
printf 'Start manually: export PATH=%q:$PATH && THREADCELLS_MCP_SERVER_COMMAND=%q threadcells-server --host 127.0.0.1 --port 9889\n' \
    "$prefix/venv/bin" "$prefix/venv/bin/threadcells-mcp-server"
