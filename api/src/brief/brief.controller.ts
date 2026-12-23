import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, SESSION_COOKIE, type SessionUser } from '../auth/auth.guard.js';
import { BriefQueryDto, BriefResponseDto, TradingDatesDto } from './brief.dto.js';
import { BriefService } from './brief.service.js';

@ApiTags('brief')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('brief')
export class BriefController {
  constructor(private readonly brief: BriefService) {}

  @Get()
  @ApiOperation({
    summary: 'Facts and flags for every watched stock on a date',
    description: 'Cards are ordered by highest flag level, then by absolute day change.',
  })
  @ApiOkResponse({ type: BriefResponseDto })
  @ApiBadRequestResponse({ description: 'Malformed date' })
  @ApiNotFoundResponse({ description: 'No data for that date' })
  get(@CurrentUser() user: SessionUser, @Query() query: BriefQueryDto): Promise<BriefResponseDto> {
    return this.brief.build(user.id, query);
  }

  @Get('dates')
  @ApiOperation({ summary: 'Trading dates that have data, for the date picker' })
  @ApiOkResponse({ type: TradingDatesDto })
  async dates(): Promise<TradingDatesDto> {
    return { dates: await this.brief.tradingDates() };
  }
}
