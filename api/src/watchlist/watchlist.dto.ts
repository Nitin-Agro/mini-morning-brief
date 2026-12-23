import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';
import { PageMetaDto } from '../common/pagination.js';
import { normaliseSymbol, SYMBOL_PATTERN } from '../common/symbol.js';

export class AddToWatchlistDto {
  @ApiProperty({ example: 'ALPHAENG', description: 'Case-insensitive' })
  @Transform(({ value }) => normaliseSymbol(value))
  @IsString({ message: 'symbol is required' })
  @Matches(SYMBOL_PATTERN, { message: 'symbol must be 1–20 letters, digits, &, . or -' })
  symbol: string;
}

export class WatchlistItemDto {
  @ApiProperty({ example: 'ALPHAENG' }) symbol: string;
  @ApiProperty({ example: 'Alpha Engineering Ltd' }) name: string;
  @ApiProperty({ example: 'Capital Goods' }) sector: string;
  @ApiProperty({ example: 1412.71, nullable: true, type: Number }) lastClose: number | null;
  @ApiProperty({ example: '2026-12-17T03:30:00.000Z' }) addedAt: string;
}

export class WatchlistPageDto {
  @ApiProperty({ type: [WatchlistItemDto] }) data: WatchlistItemDto[];
  @ApiProperty() meta: PageMetaDto;
}
