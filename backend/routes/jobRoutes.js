const express = require('express');
const { v4: uuidv4, validate, version } = require('uuid');

const router = express.Router();

// Supported job types
const VALID_JOB_TYPES = ['EMAIL', 'IMAGE', 'REPORT'];

/**
 * @route   POST /api/jobs
 * @desc    Enqueue a new task into the Redis pending queue
 */
router.post('/', async (req, res, next) => {
  try {
    const { redis } = req;
    const { type, payload, priority = 'NORMAL', simulateFailure = false, requestId } = req.body;

    if (typeof type !== 'string' || !VALID_JOB_TYPES.includes(type.toUpperCase())) {
      return res.status(400).json({
        error: `Invalid job type. Must be one of: ${VALID_JOB_TYPES.join(', ')}`,
      });
    }

    if (requestId !== undefined && (!validate(requestId) || version(requestId) !== 4)) {
      return res.status(400).json({ error: 'requestId must be a version 4 UUID.' });
    }
    if (!['NORMAL', 'HIGH'].includes(priority)) {
      return res.status(400).json({ error: 'Invalid priority.' });
    }

    const jobId = `job:${requestId?.toLowerCase() || uuidv4()}`;
    const now = new Date().toISOString();

    const jobData = {
      id: jobId,
      type: type.toUpperCase(),
      payload: JSON.stringify(payload || {}),
      status: 'PENDING',
      attempts: '0',
      maxRetries: '3',
      priority,
      simulateFailure: simulateFailure ? 'true' : 'false',
      createdAt: now,
      updatedAt: now,
      errorLog: JSON.stringify([]),
    };

    // One round trip. A retry after a lost response must not push the ID twice.
    const created = await redis.eval(`
      if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
      local expand = unpack or table.unpack
      redis.call('HSET', KEYS[1], expand(ARGV, 2))
      redis.call('SADD', KEYS[2], KEYS[1])
      if ARGV[1] == 'HIGH' then
        redis.call('RPUSH', KEYS[3], KEYS[1])
      else
        redis.call('LPUSH', KEYS[3], KEYS[1])
      end
      return 1
    `, 3, jobId, 'jobs:all', 'queue:pending', priority, ...Object.entries(jobData).flat());
    if (!created) {
      const existing = await redis.hgetall(jobId);
      if (existing.type !== jobData.type || existing.payload !== jobData.payload || existing.priority !== priority) {
        return res.status(409).json({ error: 'This request ID was already used for another task.' });
      }
      return res.json({ message: 'Task already submitted', job: { ...existing, payload: payload || {} } });
    }

    res.status(201).json({
      message: 'Job enqueued successfully',
      job: { ...jobData, payload: payload || {} },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * @route   GET /api/jobs
 * @desc    List all jobs stored in Redis with formatted metadata
 */
router.get('/', async (req, res, next) => {
  try {
    const { redis } = req;
    const jobIds = await redis.smembers('jobs:all');
    if (!jobIds || jobIds.length === 0) {
      return res.json({ jobs: [] });
    }

    const pipeline = redis.pipeline();
    jobIds.forEach((id) => pipeline.hgetall(id));
    const results = await pipeline.exec();

    const jobs = results
      .map(([err, job]) => {
        if (err) throw err;
        if (!job || !job.id) return null;
        return {
          ...job,
          payload: job.payload ? JSON.parse(job.payload) : {},
          attempts: parseInt(job.attempts || '0', 10),
          maxRetries: parseInt(job.maxRetries || '3', 10),
          simulateFailure: job.simulateFailure === 'true',
          errorLog: job.errorLog ? JSON.parse(job.errorLog) : [],
        };
      })
      .filter(Boolean)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json({ jobs });
  } catch (err) {
    next(err);
  }
});

/**
 * @route   POST /api/jobs/dlq/retry
 * @desc    Re-queue a failed job from the Dead-Letter Queue (DLQ) back to pending
 */
router.post('/dlq/retry', async (req, res, next) => {
  try {
    const { redis } = req;
    const { jobId } = req.body;
    if (!jobId) {
      return res.status(400).json({ error: 'jobId is required' });
    }

    const job = await redis.hgetall(jobId);
    if (!job || !job.id) {
      return res.status(404).json({ error: 'Job not found' });
    }

    // Claim the failed job and return it to pending without a gap between queues.
    const moved = await redis.eval(`
      if redis.call('HGET', KEYS[3], 'status') ~= 'FAILED' then return 0 end
      if redis.call('LREM', KEYS[1], 0, KEYS[3]) == 0 then return 0 end
      redis.call('HSET', KEYS[3], 'status', 'PENDING', 'attempts', '0',
        'simulateFailure', 'false', 'updatedAt', ARGV[1])
      return redis.call('RPUSH', KEYS[2], KEYS[3])
    `, 3, 'queue:dlq', 'queue:pending', jobId, new Date().toISOString());
    if (!moved) {
      return res.status(409).json({ error: 'This task is no longer in the dead letter queue.' });
    }

    res.json({ message: `Job ${jobId} re-queued successfully from DLQ.` });
  } catch (err) {
    next(err);
  }
});

/**
 * @route   POST /api/jobs/clear
 * @desc    Purge completed jobs or reset queues
 */
router.post('/clear', async (req, res, next) => {
  try {
    const { redis } = req;
    const jobIds = await redis.smembers('jobs:all');
    for (const id of jobIds) {
      const status = await redis.hget(id, 'status');
      if (status === 'COMPLETED') {
        await redis.del(id);
        await redis.srem('jobs:all', id);
      }
    }
    res.json({ message: 'Completed jobs purged successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
