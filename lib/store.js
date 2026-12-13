// Leaderboard storage. Upstash Redis when its keys are set (the Vercel
// Marketplace integration sets KV_REST_API_*; a direct Upstash database sets
// UPSTASH_REDIS_REST_*). Without them, an in-memory store for local
// development, which resets on restart and isn't shared between serverless
// instances, so production needs Redis.
import "server-only";
import { Redis } from "@upstash/redis";

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

export const persistent = Boolean(redis);

const RUN_TTL = 60 * 60; // a run can be finished and saved within an hour
const BOARD = "leaderboard";

const mem = (globalThis.__raceStore ??= { runs: new Map(), entries: new Map() });

export async function getRun(id) {
  if (typeof id !== "string" || id.length > 64) return null;
  if (redis) return redis.get(`run:${id}`);
  const r = mem.runs.get(id);
  return r && r.exp > Date.now() ? structuredClone(r.value) : null;
}

export async function putRun(id, run) {
  if (redis) await redis.set(`run:${id}`, run, { ex: RUN_TTL });
  else mem.runs.set(id, { value: structuredClone(run), exp: Date.now() + RUN_TTL * 1000 });
}

export async function addEntry(id, entry) {
  if (redis) {
    await redis.set(`entry:${id}`, entry);
    await redis.zadd(BOARD, { score: entry.score, member: id });
  } else mem.entries.set(id, { ...entry, id });
}

export async function top(n = 10) {
  if (redis) {
    const ids = await redis.zrange(BOARD, 0, n - 1, { rev: true });
    if (!ids.length) return [];
    const entries = await redis.mget(...ids.map((i) => `entry:${i}`));
    return entries.map((e, i) => e && { ...e, id: ids[i] }).filter(Boolean);
  }
  return [...mem.entries.values()].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, n);
}

// 1-based rank a score would have.
export async function rankOf(score) {
  if (redis) return (await redis.zcount(BOARD, `(${score}`, "+inf")) + 1;
  return [...mem.entries.values()].filter((e) => e.score > score).length + 1;
}
