export type FlagLevel = 'critical' | 'caution' | 'info';

export type FlagCode = 'LARGE_MOVE' | 'NOTABLE_MOVE' | 'VOLUME_SPIKE' | 'NEW_20D_HIGH' | 'NEW_20D_LOW';

export interface Flag {
  code: FlagCode;
  label: string;
  level: FlagLevel;
}

export interface PriceBar {
  /** YYYY-MM-DD */
  date: string;
  close: number;
  volume: number;
}

/** One instrument's bars, oldest first, none later than the brief date. */
export interface InstrumentHistory {
  symbol: string;
  name: string;
  sector: string;
  bars: PriceBar[];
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

/**
 * ok                   – enough history, facts and flags calculated
 * insufficient_history – traded on the brief date but has < 21 trading days
 * no_data              – did not trade on the brief date
 */
export type BriefStatus = 'ok' | 'insufficient_history' | 'no_data';

export interface BriefItem {
  symbol: string;
  name: string;
  sector: string;
  status: BriefStatus;
  /** Trading days available up to and including the brief date (capped at the window size). */
  tradingDays: number;
  /** Close on the brief date, when the stock traded that day. */
  close: number | null;
  facts: BriefFacts | null;
  flags: Flag[];
  highestLevel: FlagLevel | null;
  sentence: string;
}

export interface SectorSummary {
  sector: string;
  up: number;
  down: number;
  unchanged: number;
}
