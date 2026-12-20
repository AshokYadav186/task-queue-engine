import React from 'react';
import { Check, X, Loader, Layers } from 'lucide-react';
import { isActive } from '../queue';

function Tile({ id, Icon }) {
  return <svg aria-hidden="true" viewBox="0 0 104 92" className="tile">
    <defs>
      <linearGradient id={id + '-edge'}>
        <stop stopColor="currentColor" stopOpacity=".48" />
        <stop offset=".48" stopColor="currentColor" stopOpacity=".94" />
        <stop offset=".56" stopColor="currentColor" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".7" />
      </linearGradient>
      <linearGradient id={id + '-face'} x2=".25" y2="1">
        <stop stopColor="white" stopOpacity=".88"/>
        <stop offset="1" stopColor="white" stopOpacity=".46"/>
      </linearGradient>
      <path id={id + '-top'} d="M15 29 45 13Q52 9.3 59 13L89 29Q96 33 89 37L59 53Q52 56.7 45 53L15 37Q8 33 15 29Z"/>
      <g id={id + '-layer'} stroke="currentColor" strokeWidth=".8">
        <path fill={'url(#' + id + '-edge)'} d="M11.5 33V41Q11.5 43 15 45L45 61Q52 64.7 59 61L89 45Q92.5 43 92.5 41V33Z"/>
        <use href={'#' + id + '-top'} fill="currentColor"/>
        <use href={'#' + id + '-top'} fill={'url(#' + id + '-face)'} />
      </g>
    </defs>
    <use href={'#' + id + '-layer'} y="22" opacity=".28" />
    <use href={'#' + id + '-layer'} y="11" opacity=".62" />
    <use href={'#' + id + '-layer'} />
    <g transform="translate(52 33) scale(1 .66) rotate(-29)">
      <Icon x="-17" y="-17" width="34" height="34" strokeWidth={id === 'total' ? 2.3 : 3} />
    </g>
  </svg>;
}

export default function SystemHealth({ jobs, ready, completed, failed }) {
  const cards = [
    ['total', 'Total tasks', jobs.length, Layers, '#tasks'],
    ['active', 'In progress', jobs.filter(isActive).length, Loader, '#tasks/active'],
    ['complete', 'Completed', completed, Check, '#tasks/completed'],
    ['failed', 'Failed', failed, X, '#dead-letter'],
  ];
  return <section className="metrics" aria-label="Task counts">
    {cards.map(([id, label, value, Icon, href]) =>
      <a key={id} href={href} className={'panel metric ' + id}>
        <div>{label}<strong>{ready ? value.toLocaleString() : '—'}</strong></div>
        <Tile Icon={Icon} id={id} />
      </a>)}
  </section>;
}
