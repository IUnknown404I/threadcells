"""Explicit instants at API boundaries, without changing durable timestamps."""

from datetime import datetime, timezone
from typing import Any, Optional


def utc_timestamp(value: Any, *, stored_as_utc: bool = False) -> Optional[str]:
    """Format a database timestamp for clients in other time zones.

    Existing SQLite activity fields use naive datetime.now() in the server
    zone. Registration fields are stored as UTC. Respect any explicit offset.
    """
    if value is None:
        return None
    try:
        stamp = value if isinstance(value, datetime) else datetime.fromisoformat(str(value))
        if stored_as_utc and stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
        return stamp.astimezone(timezone.utc).isoformat()
    except (ValueError, OverflowError, OSError):
        return None
