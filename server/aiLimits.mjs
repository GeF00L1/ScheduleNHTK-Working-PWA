import { createHash } from 'node:crypto';

const buckets = new Map();
export function limit(name, fallback, ceiling) {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? Math.min(n, ceiling) : fallback;
}

// Anonymous installations share a second, wider IP limit (campus NAT).
// Redis provides cross-instance counters when configured. Never silently
// fall back to weaker counters on a Redis outage.
export async function allowed(req, now = Date.now(), scope = 'ai') {
  const env = process.env;
  const ip = (env.VERCEL && req.headers['x-real-ip']) || req.socket?.remoteAddress || 'unknown';
  const client = String(req.headers['x-ai-client'] || ip).slice(0, 64);
  const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 32);
  // The timetable is public and many students share the campus IP.
  const quotas = scope === 'schedule' ? [
    ['ip' + hash(ip), 60, limit('SCHEDULE_IP_RPM', 600, 6000)],
  ] : [
    [hash(client), 60, limit('AI_RPM', 3, 60)],
    [hash(client), 86400, limit('AI_DAILY', 12, 1000)],
    ['ip' + hash(ip), 60, limit('AI_IP_RPM', 25, 1000)],
    ['all', 86400, limit('AI_GLOBAL_DAILY', 1200, 10000)],
  ];
  const rules = quotas.map(([key, ttl, max]) => ({
    key: scope + ':' + key + ':' + ttl + ':' + Math.floor(now / 1000 / ttl),
    ttl,
    max,
  }));
  const url = env.UPSTASH_REDIS_REST_URL,
    token = env.UPSTASH_REDIS_REST_TOKEN;
  if (url || token) {
    if (!url?.startsWith('https://') || !token) throw Error();
    const script = `for i,k in ipairs(KEYS) do
      if tonumber(redis.call('GET',k) or 0)>=tonumber(ARGV[2*i]) then return 0 end
    end
    for i,k in ipairs(KEYS) do
      if redis.call('INCR',k)==1 then redis.call('EXPIRE',k,ARGV[2*i-1]) end
    end
    return 1`;
    const r = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify([
        'EVAL',
        script,
        rules.length,
        ...rules.map((x) => x.key),
        ...rules.flatMap((x) => [x.ttl, x.max]),
      ]),
    });
    const result = await r.json();
    if (!r.ok || ![0, 1].includes(result.result)) throw Error();
    return result.result === 1;
  }
  for (const [k, v] of buckets) if (v.until <= now) buckets.delete(k);
  if (buckets.size > 12000 || rules.some((x) => (buckets.get(x.key)?.n || 0) >= x.max)) return false;
  for (const { key, ttl } of rules)
    buckets.set(key, { n: (buckets.get(key)?.n || 0) + 1, until: now + ttl * 1000 });
  return true;
}
