import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getUpstashConfig } from "@/lib/env";

export type RateLimitScope = "login" | "payRead" | "proofUpload";

interface ScopeConfig {
  limit: number;
  windowSeconds: number;
  prefix: string;
}

const SCOPE_CONFIGS: Record<RateLimitScope, ScopeConfig> = {
  login: {
    limit: 10,
    windowSeconds: 600,
    prefix: "pg:rl:login",
  },
  payRead: {
    limit: 60,
    windowSeconds: 60,
    prefix: "pg:rl:pay-read",
  },
  proofUpload: {
    limit: 10,
    windowSeconds: 600,
    prefix: "pg:rl:proof-upload",
  },
};

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  provider: "upstash" | "memory";
}

// Local development fallback store (sliding window timestamps per key)
const memoryStore = new Map<string, number[]>();
const upstashLimiters = new Map<RateLimitScope, Ratelimit>();
let cachedRedisClient: Redis | null | undefined;

function getUpstashLimiter(scope: RateLimitScope): Ratelimit | null {
  if (cachedRedisClient === undefined) {
    const cfg = getUpstashConfig();
    cachedRedisClient = cfg
      ? new Redis({ url: cfg.url, token: cfg.token })
      : null;
  }

  if (!cachedRedisClient) {
    return null;
  }

  const existing = upstashLimiters.get(scope);
  if (existing) {
    return existing;
  }

  const scopeCfg = SCOPE_CONFIGS[scope];
  const limiter = new Ratelimit({
    redis: cachedRedisClient,
    limiter: Ratelimit.slidingWindow(
      scopeCfg.limit,
      `${scopeCfg.windowSeconds} s`
    ),
    prefix: scopeCfg.prefix,
    analytics: false,
  });

  upstashLimiters.set(scope, limiter);
  return limiter;
}

function checkMemoryRateLimit(
  scope: RateLimitScope,
  identifier: string
): RateLimitResult {
  const cfg = SCOPE_CONFIGS[scope];
  const now = Date.now();
  const windowMs = cfg.windowSeconds * 1000;
  const key = `${cfg.prefix}:${identifier}`;

  const existing = memoryStore.get(key) ?? [];
  const validHits = existing.filter((ts) => now - ts < windowMs);

  if (validHits.length >= cfg.limit) {
    const oldest = validHits[0] ?? now;
    memoryStore.set(key, validHits);
    return {
      allowed: false,
      remaining: 0,
      resetAt: oldest + windowMs,
      provider: "memory",
    };
  }

  validHits.push(now);
  memoryStore.set(key, validHits);

  // Opportunistic cleanup to keep memory bounded
  if (memoryStore.size > 5000) {
    for (const [k, hits] of memoryStore.entries()) {
      const fresh = hits.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) {
        memoryStore.delete(k);
      } else {
        memoryStore.set(k, fresh);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, cfg.limit - validHits.length),
    resetAt: now + windowMs,
    provider: "memory",
  };
}

export async function checkRateLimit(
  scope: RateLimitScope,
  identifier: string
): Promise<RateLimitResult> {
  const safeId = identifier.trim() || "unknown";
  const upstash = getUpstashLimiter(scope);

  if (upstash) {
    try {
      const res = await upstash.limit(safeId);
      return {
        allowed: res.success,
        remaining: res.remaining,
        resetAt: res.reset,
        provider: "upstash",
      };
    } catch {
      // Graceful fallback if Upstash experiences transient outage
      return checkMemoryRateLimit(scope, safeId);
    }
  }

  return checkMemoryRateLimit(scope, safeId);
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function resetMemoryRateLimiterForTests(): void {
  memoryStore.clear();
}
