import os
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import app  # noqa: E402
from import_prices import CsvFormatError, parse_csv  # noqa: E402
from jobs import run_job  # noqa: E402

SECRET = "test-secret-that-is-at-least-32-characters"


class FakeConnection:
    """Records the SQL run_job sends; returns the queued payload for the claim."""

    def __init__(self, payload):
        self.payload = payload
        self.statements = []

    def execute(self, sql, params=None):
        self.statements.append((" ".join(sql.split()), params))
        result = mock.Mock()
        result.fetchone.return_value = None if self.payload is None else (self.payload,)
        return result


class WorkerApiTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def post(self, body, token=SECRET):
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        return self.client.post("/run", json=body, headers=headers)

    def test_health_needs_no_secret(self):
        self.assertEqual(self.client.get("/health").status_code, 200)

    @mock.patch.dict(os.environ, {"IMPORTER_SECRET": SECRET})
    def test_rejects_missing_or_wrong_secret(self):
        self.assertEqual(self.post({"jobId": 1}, token=None).status_code, 401)
        self.assertEqual(self.post({"jobId": 1}, token="wrong").status_code, 401)

    @mock.patch.dict(os.environ, {"IMPORTER_SECRET": "short"})
    def test_refuses_everything_when_the_secret_is_too_short(self):
        self.assertEqual(self.post({"jobId": 1}, token="short").status_code, 401)

    @mock.patch.dict(os.environ, {"IMPORTER_SECRET": SECRET})
    def test_validates_the_job_id(self):
        for body in ({}, {"jobId": "1"}, {"jobId": 0}, {"jobId": True}):
            with self.subTest(body=body):
                self.assertEqual(self.post(body).status_code, 400)


class RunJobTest(unittest.TestCase):
    def test_does_nothing_when_the_job_is_not_queued(self):
        conn = FakeConnection(payload=None)
        self.assertEqual(run_job(conn, 7), "not-queued")
        self.assertEqual(len(conn.statements), 1)

    def test_fails_the_job_with_a_clear_message_when_columns_are_missing(self):
        conn = FakeConnection(payload="date,symbol\n2026-12-17,ABC\n")
        self.assertEqual(run_job(conn, 7), "failed")
        sql, params = conn.statements[-1]
        self.assertIn("status = 'failed'", sql)
        self.assertIn("missing required columns", params[0])


class ParseCsvFileTest(unittest.TestCase):
    def test_header_names_are_matched_loosely(self):
        text = " Date,SYMBOL,name,sector,open,high,low,close,Volume\n2026-12-17,abc,A Ltd,IT,10,11,9,10,100\n"
        self.assertEqual(len(parse_csv(text).rows), 1)

    def test_missing_columns_are_a_file_error(self):
        with self.assertRaises(CsvFormatError):
            parse_csv("date,symbol\n")


if __name__ == "__main__":
    unittest.main()
