"""Development access logs never retain trip queries or request paths."""

import logging


class SafeServerLog(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        status = getattr(record, "status_code", None)
        record.msg = (
            f"HTTP response status={status if type(status) is int else 'unknown'}"
        )
        record.args = ()
        record.exc_info = None
        record.exc_text = None
        record.stack_info = None
        return True
