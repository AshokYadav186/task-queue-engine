const Redis = require('ioredis');
const RedisMock = require('ioredis-mock');
require('dotenv').config();

const clean = value => value?.trim().replace(/^["']|["']$/g, '');
const endpoint = clean(process.env.REDIS_URL) || clean(process.env.REDIS_HOST);
const useMock = process.env.USE_MOCK_REDIS === 'true' || !endpoint;

function connectRedis() {
  // Preserve credentials, TLS and port if a complete URL was supplied as REDIS_HOST.
  const address = endpoint.replace(/^https?:\/\//i, '');
  const url = new URL(/^rediss?:\/\//i.test(address) ? address : 'redis://' + address);
  const tls = url.protocol === 'rediss:' || process.env.REDIS_TLS === 'true'
    || url.hostname.endsWith('.upstash.io');
  if (!url.port && !process.env.REDIS_URL) url.port = clean(process.env.REDIS_PORT) || '6379';

  // Keep reconnecting, but never hold or replay HTTP writes during a disconnect.
  return new Redis(url.href, {
    username: clean(process.env.REDIS_USERNAME),
    password: clean(process.env.REDIS_PASSWORD || process.env.REDIS_PASS),
    tls: tls ? { servername: url.hostname } : undefined,
    connectTimeout: 4000,
    commandTimeout: 4000,
    socketTimeout: 5000,
    maxRetriesPerRequest: 0,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    retryStrategy: attempts => Math.min(500 * attempts, 10000),
  });
}

let redis;
let issue;
try {
  redis = useMock ? new RedisMock() : connectRedis();
} catch {
  // A malformed Redis address must not expose credentials or take down the API.
  issue = 'configuration';
  console.error('Invalid Redis configuration. Check REDIS_URL or REDIS_HOST and REDIS_PORT.');
}
redis?.on('error', err => {
  if (err.name === 'MaxRetriesPerRequestError') return;
  if (/wrongpass|noauth|authentication/i.test(err.message)) issue = 'authentication';
  else if (/ETIMEDOUT|timed out|timeout/i.test(err.message)) issue = 'timeout';
  else if (/ENOTFOUND|EAI_AGAIN/.test(err.message)) issue = 'dns';
  else if (/certificate|TLS|SSL/i.test(err.message)) issue = 'tls';
  else issue = 'connection';
  console.error('Redis error:', issue, err.code || err.name);
});
redis?.on('ready', () => { issue = undefined; });

function queueHealth() {
  if (useMock) return { queue: 'memory' };
  if (redis?.status === 'ready') return { queue: 'redis' };
  return { queue: 'unavailable', reason: issue || 'connecting' };
}

module.exports = { redis, queueHealth };
