import logging

from config.logging import SafeServerLog


def test_server_log_removes_path_query_arguments_and_exception():
    record = logging.LogRecord(
        "django.server",
        logging.INFO,
        "",
        0,
        "GET %s",
        ("/private?q=private",),
        (ValueError, ValueError("private"), None),
    )
    record.status_code = 200
    record.stack_info = "private"
    assert SafeServerLog().filter(record)
    assert record.getMessage() == "HTTP response status=200"
    assert record.exc_info is None
    assert record.stack_info is None
