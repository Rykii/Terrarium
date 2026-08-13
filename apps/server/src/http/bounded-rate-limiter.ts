type Clock = () => number;

interface RateLimitEntry {
  count: number;
  readonly resetAt: number;
}

export interface BoundedRateLimiterOptions {
  readonly clock?: Clock;
  readonly limit: number;
  readonly maxKeys: number;
  readonly windowMs: number;
}

export type RateLimitDecision =
  Readonly<{ allowed: true }> | Readonly<{ allowed: false; retryAfterMs: number }>;

function positiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive safe integer.`);
  }
  return value;
}

/** A process-local fixed-window limiter with a hard cap on tracked keys. */
export class BoundedRateLimiter {
  readonly #clock: Clock;
  readonly #entries = new Map<string, RateLimitEntry>();
  readonly #limit: number;
  readonly #maxKeys: number;
  readonly #windowMs: number;

  constructor(options: BoundedRateLimiterOptions) {
    this.#clock = options.clock ?? Date.now;
    this.#limit = positiveInteger(options.limit, 'limit');
    this.#maxKeys = positiveInteger(options.maxKeys, 'maxKeys');
    this.#windowMs = positiveInteger(options.windowMs, 'windowMs');
  }

  consume(key: string): RateLimitDecision {
    const now = this.#clock();
    this.#purgeExpired(now);

    const existing = this.#entries.get(key);
    if (existing !== undefined) {
      if (existing.count >= this.#limit) {
        return Object.freeze({
          allowed: false,
          retryAfterMs: Math.max(1, existing.resetAt - now),
        });
      }
      existing.count += 1;
      return Object.freeze({ allowed: true });
    }

    if (this.#entries.size >= this.#maxKeys) {
      this.#evictOldestEntry();
    }
    this.#entries.set(key, { count: 1, resetAt: now + this.#windowMs });
    return Object.freeze({ allowed: true });
  }

  #evictOldestEntry(): void {
    let oldestKey: string | undefined;
    let oldestResetAt = Number.POSITIVE_INFINITY;
    for (const [key, entry] of this.#entries) {
      if (entry.resetAt < oldestResetAt) {
        oldestKey = key;
        oldestResetAt = entry.resetAt;
      }
    }
    if (oldestKey !== undefined) {
      this.#entries.delete(oldestKey);
    }
  }

  #purgeExpired(now: number): void {
    for (const [key, entry] of this.#entries) {
      if (entry.resetAt <= now) {
        this.#entries.delete(key);
      }
    }
  }
}
