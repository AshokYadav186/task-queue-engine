/**
 * Exponential Backoff Retry Scheduler
 * Handles delayed re-queueing of failed tasks using Redis Sorted Sets
 */
class RetryScheduler {
  constructor(redisClient) {
    this.redis = redisClient;
  }

  /**
   * Schedule a job for retry after exponential backoff delay:
   * delay = (2 ^ attempts) * 1000ms
   */
  async scheduleRetry(jobId, currentAttempts) {
    const baseDelay = 1000; // 1 second
    const delayMs = Math.pow(2, currentAttempts) * baseDelay;
    const processAt = Date.now() + delayMs;

    console.log(`  ⏳ [Retry Scheduler] Scheduling ${jobId} for retry #${currentAttempts + 1} in ${delayMs / 1000}s`);

    // Add to Redis Sorted Set: Score = Timestamp when ready
    await this.redis.zadd('queue:retry', processAt, jobId);

    // Update status in metadata hash
    await this.redis.hmset(jobId, {
      status: 'RETRY_SCHEDULED',
      nextRetryAt: new Date(processAt).toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  /**
   * Poll Redis Sorted Set 'queue:retry' and push due jobs back to 'queue:pending'
   */
  async pollAndRequeueDueJobs() {
    const now = Date.now();

    // Fetch jobs ready for retry (score <= current timestamp)
    const dueJobIds = await this.redis.zrangebyscore('queue:retry', 0, now);

    for (const jobId of dueJobIds) {
      // Both the API and standalone worker poll this set. Check the current
      // deadline and transfer the job in one atomic operation.
      await this.redis.eval(`
        local due = redis.call('ZSCORE', KEYS[1], KEYS[3])
        if not due or tonumber(due) > tonumber(ARGV[1]) then return 0 end
        redis.call('ZREM', KEYS[1], KEYS[3])
        redis.call('HSET', KEYS[3], 'status', 'PENDING', 'updatedAt', ARGV[2])
        redis.call('HDEL', KEYS[3], 'nextRetryAt')
        return redis.call('RPUSH', KEYS[2], KEYS[3])
      `, 3, 'queue:retry', 'queue:pending', jobId, now, new Date(now).toISOString());
    }
  }

  /**
   * Move permanently failed job (exceeded maxRetries) to Dead-Letter Queue (DLQ)
   */
  async moveToDLQ(jobId, finalErrorMessage) {
    console.error(`  ☠️ [DLQ] Job ${jobId} exceeded max retries. Moving to Dead-Letter Queue (queue:dlq)`);

    const now = new Date().toISOString();
    const pipeline = this.redis.pipeline();

    // Push to DLQ list
    pipeline.rpush('queue:dlq', jobId);

    // Update job status in Redis Hash
    pipeline.hmset(jobId, {
      status: 'FAILED',
      dlqAt: now,
      updatedAt: now,
    });

    await pipeline.exec();
  }
}

module.exports = RetryScheduler;
