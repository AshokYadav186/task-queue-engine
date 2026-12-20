import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export default function Dialog({ title, children, busy, error, action, danger, onSubmit, onClose, onStop }) {
  const ref = useRef(null);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!busy) {
      setWaiting(false);
      return;
    }
    const timer = setTimeout(() => setWaiting(true), 4000);
    return () => clearTimeout(timer);
  }, [busy]);
  useEffect(() => {
    const element = ref.current;
    element.showModal();
    return () => element.close();
  }, []);

  return <dialog ref={ref} aria-labelledby="dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (!busy && event.target === ref.current) onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); if (!busy) onSubmit?.(new FormData(event.currentTarget)); }}>
      <div className="row">
        <h2 id="dialog-title">{title}</h2>
        <button className="icon-button" disabled={busy} type="button" onClick={onClose} aria-label="Close"><X /></button>
      </div>
      <fieldset className="dialog-body" disabled={busy}>
        {children}
        {error && <p role="alert" className="alert">{error}</p>}
        {waiting && <p role="status">Waiting for the server. Stopping the wait won’t cancel a request it already received.</p>}
      </fieldset>
      <footer>
        {waiting ? <button className="button" type="button" onClick={onStop}>Stop waiting</button>
          : <button className="button" type="button" onClick={onClose} disabled={busy}>{action ? 'Cancel' : 'Close'}</button>}
        {action && <button className={'button ' + (danger ? 'danger' : 'primary')} disabled={busy}>{busy ? 'Working…' : action}</button>}
      </footer>
    </form>
  </dialog>;
}
