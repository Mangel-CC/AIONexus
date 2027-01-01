// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import Redis from 'ioredis';
import consola from 'consola';
const logger = consola.withTag('Redis');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

// AIONexus: REDIS_URL=memory usa un Redis en memoria (edición básica, sin servidor Redis).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const RedisImpl: any = REDIS_URL === 'memory' ? require('ioredis-mock') : Redis;
const redis: Redis | null = new RedisImpl(REDIS_URL === 'memory' ? {} : REDIS_URL, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: true,
  enableAutoPipelining: true
});

// AIONexus: en memoria, ioredis-mock no trae los comandos de hash con caducidad de Redis 8.
// Aproximación: HSETEX = HSET (o HSETNX con FNX) + EXPIRE de la clave; HTTL = TTL de la clave.
if (redis && REDIS_URL === 'memory') {
  (redis as any).defineCommand('hsetex', { numberOfKeys: 1, lua: `
    local i, fnx, sec = 1, false, nil
    while ARGV[i] ~= 'FIELDS' do
      if ARGV[i] == 'FNX' then fnx = true elseif ARGV[i] == 'EX' then sec = tonumber(ARGV[i+1]); i = i + 1 end
      i = i + 1
    end
    local n = tonumber(ARGV[i+1]); i = i + 2
    for k = 0, n - 1 do
      local f, v = ARGV[i + 2*k], ARGV[i + 2*k + 1]
      if fnx then redis.call('HSETNX', KEYS[1], f, v) else redis.call('HSET', KEYS[1], f, v) end
    end
    if sec then redis.call('EXPIRE', KEYS[1], sec) end
    return 1` });
  (redis as any).defineCommand('httl', { numberOfKeys: 1, lua: `
    local t = redis.call('TTL', KEYS[1]); local out = {}
    for k = 1, tonumber(ARGV[2]) do out[k] = t end
    return out` });
}

if (redis) {
  redis.on('error', (err: Error) => {
    logger.error('Redis Client Error:', err);
  });
  // Routine lifecycle: startup reports Redis readiness itself, and a genuine
  // failure surfaces through the 'error' handler above.
  redis.on('connect', () => logger.debug('Redis client connected.'));
  redis.on('ready', () => logger.debug('Redis client ready.'));
  redis.on('close', () => logger.debug('Redis client connection closed.'));
  redis.on('reconnecting', () => logger.debug('Redis client reconnecting...'));
}

export default redis;
module.exports = redis;
