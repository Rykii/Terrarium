import { describe, expect, it } from 'vitest';

import { BoundedRateLimiter } from './bounded-rate-limiter.js';

describe('BoundedRateLimiter', () => {
  it('enforces a fixed window and evicts tracked keys at the configured bound', () => {
    let now = 1_000;
    const limiter = new BoundedRateLimiter({
      clock: () => now,
      limit: 1,
      maxKeys: 2,
      windowMs: 100,
    });

    expect(limiter.consume('first')).toEqual({ allowed: true });
    expect(limiter.consume('second')).toEqual({ allowed: true });
    expect(limiter.consume('first')).toEqual({ allowed: false, retryAfterMs: 100 });

    expect(limiter.consume('third')).toEqual({ allowed: true });
    expect(limiter.consume('first')).toEqual({ allowed: true });

    now += 100;
    expect(limiter.consume('third')).toEqual({ allowed: true });
  });
});
