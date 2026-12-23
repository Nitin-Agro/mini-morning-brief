"""Row validation for the price CSV. Pure functions, no database access."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation

EXPECTED_COLUMNS = ("date", "symbol", "name", "sector", "open", "high", "low", "close", "volume")
SYMBOL_PATTERN = re.compile(r"^[A-Z0-9&.-]{1,20}$")
# Limits of the database columns (NUMERIC(14,2), BIGINT), so one odd row can't abort the import.
MIN_PRICE = Decimal("0.01")
MAX_PRICE = Decimal("999999999999.99")
MAX_VOLUME = 2**63 - 1


@dataclass(frozen=True)
class PriceRow:
    trade_date: date
    symbol: str
    name: str
    sector: str
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: int


class RowError(ValueError):
    """Raised with a human-readable reason when a row can't be imported."""


def _price(raw: dict[str, str], column: str) -> Decimal:
    text = (raw.get(column) or "").strip()
    if not text:
        raise RowError(f"{column} is missing")
    try:
        value = Decimal(text)
    except InvalidOperation:
        raise RowError(f"{column} is not a number: {text!r}") from None
    if not value.is_finite() or abs(value) > MAX_PRICE:
        raise RowError(f"{column} is too large: {text}")
    # Check after rounding to the stored precision: 0.004 would be stored as 0.00.
    value = value.quantize(Decimal("0.01"))
    if value < MIN_PRICE:
        raise RowError(f"{column} must be a positive price, got {text}")
    return value


def _volume(raw: dict[str, str]) -> int:
    text = (raw.get("volume") or "").strip()
    if not text:
        raise RowError("volume is missing")
    try:
        number = Decimal(text)
    except InvalidOperation:
        raise RowError(f"volume is not a number: {text!r}") from None
    if not number.is_finite() or number != number.to_integral_value() or not 0 <= number <= MAX_VOLUME:
        raise RowError(f"volume must be a whole number from 0 to {MAX_VOLUME}, got {text}")
    return int(number)


def _trade_date(raw: dict[str, str]) -> date:
    text = (raw.get("date") or "").strip()
    try:
        return date.fromisoformat(text) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text) else _bad_date(text)
    except ValueError:
        return _bad_date(text)


def _bad_date(text: str) -> date:
    raise RowError(f"date must be a real YYYY-MM-DD date, got {text!r}")


def _text(raw: dict[str, str], column: str) -> str:
    text = (raw.get(column) or "").strip()
    if not text:
        raise RowError(f"{column} is missing")
    return text


def parse_row(raw: dict[str, str]) -> PriceRow:
    """Turns one CSV record into a PriceRow, or raises RowError explaining why it can't be used."""
    symbol = _text(raw, "symbol").upper()
    if not SYMBOL_PATTERN.match(symbol):
        raise RowError(f"symbol {symbol!r} is not valid")

    row = PriceRow(
        trade_date=_trade_date(raw),
        symbol=symbol,
        name=_text(raw, "name"),
        sector=_text(raw, "sector"),
        open=_price(raw, "open"),
        high=_price(raw, "high"),
        low=_price(raw, "low"),
        close=_price(raw, "close"),
        volume=_volume(raw),
    )

    if row.high < row.low:
        raise RowError(f"high {row.high} is below low {row.low}")
    for column in ("open", "close"):
        value = getattr(row, column)
        if not row.low <= value <= row.high:
            raise RowError(f"{column} {value} is outside the day's range {row.low}–{row.high}")
    return row
