import React, { useRef, useState } from 'react';
import {
  Send, Users, CalendarDays, Upload, Sparkles, Plus,
  ExternalLink, Clock3, Gift, AlertTriangle, PiggyBank, ArrowRight, Link2,
} from 'lucide-react';
import { useAccount, useChainId } from 'wagmi';
import { CHAIN_ID, TOKEN_SYMBOL, txUrl } from '../config.js';
import { useTokenBalance, useAgentInfo, useSchedules, useRecentActivity, STATUS_LABEL } from '../hooks.js';
import { fmt, short, useNow, timeLeft, fmtDateTime, ProgressRing, useBlurReveal } from '../lib.jsx';

// Ledra composition: a hero statement card beside a position card with a
// ring, then a coming-up card and the activity table. Every figure comes
// from the hooks the dashboard already loads; nothing is invented.
export default function Dashboard({ go }) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const now = useNow();
  const balanceQ = useTokenBalance(address);
  const agentQ = useAgentInfo(address);
  const { schedules } = useSchedules(address);
  const { events, loading: activityLoading } = useRecentActivity(address);
  const [posTab, setPosTab] = useState('balance');
  const rootRef = useRef(null);
  useBlurReveal(rootRef, []);

  const upcoming = schedules.filter((s) => s.status === 0).sort((a, b) => a.dueTime - b.dueTime);
  const agent = agentQ.info;
  const wrongChain = isConnected && chainId !== CHAIN_ID;
  const balance = balanceQ.data ?? 0n;

  // The hero line carries only facts the app has already loaded.
  const facts = !isConnected
    ? 'Connect a wallet on Aevum Testnet to send a batch, schedule it for an agent, or lock it in a claim drop.'
    : [
      `${fmt(balance)} ${TOKEN_SYMBOL} in your wallet`,
      agent?.isSet
        ? `agent active, ${fmt(agent.spent)} of ${fmt(agent.totalCap)} ${TOKEN_SYMBOL} cap spent`
        : 'no agent permission set',
      upcoming[0]
        ? `next scheduled payment due ${fmtDateTime(upcoming[0].dueTime)}`
        : 'nothing scheduled right now',
    ].join(' · ');

  // Position ring: the agent cap when one is set, otherwise the share of
  // schedules still due. With neither, the card stays text only.
  let ring = null;
  if (agent?.isSet && agent.totalCap > 0n) {
    const pct = Math.min(100, Number((agent.spent * 10000n) / agent.totalCap) / 100);
    ring = { pct, big: `${Math.round(pct)}%`, small: 'of cap spent' };
  } else if (schedules.length > 0) {
    ring = {
      pct: (upcoming.length / schedules.length) * 100,
      big: String(upcoming.length),
      small: upcoming.length === 1 ? 'payment due' : 'payments due',
    };
  }

  const suggestions = [
    { icon: Users, label: 'Pay a team in one batch', to: 'bulk' },
    { icon: CalendarDays, label: 'Pay later, automatically', to: 'bulk' },
    { icon: Gift, label: 'Let people claim by link', to: 'drops' },
    { icon: PiggyBank, label: 'Save together in a pool', to: 'pools' },
  ];

  return (
    <div ref={rootRef}>
      {wrongChain && (
        <div className="alert warning" role="status"><AlertTriangle size={20} /><div><b>Wrong network</b><p>Your wallet is on chain {chainId}. RelayPay runs on Aevum Testnet ({CHAIN_ID}), switch networks to use the app.</p></div></div>
      )}

      <div className="dash-grid">
        <section className="panel hero-card" data-reveal>
          <span className="card-label">RelayPay · Aevum Testnet</span>
          <h3 className="hero-display">Payments, on your terms.</h3>
          <p className="hero-facts">{facts}</p>
          <div className="suggest-chips">
            {suggestions.map(({ icon: Icon, label, to }) => (
              <button key={label} className="suggest-chip" onClick={() => go(to)}>
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
          <button className="ai-entry" onClick={() => go('ai')}>
            <span className="ai-entry-icon"><Sparkles size={16} /></span>
            <span className="ai-entry-text">Describe a payment batch in plain words...</span>
            <span className="ai-entry-go"><ArrowRight size={16} /></span>
          </button>
          <div className="qa-row">
            <button className="qa-btn primary" onClick={() => go('bulk')}>
              <span className="qa-icon"><Plus size={17} /></span> New batch
            </button>
            <button className="qa-btn" onClick={() => go('csv')}>
              <span className="qa-icon"><Upload size={16} /></span> Upload CSV
            </button>
            <button className="qa-btn" onClick={() => go('scheduled')}>
              <span className="qa-icon"><CalendarDays size={16} /></span> Scheduled
            </button>
            <button className="qa-btn" onClick={() => go('drops')}>
              <span className="qa-icon"><Gift size={16} /></span> New drop
            </button>
            <button className="qa-btn" onClick={() => go('paylink')}>
              <span className="qa-icon"><Link2 size={16} /></span> Pay link
            </button>
          </div>
        </section>

        <section className="panel position-card" data-reveal>
          <div className="position-main">
            <span className="card-label">Your position</span>
            <div className="mini-tabs" role="tablist" aria-label="Position view">
              <button role="tab" aria-selected={posTab === 'balance'} className={posTab === 'balance' ? 'active' : ''} onClick={() => setPosTab('balance')}>Balance</button>
              <button role="tab" aria-selected={posTab === 'agent'} className={posTab === 'agent' ? 'active' : ''} onClick={() => setPosTab('agent')}>Agent cap</button>
            </div>
            {posTab === 'balance' ? (
              <>
                <strong className="position-big">{isConnected ? `${fmt(balance)} ${TOKEN_SYMBOL}` : 'Not connected'}</strong>
                <span className="position-sub">{address ? short(address) : 'Connect your wallet to see your balance'}</span>
                <span className="position-sub">Aevum Testnet · {TOKEN_SYMBOL}</span>
              </>
            ) : agent?.isSet ? (
              <>
                <strong className="position-big">{fmt(agent.spent)} <small>of {fmt(agent.totalCap)} {TOKEN_SYMBOL}</small></strong>
                <span className="position-sub">Spent by the agent, inside caps you set</span>
                <span className="position-sub">Per-batch cap {fmt(agent.perBatchCap)} {TOKEN_SYMBOL} · valid until {fmtDateTime(Number(agent.validUntil))}</span>
              </>
            ) : (
              <>
                <strong className="position-big">Not set</strong>
                <span className="position-sub">No agent permission yet. It is set from a schedule review, with caps and an expiry you choose.</span>
                <button className="text-btn" onClick={() => go('bulk')}>Build a batch to set it up</button>
              </>
            )}
          </div>
          {ring && (
            <ProgressRing pct={ring.pct} size={124} stroke={12}>
              <b className="ring-big">{ring.big}</b>
              <span className="ring-small">{ring.small}</span>
            </ProgressRing>
          )}
        </section>
      </div>

      <div className="dash-grid-2">
        <section className="panel" data-reveal>
          <div className="panel-head"><div><span className="card-label">Coming up</span><h3>Scheduled payments</h3></div></div>
          {upcoming.length ? upcoming.slice(0, 4).map((s) => (
            <div className="lrow" key={s.id}>
              <span className="row-chip"><Clock3 size={16} /></span>
              <div className="lrow-main">
                <b>Schedule #{s.id}</b>
                <span>{s.recipients.length} recipients · due {fmtDateTime(s.dueTime)} · {timeLeft(s.dueTime, now)}</span>
              </div>
              <span className="row-amount">{fmt(s.total)} {TOKEN_SYMBOL}</span>
              <span className="status-pill warn">{STATUS_LABEL[s.status]}</span>
            </div>
          )) : (
            <div className="empty-state compact"><CalendarDays /><b>No upcoming schedules</b><span>Build a batch, then choose Schedule this batch.</span></div>
          )}
          <button className="text-btn" onClick={() => go('scheduled')}>Open Scheduled Payments</button>
        </section>

        <section className="panel" data-reveal>
          <div className="panel-head"><div><span className="card-label">Ledger</span><h3>Recent activity</h3><p>Straight from contract events on Aevum Testnet.</p></div></div>
          <div key={!isConnected ? 'off' : activityLoading ? 'loading' : events.length ? 'list' : 'empty'} className="fade-swap">
            {!isConnected ? (
              <div className="empty-state compact"><Send /><b>Connect your wallet</b><span>Your payments, schedules and drops will show here.</span></div>
            ) : activityLoading ? (
              <div className="empty-state compact"><Clock3 /><b>Reading the chain</b><span>Scanning recent blocks for your events.</span></div>
            ) : events.length ? events.map((e, i) => (
              <div className="lrow" key={`${e.txHash}-${i}`}>
                <span className="row-chip"><Send size={16} /></span>
                <div className="lrow-main">
                  <b>{e.kind}{e.id !== null ? ` #${e.id}` : ''}</b>
                  <span>{e.count ? `${e.count} recipients · ` : ''}block {String(e.blockNumber)}</span>
                </div>
                {e.total !== null && <span className="row-amount">{fmt(e.total)} {TOKEN_SYMBOL}</span>}
                <a className="icon-link" href={txUrl(e.txHash)} target="_blank" rel="noreferrer" title="View on explorer"><ExternalLink size={15} /></a>
              </div>
            )) : (
              <div className="empty-state compact"><Send /><b>No activity yet</b><span>Your first batch payment will appear here.</span></div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
