import React from 'react';
import { CircleHelp, LayoutGrid, ListTodo, RefreshCw, Inbox } from 'lucide-react';

const pages = [
  ['overview', 'Overview', LayoutGrid],
  ['tasks', 'Tasks', ListTodo],
  ['dead-letter', 'Dead letter', Inbox],
];

export default function DashboardHeader({ page, failed, live, toggleLive, refresh, openGuide }) {
  return <header className="app-header">
    <div className="wrap header-row">
      <a className="brand" href="#overview"><img src="/queue.svg" alt="" />Queue Engine</a>
      <nav aria-label="Main">
        {pages.map(([id, label, Icon]) => <a key={id} href={'#' + id} aria-current={page === id ? 'page' : undefined}>
          <Icon />{label}{id === 'dead-letter' && failed > 0 && <span className="count red">{failed}</span>}
        </a>)}
      </nav>
      <div className="header-controls">
        <button className="live" role="switch" aria-checked={live} onClick={toggleLive} title="Refresh automatically every 2.5 seconds">
          <span className="switch" />Live<span className="wide"> updates</span>
        </button>
        <button className="icon-button" onClick={refresh} title="Refresh now" aria-label="Refresh now"><RefreshCw /></button>
        <button className="icon-button" onClick={openGuide} title="Queue guide" aria-label="Queue guide"><CircleHelp /></button>
      </div>
    </div>
  </header>;
}
