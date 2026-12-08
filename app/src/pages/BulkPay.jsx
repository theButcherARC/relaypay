import React, { useState } from 'react';
import { ArrowRight, CalendarDays } from 'lucide-react';
import BatchEditor from '../components/BatchEditor.jsx';
import StepIndicator from '../components/StepIndicator.jsx';
import { useDraft, validateBatch, fmt } from '../lib.jsx';
import { TOKEN_SYMBOL } from '../config.js';

export function BatchActions({ startFlow, scheduleLabel = 'Schedule this batch' }) {
  const { rows } = useDraft();
  const { valid, total } = validateBatch(rows);
  const [dueStr, setDueStr] = useState('');
  const dueTime = dueStr ? Math.floor(new Date(dueStr).getTime() / 1000) : 0;
  const dueValid = dueTime > Math.floor(Date.now() / 1000);

  return (
    <div className="batch-actions">
      {/* .sticky-actions is display:contents on desktop, so the total and
          Pay now lay out in this row exactly as before; on mobile it
          becomes the one fixed action bar and everything else in this
          block stays in the form, in flow. */}
      <div className="sticky-actions">
        <span className="actions-total">Total <strong>{fmt(total)} {TOKEN_SYMBOL}</strong></span>
        <button className="btn btn-primary" disabled={!valid} onClick={() => startFlow({ mode: 'pay' })}>
          Pay now <ArrowRight size={16} />
        </button>
      </div>
      <div className="schedule-inline">
        <label className="field-label inline">Due date and time
          <input type="datetime-local" value={dueStr} onChange={(e) => setDueStr(e.target.value)} />
        </label>
        <button className="btn btn-outline" disabled={!valid || !dueValid} onClick={() => startFlow({ mode: 'schedule', dueTime })}>
          <CalendarDays size={16} /> {scheduleLabel}
        </button>
      </div>
      {!valid && <p className="fine-print">Fix the batch first: every recipient needs a valid address and an amount above 0.</p>}
    </div>
  );
}

export default function BulkPay({ startFlow }) {
  const { rows, setRows, setSource } = useDraft();
  return (
    <div className="panel">
      <StepIndicator steps={[
        { label: 'Editor', state: 'current' },
        { label: 'Review', state: 'todo' },
        { label: 'Sign', state: 'todo' },
      ]} />
      <div className="panel-head">
        <div>
          <h3>Recipient batch</h3>
          <p>One reviewed batch, one signature. Or put the whole batch on a schedule and the agent pays it at the due time.</p>
        </div>
      </div>
      <BatchEditor rows={rows} setRows={(r) => { setRows(r); setSource('manual'); }} />
      <BatchActions startFlow={startFlow} />
    </div>
  );
}
