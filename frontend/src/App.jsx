import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, AlertCircle, CheckCircle2, ChevronRight, Clock3, Database } from 'lucide-react';
import DashboardHeader from './components/DashboardHeader';
import SystemHealth from './components/SystemHealth';
import QueueMetrics from './components/QueueMetrics';
import TaskTable from './components/TaskTable';
import TaskDetailsModal from './components/TaskDetailsModal';
import DispatchTaskModal from './components/DispatchTaskModal';
import Dialog from './components/Dialog';
import { request, time, types } from './queue';

const titles = { overview: 'Queue overview', tasks: 'All tasks', 'dead-letter': 'Dead letter queue' };
function currentPage(route) {
  const key = route.slice(1).split('/')[0];
  return Object.hasOwn(titles, key) ? key : 'overview';
}

export default function App() {
  const [route, setRoute] = useState(location.hash);
  const page = currentPage(route);
  const [jobs, setJobs] = useState([]);
  const [live, setLive] = useState(true);
  const [updated, setUpdated] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [temporary, setTemporary] = useState(() => sessionStorage.getItem('queueMode') === 'temporary');
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const pending = useRef(null);
  const write = useRef(null);

  // Use one snapshot for totals, activity and rows, including when polling is paused.
  const refresh = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort('timeout'), 10000);
    try {
      const data = await request('', null, { temporary, signal: controller.signal });
      if (pending.current !== controller) return;
      if (!Array.isArray(data.jobs)) throw new Error('Missing task list');
      setJobs(data.jobs);
      setUpdated(new Date());
      setLoadError(null);
    } catch (error) {
      if (!controller.signal.aborted || controller.signal.reason === 'timeout') setLoadError(error);
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) pending.current = null;
    }
  }, [temporary]);

  useEffect(() => {
    const navigate = () => {
      setRoute(location.hash);
      setDialog(null);
      setActionError(null);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', navigate);
    refresh();
    return () => {
      pending.current?.abort();
      window.removeEventListener('hashchange', navigate);
    };
  }, [refresh]);

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => {
      if (!document.hidden && !pending.current) refresh();
    }, 2500);
    return () => clearInterval(id);
  }, [live, refresh]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(''), 3200);
    return () => clearTimeout(id);
  }, [notice]);

  function switchQueue(useTemporary) {
    pending.current?.abort();
    sessionStorage.setItem('queueMode', useTemporary ? 'temporary' : 'primary');
    setTemporary(useTemporary);
    setJobs([]);
    setUpdated(null);
    setNotice('');
    setLoadError(null);
    setActionError(null);
  }

  async function perform(path, body, message) {
    if (write.current) return;
    const controller = new AbortController();
    write.current = controller;
    // Give a sleeping API time to start. Redis has its own shorter deadline.
    const timer = setTimeout(() => controller.abort(), 65000);
    setBusy(true);
    setActionError(null);
    try {
      await request(path, body, { temporary, signal: controller.signal });
      setDialog(null);
      setNotice(message);
      refresh();
    } catch (error) {
      setActionError(error);
    } finally {
      clearTimeout(timer);
      write.current = null;
      setBusy(false);
    }
  }

  const openTask = (type = 'EMAIL') => setDialog({ kind: 'new', type });
  const selected = jobs.find(job => job.id === dialog?.id);
  const modalProps = {
    busy, error: actionError?.message,
    onStop: () => write.current?.abort(),
    onClose: () => { setDialog(null); setActionError(null); },
  };
  const offline = !!loadError;
  const redisUnavailable = !temporary && (loadError?.code === 'QUEUE_UNAVAILABLE' || actionError?.code === 'QUEUE_UNAVAILABLE');
  const overview = page === 'overview';
  const deadLetter = page === 'dead-letter';
  const completed = jobs.filter(job => job.status === 'COMPLETED').length;
  const failed = jobs.filter(job => job.status === 'FAILED').length;

  return <>
    <DashboardHeader page={page} failed={failed} live={live} refresh={refresh}
      toggleLive={() => { if (!live) refresh(); setLive(!live); }}
      openGuide={() => setDialog({ kind: 'guide' })} />
    <main className="wrap">
      <div className="page-heading">
        <div>
          <h1>{titles[page]}</h1>
          <p className="timestamp"><Clock3 />{updated ? 'Updated at ' + time(updated) : offline ? 'Unavailable' : 'Connecting…'}</p>
        </div>
        <button className="button primary" onClick={() => openTask()}><Plus />New task</button>
      </div>
      {temporary && <div className="queue-banner temporary" role="status">
        <Database /><span><b>Temporary queue.</b> Tasks are shared on this server, disappear on restart and never sync to Redis.</span>
        <button disabled={busy} onClick={() => switchQueue(false)}>Switch to Redis</button>
      </div>}
      {offline && <div role="alert" className="queue-banner alert">
        <AlertCircle /><span>{redisUnavailable ? 'Redis is unavailable.' : 'Queue unavailable.'} {updated && 'Showing the last successful update.'}</span>
        <button onClick={refresh}>Try again</button>
        {redisUnavailable && <button disabled={busy} onClick={() => switchQueue(true)}>Use temporary queue</button>}
      </div>}
      {overview && <>
        <SystemHealth jobs={jobs} ready={!!updated} completed={completed} failed={failed} />
        <div className="insights">
          <QueueMetrics jobs={jobs} updated={updated} />
          <section className="panel shortcuts">
            <h2>Quick dispatch</h2>
            {Object.entries(types).map(([type, { name, icon: Icon, description }]) =>
              <button key={type} onClick={() => openTask(type)}>
                <span className={'type-icon ' + type}><Icon /></span>
                <span>{name}<small>{description}</small></span><ChevronRight />
              </button>)}
          </section>
        </div>
      </>}
      {deadLetter && <p>Tasks that failed all attempts appear here. Retrying resets the attempt count and turns off simulated failure.</p>}
      <TaskTable key={route + temporary} jobs={jobs} page={page} ready={!!updated} offline={offline}
        onInspect={job => setDialog({ kind: 'details', id: job.id })}
        onClear={() => setDialog({ kind: 'clear' })} onNew={() => openTask()} />
    </main>
    {dialog?.kind === 'new' && <DispatchTaskModal {...modalProps} initialType={dialog.type}
      temporary={temporary} onUseTemporary={redisUnavailable && (!actionError || actionError.code === 'QUEUE_UNAVAILABLE') ? () => switchQueue(true) : null}
      onSubmit={task => perform('', task, temporary ? 'Task added to the temporary queue' : 'Task added to the queue')} />}
    {dialog?.kind === 'details' && <TaskDetailsModal {...modalProps} job={selected}
      onRetry={() => perform('/dlq/retry', { jobId: selected.id }, 'Task queued for another attempt')} />}
    {dialog?.kind === 'clear' && <Dialog {...modalProps} title="Clear completed tasks?"
      action="Clear completed" danger onSubmit={() => perform('/clear', {}, 'Completed tasks cleared')}>
      <p>This permanently removes all completed tasks ({completed} now), including those outside the current filter, and their activity history.</p>
    </Dialog>}
    {dialog?.kind === 'guide' && <Dialog {...modalProps} title="Queue guide">
      <h3>Dispatch a task</h3><p>Choose a template or use New task. The worker simulates email, image and report jobs. It never sends mail or creates files. High priority tasks go ahead of waiting tasks.</p>
      <h3>Follow a run</h3><p>Open a task to see its payload, result and errors. Live updates refresh the list every 2.5 seconds. The activity chart uses timestamps on tasks still in the queue history.</p>
      <h3>Test retries</h3><p>Enable Simulate failure when creating a task. After delays of 2 and 4 seconds, a third failure sends it to Dead letter. Open it there to retry without the simulated error.</p>
    </Dialog>}
    {notice && <div className="notice" role="status"><CheckCircle2 />{notice}</div>}
  </>;
}
