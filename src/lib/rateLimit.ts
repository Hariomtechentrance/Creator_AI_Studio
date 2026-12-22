import Redis from "ioredis";

const REDIS_URL = process.env.REDIS_URL;
let redis: Redis | null = null;
if (REDIS_URL) redis = new Redis(REDIS_URL);

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX = 3;

export interface RateLimitOptions {
  max?: number;
  windowMs?: number;
}

async function checkLimitRedis(key: string, max: number, windowMs: number) {
  if (!redis) return { ok: true };
  const now = Date.now();
  const window = Math.floor(now / windowMs);
  const redisKey = `rl:${key}:${window}`;
  const val = await redis.incr(redisKey);
  if (val === 1) await redis.pexpire(redisKey, windowMs);
  return { ok: val <= max };
}

// Per-process fallback when REDIS_URL isn't set — fine for a single
// instance; with several instances each one keeps its own counts.
const map = new Map<string, { count: number; reset: number }>();

function checkLimitMemory(key: string, max: number, windowMs: number) {
  const now = Date.now();
  if (map.size > 10_000) {
    for (const [k, v] of map) if (v.reset <= now) map.delete(k);
  }
  const entry = map.get(key);
  if (!entry || entry.reset <= now) {
    map.set(key, { count: 1, reset: now + windowMs });
    return { ok: true };
  }
  if (entry.count >= max) return { ok: false };
  entry.count += 1;
  return { ok: true };
}

/**
 * The visitor's IP for rate-limit keys. The edge proxy's own header comes
 * first: the left end of X-Forwarded-For is whatever the client sent, so on
 * its own it lets one caller pose as unlimited IPs.
 */
export function clientIp(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip") ||
    headers.get("true-client-ip") ||
    headers.get("x-real-ip") ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export async function checkAndIncrement(key: string, options: RateLimitOptions = {}) {
  const max = options.max ?? DEFAULT_MAX;
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
  if (redis) return checkLimitRedis(key, max, windowMs);
  return checkLimitMemory(key, max, windowMs);
}
