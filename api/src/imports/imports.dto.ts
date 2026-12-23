import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PageMetaDto } from '../common/pagination.js';

export type ImportStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export class SkippedRowDto {
  @ApiProperty({ example: 145 }) line: number;
  @ApiProperty({ example: 'BHARATCHEM' }) symbol: string;
  @ApiProperty({ example: '2026-12-11' }) date: string;
  @ApiProperty({ example: 'volume is missing' }) reason: string;
}

export class ImportJobDto {
  @ApiProperty({ example: 3 }) id: number;
  @ApiProperty({ enum: ['queued', 'running', 'succeeded', 'failed'] }) status: ImportStatus;
  @ApiProperty({ enum: ['cli', 'upload'], description: 'cli = Python importer, upload = web app' }) trigger: 'cli' | 'upload';
  @ApiProperty({ nullable: true, type: String, example: 'prices.csv' }) fileName: string | null;
  @ApiProperty() startedAt: string;
  @ApiProperty({ nullable: true, type: String }) finishedAt: string | null;
  @ApiProperty({ example: 445 }) rowsRead: number;
  @ApiProperty({ example: 441 }) rowsInserted: number;
  @ApiProperty({ example: 0 }) rowsUpdated: number;
  @ApiProperty({ example: 0 }) rowsUnchanged: number;
  @ApiProperty({ example: 4 }) rowsSkipped: number;
  @ApiProperty({ nullable: true, type: String }) error: string | null;
}

export class ImportJobDetailDto extends ImportJobDto {
  @ApiPropertyOptional({ type: [SkippedRowDto] }) skipped: SkippedRowDto[];
  @ApiProperty({ description: 'Whether the uploaded file is stored and can be opened for repair' }) hasFile: boolean;
}

export class ImportFileDto {
  @ApiProperty({ example: 'prices.csv' }) fileName: string;
  @ApiProperty({ description: 'The CSV exactly as uploaded' }) content: string;
}

export class ImportJobPageDto {
  @ApiProperty({ type: [ImportJobDto] }) data: ImportJobDto[];
  @ApiProperty() meta: PageMetaDto;
}
