# Queue Engine

Queue Engine is a React 18 dashboard and Node.js task queue. The Express API stores task metadata in Redis and runs an embedded consumer. A separate worker can consume jobs from the same Redis instance.

Email delivery, image resizing and report generation are **simulations**. They return example results without sending email, fetching images or creating files. The API has no authentication. Use trusted local environments.

## Run with Docker Compose

From the project root, run `docker compose up --build`. Open [the dashboard](http://localhost:3001) or check [API health](http://localhost:5001/health). Compose starts Redis 7, the API, the standalone worker and the frontend. Redis data persists in a named volume.

## Run locally without Docker

Use Node.js 20 or 22 and npm. In one terminal, start the API with its embedded worker.

```sh
cd backend
npm ci
npm run dev
```

With no Redis configuration, the API uses an in-memory store that resets when it restarts. To force this mode, set `USE_MOCK_REDIS=true` in `backend/.env`. The standalone worker cannot share that store.

In another terminal, start the dashboard.

```sh
cd frontend
npm ci
npm run dev
```

Open [localhost:3001](http://localhost:3001). Vite proxies requests under `/api` to port 5001. Set `QUEUE_API` to override the development proxy target, or `VITE_API_URL` to point the browser at a separate API origin.

To use a shared Redis server, set `USE_MOCK_REDIS=false` and `REDIS_URL` in the API and worker environments. To run an additional consumer, run `npm ci` and `npm run dev` in the `worker` directory.

## Try the dashboard

1. Choose **New task** or a template in **Quick dispatch**. High priority jobs go ahead of waiting jobs.
2. Open a task to inspect its payload, result and error history. Live updates run every 2.5 seconds while the tab is visible.
3. Enable **Simulate failure** on a new task. After the first two failures, the retry scheduler waits at least 2 and 4 seconds respectively. A third failure moves the task to **Dead letter**.
4. Open the failed task and choose **Retry task**. This resets the attempt counter and disables simulated failure. Previous errors remain visible.
5. Use **Tasks** to search, filter or clear completed tasks. Clearing removes all completed tasks, including those outside the filter.

**In progress** includes pending, processing and scheduled retries. The activity chart uses creation, completion and last dead-letter timestamps on retained tasks. Clearing completed tasks removes their history from the chart.

### When Redis is unavailable

The dashboard offers **Use temporary queue**. This keeps your draft open. Click **Dispatch task** to send it to a separate in-memory worker on the API server. The banner stays visible until you choose **Switch to Redis**. The selection stays in the current browser tab across reloads.

Temporary jobs are shared by users of that API process, disappear on restart and never transfer to Redis. Use sample data only. In a deployment with multiple API instances each has its own temporary queue.

The API keeps reconnecting to Redis. Check `GET /health` for `queue` and, when degraded, `reason`. Check the Redis endpoint, credentials, port and TLS settings on the API host. A missing confirmation can mean the server processed the request but the response was lost. Resubmitting the same open draft reuses its request ID.

## Queue behavior

Redis `RPOPLPUSH` moves jobs from pending to processing. A sorted set stores retry deadlines. Both schedulers check deadlines and transfer due jobs in an atomic Redis script. A separate script prevents concurrent requests from retrying the same dead-letter entry twice. Jobs left in processing by a worker crash currently require manual recovery.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/jobs` | Submit an EMAIL, IMAGE or REPORT task with optional payload, priority, simulateFailure and requestId (UUIDv4) |
| GET | `/api/jobs` | List retained tasks, newest first |
| POST | `/api/jobs/dlq/retry` | Retry a failed task by jobId |
| POST | `/api/jobs/clear` | Delete completed tasks |
| GET | `/api/metrics` | Get queue depths and status counts |

The same operations under `/api/temporary` address the temporary queue. Requests to the primary queue return HTTP 503 with `QUEUE_UNAVAILABLE` during a Redis outage. A repeated request ID reuses the job while it is retained in that queue.

## Tests

Install dependencies in `backend` and `frontend` first. Run these commands from the project root.

```sh
node backend/test/retryScheduler.test.js
node backend/test/dispatch.test.js
cd frontend
npx playwright install chromium
npm test
npm run build
```

The browser suite starts a separate in-memory API and Vite server on ports 15001 and 15173. It covers dispatch, retries, task inspection, filtering, clearing, mobile layout and recovery from connection errors.
