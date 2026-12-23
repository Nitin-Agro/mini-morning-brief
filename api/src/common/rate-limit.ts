import { type CanActivate, type ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';

export interface RateLimitOptions {
  /** Requests allowed per window. */
  limit: number;
  /** Window length in milliseconds. */
  ttl: number;
}

/** Applied to every route that doesn't set its own limit. */
export const DEFAULT_RATE_LIMIT: RateLimitOptions = { limit: 300, ttl: 60_000 };

/** Overrides the default limit for a route or controller. */
export const RateLimit = Reflector.createDecorator<RateLimitOptions>();
/** Turns rate limiting off for a route or controller (e.g. health checks). */
export const SkipRateLimit = Reflector.createDecorator<true>({ transform: () => true });

interface Window {
  count: number;
  resetAt: number;
}

/** Forget expired windows once the table grows past this, so memory stays bounded. */
const SWEEP_AT = 10_000;

/**
 * Fixed-window rate limiting per client IP and route, kept in memory.
 *
 * On a serverless host each instance counts separately, so this caps bursts per instance
 * rather than giving an exact global limit; a shared store (Redis) would make it exact.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly windows = new Map<string, Window>();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride(SkipRateLimit, targets)) return true;
    const { limit, ttl } = this.reflector.getAllAndOverride(RateLimit, targets) ?? DEFAULT_RATE_LIMIT;

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const key = `${request.ip ?? 'unknown'}|${context.getClass().name}.${context.getHandler().name}`;

    const now = Date.now();
    if (this.windows.size > SWEEP_AT) this.sweep(now);
    let window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + ttl };
      this.windows.set(key, window);
    }
    window.count += 1;

    const retryAfter = Math.ceil((window.resetAt - now) / 1000);
    response.setHeader('X-RateLimit-Limit', limit);
    response.setHeader('X-RateLimit-Remaining', Math.max(0, limit - window.count));
    if (window.count > limit) {
      response.setHeader('Retry-After', retryAfter);
      throw new HttpException(`Too many requests. Please wait ${retryAfter} seconds and try again.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  private sweep(now: number): void {
    for (const [key, window] of this.windows) if (window.resetAt <= now) this.windows.delete(key);
  }
}
