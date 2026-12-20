const test = require('node:test');
const assert = require('node:assert/strict');
const Redis = require('ioredis-mock');
const EmbeddedScheduler = require('../worker/queue/retryScheduler');
const StandaloneScheduler = require('../../worker/queue/retryScheduler');

test('two schedulers move a due task to pending only once', async () => {
  const redis = new Redis();
  const due = 'job:due';
  const future = 'job:future';
  await redis.zadd('queue:retry', Date.now() - 1000, due);
  await redis.zadd('queue:retry', Date.now() + 60000, future);
  await redis.hmset(due, { status: 'RETRY_SCHEDULED', nextRetryAt: new Date().toISOString() });

  await Promise.all([new EmbeddedScheduler(redis), new StandaloneScheduler(redis)]
    .map(scheduler => scheduler.pollAndRequeueDueJobs()));

  assert.deepEqual(await redis.lrange('queue:pending', 0, -1), [due]);
  assert.deepEqual(await redis.zrange('queue:retry', 0, -1), [future]);
  assert.equal(await redis.hget(due, 'status'), 'PENDING');
  assert.equal(await redis.hget(due, 'nextRetryAt'), null);
  redis.disconnect();
});
