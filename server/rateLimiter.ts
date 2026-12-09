const ONE_HOUR_MS = 60 * 60 * 1000;

export const SUMMARIES_PER_HOUR = 8;
export const ASKS_PER_HOUR = 30;
export const SEARCHES_PER_HOUR = 10;
export const LINK_PREFETCHES_PER_HOUR = 24;
export const DEFAULT_DAILY_LIMIT = 300;

export interface RateLimitDecision {
  allowed: boolean;
  reason?: 'daily' | 'hourly';
  message?: string;
}

export class RateLimiter {
  private readonly dailyLimit: number;
  private readonly summaryHits = new Map<string, number[]>();
  private readonly askHits = new Map<string, number[]>();
  private readonly searchHits = new Map<string, number[]>();
  private readonly prefetchHits = new Map<string, number[]>();
  private currentDayKey = '';
  private dailyCount = 0;

  constructor(dailyLimit: number = DEFAULT_DAILY_LIMIT) {
    this.dailyLimit = Number.isFinite(dailyLimit) && dailyLimit > 0
      ? Math.floor(dailyLimit)
      : DEFAULT_DAILY_LIMIT;
  }

  private syncDay(nowMs: number): void {
    const dayKey = new Date(nowMs).toISOString().slice(0, 10);
    if (dayKey !== this.currentDayKey) {
      this.currentDayKey = dayKey;
      this.dailyCount = 0;
    }
  }

  private pruneWindow(map: Map<string, number[]>, ip: string, nowMs: number): number[] {
    const cutoff = nowMs - ONE_HOUR_MS;
    const existing = map.get(ip);
    if (!existing) return [];
    const fresh = existing.filter((ts) => ts > cutoff);
    if (fresh.length === 0) {
      map.delete(ip);
    } else {
      map.set(ip, fresh);
    }
    return fresh;
  }

  private checkAndRecord(
    map: Map<string, number[]>,
    hourlyLimit: number,
    ip: string,
    nowMs: number,
  ): RateLimitDecision {
    this.syncDay(nowMs);
    if (this.dailyCount >= this.dailyLimit) {
      return {
        allowed: false,
        reason: 'daily',
        message: 'Daily limit reached. Try again tomorrow.',
      };
    }

    const recent = this.pruneWindow(map, ip, nowMs);
    if (recent.length >= hourlyLimit) {
      return {
        allowed: false,
        reason: 'hourly',
        message: "You've reached the hourly limit. Try again later.",
      };
    }

    recent.push(nowMs);
    map.set(ip, recent);
    this.dailyCount += 1;
    return { allowed: true };
  }

  checkSummary(ip: string, nowMs: number = Date.now()): RateLimitDecision {
    return this.checkAndRecord(this.summaryHits, SUMMARIES_PER_HOUR, ip, nowMs);
  }

  checkAsk(ip: string, nowMs: number = Date.now()): RateLimitDecision {
    return this.checkAndRecord(this.askHits, ASKS_PER_HOUR, ip, nowMs);
  }

  checkSearch(ip: string, nowMs: number = Date.now()): RateLimitDecision {
    return this.checkAndRecord(this.searchHits, SEARCHES_PER_HOUR, ip, nowMs);
  }

  checkPrefetch(ip: string, nowMs: number = Date.now()): RateLimitDecision {
    return this.checkAndRecord(this.prefetchHits, LINK_PREFETCHES_PER_HOUR, ip, nowMs);
  }
}
