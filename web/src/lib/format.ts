const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });

export const formatInr = (value: number) => inr.format(value);
/** Rounded to the rupee, for tight spaces like range ends; the exact value stays in the label. */
export const formatInrWhole = (value: number) => inrWhole.format(value);
export const formatVolume = (value: number) => compact.format(value);
export const formatRatio = (value: number) => `${value.toFixed(2)}×`;

export function formatPct(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

/** Dates arrive as YYYY-MM-DD; parse as UTC so the day never shifts with the viewer's timezone. */
export function parseDay(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });

/** "17 Dec 2026" */
export const formatDay = (day: string) => dayFormat.format(parseDay(day));
export const formatWeekday = (day: string) => weekdayFormat.format(parseDay(day));

export function toDayString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
