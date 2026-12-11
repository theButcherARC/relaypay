import React, { useMemo, useState } from 'react';
import {
  Gift, ArrowRight, Copy, Check, RotateCcw, Loader2, XCircle, ExternalLink, Lock,
  Upload, FileSpreadsheet, Download, AlertCircle, CheckCircle2, Users, Clock,
} from 'lucide-react';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import BatchEditor from '../components/BatchEditor.jsx';
import StepIndicator from '../components/StepIndicator.jsx';
import Accordion from '../components/Accordion.jsx';
import { useDraft, validateBatch, parseCsvText, parseAmount, fmt, useNow, timeLeft, fmtDateTime } from '../lib.jsx';
import { TOKEN_SYMBOL, RELAYPAY_ADDRESS, OPENDROPS_ADDRESS, addressUrl } from '../config.js';
import { relaypay, opendrops, tusd8, useDrops } from '../hooks.js';

export const DROP_THEMES = {
  teal: '#0d9488', ink: '#121820', violet: '#7c3aed', amber: '#d97706',
};
export const claimLinkFor = (id, custom) => {
  const base = `${window.location.origin}${window.location.pathname}#claim/${id}`;
  if (!custom) return base;
  const q = new URLSearchParams();
  if (custom.title) q.set('t', custom.title.slice(0, 60));
  if (custom.message) q.set('m', custom.message.slice(0, 140));
  if (custom.theme && custom.theme !== 'teal') q.set('theme', custom.theme);
  if (custom.from) q.set('f', custom.from.slice(0, 40));
  if (custom.reason) q.set('r', custom.reason.slice(0, 100));
  if (custom.logo && /^https:\/\//.test(custom.logo)) q.set('logo', custom.logo.slice(0, 200));
  if (custom.banner && /^https:\/\//.test(custom.banner)) q.set('banner', custom.banner.slice(0, 200));
  const s = q.toString();
  return s ? `${base}?${s}` : base;
};

export const openClaimLinkFor = (id, custom) => claimLinkFor(id, custom).replace('#claim/', '#openclaim/');

const DROP_SAMPLE = `address,amount,label
0x1111111111111111111111111111111111111111,250,Design invoice
0x2222222222222222222222222222222222222222,175,Development
0x3333333333333333333333333333333333333333,100,Content work
`;

export default function RelayDrops({ startFlow }) {
  const { address, isConnected } = useAccount();
  const { rows, setRows, setSource } = useDraft();
  const { valid, total, errors } = validateBatch(rows);
  const [deadlineStr, setDeadlineStr] = useState('');
  const deadline = deadlineStr ? Math.floor(new Date(deadlineStr).getTime() / 1000) : 0;
  const deadlineValid = deadline > Math.floor(Date.now() / 1000);

  // Recipient list source: manual editor (default) or a CSV upload, parsed
  // with the same shared rules as the CSV Upload page.
  const [dropType, setDropType] = useState('listed');
  const [openAmount, setOpenAmount] = useState('0.01');
  const [openMax, setOpenMax] = useState('20');
  const [openBusy, setOpenBusy] = useState(false);
  const [openLink, setOpenLink] = useState('');
  const [dropMode, setDropMode] = useState('manual');
  const [csvName, setCsvName] = useState('');
  const [csvParsed, setCsvParsed] = useState(null);
  const [csvDrag, setCsvDrag] = useState(false);
  const [custom, setCustom] = useState(() => {
    try { return JSON.parse(localStorage.getItem('relaypay-drop-custom') || '{}'); } catch { return {}; }
  });
  const saveCustom = (next) => { setCustom(next); try { localStorage.setItem('relaypay-drop-custom', JSON.stringify(next)); } catch {} };
  const csvValidation = useMemo(() => (csvParsed ? validateBatch(csvParsed.rows) : null), [csvParsed]);

  const onCsvFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { setCsvName(file.name); setCsvParsed(parseCsvText(String(reader.result || ''))); };
    reader.readAsText(file);
  };

  const downloadSample = () => {
    const blob = new Blob([DROP_SAMPLE], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'relaypay-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const loadCsvRows = () => {
    if (!csvParsed?.rows.length) return;
    setRows(csvParsed.rows);
    setSource('csv');
    setDropMode('manual');
  };

  const { drops, refetch } = useDrops(address);
  const escrowTotal = drops.reduce((acc, d) => acc + d.total, 0n);
  const claimedTotalAll = drops.reduce((acc, d) => acc + d.claimedTotal, 0n);
  const now = useNow();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  const reclaim = async (id) => {
    setError('');
    setBusyId(id);
    try {
      const hash = await writeContractAsync({ ...relaypay, functionName: 'reclaimUnclaimed', args: [BigInt(id)] });
      await publicClient.waitForTransactionReceipt({ hash });
      refetch();
    } catch (e) {
      setError(e?.shortMessage || e?.message || 'Reclaim failed.');
    } finally {
      setBusyId(null);
    }
  };

  const copyLink = async (id) => {
    try {
      await navigator.clipboard.writeText(claimLinkFor(id, custom));
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch { /* ignore */ }
  };

  const createOpenDrop = async () => {
    setError(''); setOpenBusy(true); setOpenLink('');
    try {
      const perClaim = parseAmount(openAmount);
      const max = BigInt(parseInt(openMax, 10) || 0);
      if (!perClaim || perClaim <= 0n || max <= 0n || !deadlineValid) throw new Error('Check amount, spots and deadline.');
      const totalOpen = perClaim * max;
      const approveHash = await writeContractAsync({ ...tusd8, functionName: 'approve', args: [OPENDROPS_ADDRESS, totalOpen] });
      await publicClient.waitForTransactionReceipt({ hash: approveHash });
      const hash = await writeContractAsync({ ...opendrops, functionName: 'createOpenDrop', args: [perClaim, max, BigInt(deadline)] });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const count = await publicClient.readContract({ ...opendrops, functionName: 'dropCount' });
      setOpenLink(openClaimLinkFor(Number(count) - 1, custom));
    } catch (e) {
      setError(e?.shortMessage || e?.message || 'Open drop failed.');
    } finally { setOpenBusy(false); }
  };

  return (
    <>
      <div className="panel">
        <StepIndicator steps={[
          { label: 'Editor', state: 'current' },
          { label: 'Review', state: 'todo' },
          { label: 'Sign', state: 'todo' },
        ]} />
        <div className="panel-head">
          <span className="row-chip head-chip"><Gift size={18} /></span>
          <div>
            <h3>Create a drop</h3>
            <p>
              The batch total is locked in escrow. Listed wallets claim their own share from
              the claim page, so funds never go to dead wallets. Whatever stays unclaimed
              after the deadline comes back to you.
            </p>
          </div>
          <span className="status-pill"><Gift size={14} /> Escrow</span>
        </div>
        <div className="seg-toggle" role="tablist" aria-label="Drop type">
          <button type="button" role="tab" aria-selected={dropType === 'listed'} className={dropType === 'listed' ? 'active' : ''} onClick={() => setDropType('listed')}>Listed wallets</button>
          <button type="button" role="tab" aria-selected={dropType === 'open'} className={dropType === 'open' ? 'active' : ''} onClick={() => setDropType('open')}>Open first-come</button>
        </div>
        {dropType === 'open' ? (
          <div className="drop-custom">
            <span className="form-summary-label">Open first-come drop, anyone can claim once per wallet</span>
            <label className="field-label">Amount per claim ({TOKEN_SYMBOL})
              <input type="text" inputMode="decimal" value={openAmount} onChange={(e) => setOpenAmount(e.target.value)} />
            </label>
            <label className="field-label">Max claimants (spots)
              <input type="number" min="1" max="10000" value={openMax} onChange={(e) => setOpenMax(e.target.value)} />
            </label>
            <label className="field-label">Claim deadline
              <input type="datetime-local" value={deadlineStr} onChange={(e) => setDeadlineStr(e.target.value)} />
            </label>
            <label className="field-label">Drop title
              <input type="text" maxLength={60} placeholder="Community rewards, December" value={custom.title || ''} onChange={(e) => saveCustom({ ...custom, title: e.target.value })} />
            </label>
            <label className="field-label">From (giver name)
              <input type="text" maxLength={40} placeholder="Your name or project" value={custom.from || ''} onChange={(e) => saveCustom({ ...custom, from: e.target.value })} />
            </label>
            <label className="field-label">Why this drop
              <input type="text" maxLength={100} placeholder="December community rewards" value={custom.reason || ''} onChange={(e) => saveCustom({ ...custom, reason: e.target.value })} />
            </label>
            <label className="field-label">Your logo image link (https)
              <input type="url" placeholder="https://your-site.com/logo.png" value={custom.logo || ''} onChange={(e) => saveCustom({ ...custom, logo: e.target.value })} />
            </label>
            <label className="field-label">Banner image link (optional, RelayPay banner by default)
              <input type="url" placeholder="https://your-site.com/banner.jpg" value={custom.banner || ''} onChange={(e) => saveCustom({ ...custom, banner: e.target.value })} />
            </label>
            <p className="fine-print">Total locked in escrow: {openAmount || '0'} x {openMax || '0'} spots. Unclaimed returns after the deadline. Powered by RelayPay on Aevum Testnet.</p>
            <button className="btn btn-primary" disabled={openBusy || !isConnected || !deadlineValid} onClick={createOpenDrop}>
              {openBusy ? 'Creating open drop' : <>Create open drop <ArrowRight size={16} /></>}
            </button>
            {!isConnected && <p className="fine-print">Connect your wallet first.</p>}
            {openLink && (
              <div className="alert success" role="status">
                Open drop live. Share this claim link:
                <div className="mono" style={{ wordBreak: 'break-all' }}>{openLink}</div>
                <button className="btn btn-outline btn-sm" onClick={() => navigator.clipboard.writeText(openLink)}>Copy link</button>
              </div>
            )}
            {error && <div className="alert error" role="alert">{error}</div>}
          </div>
        ) : (
        <div className="form-split">
        <div className="form-main">
        <div className="seg-toggle" role="tablist" aria-label="How to build the recipient list">
          <button type="button" role="tab" aria-selected={dropMode === 'manual'} className={dropMode === 'manual' ? 'active' : ''} onClick={() => setDropMode('manual')}>Add manually</button>
          <button type="button" role="tab" aria-selected={dropMode === 'csv'} className={dropMode === 'csv' ? 'active' : ''} onClick={() => setDropMode('csv')}>Upload CSV</button>
        </div>
        <div key={dropMode} className="fade-swap">
          {dropMode === 'manual' ? (
            <BatchEditor rows={rows} setRows={(r) => { setRows(r); setSource('manual'); }} />
          ) : (
            <div>
              <div className="csv-template-row">
                <button className="btn btn-outline btn-sm" onClick={downloadSample}><Download size={15} /> Download template (.csv)</button>
                <span>Columns: <code>address, amount, label</code>. The first two are required, label is optional.</span>
              </div>
              <label
                className={`upload-zone ${csvDrag ? 'drag' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setCsvDrag(true); }}
                onDragLeave={() => setCsvDrag(false)}
                onDrop={(e) => { e.preventDefault(); setCsvDrag(false); onCsvFile(e.dataTransfer.files?.[0]); }}
              >
                <Upload size={25} />
                <b>{csvDrag ? 'Drop to add' : 'Drop a CSV file here or browse'}</b>
                <span>Your file is parsed in the browser, nothing is uploaded anywhere. Bad rows are flagged with reasons, never silently dropped.</span>
                <input type="file" accept=".csv,text/csv" onChange={(e) => onCsvFile(e.target.files?.[0])} />
              </label>
              {csvName && <div className="file-chip"><FileSpreadsheet size={16} /> {csvName} <span>Parsed</span></div>}
              {csvParsed && (
                <>
                  <div className="summary-chips">
                    <span className="status-pill success"><CheckCircle2 size={13} /> {csvParsed.rows.length} valid rows</span>
                    {csvParsed.issues.length > 0 && <span className="status-pill warn"><AlertCircle size={13} /> {csvParsed.issues.length} issue{csvParsed.issues.length === 1 ? '' : 's'} to check</span>}
                    {csvParsed.rows.length > 0 && <span className="status-pill">Total {fmt(csvValidation.total)} {TOKEN_SYMBOL}</span>}
                  </div>
                  {csvParsed.issues.length > 0 && (
                    <div className="issues-box">
                      <Accordion title={`${csvParsed.issues.length} issue${csvParsed.issues.length === 1 ? '' : 's'} to check`} defaultOpen>
                        {csvParsed.issues.map((msg, i) => (
                          <div className="row-error" key={i}><AlertCircle size={13} /> {msg}</div>
                        ))}
                      </Accordion>
                    </div>
                  )}
                  {csvParsed.rows.length > 0 ? (
                    <div className="batch-actions">
                      <button className="btn btn-primary" onClick={loadCsvRows}>
                        Use these rows for the drop <ArrowRight size={15} />
                      </button>
                      <span className="fine-print">The rows load into the recipient list above, where you can still edit them before creating the drop.</span>
                    </div>
                  ) : (
                    <div className="alert warning" role="status"><AlertCircle size={20} /><div><b>No valid rows found</b><p>Check the file format against the template CSV above.</p></div></div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        <div className="drop-custom">
          <span className="form-summary-label">Claim page customization</span>
          <label className="field-label">Drop title
            <input type="text" maxLength={60} placeholder="Community rewards, December" value={custom.title || ''} onChange={(e) => saveCustom({ ...custom, title: e.target.value })} />
          </label>
          <label className="field-label">Message for claimers
            <input type="text" maxLength={140} placeholder="Thanks for building with us. Claim your share before the deadline." value={custom.message || ''} onChange={(e) => saveCustom({ ...custom, message: e.target.value })} />
          </label>
          <label className="field-label">From (giver name)
            <input type="text" maxLength={40} placeholder="Your name or project" value={custom.from || ''} onChange={(e) => saveCustom({ ...custom, from: e.target.value })} />
          </label>
          <label className="field-label">Why this drop
            <input type="text" maxLength={100} placeholder="December community rewards for active builders" value={custom.reason || ''} onChange={(e) => saveCustom({ ...custom, reason: e.target.value })} />
          </label>
          <label className="field-label">Your logo image link (https)
            <input type="url" placeholder="https://your-site.com/logo.png" value={custom.logo || ''} onChange={(e) => saveCustom({ ...custom, logo: e.target.value })} />
          </label>
          <label className="field-label">Banner image link (optional, RelayPay banner by default)
            <input type="url" placeholder="https://your-site.com/banner.jpg" value={custom.banner || ''} onChange={(e) => saveCustom({ ...custom, banner: e.target.value })} />
          </label>
          <div className="theme-row" role="radiogroup" aria-label="Claim page theme">
            {Object.entries(DROP_THEMES).map(([name, color]) => (
              <button key={name} type="button" role="radio" aria-checked={(custom.theme || 'teal') === name}
                className={`theme-swatch ${(custom.theme || 'teal') === name ? 'active' : ''}`}
                style={{ background: color }} title={name}
                onClick={() => saveCustom({ ...custom, theme: name })} />
            ))}
            <span className="fine-print">Theme: {custom.theme || 'teal'}. Title, message and theme travel inside the claim link.</span>
          </div>
          <div className="drop-preview" style={{ borderTop: `4px solid ${DROP_THEMES[custom.theme || 'teal']}` }}>
            <div className="claim-banner" style={custom.banner && /^https:\/\//.test(custom.banner) ? { backgroundImage: `url(${custom.banner})` } : { background: `linear-gradient(120deg, ${DROP_THEMES[custom.theme || 'teal']}, #14b8a6)` }}>
              {!(custom.banner && /^https:\/\//.test(custom.banner)) && <span>RelayPay</span>}
            </div>
            {custom.logo && /^https:\/\//.test(custom.logo) && <img src={custom.logo} alt="" style={{ width: 44, height: 44, objectFit: 'contain', borderRadius: 10 }} />}
            <b>{custom.title || 'RelayDrop'}</b>
            {custom.from && <span>From {custom.from}</span>}
            <span>{custom.message || 'Funds for this drop are locked in escrow. Listed wallets claim their own share.'}</span>
            {custom.reason && <span>Why: {custom.reason}</span>}
            <span className="fine-print">Powered by RelayPay on Aevum Testnet</span>
          </div>
        </div>
        <div className="batch-actions">
          <label className="field-label">Claim deadline
            <input type="datetime-local" value={deadlineStr} onChange={(e) => setDeadlineStr(e.target.value)} />
          </label>
          {/* .sticky-actions: display:contents on desktop, the one fixed
              action bar on mobile. The deadline field stays in the form. */}
          <div className="sticky-actions">
            <span className="actions-total">Total <strong>{fmt(total)} {TOKEN_SYMBOL}</strong></span>
            <button
              className="btn btn-primary"
              disabled={!valid || !deadlineValid}
              onClick={() => startFlow({ mode: 'drop', claimDeadline: deadline })}
            >
              Create drop <ArrowRight size={16} />
            </button>
          </div>
          {!deadlineValid && <p className="fine-print">Pick a claim deadline in the future.</p>}
        </div>
        </div>
        <aside className="form-summary">
          <span className="form-summary-label">Locked in escrow</span>
          <strong className="form-summary-figure">{fmt(total)} <small>{TOKEN_SYMBOL}</small></strong>
          <ul className="form-summary-lines">
            <li><Users size={15} /> <span><b>{rows.length}</b> listed wallet{rows.length === 1 ? '' : 's'} can claim</span></li>
            <li><CheckCircle2 size={15} /> <span><b>{rows.length - errors.size}</b> ready, {errors.size} need{errors.size === 1 ? 's' : ''} fixing</span></li>
            <li><Clock size={15} /> <span>Claims close: <b>{deadlineValid ? fmtDateTime(deadline) : 'pick a deadline'}</b></span></li>
            <li><Lock size={15} /> <span>Whatever stays unclaimed after the deadline comes back to you</span></li>
          </ul>
        </aside>
        </div>
        )}
      </div>

      {isConnected && drops.length > 0 && (
        <div className="stats">
          <div className="stat-card"><span>Drops created</span><strong>{drops.length}</strong><small>Claim drops you opened</small></div>
          <div className="stat-card"><span>Put into escrow</span><strong>{fmt(escrowTotal)} {TOKEN_SYMBOL}</strong><small>Across all your drops</small></div>
          <div className="stat-card"><span>Claimed so far</span><strong>{fmt(claimedTotalAll)} {TOKEN_SYMBOL}</strong><small>{fmt(escrowTotal - claimedTotalAll)} {TOKEN_SYMBOL} still unclaimed</small></div>
        </div>
      )}

      <div className="panel table-panel">
        <div className="panel-head"><span className="row-chip head-chip"><Gift size={18} /></span><div><span className="card-label">Your drops</span><h3>My drops</h3><p>Claimed and unclaimed, per drop.</p></div></div>
        {error && <div className="alert error" role="alert"><XCircle size={20} /><div><b>Something went wrong</b><p>{error}</p></div></div>}
        {!isConnected ? (
          <div className="empty-state compact"><Gift /><b>Connect your wallet</b><span>Drops you created will show here.</span></div>
        ) : drops.length ? drops.map((d) => {
          const unclaimed = d.total - d.claimedTotal;
          const expired = now > d.claimDeadline;
          const pct = d.total > 0n ? Number((d.claimedTotal * 100n) / d.total) : 0;
          return (
            <div className="drop-row" key={d.id}>
              <div className="drop-main">
                <div className="drop-head">
                  <span className="row-chip"><Gift size={16} /></span>
                  <div className="drop-head-text">
                    <span className="pool-type">Drop</span>
                    <b>Drop #{d.id}</b>
                  </div>
                  {d.closed
                    ? <span className="status-pill">Closed</span>
                    : expired
                      ? <span className="status-pill warn">Deadline passed</span>
                      : <span className="status-pill ok">Open</span>}
                </div>
                <div className="progress-line" style={{ marginTop: 8 }}>
                  <b>{fmt(d.claimedTotal)} of {fmt(d.total)} {TOKEN_SYMBOL} claimed</b>
                  <span className="progress-pct">{pct}%</span>
                </div>
                <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.min(pct, 100)}%` }} /></div>
                <div className="progress-sub">
                  {unclaimed > 0n ? `${fmt(unclaimed)} ${TOKEN_SYMBOL} still unclaimed` : 'Fully claimed'}
                </div>
                <span>
                  {d.recipients.length} listed wallets
                  {' '}· {d.closed ? 'closed' : expired ? 'deadline passed' : `claims close in ${timeLeft(d.claimDeadline, now)}`}
                </span>
                <span className="fine-print">Deadline {fmtDateTime(d.claimDeadline)}</span>
                {!d.closed && (
                  <span className="escrow-line"><Lock size={13} /> Locked in escrow in the RelayPay contract until claimed, or until the deadline passes.</span>
                )}
              </div>
              <div className="drop-actions">
                <button className="btn btn-outline btn-sm" onClick={() => copyLink(d.id)}>
                  {copiedId === d.id ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Claim link</>}
                </button>
                {expired && !d.closed && unclaimed > 0n && (
                  <button className="btn btn-primary btn-sm" onClick={() => reclaim(d.id)} disabled={busyId === d.id}>
                    {busyId === d.id ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />} Reclaim {fmt(unclaimed)} {TOKEN_SYMBOL}
                  </button>
                )}
                <a className="icon-link" href={addressUrl(RELAYPAY_ADDRESS)} target="_blank" rel="noreferrer" title="Contract on explorer"><ExternalLink size={15} /></a>
              </div>
            </div>
          );
        }) : (
          <div className="empty-state compact"><Gift /><b>No drops yet</b><span>Create your first drop above.</span></div>
        )}
      </div>
    </>
  );
}
