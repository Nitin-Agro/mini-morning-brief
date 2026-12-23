export type FlagLevel = "critical" | "caution" | "info";
/** A flag level, or "none" for stocks with no flags; used to filter the brief. */
export type BriefLevel = FlagLevel | "none";

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
}

export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface Instrument {
  symbol: string;
  name: string;
  sector: string;
  lastClose: number | null;
  lastDate: string | null;
  inWatchlist: boolean;
}

export interface WatchlistItem {
  symbol: string;
  name: string;
  sector: string;
  lastClose: number | null;
  addedAt: string;
}

export interface Flag {
  code: "LARGE_MOVE" | "NOTABLE_MOVE" | "VOLUME_SPIKE" | "NEW_20D_HIGH" | "NEW_20D_LOW";
  label: string;
  level: FlagLevel;
}

export interface BriefFacts {
  close: number;
  previousClose: number;
  dayChangePct: number;
  volume: number;
  avgVolume20: number;
  volumeRatio: number;
  high20: number;
  low20: number;
}

export interface BriefItem {
  symbol: string;
  name: string;
  sector: string;
  status: "ok" | "insufficient_history" | "no_data";
  tradingDays: number;
  close: number | null;
  facts: BriefFacts | null;
  flags: Flag[];
  highestLevel: FlagLevel | null;
  sentence: string;
}

export type ImportStatus = "queued" | "running" | "succeeded" | "failed";

export interface ImportJob {
  id: number;
  status: ImportStatus;
  trigger: "cli" | "upload";
  fileName: string | null;
  startedAt: string;
  finishedAt: string | null;
  rowsRead: number;
  rowsInserted: number;
  rowsUpdated: number;
  rowsUnchanged: number;
  rowsSkipped: number;
  error: string | null;
}

export interface SkippedRow {
  line: number;
  symbol: string;
  date: string;
  reason: string;
}

export interface ImportJobDetail extends ImportJob {
  skipped: SkippedRow[];
  hasFile: boolean;
}

export interface ImportFile {
  fileName: string;
  content: string;
}

export interface SectorSummary {
  sector: string;
  up: number;
  down: number;
  unchanged: number;
}

export interface Brief extends Page<BriefItem> {
  date: string;
  latestDate: string;
  previousDate: string | null;
  nextDate: string | null;
  generatedAt: string;
  counts: Record<FlagLevel | "none", number>;
  sectors: SectorSummary[];
}
