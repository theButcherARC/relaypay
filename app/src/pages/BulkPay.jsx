import React, { useState } from 'react';
import { ArrowRight, CalendarDays, Users, CheckCircle2, PenLine, CalendarClock } from 'lucide-react';
import BatchEditor from '../components/BatchEditor.jsx';
import StepIndicator from '../components/StepIndicator.jsx';
import { useDraft, validateBatch, fmt } from '../lib.jsx';
import { TOKEN_SYMBOL } from '../config.js';

export function BatchActions({ startFlow, scheduleLabel = 'Schedule this batch', headless = false }) {
  const { rows } = useDraft();
  const { valid, total, errors } = validateBatch(rows);
  const [dueStr, setDueStr] = useState('');
  const dueTime = dueStr ? Math.floor(new Date(dueStr).getTime() / 1000) : 0;
  const dueValid = dueTime > Math.floor(Date.now() / 1000);
  const validCount = rows.length - errors.size;

  return (
    <div className="batch-actions">
      {/* Totals header row inside the actions area (desktop). On mobile it
          is hidden: the fixed .sticky-actions bar below already carries
          the total, so the two never stack. */}
      {!headless && (
        <div className="actions-head">
          <div className="actions-head-total">
            <span>Batch total</span>
            <strong>{fmt(total)} {TOKEN_SYMBOL}</strong>
          </div>
          <span className="actions-head-counts">
            {rows.length} recipient{rows.length === 1 ? '' : 's'} · {validCount} ready
            {errors.size > 0 && <> · <span className="fix-count">{errors.size} need{errors.size === 1 ? 's' : ''} fixing</span></>}
          </span>
        </div>
      )}
      {/* .sticky-actions is display:contents on desktop, so the total and
          Pay now lay out in this row exactly as before; on mobile it
          becomes the one fixed action bar and everything else in this
          block stays in the form, in flow. */}
      <div className="actions-row">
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
      </div>
      {!valid && <p className="fine-print">Fix the batch first: every recipient needs a valid address and an amount above 0.</p>}
    </div>
  );
}

export default function BulkPay({ startFlow }) {
  const { rows, setRows, setSource } = useDraft();
  const { total, errors } = validateBatch(rows);
  const validCount = rows.length - errors.size;

  return (
    <div className="panel">
      <StepIndicator steps={[
        { label: 'Editor', state: 'current' },
        { label: 'Review', state: 'todo' },
        { label: 'Sign', state: 'todo' },
      ]} />
      <div className="panel-head">
        <span className="row-chip head-chip"><Users size={18} /></span>
        <div>
          <h3>Recipient batch</h3>
          <p>One reviewed batch, one signature. Or put the whole batch on a schedule and the agent pays it at the due time.</p>
        </div>
      </div>
      <div className="form-split">
        <div className="form-main">
          <BatchEditor rows={rows} setRows={(r) => { setRows(r); setSource('manual'); }} />
        </div>
        <aside className="form-summary">
          <span className="form-summary-label">Batch summary</span>
          <strong className="form-summary-figure">{fmt(total)} <small>{TOKEN_SYMBOL}</small></strong>
          <ul className="form-summary-lines">
            <li><Users size={15} /> <span><b>{rows.length}</b> recipient{rows.length === 1 ? '' : 's'} in this batch</span></li>
            <li><CheckCircle2 size={15} /> <span><b>{validCount}</b> ready, {errors.size} need{errors.size === 1 ? 's' : ''} fixing</span></li>
            <li><PenLine size={15} /> <span>One signature pays the whole batch</span></li>
            <li><CalendarClock size={15} /> <span>Or schedule it, the agent pays at the due time</span></li>
          </ul>
        </aside>
      </div>
      <BatchActions startFlow={startFlow} />
    </div>
  );
}
