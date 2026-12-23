import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, SESSION_COOKIE, type SessionUser } from '../auth/auth.guard.js';
import { PaginationQueryDto } from '../common/pagination.js';
import { ImportFileDto, ImportJobDetailDto, ImportJobDto, ImportJobPageDto } from './imports.dto.js';
import { ImportsService } from './imports.service.js';

/** Below Vercel's 4.5 MB request limit; the sample file is about 25 KB. */
const MAX_FILE_BYTES = 4 * 1024 * 1024;
/** The parts of Multer's in-memory file we use. */
interface UploadedCsv {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

const CSV_TYPES = new Set(['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel', 'application/octet-stream']);

@ApiTags('imports')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Post()
  @HttpCode(202)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  @ApiOperation({
    summary: 'Upload a price CSV; it is imported as a background job',
    description: 'Returns 202 with a queued job. Poll GET /imports/{id} until status is succeeded or failed.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiAcceptedResponse({ type: ImportJobDto })
  @ApiBadRequestResponse({ description: 'No file, not a CSV, or empty' })
  @ApiPayloadTooLargeResponse({ description: 'Larger than 4 MB' })
  async upload(@CurrentUser() user: SessionUser, @UploadedFile() file?: UploadedCsv): Promise<ImportJobDto> {
    if (!file) throw new BadRequestException('Attach a CSV file in the "file" field.');
    if (!file.originalname.toLowerCase().endsWith('.csv') || !CSV_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Only .csv files can be imported.');
    }
    const content = file.buffer.toString('utf8');
    if (!content.trim()) throw new BadRequestException('The file is empty.');
    return this.imports.enqueue(user.id, file.originalname.slice(0, 200), content);
  }

  @Get()
  @ApiOperation({ summary: 'Import history, newest first' })
  @ApiOkResponse({ type: ImportJobPageDto })
  list(@Query() query: PaginationQueryDto): Promise<ImportJobPageDto> {
    return this.imports.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One import job, with every skipped row and its reason' })
  @ApiOkResponse({ type: ImportJobDetailDto })
  @ApiNotFoundResponse()
  get(@Param('id', ParseIntPipe) id: number): Promise<ImportJobDetailDto> {
    return this.imports.get(id);
  }

  @Get(':id/file')
  @ApiOperation({ summary: 'The CSV as uploaded, to repair in the app and import again' })
  @ApiOkResponse({ type: ImportFileDto })
  @ApiNotFoundResponse({ description: 'Unknown job, or a command-line import (no stored file)' })
  getFile(@Param('id', ParseIntPipe) id: number): Promise<ImportFileDto> {
    return this.imports.getFile(id);
  }
}
