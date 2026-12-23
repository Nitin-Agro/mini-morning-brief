import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PageMetaDto, PaginationQueryDto } from '../common/pagination.js';

export class InstrumentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Matches symbol, name or sector (case-insensitive)', example: 'bank' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(50)
  search?: string;
}

export class InstrumentDto {
  @ApiProperty({ example: 'ALPHAENG' }) symbol: string;
  @ApiProperty({ example: 'Alpha Engineering Ltd' }) name: string;
  @ApiProperty({ example: 'Capital Goods' }) sector: string;
  @ApiProperty({ example: 1412.71, nullable: true, type: Number }) lastClose: number | null;
  @ApiProperty({ example: '2026-12-17', nullable: true, type: String }) lastDate: string | null;
  @ApiProperty({ description: 'Whether the signed-in user is watching it' }) inWatchlist: boolean;
}

export class InstrumentPageDto {
  @ApiProperty({ type: [InstrumentDto] }) data: InstrumentDto[];
  @ApiProperty() meta: PageMetaDto;
}
