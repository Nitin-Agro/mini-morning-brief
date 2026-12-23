import { HttpException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimit, RateLimitGuard, SkipRateLimit } from './rate-limit.js';

class Routes {
  @RateLimit({ limit: 2, ttl: 60_000 })
  login() {}

  @SkipRateLimit()
  health() {}

  list() {}
}

function contextFor(handler: keyof Routes, ip = '1.2.3.4') {
  const headers: Record<string, unknown> = {};
  const context = {
    getType: () => 'http',
    getHandler: () => Routes.prototype[handler],
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => ({ ip }), getResponse: () => ({ setHeader: (k: string, v: unknown) => (headers[k] = v) }) }),
  } as unknown as ExecutionContext;
  return { context, headers };
}

describe('RateLimitGuard', () => {
  let guard: RateLimitGuard;
  beforeEach(() => {
    vi.useFakeTimers();
    guard = new RateLimitGuard(new Reflector());
  });
  afterEach(() => vi.useRealTimers());

  it('allows requests up to the limit, then answers 429 with Retry-After', () => {
    expect(guard.canActivate(contextFor('login').context)).toBe(true);
    expect(guard.canActivate(contextFor('login').context)).toBe(true);
    const { context, headers } = contextFor('login');
    expect(() => guard.canActivate(context)).toThrow(HttpException);
    expect(headers['Retry-After']).toBe(60);
    expect(headers['X-RateLimit-Remaining']).toBe(0);
  });

  it('starts a new window once the old one has passed', () => {
    guard.canActivate(contextFor('login').context);
    guard.canActivate(contextFor('login').context);
    vi.advanceTimersByTime(60_000);
    expect(guard.canActivate(contextFor('login').context)).toBe(true);
  });

  it('counts each client and each route separately', () => {
    guard.canActivate(contextFor('login').context);
    guard.canActivate(contextFor('login').context);
    expect(guard.canActivate(contextFor('login', '5.6.7.8').context)).toBe(true);
    expect(guard.canActivate(contextFor('list').context)).toBe(true);
  });

  it('uses the default limit of 300 per minute and can be skipped', () => {
    for (let i = 0; i < 300; i++) guard.canActivate(contextFor('list').context);
    expect(() => guard.canActivate(contextFor('list').context)).toThrow(HttpException);
    for (let i = 0; i < 500; i++) expect(guard.canActivate(contextFor('health').context)).toBe(true);
  });
});
