import {
  buildBrief,
  buildBriefItem,
  buildSentence,
  calculateFacts,
  compareBriefItems,
  evaluateFlags,
  summariseSectors,
} from './brief.engine.js';
import type { BriefFacts, BriefItem, InstrumentHistory, PriceBar } from './brief.types.js';

const BRIEF_DATE = '2026-12-17';

/** Dates counting back from the brief date; calendar gaps don't matter to the engine. */
const dateFor = (offset: number) => {
  const d = new Date(Date.UTC(2026, 11, 17 - offset));
  return d.toISOString().slice(0, 10);
};

/**
 * 20 previous bars whose closes swing between 95 and 105 and end on 100,
 * each with volume 1000 — so high20 = 105, low20 = 95, previous close = 100,
 * average volume = 1000.
 */
function previousBars(): PriceBar[] {
  return Array.from({ length: 20 }, (_, i) => ({
    date: dateFor(20 - i),
    close: i === 19 ? 100 : i % 2 === 0 ? 95 : 105,
    volume: 1000,
  }));
}

function history(today: { close: number; volume?: number }, overrides: Partial<InstrumentHistory> = {}): InstrumentHistory {
  return {
    symbol: 'TESTCO',
    name: 'Test Co',
    sector: 'Testing',
    bars: [...previousBars(), { date: BRIEF_DATE, close: today.close, volume: today.volume ?? 1000 }],
    ...overrides,
  };
}

const codes = (item: BriefItem) => item.flags.map((f) => f.code);

describe('calculateFacts', () => {
  it('calculates every fact from the previous 20 trading days', () => {
    const facts = calculateFacts({ date: BRIEF_DATE, close: 103.2, volume: 2600 }, previousBars());

    expect(facts.close).toBe(103.2);
    expect(facts.previousClose).toBe(100);
    expect(facts.dayChangePct).toBeCloseTo(3.2, 10);
    expect(facts.avgVolume20).toBe(1000);
    expect(facts.volumeRatio).toBeCloseTo(2.6, 10);
    expect(facts.high20).toBe(105);
    expect(facts.low20).toBe(95);
  });

  it('excludes the brief date from the 20-day high, low and volume average', () => {
    const item = buildBriefItem(history({ close: 110, volume: 50_000 }), BRIEF_DATE);

    expect(item.facts?.high20).toBe(105);
    expect(item.facts?.avgVolume20).toBe(1000);
  });

  it('uses only the most recent 20 previous days when more history exists', () => {
    const older: PriceBar[] = [{ date: '2026-01-01', close: 999, volume: 999_999 }];
    const h = history({ close: 100, volume: 1000 });
    h.bars = [...older, ...h.bars];

    const item = buildBriefItem(h, BRIEF_DATE);

    expect(item.facts?.high20).toBe(105);
    expect(item.facts?.avgVolume20).toBe(1000);
  });
});

describe('flag rules', () => {
  const flagsFor = (close: number, volume = 1000) => codes(buildBriefItem(history({ close, volume }), BRIEF_DATE));

  it.each([
    ['exactly +5%', 105],
    ['exactly -5%', 95],
    ['above +5%', 107],
  ])('Large move (critical) at %s', (_, close) => {
    expect(flagsFor(close)).toContain('LARGE_MOVE');
    expect(flagsFor(close)).not.toContain('NOTABLE_MOVE');
  });

  it.each([
    ['exactly +2%', 102],
    ['exactly -2%', 98],
    ['just under 5%', 104.99],
  ])('Notable move (caution) at %s', (_, close) => {
    expect(flagsFor(close)).toEqual(['NOTABLE_MOVE']);
  });

  it('raises no move flag just under 2%', () => {
    expect(flagsFor(101.99)).toEqual([]);
  });

  it('raises Volume spike at a ratio of exactly 2.0, not just below', () => {
    expect(flagsFor(100, 2000)).toEqual(['VOLUME_SPIKE']);
    expect(flagsFor(100, 1999)).toEqual([]);
  });

  it('raises New 20-day high only when the close is strictly above the 20-day high', () => {
    expect(flagsFor(105.01)).toContain('NEW_20D_HIGH');
    expect(flagsFor(105)).not.toContain('NEW_20D_HIGH');
  });

  it('raises New 20-day low only when the close is strictly below the 20-day low', () => {
    expect(flagsFor(94.99)).toContain('NEW_20D_LOW');
    expect(flagsFor(95)).not.toContain('NEW_20D_LOW');
  });

  it('can raise several flags at once and reports the highest level', () => {
    const item = buildBriefItem(history({ close: 110, volume: 3000 }), BRIEF_DATE);

    expect(codes(item)).toEqual(['LARGE_MOVE', 'VOLUME_SPIKE', 'NEW_20D_HIGH']);
    expect(item.highestLevel).toBe('critical');
  });

  it('treats a zero average volume as no spike instead of dividing by zero', () => {
    const facts: BriefFacts = calculateFacts(
      { date: BRIEF_DATE, close: 100, volume: 500 },
      previousBars().map((b) => ({ ...b, volume: 0 })),
    );
    expect(facts.volumeRatio).toBe(0);
    expect(evaluateFlags(facts)).toEqual([]);
  });
});

