import { Injectable, NotFoundException } from '@nestjs/common';
import { pageMeta } from '../common/pagination.js';
import { WatchlistService } from '../watchlist/watchlist.service.js';
import type { BriefQueryDto, BriefResponseDto, LevelCountsDto } from './brief.dto.js';
import { buildBrief, summariseSectors } from './brief.engine.js';
import { BriefRepository } from './brief.repository.js';
import type { BriefItem } from './brief.types.js';

function countLevels(items: BriefItem[]): LevelCountsDto {
  const counts: LevelCountsDto = { critical: 0, caution: 0, info: 0, none: 0 };
  for (const item of items) counts[item.highestLevel ?? 'none'] += 1;
  return counts;
}

@Injectable()
export class BriefService {
  constructor(
    private readonly repository: BriefRepository,
    private readonly watchlist: WatchlistService,
  ) {}

  tradingDates(): Promise<string[]> {
    return this.repository.tradingDates();
  }

  async build(userId: string, query: BriefQueryDto): Promise<BriefResponseDto> {
    const dates = await this.repository.tradingDates();
    if (dates.length === 0) {
      throw new NotFoundException({ code: 'NO_MARKET_DATA', message: 'No market data has been imported yet. Import a price file first.' });
    }

    const latestDate = dates[0];
    const date = query.date ?? latestDate;
    const index = dates.indexOf(date);
    if (index === -1) {
      throw new NotFoundException(
        `There is no market data for ${date}. Data is available from ${dates[dates.length - 1]} to ${latestDate}.`,
      );
    }

    const histories = await this.repository.histories(await this.watchlist.symbols(userId), date);
    // Sort the whole brief before slicing, so page 2 continues page 1's order.
    const items = buildBrief(histories, date);
    // Faceted filters: each dropdown's counts reflect the other filter, so a choice never
    // offers options that would show nothing.
    const levels = query.level?.length ? new Set<string>(query.level) : null;
    const sectors = query.sector?.length ? new Set(query.sector) : null;
    const inLevel = (item: (typeof items)[number]) => !levels || levels.has(item.highestLevel ?? 'none');
    const inSector = (item: (typeof items)[number]) => !sectors || sectors.has(item.sector);
    const shown = items.filter((item) => inLevel(item) && inSector(item));

    return {
      date,
      latestDate,
      previousDate: dates[index + 1] ?? null,
      nextDate: dates[index - 1] ?? null,
      generatedAt: new Date().toISOString(),
      counts: countLevels(items.filter(inSector)),
      sectors: summariseSectors(items.filter(inLevel)),
      data: shown.slice(query.offset, query.offset + query.limit),
      meta: pageMeta(query, shown.length),
    };
  }
}
