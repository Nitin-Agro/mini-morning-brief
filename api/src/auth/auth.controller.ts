import { Body, Controller, Get, HttpCode, Inject, Post, Res, UnauthorizedException } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { LoginDto, RegisterDto, UserDto } from './auth.dto.js';
import { CurrentUser, Public, SESSION_COOKIE, type SessionUser } from './auth.guard.js';
import { AuthService } from './auth.service.js';

// Tighter limit on credential endpoints to slow down password guessing.
const AUTH_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('register')
  @ApiOperation({ summary: 'Create an account and start a session' })
  @ApiCreatedResponse({ type: UserDto })
  @ApiConflictResponse({ description: 'Email already registered' })
  @ApiTooManyRequestsResponse()
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response): Promise<UserDto> {
    const user = await this.auth.register(dto);
    await this.startSession(res, user);
    return user;
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in; sets an httpOnly session cookie' })
  @ApiOkResponse({ type: UserDto })
  @ApiUnauthorizedResponse({ description: 'Wrong email or password' })
  @ApiTooManyRequestsResponse()
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response): Promise<UserDto> {
    const user = await this.auth.login(dto);
    await this.startSession(res, user);
    return user;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'End the session' })
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }

  @Get('me')
  @ApiCookieAuth(SESSION_COOKIE)
  @ApiOperation({ summary: 'The signed-in user' })
  @ApiOkResponse({ type: UserDto })
  @ApiUnauthorizedResponse()
  async me(@CurrentUser() session: SessionUser): Promise<UserDto> {
    const user = await this.auth.findUser(session.id);
    if (!user) throw new UnauthorizedException('This account no longer exists.');
    return user;
  }

  private async startSession(res: Response, user: UserDto): Promise<void> {
    const token = await this.auth.signSession(user);
    res.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(), maxAge: this.config.sessionTtlSeconds * 1000 });
  }

  /** httpOnly keeps the token away from page scripts; SameSite=Lax blocks cross-site form posts. */
  private cookieOptions(): CookieOptions {
    return { httpOnly: true, secure: this.config.cookieSecure, sameSite: 'lax', path: '/' };
  }
}
