import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import { attempts, statuses, types } from '../queue';
import Dialog from './Dialog';

function formatResult(result) {
  try {
    return JSON.stringify(JSON.parse(result), null, 2);
  } catch {
    return result;
  }
}

export default function TaskDetailsModal({ job, onRetry, ...props }) {
  const [copy, setCopy] = useState('Copy JSON');
  if (!job) return <Dialog title="Task details" {...props}>This task has been removed.</Dialog>;
  const json = JSON.stringify(job, null, 2);
  async function copyJob() {
    try {
      await navigator.clipboard.writeText(json);
      setCopy('Copied');
    } catch {
      setCopy('Select the JSON below to copy');
    }
  }
  return <Dialog {...props} title={types[job.type].name} action={job.status === 'FAILED' && 'Retry task'} onSubmit={onRetry}>
    <code>{job.id}</code>
    <dl>
      <dt>Status</dt><dd className={'badge ' + job.status}>{statuses[job.status]}</dd>
      <dt>Priority</dt><dd>{job.priority === 'HIGH' ? 'High' : 'Normal'}</dd>
      <dt>Attempts</dt><dd>{attempts(job)} of {job.maxRetries}</dd>
      <dt>Created</dt><dd>{new Date(job.createdAt).toLocaleString()}</dd>
      {job.status === 'RETRY_SCHEDULED' && <><dt>Next retry</dt><dd>{new Date(job.nextRetryAt).toLocaleString()}</dd></>}
      {job.completedAt && <>
        <dt>Completed</dt><dd>{new Date(job.completedAt).toLocaleString()}</dd>
        <dt>Total time</dt><dd>{((Date.parse(job.completedAt) - Date.parse(job.createdAt)) / 1000).toFixed(2)} s</dd>
      </>}
    </dl>
    <h3>Payload</h3>
    <pre>{JSON.stringify(job.payload, null, 2)}</pre>
    {job.result && <><h3>Result</h3><pre>{formatResult(job.result)}</pre></>}
    {job.errorLog.length > 0 && <>
      <h3>Error history</h3>
      {job.errorLog.map(({ timestamp, attempt, error }, i) => <p className="error-log" key={i}>
        <b>Attempt {attempt} · {new Date(timestamp).toLocaleTimeString()}</b><br />{error}
      </p>)}
    </>}
    <div className="row"><h3>Task data</h3><button className="link" type="button" onClick={copyJob}><Copy />{copy}</button></div>
    <details><summary>View JSON</summary><pre>{json}</pre></details>
  </Dialog>;
}
