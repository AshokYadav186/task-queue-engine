import React, { useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Inbox, Search, ListFilter, Trash2, ArrowUp, Copy } from 'lucide-react';
import { statuses, types, taskSummary, isActive, attempts, time } from '../queue';

function TaskRow({ job, onInspect }) {
  const { icon: Icon, name } = types[job.type];
  const high = job.priority === 'HIGH';
  const created = new Date(job.createdAt);
  const [copied, setCopied] = useState(false);
  const inspect = () => onInspect(job);
  async function copyId(event) {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(job.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      inspect();
    }
  }

  return <tr onClick={inspect}>
    <td>
      <button className="task-name" onClick={event => { event.stopPropagation(); inspect(); }}>
        <span className={'type-icon ' + job.type}><Icon /></span>
        <span>{name}<small>{taskSummary(job)}</small></span>
      </button>
    </td>
    <td className="id-cell">
      <button title={job.id} onClick={copyId} aria-label={'Copy ID ' + job.id}>
        {copied ? 'Copied' : job.id.slice(4, 12)}<Copy />
      </button>
    </td>
    <td><span className={'badge ' + job.status}>{statuses[job.status]}</span>
      {job.status === 'RETRY_SCHEDULED' && <small>Next at {time(job.nextRetryAt)}</small>}
    </td>
    <td className="priority-cell">{high ? <span className="high"><ArrowUp />High</span> : 'Normal'}</td>
    <td className="attempts-cell">{attempts(job)} / {job.maxRetries}</td>
    <td className="date-cell" title={created.toLocaleString()}>
      {created.toDateString() === new Date().toDateString() ? time(created) :
        created.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
    </td>
    <td className="chevron"><ChevronRight /></td>
  </tr>;
}

export default function TaskTable({ jobs, page, ready, offline, onInspect, onNew, onClear }) {
  const deadLetter = page === 'dead-letter';
  const overview = page === 'overview';
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(({ '#tasks/active': 'ACTIVE', '#tasks/completed': 'COMPLETED' })[location.hash] || 'ALL');
  const [index, setIndex] = useState(0);
  const query = search.trim().toLowerCase();
  const counts = {};
  for (const job of jobs) counts[job.status] = (counts[job.status] || 0) + 1;
  const filtered = jobs.filter(job => {
    if (deadLetter && job.status !== 'FAILED') return false;
    if (status === 'ACTIVE' ? !isActive(job) : status !== 'ALL' && status !== job.status) return false;
    return !query || [job.id, job.type, types[job.type].name, job.lastError, JSON.stringify(job.payload)]
      .some(value => value?.toLowerCase().includes(query));
  });
  const size = overview ? 6 : 15;
  const current = Math.min(index, Math.max(0, Math.ceil(filtered.length / size) - 1));
  const start = current * size;
  const filtering = !!query || status !== 'ALL';
  const emptyTitle = !ready ? (offline ? 'Unable to load tasks' : 'Loading tasks…') :
    filtering ? 'No matching tasks' : deadLetter ? 'No failed tasks' : 'No tasks yet';

  return <section className="panel tasks">
    <div className="table-heading">
      <h2>{overview ? 'Recent tasks' : deadLetter ? 'Failed tasks' : 'Task history'}
        {ready && <span className="count">{filtered.length}</span>}
      </h2>
      <div className="table-tools">
        <label className="search"><Search />
          <input type="search" placeholder="Search tasks…" aria-label="Search tasks"
            value={search} onChange={e => { setIndex(0); setSearch(e.target.value); }} />
        </label>
        {!deadLetter && <label className="select status-select">
          <ListFilter /><select aria-label="Filter by status" value={status} onChange={e => { setStatus(e.target.value); setIndex(0); }}>
            <option value="ALL">All statuses</option><option value="ACTIVE">In progress</option>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label} ({counts[value] || 0})</option>)}
          </select>
        </label>}
        {!overview && !deadLetter && jobs.some(j => j.status === 'COMPLETED') &&
          <button className="button clear" onClick={onClear}><Trash2 />Clear completed</button>}
      </div>
    </div>
    <table>
      <thead><tr><th>Task</th><th className="id-cell">Task ID</th><th>Status</th>
        <th className="priority-cell">Priority</th><th className="attempts-cell">Attempts</th>
        <th className="date-cell">Created</th><th className="chevron" aria-label="Details" /></tr></thead>
      <tbody>{filtered.slice(start, start + size).map(job =>
        <TaskRow key={job.id} job={job} onInspect={onInspect} />)}</tbody>
    </table>
    {!filtered.length && <div className="empty">
      <Inbox /><h3>{emptyTitle}</h3>
      {ready && (filtering ? <button className="link" onClick={() => { setSearch(''); setStatus('ALL'); setIndex(0); }}>Reset filters</button>
        : deadLetter ? <p>Tasks that run out of retries will appear here.</p>
        : <p><button className="link" onClick={onNew}>Dispatch a task</button> to see it here.</p>)}
    </div>}
    {!!filtered.length && <div className="table-footer">
      <span>{start + 1}–{Math.min(start + size, filtered.length)} of {filtered.length}</span>
      {overview && <a className="link" href="#tasks">View all tasks<ArrowRight /></a>}
      {filtered.length > size && <div>
        <button className="icon-button" aria-label="Previous page" disabled={!current} onClick={() => setIndex(current - 1)}><ChevronLeft /></button>
        <button className="icon-button" aria-label="Next page" disabled={start + size >= filtered.length} onClick={() => setIndex(current + 1)}><ChevronRight /></button>
      </div>}
    </div>}
  </section>;
}
