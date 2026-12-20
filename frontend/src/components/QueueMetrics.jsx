import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';

const ranges = { 15: 'Last 15 minutes', 60: 'Last hour', 1440: 'Last 24 hours' };
const series = [
  ['createdAt', 'Submitted', '#7354ed'],
  ['completedAt', 'Completed', '#10ae86'],
  ['dlqAt', 'Failed', '#ee6473'],
];

function clock(timestamp, seconds = false) {
  return new Date(timestamp).toTimeString().slice(0, seconds ? 8 : 5);
}

// Rebuild from stored events so changing the interval or reloading keeps the history.
function bucketJobs(jobs, now, minutes) {
  const step = minutes * 60000 / 30;
  const start = Number(now) - step * 30;
  const buckets = Array.from({ length: 31 }, (_, i) => ({
    timestamp: start + step * i, createdAt: 0, completedAt: 0, dlqAt: 0,
  }));
  for (const job of jobs) {
    for (const [key] of series) {
      if (!job[key]) continue;
      const timestamp = Date.parse(job[key]);
      if (timestamp < start || timestamp > now) continue;
      const bucket = buckets[Math.ceil((timestamp - start) / step)];
      if (bucket) bucket[key]++;
    }
  }
  return buckets;
}

export default function QueueMetrics({ jobs, updated }) {
  const [minutes, setMinutes] = useState(60);
  const [hover, setHover] = useState(null);
  const data = useMemo(() => bucketJobs(jobs, updated || Date.now(), minutes), [jobs, updated, minutes]);
  const max = Math.max(...data.flatMap(d => series.map(([key]) => d[key])));
  const ceiling = Math.max(4, Math.ceil(max / 4) * 4);
  const y = n => 100 - n / ceiling * 100;

  return <section className="panel activity">
    <div className="row">
      <h2>Task activity</h2>
      <label className="select">
        <select value={minutes} aria-label="Activity period" onChange={e => setMinutes(Number(e.target.value))}>
          {Object.entries(ranges).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select><ChevronDown />
      </label>
    </div>
    <div className="legend">
      {series.map(([key, label, color]) => <span key={key}><i style={{ background: color }} />{label}</span>)}
    </div>
    <div className="chart" onPointerLeave={() => setHover(null)}
      onPointerMove={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        setHover(Math.min(30, Math.max(0, Math.round((event.clientX - rect.left) * 30 / rect.width))));
      }}>
      {[0, 1, 2, 3, 4].map(i => <div className="gridline" key={i} style={{ bottom: i * 25 + '%' }}>
        <span>{i * ceiling / 4}</span>
      </div>)}
      <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img"
        aria-label={series.map(([key, label]) => label + ' ' + data.reduce((sum, d) => sum + d[key], 0)).join(', ')}>
        {series.map(([key, , color]) => {
          if (key !== 'createdAt' && !data.some(d => d[key])) return null;
          const points = data.map((d, i) => i * 10 + ',' + y(d[key])).join(' ');
          return <g key={key}>
            <defs><linearGradient id={key} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor={color} stopOpacity=".19"/><stop offset="1" stopColor={color} stopOpacity=".01"/>
            </linearGradient></defs>
            <polygon fill={'url(#' + key + ')'} points={'0,100 ' + points + ' 300,100'} />
            <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
          </g>;
        })}
      </svg>
      <div className="time-axis">{data.filter((_, i) => i % 5 === 0).map(d => <span key={d.timestamp}>{clock(d.timestamp)}</span>)}</div>
      {!max && hover === null && <div className="chart-hint">{updated ? 'No activity in this period' : 'Waiting for data'}</div>}
      {hover !== null && <div className="crosshair" style={{ left: hover / 30 * 100 + '%' }}>
        <div className={'tooltip' + (hover > 15 ? ' left' : '')}>
          {clock(data[hover].timestamp, minutes === 15)}
          {series.map(([key, label, color]) => <div key={key}><i style={{ background: color }} />{label}<b>{data[hover][key]}</b></div>)}
        </div>
      </div>}
    </div>
  </section>;
}
