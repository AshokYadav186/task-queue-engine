const express = require('express');
const cors = require('cors');
require('dotenv').config();

const RedisMock = require('ioredis-mock');
const { redis, queueHealth } = require('./config/redis');
const TaskQueueConsumer = require('./worker/queue/taskQueue');

const jobRoutes = require('./routes/jobRoutes');
const metricRoutes = require('./routes/metricRoutes');

const app = express();

app.use(cors());
app.use(express.json());

// Root API status endpoint
app.get('/', (req, res) => {
  res.json({
    service: 'Distributed Task Queue & Worker Engine API',
    status: 'ONLINE',
    version: '1.4.0',
    endpoints: {
      health: '/health',
      jobs: '/api/jobs',
      metrics: '/api/metrics',
      dlqRetry: 'POST /api/jobs/dlq/retry',
      clearCompleted: 'POST /api/jobs/clear',
    },
    documentation: 'https://github.com/AshokYadav186/task-queue-engine',
    timestamp: new Date().toISOString(),
  });
});

app.get('/health', (req, res) => {
  // Keep the process reachable for temporary jobs during a Redis outage.
  const health = queueHealth();
  res.json({
    service: 'Task Queue API Server',
    status: health.queue === 'unavailable' ? 'DEGRADED' : 'UP',
    ...health,
    timestamp: new Date().toISOString(),
  });
});

function queueUnavailable(res) {
  res.set('Retry-After', '5').status(503).json({
    code: 'QUEUE_UNAVAILABLE',
    error: 'Redis is unavailable. You can try again when the connection returns.',
  });
}

// Keep one separate store and consumer per API process. Never redirect an
// ordinary Redis request to memory, including when the connection drops.
let temporary;
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api/temporary', (req, res, next) => {
  if (!temporary) {
    temporary = new RedisMock({ host: 'temporary' });
    new TaskQueueConsumer(temporary).start();
  }
  req.redis = temporary;
  next();
}, jobRouter());

app.use('/api', (req, res, next) => {
  if (queueHealth().queue === 'unavailable') return queueUnavailable(res);
  req.redis = redis;
  next();
}, jobRouter());

function jobRouter() {
  const router = express.Router();
  router.use('/jobs', jobRoutes);
  router.use('/metrics', metricRoutes);
  return router;
}

app.use((err, req, res, next) => {
  if (!req.redis || res.headersSent) return next(err);
  console.error('Queue request failed:', req.method, req.path, err.code || err.name);
  if (req.redis === redis && (queueHealth().queue === 'unavailable'
    || /timeout|timed out|connection|offlinequeue|NOAUTH|WRONGPASS|READONLY|LOADING|max requests|quota|limit exceeded/i.test(err.message))) {
    return queueUnavailable(res);
  }
  res.status(500).json({ error: 'Could not complete the queue operation.' });
});

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`⚡ Task Queue API Server running on port ${PORT}`);
  
  if (redis) new TaskQueueConsumer(redis).start();
});
