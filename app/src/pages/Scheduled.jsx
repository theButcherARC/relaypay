import React, { useState } from 'react';
import {
  CalendarDays, ShieldCheck, ShieldOff, XCircle, CheckCircle2, AlertTriangle,
  ExternalLink, Loader2, Wallet, Clock, PiggyBank,
} from 'lucide-react';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { TOKEN_SYMBOL } from '../config.js';
import { relaypay, useAgentInfo, useSchedules, STATUS_LABEL } from '../hooks.js';
import { fmt, short, useNow, timeLeft, fmtDateTime, parseAmount } from '../lib.jsx';

export default function Scheduled() {
  const { address, isConnected } = useAccount();
  const { schedules, refetch } = useSchedules(address);
  const agentQ = useAgentInfo(address);
  const agent = agentQ.info;
  const now = useNow();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [renewPerBatch, setRenewPerBatch] = useState('1');
  const [renewTotal, setRenewTotal] = useState('1');
  const [renewExpiry, setRenewExpiry] = useState('2026-12-16');

  const upcoming = schedules.filter((s) => s.status === 0);
  const done = schedules.filter((s) => s.status !== 0);
  const shown = filter === 'upcoming' ? upcoming : filter === 'done' ? done : schedules;

  async function act(key, fn) {
    setError('');
    setBusy(key);
    try {
      const hash = await fn();
      await publicClient.waitForTransactionReceipt({ hash });
      refetch();
      agentQ.refetch();
    } catch (e) {
      setError(e?.shortMessage || e?.message || 'Transaction failed.');
    } finally {
      setBusy('');
    }
  }

  const cancel = (id) => act(`cancel-${id}`, () =>
    writeContractAsync({ ...relaypay, functionName: 'cancelSchedule', args: [BigInt(id)] }));
  const revoke = () => act('revoke', () =>
    writeContractAsync({ ...relaypay, functionName: 'revokeAgent', args: [] }));
  const expired = agent?.isSet && Number(agent.validUntil) * 1000 < Date.now();
  const renew = () => {
    const per = parseAmount(renewPerBatch);
    const tot = parseAmount(renewTotal);
    const until = Math.floor(new Date(`${renewExpiry}T23:59:59`).getTime() / 1000);
    if (!per || !tot || !until) { setError('Enter caps above 0 and a valid expiry date.'); return; }
    act('renew', () => writeContractAsync({
      ...relaypay, functionName: 'setAgent',
      args: [agent.agent, per, tot, BigInt(until)],
      gas: 200000n,
    }));
  };

  return (
    <>
      <div className="panel">
        <div className="panel-head">
          <span className="row-chip head-chip"><ShieldCheck size={18} /></span>
          <div>
            <h3>Agent permission</h3>
            <p>The agent can only execute due batches inside limits you set onchain. It can never change them.</p>
          </div>
          {agent?.isSet
            ? (expired
              ? <span className="status-pill warn"><AlertTriangle size={14} /> Expired</span>
              : <span className="status-pill ok"><ShieldCheck size={14} /> Active</span>)
            : <span className="status-pill">Not set</span>}
        </div>
        {!isConnected ? (
          <div className="empty-state compact"><ShieldCheck /><b>Connect your wallet</b><span>Your agent permission will show here.</span></div>
        ) : agent?.isSet ? (
          <div className="form-split">
            <div className="form-main">
              <div className="cap-bar">
                <div className="cap-bar-track">
                  <div
                    className="cap-bar-fill"
                    style={{ width: `${agent.totalCap > 0n ? Math.min(100, Number((agent.spent * 10000n) / agent.totalCap) / 100) : 0}%` }}
                  />
                </div>
                <div className="cap-bar-labels">
                  <span>Spent <b>{fmt(agent.spent)} {TOKEN_SYMBOL}</b></span>
                  <span>Owner-set limit <b>{fmt(agent.totalCap)} {TOKEN_SYMBOL}</b></span>
                </div>
              </div>
              <p className="fine-print">
                The rule, in one line: under these caps the agent pays on its own at the due
                time. Over a cap it cannot pay at all. The agent can never change these
                limits, only you can, and revoking stops it at once.
              </p>
              <div className="alert warning" role="status">
                <AlertTriangle size={20} />
                <div><b>Before you revoke</b><p>Revoking stops every pending schedule from executing. The schedules stay onchain, they just can no longer be paid by the agent.</p></div>
              </div>
              {expired && (
                <div className="alert warning" role="status">
                  <AlertTriangle size={20} />
                  <div><b>Permission expired</b><p>The agent cannot execute anything until you renew. Set new caps and expiry below, then sign once.</p></div>
                </div>
              )}
              <div className="field-grid">
                <label className="field-label">Per-batch cap ({TOKEN_SYMBOL})
                  <input type="text" inputMode="decimal" value={renewPerBatch} onChange={(e) => setRenewPerBatch(e.target.value)} />
                </label>
                <label className="field-label">Total cap ({TOKEN_SYMBOL})
                  <input type="text" inputMode="decimal" value={renewTotal} onChange={(e) => setRenewTotal(e.target.value)} />
                </label>
                <label className="field-label">Valid until
                  <input type="date" value={renewExpiry} onChange={(e) => setRenewExpiry(e.target.value)} />
                </label>
              </div>
              <div>
                <button className="btn btn-primary" onClick={renew} disabled={busy === 'renew'}>
                  {busy === 'renew' ? <Loader2 size={15} className="spin" /> : <ShieldCheck size={15} />} {expired ? 'Renew agent permission' : 'Update agent permission'}
                </button>
              </div>
              <div>
                <button className="btn btn-danger" onClick={revoke} disabled={busy === 'revoke'}>
                  {busy === 'revoke' ? <Loader2 size={15} className="spin" /> : <ShieldOff size={15} />} Revoke agent permission
                </button>
              </div>
            </div>
            <aside className="form-summary">
              <span className="form-summary-label">Remaining under the caps</span>
              <strong className="form-summary-figure">{fmt(agent.totalCap - agent.spent)} <small>{TOKEN_SYMBOL}</small></strong>
              <ul className="form-summary-lines">
                <li><Wallet size={15} /> <span>Agent <b className="mono">{short(agent.agent)}</b></span></li>
                <li><ShieldCheck size={15} /> <span>Per-batch cap <b>{fmt(agent.perBatchCap)} {TOKEN_SYMBOL}</b></span></li>
                <li><PiggyBank size={15} /> <span>Total cap <b>{fmt(agent.totalCap)} {TOKEN_SYMBOL}</b></span></li>
                <li><CheckCircle2 size={15} /> <span>Spent so far <b>{fmt(agent.spent)} {TOKEN_SYMBOL}</b></span></li>
                <li><Clock size={15} /> <span>Valid until <b>{fmtDateTime(Number(agent.validUntil))}</b></span></li>
              </ul>
            </aside>
          </div>
        ) : (
          <p className="fine-print">
            No agent permission yet. Build a batch on Bulk Pay, CSV Upload or AI, choose
            "Schedule this batch", and the Review screen will walk you through setting
            the permission with its caps and expiry, in the same flow.
          </p>
        )}
        {error && <div className="alert error" role="alert"><XCircle size={20} /><div><b>Something went wrong</b><p>{error}</p></div></div>}
      </div>

      <div className="panel table-panel">
        <div className="panel-head"><span className="row-chip head-chip"><CalendarDays size={18} /></span><div><span className="card-label">Ledger</span><h3>Schedules</h3><p>The agent pays upcoming schedules automatically at the due time.</p></div></div>
        <div className="filter-pills" role="tablist" aria-label="Filter schedules">
          {[
            ['all', `All (${schedules.length})`],
            ['upcoming', `Upcoming (${upcoming.length})`],
            ['done', `Finished (${done.length})`],
          ].map(([key, label]) => (
            <button key={key} role="tab" aria-selected={filter === key} className={`filter-pill${filter === key ? ' active' : ''}`} onClick={() => setFilter(key)}>
              {label}
            </button>
          ))}
        </div>
        {shown.length ? shown.map((s) => (
          <div className="lrow" key={s.id}>
            <span className="row-chip"><CalendarDays size={16} /></span>
            <div className="lrow-main">
              <b>Schedule #{s.id}</b>
              <span>
                {s.recipients.length} recipients · {s.status === 0
                  ? <>due {fmtDateTime(s.dueTime)} · {timeLeft(s.dueTime, now)}</>
                  : <>was due {fmtDateTime(s.dueTime)}</>}
              </span>
            </div>
            <span className="row-amount">{fmt(s.total)} {TOKEN_SYMBOL}</span>
            {s.status === 0
              ? <span className="status-pill warn">{STATUS_LABEL[s.status]}</span>
              : s.status === 1
                ? <span className="status-pill ok"><CheckCircle2 size={13} /> Executed</span>
                : s.status === 2
                  ? <span className="status-pill">Cancelled</span>
                  : <span className="status-pill bad">Failed</span>}
            {s.status === 0 && (
              <button className="btn btn-danger btn-sm" onClick={() => cancel(s.id)} disabled={busy === `cancel-${s.id}`}>
                {busy === `cancel-${s.id}` ? <Loader2 size={14} className="spin" /> : 'Cancel'}
              </button>
            )}
          </div>
        )) : (
          <div className="empty-state compact">
            <CalendarDays />
            <b>{filter === 'done' ? 'Nothing finished yet' : 'No upcoming schedules'}</b>
            <span>{filter === 'done' ? 'Executed, cancelled and failed schedules will appear here.' : 'Schedule a batch from Bulk Pay, CSV Upload or AI.'}</span>
          </div>
        )}
      </div>
    </>
  );
}
