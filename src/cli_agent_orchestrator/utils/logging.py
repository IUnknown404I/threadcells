import logging
import os
from datetime import datetime

from cli_agent_orchestrator.constants import LOG_DIR


def _omit_access_query(record: logging.LogRecord) -> bool:
    """Keep Uvicorn method/path/status, including for query-only legacy clients."""
    args = record.args
    # Uvicorn's HTTP access tuple is (client, method, request target, version, status).
    if isinstance(args, tuple) and len(args) == 5 and isinstance(args[2], str):
        record.args = (*args[:2], args[2].partition("?")[0], *args[3:])
    return True


def setup_logging() -> None:
    """Setup logging configuration."""
    logging.getLogger("uvicorn.access").addFilter(_omit_access_query)
    log_level = os.getenv("CAO_LOG_LEVEL", "INFO").upper()

    # Ensure log directory exists
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    log_file = LOG_DIR / f"cao_{timestamp}.log"

    logging.basicConfig(
        level=log_level,
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
        handlers=[logging.FileHandler(log_file)],
    )

    print(f"Server logs: {log_file}")
    print("For debug logs: export CAO_LOG_LEVEL=DEBUG && cao-server")
    logging.info(f"Logging to: {log_file}")
