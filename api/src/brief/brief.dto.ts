import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsIn, IsOptional, IsString, Matches, MaxLength, ValidateBy } from 'class-validator';
import { PageMetaDto, PaginationQueryDto } from '../common/pagination.js';
import type { BriefStatus, FlagCode, FlagLevel } from './brief.types.js';

/** "a,b" or repeated ?x=a&x=b, as a list of trimmed, non-empty values. */
function splitList(value: unknown): string[] {
  const parts = (Array.isArray(value) ? value : [value]).flatMap((v) => String(v).split(','));
  return [...new Set(parts.map((v) => v.trim()).filter(Boolean))];
}

/** True for a real calendar day in YYYY-MM-DD form (rejects 2026-02-30). */
export function isCalendarDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export class BriefQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-12-17', description: 'Defaults to the latest date in the data' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be in YYYY-MM-DD format' })
  @ValidateBy({ name: 'isCalendarDate', validator: { validate: isCalendarDate, defaultMessage: () => 'date is not a real calendar date' } })
  date?: string;

  @ApiPropertyOptional({
    type: String,
    example: 'critical,caution',
    description: 'Comma-separated flag levels: critical, caution, info, none (no flags). Keeps stocks whose highest flag is one of them.',
  })
  @IsOptional()
  @Transform(({ value }) => splitList(value))
  @ArrayMaxSize(4)
  @IsIn(['critical', 'caution', 'info', 'none'], { each: true, message: 'level must be a comma-separated list of critical, caution, info, none' })
  level?: (FlagLevel | 'none')[];

  @ApiPropertyOptional({ type: String, example: 'Banking,IT', description: 'Comma-separated sector names. Keeps stocks in any of them.' })
  @IsOptional()
  @Transform(({ value }) => splitList(value))
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  sector?: string[];
}

export class FlagDto {
  @ApiProperty({ enum: ['LARGE_MOVE', 'NOTABLE_MOVE', 'VOLUME_SPIKE', 'NEW_20D_HIGH', 'NEW_20D_LOW'] }) code: FlagCode;
  @ApiProperty({ example: 'Notable move' }) label: string;
  @ApiProperty({ enum: ['critical', 'caution', 'info'] }) level: FlagLevel;
}

export class BriefFactsDto {
  @ApiProperty({ example: 1412.71 }) close: number;
  @ApiProperty({ example: 1368.91 }) previousClose: number;
  @ApiProperty({ example: 3.2 }) dayChangePct: number;
  @ApiProperty({ example: 466000 }) volume: number;
  @ApiProperty({ example: 179230.5 }) avgVolume20: number;
  @ApiProperty({ example: 2.6 }) volumeRatio: number;
  @ApiProperty({ example: 1420.1 }) high20: number;
  @ApiProperty({ example: 1301.4 }) low20: number;
}

export class BriefItemDto {
  @ApiProperty() symbol: string;
  @ApiProperty() name: string;
  @ApiProperty() sector: string;
  @ApiProperty({ enum: ['ok', 'insufficient_history', 'no_data'] }) status: BriefStatus;
  @ApiProperty() tradingDays: number;
  @ApiProperty({ nullable: true, type: Number }) close: number | null;
  @ApiProperty({ nullable: true, type: BriefFactsDto }) facts: BriefFactsDto | null;
  @ApiProperty({ type: [FlagDto] }) flags: FlagDto[];
  @ApiProperty({ nullable: true, enum: ['critical', 'caution', 'info'] }) highestLevel: FlagLevel | null;
  @ApiProperty({ example: 'ALPHAENG closed at ₹1,412.71, up 3.20%, on 2.6 times its 20-day average volume.' })
  sentence: string;
}

export class SectorSummaryDto {
  @ApiProperty() sector: string;
  @ApiProperty() up: number;
  @ApiProperty() down: number;
  @ApiProperty() unchanged: number;
}

export class LevelCountsDto {
  @ApiProperty() critical: number;
  @ApiProperty() caution: number;
  @ApiProperty() info: number;
  @ApiProperty() none: number;
}

export class BriefResponseDto {
  @ApiProperty({ example: '2026-12-17' }) date: string;
  @ApiProperty({ example: '2026-12-17' }) latestDate: string;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-16' }) previousDate: string | null;
  @ApiProperty({ nullable: true, type: String, example: null }) nextDate: string | null;
  @ApiProperty() generatedAt: string;
  @ApiProperty() counts: LevelCountsDto;
  @ApiProperty({ type: [SectorSummaryDto] }) sectors: SectorSummaryDto[];
  @ApiProperty({ type: [BriefItemDto] }) data: BriefItemDto[];
  @ApiProperty() meta: PageMetaDto;
}

export class TradingDatesDto {
  @ApiProperty({ type: [String], description: 'Dates with data, newest first' }) dates: string[];
}
