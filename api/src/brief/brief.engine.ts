import type {
  BriefFacts,
  BriefItem,
  Flag,
  FlagLevel,
  InstrumentHistory,
  PriceBar,
  SectorSummary,
} from './brief.types.js';

export const LOOKBACK_DAYS = 20;
/** The brief date itself plus the previous 20 trading days. */
export const REQUIRED_TRADING_DAYS = LOOKBACK_DAYS + 1;

export const THRESHOLDS = {
  largeMovePct: 5,
  notableMovePct: 2,
  volumeSpikeRatio: 2,
} as const;

const LEVEL_RANK: Record<FlagLevel, number> = { critical: 3, caution: 2, info: 1 };

/**
 * Removes binary floating-point noise before a threshold comparison, so a move
 * that is exactly 2% (e.g. 100 → 102) is not read as 1.9999999999999998%.
 */
const normalise = (value: number): number => Math.round(value * 1e8) / 1e8;

const round = (value: number, places: number): number => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

const average = (values: number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;

export function calculateFacts(today: PriceBar, previous: PriceBar[]): BriefFacts {
  const previousClose = previous[previous.length - 1].close;
  const closes = previous.map((bar) => bar.close);
  const avgVolume20 = average(previous.map((bar) => bar.volume));

  return {
    close: today.close,
    previousClose,
    dayChangePct: ((today.close - previousClose) / previousClose) * 100,
    volume: today.volume,
    avgVolume20,
    // A zero average would mean no trading at all in the window; report no spike rather than Infinity.
    volumeRatio: avgVolume20 > 0 ? today.volume / avgVolume20 : 0,
    high20: Math.max(...closes),
    low20: Math.min(...closes),
  };
}

export function evaluateFlags(facts: BriefFacts): Flag[] {
  const flags: Flag[] = [];
  const move = Math.abs(normalise(facts.dayChangePct));

  if (move >= THRESHOLDS.largeMovePct) {
    flags.push({ code: 'LARGE_MOVE', label: 'Large move', level: 'critical' });
  } else if (move >= THRESHOLDS.notableMovePct) {
    flags.push({ code: 'NOTABLE_MOVE', label: 'Notable move', level: 'caution' });
  }
  if (normalise(facts.volumeRatio) >= THRESHOLDS.volumeSpikeRatio) {
    flags.push({ code: 'VOLUME_SPIKE', label: 'Volume spike', level: 'caution' });
  }
  if (facts.close > facts.high20) {
    flags.push({ code: 'NEW_20D_HIGH', label: 'New 20-day high', level: 'info' });
  }
  if (facts.close < facts.low20) {
    flags.push({ code: 'NEW_20D_LOW', label: 'New 20-day low', level: 'info' });
  }
  return flags;
}

export function highestLevel(flags: Flag[]): FlagLevel | null {
  return flags.reduce<FlagLevel | null>(
    (best, flag) => (best === null || LEVEL_RANK[flag.level] > LEVEL_RANK[best] ? flag.level : best),
    null,
  );
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const formatInr = (value: number): string => inrFormatter.format(value);

function describeMove(changePct: number): string {
  if (changePct === 0) return 'unchanged on the day';
  return `${changePct > 0 ? 'up' : 'down'} ${Math.abs(changePct).toFixed(2)}%`;
}

/** Template-built, fact-only sentence. Never advice, never a forecast. */
export function buildSentence(symbol: string, facts: BriefFacts): string {
  const parts = [
    `${symbol} closed at ${formatInr(facts.close)}`,
    describeMove(facts.dayChangePct),
    `on ${facts.volumeRatio.toFixed(1)} times its 20-day average volume`,
  ];
  if (facts.close > facts.high20) parts.push(`above its 20-day high of ${formatInr(facts.high20)}`);
  if (facts.close < facts.low20) parts.push(`below its 20-day low of ${formatInr(facts.low20)}`);
  return `${parts.join(', ')}.`;
}

function roundFacts(facts: BriefFacts): BriefFacts {
  return {
    ...facts,
    dayChangePct: round(facts.dayChangePct, 4),
    avgVolume20: round(facts.avgVolume20, 2),
    volumeRatio: round(facts.volumeRatio, 4),
  };
}

export function buildBriefItem(history: InstrumentHistory, briefDate: string): BriefItem {
  const { symbol, name, sector } = history;
  const bars = history.bars.slice(-REQUIRED_TRADING_DAYS);
  const today = bars[bars.length - 1];
  const base = { symbol, name, sector, tradingDays: bars.length, flags: [], highestLevel: null };

  if (!today || today.date !== briefDate) {
    return { ...base, status: 'no_data', close: null, facts: null, sentence: `${symbol} has no trading data for this date.` };
  }
  if (bars.length < REQUIRED_TRADING_DAYS) {
    return {
      ...base,
      status: 'insufficient_history',
      close: today.close,
      facts: null,
      // The card shows "Not enough history" itself; the sentence only states the fact we have.
      sentence: `${symbol} closed at ${formatInr(today.close)}.`,
    };
  }

  const facts = calculateFacts(today, bars.slice(0, -1));
  const flags = evaluateFlags(facts);
  return {
    ...base,
    status: 'ok',
    close: today.close,
    facts: roundFacts(facts),
    flags,
    highestLevel: highestLevel(flags),
    sentence: buildSentence(symbol, facts),
  };
}

/** Critical → Caution → Info → none, then largest absolute day change, then symbol for a stable order. */
export function compareBriefItems(a: BriefItem, b: BriefItem): number {
  const rank = (item: BriefItem) => (item.highestLevel ? LEVEL_RANK[item.highestLevel] : 0);
  const move = (item: BriefItem) => (item.facts ? Math.abs(item.facts.dayChangePct) : -1);
  return rank(b) - rank(a) || move(b) - move(a) || a.symbol.localeCompare(b.symbol);
}

export function buildBrief(histories: InstrumentHistory[], briefDate: string): BriefItem[] {
  return histories.map((history) => buildBriefItem(history, briefDate)).sort(compareBriefItems);
}

export function summariseSectors(items: BriefItem[]): SectorSummary[] {
  const bySector = new Map<string, SectorSummary>();
  for (const item of items) {
    if (!item.facts) continue;
    const entry = bySector.get(item.sector) ?? { sector: item.sector, up: 0, down: 0, unchanged: 0 };
    const change = item.facts.dayChangePct;
    if (change > 0) entry.up += 1;
    else if (change < 0) entry.down += 1;
    else entry.unchanged += 1;
    bySector.set(item.sector, entry);
  }
  return [...bySector.values()].sort((a, b) => a.sector.localeCompare(b.sector));
}
