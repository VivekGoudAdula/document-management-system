from __future__ import annotations

import logging
import sys
from typing import Any


def configure_logging(env: str) -> None:
    level = logging.INFO if env in {"prod", "staging"} else logging.DEBUG
    logging.basicConfig(
        level=level,
        stream=sys.stdout,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )

    # Reduce noisy loggers in dev
    for noisy in ("uvicorn.access", "botocore", "boto3"):
        logging.getLogger(noisy).setLevel(logging.WARNING)


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(name)


def log_event(logger: logging.Logger, event: str, **fields: Any) -> None:
    # Structured-ish logging without extra deps; fields go in message as JSON-ish key=val pairs.
    if fields:
        logger.info("%s %s", event, " ".join(f"{k}={v!r}" for k, v in fields.items()))
    else:
        logger.info("%s", event)

