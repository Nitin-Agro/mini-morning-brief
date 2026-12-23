import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from import_prices import parse_csv  # noqa: E402
from validation import RowError, parse_row  # noqa: E402

HEADER = "date,symbol,name,sector,open,high,low,close,volume\n"
GOOD = {
    "date": "2026-12-17", "symbol": "alphaeng", "name": "Alpha Engineering Ltd", "sector": "Capital Goods",
    "open": "1400", "high": "1420.5", "low": "1395", "close": "1412.71", "volume": "466000",
}


class ParseRowTest(unittest.TestCase):
    def test_accepts_a_good_row_and_normalises_the_symbol(self):
        row = parse_row(GOOD)
        self.assertEqual(row.symbol, "ALPHAENG")
        self.assertEqual(str(row.close), "1412.71")
        self.assertEqual(row.volume, 466000)

    def test_rejects_bad_rows_with_a_reason(self):
        cases = {
            "missing volume": {**GOOD, "volume": ""},
            "negative close": {**GOOD, "close": "-5"},
            "high below low": {**GOOD, "high": "1390", "low": "1395"},
            "close outside range": {**GOOD, "close": "1500"},
            "impossible date": {**GOOD, "date": "2026-02-30"},
            "wrong date format": {**GOOD, "date": "17/12/2026"},
            "fractional volume": {**GOOD, "volume": "10.5"},
            "non-numeric price": {**GOOD, "open": "abc"},
            "missing name": {**GOOD, "name": "  "},
            "price rounds to zero": {**GOOD, "open": "0.004", "low": "0.001", "close": "0.004", "high": "0.004"},
            "price too large for column": {**GOOD, "high": "1e15"},
            "price far too large to round": {**GOOD, "high": "1e40"},
            "volume too large for column": {**GOOD, "volume": str(2**63)},
        }
        for label, raw in cases.items():
            with self.subTest(label), self.assertRaises(RowError):
                parse_row(raw)


class ParseCsvTest(unittest.TestCase):
    def line(self, **overrides):
        raw = {**GOOD, **overrides}
        return ",".join(raw[c] for c in GOOD) + "\n"

    def test_skips_exact_duplicates_but_keeps_the_first(self):
        result = parse_csv(HEADER + self.line() + self.line())
        self.assertEqual(len(result.rows), 1)
        self.assertEqual(len(result.skipped), 1)
        self.assertIn("exact duplicate of line 2", result.skipped[0].reason)

    def test_an_invalid_repeat_does_not_displace_the_valid_row(self):
        result = parse_csv(HEADER + self.line() + self.line(close="-5", high="1390"))
        self.assertEqual(len(result.rows), 1)
        self.assertEqual(str(result.rows[0].close), "1412.71")

    def test_drops_both_rows_when_two_valid_rows_disagree(self):
        result = parse_csv(HEADER + self.line() + self.line(close="1401") + self.line())
        self.assertEqual(result.rows, [])
        self.assertEqual(len(result.skipped), 3)

    def test_sample_file_bad_rows(self):
        sample = Path(__file__).resolve().parents[2] / "data" / "prices.csv"
        result = parse_csv(sample.read_text(encoding="utf-8-sig"))
        self.assertEqual(result.rows_read, 445)
        reasons = sorted(s.reason.split(" ")[0] for s in result.skipped)
        # blank volume, close of -5, month 13, and one exact repeat
        self.assertEqual(reasons, ["close", "date", "exact", "volume"])
        self.assertEqual(len(result.rows), 441)


if __name__ == "__main__":
    unittest.main()
