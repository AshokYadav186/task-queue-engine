const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const host = '127.0.0.1';

async function listen(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}

async function startApi(t, redisUrl) {
  const reservation = net.createServer();
  const port = await listen(reservation);
  await new Promise(resolve => reservation.close(resolve));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      USE_MOCK_REDIS: redisUrl ? 'false' : 'true',
      REDIS_URL: redisUrl || '',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  });

  // Wait for HTTP startup independently of the Redis connection.
  const base = 'http://' + host + ':' + port;
  const deadline = Date.now() + 15000;
  while (child.exitCode === null && Date.now() < deadline) {
    const response = await fetch(base, { signal: AbortSignal.timeout(500) }).catch(() => null);
    if (response?.ok) return base + '/api';
    await delay(75);
  }
  assert.fail('API did not start. ' + errors);
}

function dispatch(api, task, signal) {
  return fetch(api + '/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(task),
    signal,
  });
}

test('dispatch and queue reads report an unavailable Redis within 7 seconds', async t => {
  // Accept TCP connections but never respond to the Redis handshake.
  const silentRedis = net.createServer(socket => {
    socket.on('error', () => socket.destroy());
    socket.resume();
  });
  const port = await listen(silentRedis);
  t.after(() => silentRedis.close());
  const api = await startApi(t, 'redis://' + host + ':' + port);
  const signal = AbortSignal.timeout(7000);
  const responses = await Promise.all([
    dispatch(api, { type: 'EMAIL' }, signal),
    fetch(api + '/jobs', { signal }),
    fetch(api + '/metrics', { signal }),
  ]);
  for (const response of responses) {
    assert.equal(response.status, 503, response.url);
    assert.equal((await response.json()).code, 'QUEUE_UNAVAILABLE');
  }

  // Only an explicit temporary dispatch should reach the in-memory queue.
  const temporary = api + '/temporary';
  const options = { signal: AbortSignal.timeout(7000) };
  const created = await dispatch(temporary, { type: 'EMAIL' }, options.signal);
  assert.equal(created.status, 201);
  const { job } = await created.json();
  const listing = await fetch(temporary + '/jobs', options);
  assert.equal(listing.status, 200);
  assert.deepEqual((await listing.json()).jobs.map(j => j.id), [job.id]);
  assert.equal((await fetch(api + '/jobs', options)).status, 503);
});

test('concurrent dispatches with the same request ID create one task', async t => {
  const api = await startApi(t);
  const signal = AbortSignal.timeout(7000);
  const task = { type: 'EMAIL', requestId: randomUUID(), payload: { to: 'test@example.com' } };
  const responses = await Promise.all([dispatch(api, task, signal), dispatch(api, task, signal)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]);
  const { jobs } = await (await fetch(api + '/jobs', { signal })).json();
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].payload, task.payload);
  for (const response of responses) {
    assert.equal((await response.json()).job.id, jobs[0].id);
  }
});
