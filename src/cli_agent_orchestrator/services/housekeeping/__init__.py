"""ThreadCells Housekeeping.P2 planning, protection, and execution."""

import sys

# Runtime and Session services also use the portable models on Windows.
# The host-wide planner and executor require a Linux process inventory.
if sys.platform != "win32":
    from .executor import execute_plan
    from .planner import build_plan

    __all__ = ["build_plan", "execute_plan"]
