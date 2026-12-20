import React, { useState } from 'react';
import { types } from '../queue';
import Dialog from './Dialog';

export default function DispatchTaskModal({ initialType, onSubmit, ...props }) {
  const [type, setType] = useState(initialType);

  function submit(form) {
    const { priority, simulateFailure, ...payload } = Object.fromEntries(form);
    if (type === 'IMAGE') {
      payload.width = Number(payload.width);
      payload.height = Number(payload.height);
    }
    onSubmit({ type, priority, simulateFailure: !!simulateFailure, payload });
  }

  return <Dialog {...props} title="New task" action="Dispatch task" onSubmit={submit}>
    <p>These jobs run in a simulator. No email is sent and no files are created.</p>
    <div className="type-tabs">
      {Object.entries(types).map(([id, { icon: Icon, label }]) =>
        <button key={id} type="button" className="button" aria-pressed={type === id} onClick={() => setType(id)}>
          <Icon />{label}
        </button>)}
    </div>
    {type === 'EMAIL' && <>
      <label>Recipient<input name="to" type="email" defaultValue="alex@example.com" required /></label>
      <label>Subject<input name="subject" defaultValue="Welcome to Queue Engine" pattern=".*\S.*" title="Enter a subject" required /></label>
    </>}
    {type === 'IMAGE' && <>
      <label>Image URL<input name="imageUrl" type="url" defaultValue="https://example.com/photo.jpg" required /></label>
      <div className="pair">
        <label>Width (px)<input name="width" type="number" defaultValue="1024" min="1" required /></label>
        <label>Height (px)<input name="height" type="number" defaultValue="768" min="1" required /></label>
      </div>
    </>}
    {type === 'REPORT' && <div className="pair">
      <label>Report<select name="reportType">
        <option value="QUARTERLY_REVENUE">Quarterly revenue</option>
        <option value="TAX_AUDIT_EXPORTS">Tax audit</option>
        <option value="USER_ANALYTICS_CSV">User analytics</option>
      </select></label>
      <label>Format<select name="format"><option>PDF</option><option>CSV</option></select></label>
    </div>}
    <label>Priority<select name="priority">
      <option value="NORMAL">Normal</option><option value="HIGH">High</option>
    </select></label>
    <label className="checkbox"><input type="checkbox" name="simulateFailure" />Simulate failure</label>
  </Dialog>;
}
