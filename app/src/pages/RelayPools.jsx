import React, { useMemo, useState } from 'react';
import {
  PiggyBank, Users, Target, Loader2, XCircle, CheckCircle2, ShieldCheck,
  AlertTriangle, ArrowRight, ExternalLink, Lock, ListOrdered, Repeat, CalendarDays,
} from 'lucide-react';
import { useAccount, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { fmt, parseAmount, short, isValidAddress, checksum, useNow, timeLeft, fmtDateTime, ProgressRing } from '../lib.jsx';
import { TOKEN_SYMBOL, RELAYPOOLS_ADDRESS, POOLS_DEPLOYED, addressUrl } from '../config.js';
import { relaypools, tusd8, usePools, usePoolMembers, POOL_STATUS_LABEL } from '../hooks.js';
import Accordion from '../components/Accordion.jsx';

const CYCLE_OPTIONS = [
  [300, '5 minutes (demo)'],
  [3600, '1 hour'],
  [86400, '1 day'],
  [604800, '1 week'],
  [2592000, '30 days'],
];

function parseMembers(text) {
  const raw = text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
  const seen = new Set();
  const list = [];
  for (const a of raw) {
    if (!isValidAddress(a)) return { list: [], error: `Not a valid address: ${a}` };
    const key = a.toLowerCase();
    if (seen.has(key)) return { list: [], error: `Duplicate address: ${short(a)}` };
    seen.add(key);
    list.push(checksum(a));
  }
  if (list.length < 3) return { list: [], error: 'A pool needs at least 3 members.' };
  if (list.length > 20) return { list: [], error: 'A pool can have at most 20 members.' };
  return { list, error: '' };
}

function usePoolsAllowance(address) {
  return useReadContract({
    ...tusd8,
    functionName: 'allowance',
    args: address ? [address, RELAYPOOLS_ADDRESS] : undefined,
    query: { enabled: !!address && POOLS_DEPLOYED, refetchInterval: 15000 },
  });
}

function PoolCard({ pool, address, allowance, refreshAllowance, refetch }) {
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const { details, refetch: refetchMembers } = usePoolMembers(pool);
  const now = useNow();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [goalInput, setGoalInput] = useState('');

  const isCreator = address && pool.creator.toLowerCase() === address.toLowerCase();
  const my = pool.my;
  const isCommittee = pool.mode === 0;
  const meDetail = details.find((d) => address && d.address.toLowerCase() === address.toLowerCase());
  const paidThisCycle = meDetail?.paidThisCycle ?? false;
  const cycleEnd = pool.cycleStart + pool.cycleLength;
  const overdue = isCommittee && pool.status === 1 && now > cycleEnd;

  const run = async (label, fn) => {
    setError('');
    setBusy(label);
    try {
      const hash = await fn();
      await publicClient.waitForTransactionReceipt({ hash });
      refetch();
      refetchMembers();
      refreshAllowance();
    } catch (e) {
      setError(e?.shortMessage || e?.message || 'Transaction failed.');
    } finally {
      setBusy('');
    }
  };

  const approve = (amount) => run('approve', () =>
    writeContractAsync({ ...tusd8, functionName: 'approve', args: [RELAYPOOLS_ADDRESS, amount] }));
  const call = (label, functionName, args) => run(label, () =>
    writeContractAsync({ ...relaypools, functionName, args }));

  const needApprove = (amount) => allowance !== undefined && allowance < amount;

  const goalAmount = !pool.flexible ? pool.fixedAmount : parseAmount(goalInput);
  const goalValid = goalAmount !== null && goalAmount > 0n && pool.totalCollected + goalAmount <= pool.goalAmount;

  const pct = pool.goalAmount > 0n ? Number((pool.totalCollected * 100n) / pool.goalAmount) : 0;
  const goalRemaining = pool.goalAmount > pool.totalCollected ? pool.goalAmount - pool.totalCollected : 0n;

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="row-chip head-chip">{isCommittee ? <PiggyBank size={18} /> : <Target size={18} />}</span>
        <div>
          <span className="pool-type">{isCommittee ? 'Committee pool' : 'Goal pool'}</span>
          <h3>
            Pool #{pool.id}
            {isCreator && <span className="fine-print"> · created by you</span>}
          </h3>
          <p>
            {isCommittee ? (
              <>
                {fmt(pool.perCycleAmount)} {TOKEN_SYMBOL} per member, every cycle of{' '}
                {CYCLE_OPTIONS.find(([s]) => s === pool.cycleLength)?.[1] || `${pool.cycleLength}s`}.
                {' '}Cycle {Math.min(pool.currentCycle + 1, pool.memberCount)} of {pool.memberCount}
                {pool.status === 1 && <>, ends {timeLeft(cycleEnd, now)}</>}
                . Pot goes to one member each cycle, in list order.
              </>
            ) : (
              <>
                Goal {fmt(pool.goalAmount)} {TOKEN_SYMBOL} · {pool.flexible ? 'flexible amounts' : `fixed ${fmt(pool.fixedAmount)} ${TOKEN_SYMBOL} per contribution`}
                {' '}· {pool.refundAllowed ? 'refunds allowed if the goal is missed' : 'no refund if the goal is missed'}
                {' '}· deadline {fmtDateTime(pool.deadline)}
              </>
            )}
          </p>
        </div>
        <span className={`status-pill ${pool.status === 1 ? 'ok' : pool.status === 2 ? 'success' : pool.status === 3 ? 'warn' : ''}`}>
          {POOL_STATUS_LABEL[pool.status]}
        </span>
      </div>

      {!isCommittee && (
        <div style={{ marginBottom: 14 }}>
          {/* The one dark emphasis card on this screen (Ledra budgets
              pattern): the goal position, with the ring. */}
          <div className="dark-card">
            <div className="dark-card-main">
              <span className="card-label light">Collected so far</span>
              <strong className="dark-big">{fmt(pool.totalCollected)} {TOKEN_SYMBOL}</strong>
              <span className="dark-sub">of {fmt(pool.goalAmount)} {TOKEN_SYMBOL} goal</span>
              <span className="dark-sub">{goalRemaining > 0n ? `${fmt(goalRemaining)} ${TOKEN_SYMBOL} to go` : 'Goal reached'} · deadline {fmtDateTime(pool.deadline)}</span>
            </div>
            <ProgressRing pct={pct} size={108} stroke={10} color="#14b8a6" track="rgba(255, 255, 255, 0.16)">
              <b className="ring-big light">{pct}%</b>
              <span className="ring-small light">of goal</span>
            </ProgressRing>
          </div>
          <div className="escrow-line"><Lock size={13} /> Held in escrow by the contract until the pool is closed.</div>
        </div>
      )}

      {isCommittee && pool.status === 1 && (
        <div style={{ marginBottom: 14 }}>
          <div className="progress-line">
            <b>{pool.cyclePaidCount} of {pool.joinedCount} paid this cycle</b>
            <span className="progress-pct">Cycle {Math.min(pool.currentCycle + 1, pool.memberCount)} of {pool.memberCount}</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${pool.joinedCount > 0 ? Math.min(100, (pool.cyclePaidCount * 100) / pool.joinedCount) : 0}%` }} />
          </div>
          <div className="escrow-line"><Lock size={13} /> Deposits are locked in the contract and returned at completion, unless they cover a missed payment.</div>
        </div>
      )}

      <Accordion title={`Members (${details.length})`} defaultOpen>
        {details.map((d) => {
          const isYou = address && d.address.toLowerCase() === address.toLowerCase();
          const isOrganiser = d.address.toLowerCase() === pool.creator.toLowerCase();
          return (
          <div className="list-row" key={d.address}>
            <span className="avatar-initials">{d.address.slice(2, 4).toUpperCase()}</span>
            <div>
              <b className="mono">{short(d.address)}{isOrganiser && <> <span className="member-tag">Organiser</span></>}{isYou && <> <span className="member-tag">You</span></>}</b>
              <span>
                {!d.info ? '...' : d.info.removed ? 'Removed' : d.info.joined ? `Joined ${fmtDateTime(d.info.consentAt)}` : 'Invited, not joined yet'}
                {d.info?.receivedPot && ' · received a pot'}
              </span>
            </div>
            {d.info && (isCommittee ? d.info.deposit > 0n : d.info.contributedTotal > 0n) && (
              <div className="member-amount">
                <b>{fmt(isCommittee ? d.info.deposit : d.info.contributedTotal)} {TOKEN_SYMBOL}</b>
                <span>{isCommittee ? 'deposit' : 'contributed'}</span>
              </div>
            )}
            {isCommittee && pool.status === 1 && d.info?.joined && !d.info?.removed && (
              d.paidThisCycle
                ? <span className="status-pill ok">Paid</span>
                : <span className="status-pill warn">Due</span>
            )}
            {d.info?.defaulted && <span className="status-pill bad">Defaulter, onchain record</span>}
            {overdue && d.info?.joined && !d.info?.removed && !d.paidThisCycle && (
              <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => call('miss', 'markMissed', [BigInt(pool.id), d.address])}>
                {busy === 'miss' ? <Loader2 size={14} className="spin" /> : <AlertTriangle size={14} />} Settle miss
              </button>
            )}
          </div>
          );
        })}
      </Accordion>

      {isCommittee && details.length > 0 && (
        <p className="fine-print">
          Payout order: {details.map((d, i) => `${i + 1}. ${short(d.address)}`).join('  ·  ')}
          {pool.status === 1 && (() => {
            const active = details.filter((d) => d.info?.joined && !d.info?.removed);
            const next = active[pool.currentCycle];
            return next ? <> · This cycle's pot goes to <b className="mono">{short(next.address)}</b></> : null;
          })()}
        </p>
      )}

      {error && <div className="alert error" role="alert"><XCircle size={20} /><div><b>Something went wrong</b><p>{error}</p></div></div>}

      <div className="batch-actions">
        {my && !my.joined && my.invited && pool.status !== 2 && pool.status !== 3 && (
          <>
            <span className="fine-print">
              <ShieldCheck size={13} /> Joining signs your consent to these frozen rules with your wallet.
              {isCommittee && ` It also locks a deposit of ${fmt(pool.perCycleAmount)} ${TOKEN_SYMBOL}.`}
            </span>
            {isCommittee && needApprove(pool.perCycleAmount) ? (
              <button className="btn btn-primary" disabled={!!busy || !POOLS_DEPLOYED} onClick={() => approve(pool.perCycleAmount)}>
                {busy === 'approve' ? <Loader2 size={15} className="spin" /> : null} Approve deposit
              </button>
            ) : (
              <button className="btn btn-primary" disabled={!!busy || !POOLS_DEPLOYED} onClick={() => call('join', 'joinPool', [BigInt(pool.id)])}>
                {busy === 'join' ? <Loader2 size={15} className="spin" /> : <ShieldCheck size={15} />} Sign consent and join
              </button>
            )}
          </>
        )}

        {isCommittee && my?.joined && !my.removed && pool.status === 0 && (
          <span className="fine-print">Waiting for all members to join ({pool.joinedCount} of {pool.memberCount}). The first cycle starts when everyone is in.</span>
        )}

        {isCommittee && my?.joined && !my.removed && pool.status === 1 && !paidThisCycle && (
          needApprove(pool.perCycleAmount) ? (
            <button className="btn btn-primary" disabled={!!busy} onClick={() => approve(pool.perCycleAmount)}>
              {busy === 'approve' ? <Loader2 size={15} className="spin" /> : null} Approve {fmt(pool.perCycleAmount)} {TOKEN_SYMBOL}
            </button>
          ) : (
            <button className="btn btn-primary" disabled={!!busy} onClick={() => call('pay', 'contributeCommittee', [BigInt(pool.id)])}>
              {busy === 'pay' ? <Loader2 size={15} className="spin" /> : null} Pay this cycle, {fmt(pool.perCycleAmount)} {TOKEN_SYMBOL}
            </button>
          )
        )}

        {isCommittee && my?.joined && !my.removed && pool.status === 1 && my.deposit < pool.perCycleAmount && (
          needApprove(pool.perCycleAmount - my.deposit) ? (
            <button className="btn btn-outline" disabled={!!busy} onClick={() => approve(pool.perCycleAmount - my.deposit)}>
              {busy === 'approve' ? <Loader2 size={15} className="spin" /> : null} Approve top up
            </button>
          ) : (
            <button className="btn btn-outline" disabled={!!busy} onClick={() => call('topup', 'topUpDeposit', [BigInt(pool.id)])}>
              {busy === 'topup' ? <Loader2 size={15} className="spin" /> : null} Top up deposit to {fmt(pool.perCycleAmount)} {TOKEN_SYMBOL}
            </button>
          )
        )}

        {!isCommittee && my?.joined && pool.status === 1 && now <= pool.deadline && (
          <>
            {pool.flexible && (
              <label className="field-label inline">Amount
                <input type="text" inputMode="decimal" placeholder="0.00" value={goalInput} onChange={(e) => setGoalInput(e.target.value)} />
              </label>
            )}
            {goalValid && needApprove(goalAmount) ? (
              <button className="btn btn-primary" disabled={!!busy} onClick={() => approve(goalAmount)}>
                {busy === 'approve' ? <Loader2 size={15} className="spin" /> : null} Approve {fmt(goalAmount)} {TOKEN_SYMBOL}
              </button>
            ) : (
              <button className="btn btn-primary" disabled={!!busy || !goalValid} onClick={() => call('give', 'contributeGoal', [BigInt(pool.id), goalAmount])}>
                {busy === 'give' ? <Loader2 size={15} className="spin" /> : null} Contribute {pool.flexible ? '' : `${fmt(pool.fixedAmount)} ${TOKEN_SYMBOL}`}
              </button>
            )}
          </>
        )}

        {!isCommittee && isCreator && pool.status === 1 && (pool.totalCollected >= pool.goalAmount || now > pool.deadline) && (
          <button className="btn btn-primary" disabled={!!busy} onClick={() => call('close', 'closeGoalPool', [BigInt(pool.id)])}>
            {busy === 'close' ? <Loader2 size={15} className="spin" /> : null} Close pool
          </button>
        )}

        {!isCommittee && pool.status === 3 && my?.joined && my.contributedTotal > 0n && !my.refundTaken && (
          <button className="btn btn-primary" disabled={!!busy} onClick={() => call('refund', 'withdrawRefund', [BigInt(pool.id)])}>
            {busy === 'refund' ? <Loader2 size={15} className="spin" /> : null} Withdraw refund, {fmt(my.contributedTotal)} {TOKEN_SYMBOL}
          </button>
        )}

        <a className="icon-link" href={addressUrl(RELAYPOOLS_ADDRESS)} target="_blank" rel="noreferrer" title="Pools contract on explorer"><ExternalLink size={15} /></a>
      </div>
    </div>
  );
}

export default function RelayPools() {
  const { address, isConnected } = useAccount();
  const { pools, isLoading, refetch } = usePools(address);
  const { data: allowance, refetch: refreshAllowance } = usePoolsAllowance(address);
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();

  const [cMembers, setCMembers] = useState('');
  const [cAmount, setCAmount] = useState('');
  const [cCycle, setCCycle] = useState(604800);
  const [gMembers, setGMembers] = useState('');
  const [gGoal, setGGoal] = useState('');
  const [gFlexible, setGFlexible] = useState(true);
  const [gFixed, setGFixed] = useState('');
  const [gRefund, setGRefund] = useState(true);
  const [gDeadline, setGDeadline] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [poolFilter, setPoolFilter] = useState('all');

  const shownPools = pools.filter((p) => poolFilter === 'all' || (poolFilter === 'committee' ? p.mode === 0 : p.mode === 1));
  const activeCount = pools.filter((p) => p.status === 1).length;
  const collectedTotal = pools.filter((p) => p.mode === 1).reduce((acc, p) => acc + p.totalCollected, 0n);

  const cParsed = useMemo(() => parseMembers(cMembers), [cMembers]);
  const gParsed = useMemo(() => parseMembers(gMembers), [gMembers]);
  // Display-only derivations for the live summary cards: how many member
  // lines are typed, and the committee pot they make per cycle.
  const cLineCount = cMembers.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).length;
  const gLineCount = gMembers.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).length;
  const cAmt = parseAmount(cAmount);
  const cPot = cAmt !== null && cAmt > 0n ? cAmt * BigInt(cLineCount) : 0n;
  const goalAmt = parseAmount(gGoal);
  const fixedAmt = parseAmount(gFixed);
  const deadlineTs = gDeadline ? Math.floor(new Date(gDeadline).getTime() / 1000) : 0;

  const create = async (kind) => {
    setError('');
    setDone('');
    setBusy(kind);
    try {
      let hash;
      if (kind === 'committee') {
        hash = await writeContractAsync({ ...relaypools, functionName: 'createCommitteePool', args: [cParsed.list, cAmt, BigInt(cCycle)] });
      } else {
        hash = await writeContractAsync({
          ...relaypools, functionName: 'createGoalPool',
          args: [gParsed.list, goalAmt, gFlexible, gFlexible ? 0n : fixedAmt, gRefund, BigInt(deadlineTs)],
        });
      }
      await publicClient.waitForTransactionReceipt({ hash });
      setDone(kind);
      setCMembers(''); setCAmount(''); setGMembers(''); setGGoal(''); setGFixed(''); setGDeadline('');
      refetch();
    } catch (e) {
      setError(e?.shortMessage || e?.message || 'Create failed.');
    } finally {
      setBusy('');
    }
  };

  const committeeValid = POOLS_DEPLOYED && !cParsed.error && cAmt !== null && cAmt > 0n;
  const goalValid = POOLS_DEPLOYED && !gParsed.error && goalAmt !== null && goalAmt > 0n
    && (gFlexible || (fixedAmt !== null && fixedAmt > 0n)) && deadlineTs > Math.floor(Date.now() / 1000);

  return (
    <>
      {!POOLS_DEPLOYED && (
        <div className="alert warning" role="status">
          <AlertTriangle size={20} />
          <div><b>Pools are not live yet</b><p>The RelayPools contract is written and tested (13 of 13 tests passing) and is being deployed to Aevum Testnet. Creating and joining pools opens the moment the contract address lands here.</p></div>
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <span className="row-chip head-chip"><PiggyBank size={18} /></span>
          <div>
            <h3>Create a committee pool</h3>
            <p>
              The committee system, onchain. Every member pays the same amount each cycle and one
              member takes the whole pot, in order, until everyone has received once. Joining locks
              a deposit of one cycle. A missed payment is covered from that member's deposit, and a
              member whose deposit runs out is removed and recorded as a defaulter onchain.
              The rules are frozen at creation and shown above the join button, always.
            </p>
          </div>
          <span className="status-pill"><Users size={14} /> Rotation</span>
        </div>
        <div className="form-split">
          <div className="form-main">
            <label className="field-label">Member wallet addresses, one per line (3 to 20, include your own if you are taking part)
              <textarea value={cMembers} onChange={(e) => setCMembers(e.target.value)} placeholder={'0x...\n0x...\n0x...'} />
            </label>
            {cMembers && cParsed.error && <p className="fine-print">{cParsed.error}</p>}
            <div className="field-grid">
              <label className="field-label">Amount per member per cycle ({TOKEN_SYMBOL})
                <input type="text" inputMode="decimal" placeholder="0.00" value={cAmount} onChange={(e) => setCAmount(e.target.value)} />
              </label>
              <label className="field-label">Cycle length
                <select value={cCycle} onChange={(e) => setCCycle(Number(e.target.value))}>
                  {CYCLE_OPTIONS.map(([s, label]) => <option key={s} value={s}>{label}</option>)}
                </select>
              </label>
            </div>
            <div>
              <button className="btn btn-primary" disabled={!committeeValid || !!busy} onClick={() => create('committee')}>
                {busy === 'committee' ? <Loader2 size={15} className="spin" /> : <PiggyBank size={15} />} Create committee pool <ArrowRight size={15} />
              </button>
            </div>
          </div>
          <aside className="form-summary">
            <span className="form-summary-label">Pot each cycle</span>
            <strong className="form-summary-figure">{fmt(cPot)} <small>{TOKEN_SYMBOL}</small></strong>
            <ul className="form-summary-lines">
              <li><Users size={15} /> <span><b>{cLineCount}</b> member{cLineCount === 1 ? '' : 's'} listed</span></li>
              <li><PiggyBank size={15} /> <span>Each pays <b>{cAmt !== null && cAmt > 0n ? fmt(cAmt) : '0'} {TOKEN_SYMBOL}</b> per cycle</span></li>
              <li><Lock size={15} /> <span>Deposit locked per member: <b>{cAmt !== null && cAmt > 0n ? fmt(cAmt) : '0'} {TOKEN_SYMBOL}</b>, back at the end unless it covers a miss</span></li>
              <li><ListOrdered size={15} /> <span>The whole pot goes to one member each cycle, in list order</span></li>
              <li><Repeat size={15} /> <span><b>{cLineCount}</b> cycles, one pot per member</span></li>
            </ul>
          </aside>
        </div>
        {done === 'committee' && <div className="alert success" role="status"><CheckCircle2 size={20} /><div><b>Committee pool created</b><p>Invited members can now sign their consent and join below.</p></div></div>}
      </div>

      <div className="panel">
        <div className="panel-head">
          <span className="row-chip head-chip"><Target size={18} /></span>
          <div>
            <h3>Create a goal pool</h3>
            <p>
              A group collects toward one goal, a trip fund or a shared cost. When the goal is
              reached the creator closes the pool and the funds move to the creator. If the
              deadline passes first, your refund setting decides: refunds open, members take
              their own money back, or the creator claims what was collected.
            </p>
          </div>
          <span className="status-pill"><Target size={14} /> Goal</span>
        </div>
        <div className="form-split">
          <div className="form-main">
            <label className="field-label">Member wallet addresses, one per line (3 to 20)
              <textarea value={gMembers} onChange={(e) => setGMembers(e.target.value)} placeholder={'0x...\n0x...\n0x...'} />
            </label>
            {gMembers && gParsed.error && <p className="fine-print">{gParsed.error}</p>}
            <div className="field-grid">
              <label className="field-label">Goal ({TOKEN_SYMBOL})
                <input type="text" inputMode="decimal" placeholder="0.00" value={gGoal} onChange={(e) => setGGoal(e.target.value)} />
              </label>
              <label className="field-label">Contributions
                <select value={gFlexible ? 'flex' : 'fixed'} onChange={(e) => setGFlexible(e.target.value === 'flex')}>
                  <option value="flex">Flexible, any amount</option>
                  <option value="fixed">Fixed amount each</option>
                </select>
              </label>
              {!gFlexible && (
                <label className="field-label">Fixed amount ({TOKEN_SYMBOL})
                  <input type="text" inputMode="decimal" placeholder="0.00" value={gFixed} onChange={(e) => setGFixed(e.target.value)} />
                </label>
              )}
              <label className="field-label">If the goal is missed
                <select value={gRefund ? 'refund' : 'norefund'} onChange={(e) => setGRefund(e.target.value === 'refund')}>
                  <option value="refund">Members get refunds</option>
                  <option value="norefund">No refund, creator claims</option>
                </select>
              </label>
              <label className="field-label">Deadline
                <input type="datetime-local" value={gDeadline} onChange={(e) => setGDeadline(e.target.value)} />
              </label>
            </div>
            <div>
              <button className="btn btn-primary" disabled={!goalValid || !!busy} onClick={() => create('goal')}>
                {busy === 'goal' ? <Loader2 size={15} className="spin" /> : <Target size={15} />} Create goal pool <ArrowRight size={15} />
              </button>
            </div>
          </div>
          <aside className="form-summary">
            <span className="form-summary-label">Goal</span>
            <strong className="form-summary-figure">{fmt(goalAmt ?? 0n)} <small>{TOKEN_SYMBOL}</small></strong>
            <ul className="form-summary-lines">
              <li><Users size={15} /> <span><b>{gLineCount}</b> member{gLineCount === 1 ? '' : 's'} listed</span></li>
              <li><PiggyBank size={15} /> <span>Contributions: <b>{gFlexible ? 'flexible, any amount' : `fixed ${fixedAmt !== null && fixedAmt > 0n ? fmt(fixedAmt) : '0'} ${TOKEN_SYMBOL} each`}</b></span></li>
              <li><ShieldCheck size={15} /> <span>{gRefund ? 'If the goal is missed, members withdraw their own refunds' : 'If the goal is missed, the creator claims what was collected'}</span></li>
              <li><CalendarDays size={15} /> <span>Deadline: <b>{gDeadline ? fmtDateTime(deadlineTs) : 'not set yet'}</b></span></li>
            </ul>
          </aside>
        </div>
        {done === 'goal' && <div className="alert success" role="status"><CheckCircle2 size={20} /><div><b>Goal pool created</b><p>Invited members can now sign their consent and join below.</p></div></div>}
      </div>

      {error && <div className="alert error" role="alert"><XCircle size={20} /><div><b>Something went wrong</b><p>{error}</p></div></div>}

      <div className="panel-head" style={{ marginTop: 6 }}>
        <span className="row-chip head-chip"><PiggyBank size={18} /></span>
        <div><span className="card-label">Your pools</span><h3 style={{ fontSize: 17 }}>My pools</h3></div>
      </div>
      {isConnected && pools.length > 0 && (
        <>
          <div className="stats">
            <div className="stat-card"><span>Pools you are in</span><strong>{pools.length}</strong><small>{pools.filter((p) => p.mode === 0).length} committee · {pools.filter((p) => p.mode === 1).length} goal</small></div>
            <div className="stat-card"><span>Active now</span><strong>{activeCount}</strong><small>Pools in progress onchain</small></div>
            <div className="stat-card"><span>Collected in goal pools</span><strong>{fmt(collectedTotal)} {TOKEN_SYMBOL}</strong><small>Held in escrow by the pools contract</small></div>
          </div>
          <div className="filter-pills" role="tablist" aria-label="Filter pools">
            {[
              ['all', `All (${pools.length})`],
              ['committee', `Committee (${pools.filter((p) => p.mode === 0).length})`],
              ['goal', `Goal (${pools.filter((p) => p.mode === 1).length})`],
            ].map(([key, label]) => (
              <button key={key} role="tab" aria-selected={poolFilter === key} className={`filter-pill${poolFilter === key ? ' active' : ''}`} onClick={() => setPoolFilter(key)}>
                {label}
              </button>
            ))}
          </div>
        </>
      )}
      {!isConnected ? (
        <div className="panel"><div className="empty-state compact"><PiggyBank /><b>Connect your wallet</b><span>Pools you created or were invited to will show here.</span></div></div>
      ) : isLoading ? (
        <div className="panel"><div className="empty-state compact"><Loader2 className="spin" /><b>Loading pools</b><span>Reading the pools contract.</span></div></div>
      ) : shownPools.length ? (
        shownPools.map((p) => (
          <PoolCard key={p.id} pool={p} address={address} allowance={allowance} refreshAllowance={refreshAllowance} refetch={refetch} />
        ))
      ) : pools.length ? (
        <div className="panel"><div className="empty-state compact"><PiggyBank /><b>No pools of this kind</b><span>Switch the filter above to see the rest of your pools.</span></div></div>
      ) : (
        <div className="panel"><div className="empty-state"><PiggyBank /><b>No pools yet</b><span>Create a committee pool to save in rotation, or a goal pool to collect toward one amount, using the forms above.</span><span>Joining a pool instead? Ask the pool creator to invite this wallet.</span></div></div>
      )}
    </>
  );
}
