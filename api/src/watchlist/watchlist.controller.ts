import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, SESSION_COOKIE, type SessionUser } from '../auth/auth.guard.js';
import { PaginationQueryDto } from '../common/pagination.js';
import { ParseSymbolPipe } from '../common/symbol.js';
import { AddToWatchlistDto, WatchlistItemDto, WatchlistPageDto } from './watchlist.dto.js';
import { WatchlistService } from './watchlist.service.js';

@ApiTags('watchlist')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('watchlist')
export class WatchlistController {
  constructor(private readonly watchlist: WatchlistService) {}

  @Get()
  @ApiOperation({ summary: 'Your watchlist, newest first' })
  @ApiOkResponse({ type: WatchlistPageDto })
  list(@CurrentUser() user: SessionUser, @Query() query: PaginationQueryDto): Promise<WatchlistPageDto> {
    return this.watchlist.list(user.id, query);
  }

  @Post()
  @ApiOperation({ summary: 'Add a stock to your watchlist' })
  @ApiCreatedResponse({ type: WatchlistItemDto })
  @ApiBadRequestResponse({ description: 'Invalid symbol or watchlist full' })
  @ApiNotFoundResponse({ description: 'Unknown symbol' })
  @ApiConflictResponse({ description: 'Already on the watchlist' })
  add(@CurrentUser() user: SessionUser, @Body() dto: AddToWatchlistDto): Promise<WatchlistItemDto> {
    return this.watchlist.add(user.id, dto.symbol);
  }

  @Delete(':symbol')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a stock from your watchlist' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Not on the watchlist' })
  async remove(@CurrentUser() user: SessionUser, @Param('symbol', ParseSymbolPipe) symbol: string): Promise<void> {
    await this.watchlist.remove(user.id, symbol);
  }
}
