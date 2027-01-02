# Windows terminal architecture

ThreadCells needs a console for each agent, an owner that outlives a web tab and an exact process identity for delivery and retirement. On Linux the existing tmux client keeps these responsibilities. The Windows preview uses ConPTY and a private per-agent host. It requires no WSL components.

## Evaluated implementations

| Option | Capabilities | Decision |
| --- | --- | --- |
| [PyWinpty](https://pypi.org/project/pywinpty/) | MIT Python bindings to native ConPTY and legacy winpty | Use the locked binary wheel and request ConPTY explicitly. The low-level PTY API lets the service manage its own input and output without an additional localhost socket. |
| [node-pty](https://github.com/microsoft/node-pty) | Native PTY integration for Node.js, used by VS Code | A good choice for a Node desktop runtime. It would require packaging and maintaining a second language runtime for this Python service. |
| [PSMux](https://github.com/psmux/psmux) | MIT native Windows multiplexer with tmux-style commands | Consider for standalone shell users. Compatibility with ThreadCells process generation, exact-target delivery and retirement semantics has not been established. |
| [Windows pseudoconsole API](https://learn.microsoft.com/en-us/windows/console/creating-a-pseudoconsole-session) | Native terminal, resizing and bidirectional I/O | Used through PyWinpty. Direct bindings would add low-level handle and transport maintenance. |

[pyte](https://pypi.org/project/pyte/) parses screen updates for provider status, bracketed paste and cursor responses when no browser is connected. The browser uses xterm.js. Keep the unmodified pyte sources, license and package metadata in the distribution. Recheck the bundled licenses, native wheel provenance and behavior before each dependency update.

## Process ownership

1. The Windows backend acquires the exclusive lock for one data directory. Each new pane gets a random identity and an independent launch generation.
2. The host is a child interpreter. It takes framed JSON requests over private inherited pipes. It starts a provider only after joining a [Windows Job Object](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects) with kill-on-close enabled. No shell receives agent messages. The process is subject to the user's Windows permissions.
3. The backend keeps a bounded replay buffer and records output in the existing per-terminal log. Closing a tab detaches the viewer. A new connection must match the saved terminal identity and generation.
4. Stopping the background process closes the job handles. At startup ThreadCells reconciles stale processes before resuming queues. A live or unverifiable prior host blocks startup. No automatic replay of arbitrary commands occurs.

Job Objects provide lifetime management. They do not restrict which files or network resources the CLI can access. Use a trusted account, trusted adapters, repository-level permission controls and provider sandbox settings. A local service cannot prove which VPN route a third-party provider takes.

## Testing

Build the preview from the repository root with [the installer guide](README.md). The installed handoff test adds the sample adapter to a disposable copy. It exercises the packaged server, its native console processes and the MCP sidecar. A local supervisor asks a worker to verify a README in a temporary Git repository. The test checks the reported file digest, delivery of a separate Inbox message, exit of both terminal hosts and the saved result in History after a restart. No model account is required.

```powershell
uv sync --locked --all-extras --dev
$setup = Get-Item work/windows/preview/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe
uv run --locked pytest --no-cov test/windows test/providers/test_native_windows.py
uv run --locked python test/e2e/offline_handoff.py --installer $setup.FullName
```

Use a separate test account and profile for any live provider evaluation. Check a prompt with Unicode and spaces, terminal resize, browser reconnection, explicit exit, cancellation, process cleanup and a system proxy that leaves loopback private.