describe('Not enough history', () => {
  it('returns no facts and no flags with fewer than 21 trading days', () => {
    const h = history({ close: 150, volume: 99_000 });
    h.bars = h.bars.slice(-20);

    const item = buildBriefItem(h, BRIEF_DATE);

    expect(item.status).toBe('insufficient_history');
    expect(item.tradingDays).toBe(20);
    expect(item.facts).toBeNull();
    expect(item.flags).toEqual([]);
    expect(item.highestLevel).toBeNull();
    expect(item.close).toBe(150);
    expect(item.sentence).toBe('TESTCO closed at ₹150.00.');
  });

  it('calculates normally at exactly 21 trading days', () => {
    expect(buildBriefItem(history({ close: 100, volume: 1000 }), BRIEF_DATE).status).toBe('ok');
  });

  it('marks a stock that did not trade on the brief date as no_data', () => {
    const h = history({ close: 100, volume: 1000 });
    h.bars = h.bars.slice(0, -1);

    const item = buildBriefItem(h, BRIEF_DATE);

    expect(item.status).toBe('no_data');
    expect(item.flags).toEqual([]);
  });
});

describe('ordering', () => {
  it('orders by highest flag level, then by size of day change', () => {
    const brief = buildBrief(
      [
        history({ close: 100.5, volume: 1000 }, { symbol: 'NONE_SMALL' }),
        history({ close: 101, volume: 1000 }, { symbol: 'NONE_BIG' }),
        history({ close: 105.5, volume: 1000 }, { symbol: 'CRITICAL_5_5' }),
        history({ close: 97, volume: 1000 }, { symbol: 'CAUTION_3' }),
        history({ close: 102.5, volume: 1000 }, { symbol: 'CAUTION_2_5' }),
        history({ close: 94, volume: 1000 }, { symbol: 'CRITICAL_6' }),
        history({ close: 100, volume: 1000 }, { symbol: 'SHORT', bars: previousBars().slice(-5) }),
      ],
      BRIEF_DATE,
    );

    expect(brief.map((i) => i.symbol)).toEqual([
      'CRITICAL_6',
      'CRITICAL_5_5',
      'CAUTION_3',
      'CAUTION_2_5',
      'NONE_BIG',
      'NONE_SMALL',
      'SHORT',
    ]);
  });

  it('puts an Info-only stock above stocks with no flags even if they moved more', () => {
    // Previous closes all 100 → any close above 100 is a new 20-day high.
    const flat = previousBars().map((b) => ({ ...b, close: 100 }));
    const infoOnly = { symbol: 'INFO_ONLY', name: 'I', sector: 'S', bars: [...flat, { date: BRIEF_DATE, close: 100.5, volume: 1000 }] };
    const bigNoFlag = history({ close: 101.9, volume: 1000 }, { symbol: 'NO_FLAG' });

    const [first, second] = buildBrief([bigNoFlag, infoOnly], BRIEF_DATE);

    expect(first.symbol).toBe('INFO_ONLY');
    expect(first.highestLevel).toBe('info');
    expect(second.symbol).toBe('NO_FLAG');
  });

  it('compares down moves by absolute size', () => {
    const down = buildBriefItem(history({ close: 96 }, { symbol: 'DOWN' }), BRIEF_DATE);
    const up = buildBriefItem(history({ close: 103 }, { symbol: 'UP' }), BRIEF_DATE);
    expect(compareBriefItems(down, up)).toBeLessThan(0);
  });
});

describe('sentence', () => {
  it('builds the documented template from facts only', () => {
    const facts: BriefFacts = {
      close: 1412.71,
      previousClose: 1368.91,
      dayChangePct: 3.2,
      volume: 2600,
      avgVolume20: 1000,
      volumeRatio: 2.6,
      high20: 1420,
      low20: 1300,
    };
    const sentence = buildSentence('ALPHAENG', facts);

    expect(sentence).toBe('ALPHAENG closed at ₹1,412.71, up 3.20%, on 2.6 times its 20-day average volume.');
  });

  it('describes down moves and new lows', () => {
    const item = buildBriefItem(history({ close: 90, volume: 1000 }), BRIEF_DATE);
    expect(item.sentence).toBe(
      'TESTCO closed at ₹90.00, down 10.00%, on 1.0 times its 20-day average volume, below its 20-day low of ₹95.00.',
    );
  });

  it('keeps the direction of a tiny move instead of calling it unchanged', () => {
    expect(buildBriefItem(history({ close: 100.001 }), BRIEF_DATE).sentence).toContain('up 0.00%');
    expect(buildBriefItem(history({ close: 100 }), BRIEF_DATE).sentence).toContain('unchanged on the day');
  });

  it('never contains advice words', () => {
    const item = buildBriefItem(history({ close: 120, volume: 9000 }), BRIEF_DATE);
    expect(item.sentence).not.toMatch(/\b(buy|sell|hold|target|expect|should|will)\b/i);
  });
});

describe('summariseSectors', () => {
  it('counts stocks up, down and unchanged per sector, ignoring stocks without facts', () => {
    const items = buildBrief(
      [
        history({ close: 103 }, { symbol: 'A', sector: 'Banks' }),
        history({ close: 97 }, { symbol: 'B', sector: 'Banks' }),
        history({ close: 100 }, { symbol: 'C', sector: 'IT' }),
        history({ close: 100 }, { symbol: 'D', sector: 'IT', bars: previousBars().slice(-3) }),
      ],
      BRIEF_DATE,
    );

    expect(summariseSectors(items)).toEqual([
      { sector: 'Banks', up: 1, down: 1, unchanged: 0 },
      { sector: 'IT', up: 0, down: 0, unchanged: 1 },
    ]);
  });
});
