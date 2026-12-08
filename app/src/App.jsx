import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, Users, Upload, Sparkles, CalendarDays, Gift, PiggyBank,
  ArrowRight, ExternalLink, ShieldCheck, Wallet, LogOut, FileCode2,
} from 'lucide-react';
import { useAccount, useConnect, useDisconnect, useChainId, useSwitchChain } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { CHAIN_ID, RELAYPAY_ADDRESS, RELAYPOOLS_ADDRESS, POOLS_DEPLOYED, addressUrl, txUrl } from './config.js';
import { useChainStats } from './hooks.js';
import { useDraft, short } from './lib.jsx';
import Dashboard from './pages/Dashboard.jsx';
import BulkPay from './pages/BulkPay.jsx';
import CsvUpload from './pages/CsvUpload.jsx';
import AiPage from './pages/AiPage.jsx';
import Scheduled from './pages/Scheduled.jsx';
import RelayPools from './pages/RelayPools.jsx';
import RelayDrops from './pages/RelayDrops.jsx';
import Review, { Success } from './pages/Review.jsx';
import Claim from './pages/Claim.jsx';

const NAV_GROUPS = [
  { label: null, items: [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  ] },
  { label: 'Payments', items: [
    { key: 'bulk', label: 'Bulk Pay', icon: Users },
    { key: 'csv', label: 'CSV Upload', icon: Upload },
    { key: 'ai', label: 'AI', icon: Sparkles },
    { key: 'scheduled', label: 'Scheduled Payments', icon: CalendarDays },
  ] },
  { label: 'Products', items: [
    { key: 'pools', label: 'RelayPools', icon: PiggyBank },
    { key: 'drops', label: 'RelayDrops', icon: Gift },
  ] },
];

const PAGE_TITLES = {
  dashboard: 'Dashboard',
  bulk: 'Bulk Pay',
  csv: 'CSV Upload',
  ai: 'AI Draft',
  scheduled: 'Scheduled Payments',
  pools: 'RelayPools',
  drops: 'RelayDrops',
};

function Brand({ dark = false }) {
  return (
    <span className={`brand${dark ? ' on-dark' : ''}`}>
      <img src="/relaypay-mark.png" alt="" width="30" height="30" />
      <b>RelayPay</b>
    </span>
  );
}

function WalletButton({ light = false }) {
  const { address, isConnected } = useAccount();
  const { connect } = useConnect();
  const { disconnect } = useDisconnect();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();

  if (!isConnected) {
    return (
      <button className={`btn ${light ? 'btn-dark' : 'btn-primary'}`} onClick={() => connect({ connector: injected() })}>
        <Wallet size={16} /> Connect wallet
      </button>
    );
  }
  if (chainId !== CHAIN_ID) {
    return (
      <button className="btn btn-danger" onClick={() => switchChain({ chainId: CHAIN_ID })}>
        Switch to Aevum Testnet
      </button>
    );
  }
  return (
    <span className="wallet-chip">
      <span className="mono">{short(address)}</span>
      <button className="icon-btn" title="Disconnect" onClick={() => disconnect()}><LogOut size={15} /></button>
    </span>
  );
}

function Landing({ enter }) {
  const { blockNumber } = useChainStats();
  // Scroll reveal for the landing sections (Vengeance UI reveal pattern,
  // implemented natively: content stays visible if JS never runs).
  useEffect(() => {
    const els = document.querySelectorAll('.landing .reveal');
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    els.forEach((el) => { el.classList.add('reveal-armed'); io.observe(el); });
    return () => io.disconnect();
  }, []);
  return (
    <div className="landing">
      <header className="land-nav">
        <Brand />
        <nav>
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <a href={addressUrl(RELAYPAY_ADDRESS)} target="_blank" rel="noreferrer">Contract</a>
        </nav>
        <div className="land-nav-cta">
          <WalletButton light />
          <button className="btn btn-dark" onClick={enter}>Launch app <ArrowRight size={15} /></button>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <h1>
            <span className="w-reveal">Stablecoin</span>{' '}
            <span className="w-reveal" style={{ animationDelay: '0.06s' }}>payments,</span>{' '}
            <em>
              <span className="w-reveal" style={{ animationDelay: '0.12s' }}>on</span>{' '}
              <span className="w-reveal" style={{ animationDelay: '0.18s' }}>your</span>{' '}
              <span className="w-reveal" style={{ animationDelay: '0.24s' }}>terms.</span>
            </em>
          </h1>
          <p className="hero-sub">
            Pay individuals, distribute in batches, and schedule payments with AI agents
            operating within limits you control.
          </p>
          <div className="hero-cta">
            <button className="btn btn-dark btn-lg" onClick={enter}>Launch App <ArrowRight size={16} /></button>
            <a className="btn btn-ghost btn-lg" href="#features">Explore Features</a>
          </div>
          <p className="hero-tag">Prepare. Review. Relay.</p>
        </div>

        <div className="hero-stage">
          <div className="hero-visual">
            <div className="hv-head">
              <span className="bracket">One batch, many recipients</span>
              <span className="live-dot small">Onchain</span>
            </div>
            <div className="hv-batch">
              <div><b>Team payout batch</b><span>Reviewed and signed by the owner</span></div>
              <strong>525 tUSD8</strong>
            </div>
            <svg className="hv-lines" viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true">
              <path d="M150 0 C 150 22, 50 22, 50 44" />
              <path d="M150 0 L 150 44" />
              <path d="M150 0 C 150 22, 250 22, 250 44" />
            </svg>
            <div className="hv-recipients">
              <div className="hv-recipient"><span>Design</span><b>250 tUSD8</b></div>
              <div className="hv-recipient"><span>Development</span><b>175 tUSD8</b></div>
              <div className="hv-recipient"><span>Content</span><b>100 tUSD8</b></div>
            </div>
            <div className="hv-foot">
              <span className="hv-chip"><CalendarDays size={13} /> Scheduled: Friday 09:00</span>
              <span className="hv-chip"><ShieldCheck size={13} /> Agent limit: 1,000 tUSD8, set by owner</span>
            </div>
          </div>
          <div className="glass-card proof-card">
            <div className="proof-head">
              <span className="bracket">Live onchain proof</span>
              <span className="live-dot">Live</span>
            </div>
            <div className="proof-stats">
              <div className="proof-stat"><strong>2</strong><span>Contracts verified onchain</span></div>
              <div className="proof-stat"><strong>40/40</strong><span>Contract tests passing</span></div>
              <div className="proof-stat"><strong>1st</strong><span>Batch paid onchain</span></div>
            </div>
            <div className="proof-row"><span>Payments contract</span><a className="mono" href={addressUrl(RELAYPAY_ADDRESS)} target="_blank" rel="noreferrer">{short(RELAYPAY_ADDRESS)} <ExternalLink size={12} /></a></div>
            <div className="proof-row"><span>Pools contract</span>{POOLS_DEPLOYED
              ? <a className="mono" href={addressUrl(RELAYPOOLS_ADDRESS)} target="_blank" rel="noreferrer">{short(RELAYPOOLS_ADDRESS)} <ExternalLink size={12} /></a>
              : <b>Deploying on Aevum Testnet</b>}</div>
            <div className="proof-row"><span>First batch paid</span><a className="mono" href={txUrl('0x279266faf1704e739e4c9db5dbaa361de604cabb45cda174fe32c98ec922428f')} target="_blank" rel="noreferrer">0x2792...428f <ExternalLink size={12} /></a></div>
            <div className="proof-row"><span>Latest block</span><b className="mono">{blockNumber ? blockNumber.toString() : '...'}</b></div>
          </div>
        </div>
      </section>

      <section className="features reveal" id="features">
        <span className="bracket">01, What it does</span>
        {[
          ['01', 'Bulk Pay', 'Add up to 50 recipients by hand. One reviewed batch, one signature, one transaction.'],
          ['02', 'CSV Upload', 'Drop in a spreadsheet export. Bad rows are flagged with reasons before anything is signed.'],
          ['03', 'AI Draft', 'Describe the payments in plain words. The AI page drafts the batch, you review and sign. The AI never pays and never signs.'],
          ['04', 'Scheduled Payments', 'Put a whole batch on a schedule. Your agent pays it at the due time inside onchain caps you set. Cancel or revoke any time.'],
          ['05', 'RelayPools', 'Group pools with rules frozen onchain. Committee pools rotate the pot like the committee system, with a locked deposit covering a missed cycle and defaulters recorded onchain. Goal pools collect toward one target. Joining is a signed consent, and the rules sit above the join button.'],
          ['06', 'RelayDrops', 'Lock tUSD8 in escrow and share one claim link. Each listed wallet claims its own share before the deadline.'],
        ].map(([n, title, desc]) => (
          <div className="feature-row" key={n}>
            <span className="feature-num">[ {n} ]</span>
            <b>{title}</b>
            <p>{desc}</p>
          </div>
        ))}
      </section>

      <section className="how reveal" id="how">
        <span className="bracket">02, How it works</span>
        <div className="steps-grid">
          <div><span className="step-num">01</span><b>Prepare</b><p>Build the batch by hand, by CSV, or in words.</p></div>
          <div><span className="step-num">02</span><b>Review</b><p>Every recipient, amount, cap and deadline is shown before you sign. Nothing moves on a summary.</p></div>
          <div><span className="step-num">03</span><b>Relay</b><p>Pay now, schedule it for the agent, or drop it as a claim link. The agent can never change its limits. Only the owner can.</p></div>
        </div>
      </section>

      <section className="security reveal">
        <span className="bracket">03, Security</span>
        <div className="security-clusters">
          <div className="security-cluster">
            <h4>Where the money sits</h4>
            <div className="security-item">
              <ShieldCheck size={20} />
              <div>
                <b>Limits live onchain</b>
                <p>The agent can only pay inside the per-batch cap, total cap and expiry the owner sets in the contract. It cannot raise them, ever.</p>
              </div>
            </div>
            <div className="security-item">
              <Gift size={20} />
              <div>
                <b>Drops sit in escrow</b>
                <p>A drop total locks in the RelayPay contract until each listed wallet claims its share, or the deadline passes and the rest returns to the creator.</p>
              </div>
            </div>
            <div className="security-item">
              <PiggyBank size={20} />
              <div>
                <b>Pools hold their own funds</b>
                <p>Pool deposits and contributions sit in the RelayPools contract, under rules frozen at creation that no one can edit afterwards.</p>
              </div>
            </div>
          </div>
          <div className="security-cluster">
            <h4>How each payment is checked</h4>
            <div className="security-item">
              <FileCode2 size={20} />
              <div>
                <b>AI drafts, humans sign</b>
                <p>The AI page only prepares a draft. Every immediate payment is reviewed line by line and signed by the owner. The AI never signs.</p>
              </div>
            </div>
            <div className="security-item">
              <ShieldCheck size={20} />
              <div>
                <b>Review before signing</b>
                <p>Recipients, amounts, caps and deadlines are shown and checked on the Review screen before any signature is asked for.</p>
              </div>
            </div>
            <div className="security-item">
              <Wallet size={20} />
              <div>
                <b>Revocable any time</b>
                <p>Cancel a single schedule or revoke the whole agent permission in one transaction. Control never leaves the owner wallet.</p>
              </div>
            </div>
          </div>
        </div>
        <div className="security-strip">
          <span>Both contracts are verified on the Aevum explorer, source and all.</span>
          <a href={addressUrl(RELAYPAY_ADDRESS)} target="_blank" rel="noreferrer">View the payments contract <ExternalLink size={12} /></a>
        </div>
      </section>

      <section className="final-cta reveal">
        <h2>Your money moves when you say so.</h2>
        <p>Open the app, connect a wallet on Aevum Testnet, and send your first reviewed batch in minutes.</p>
        <div className="hero-cta">
          <button className="btn btn-dark btn-lg" onClick={enter}>Launch App <ArrowRight size={16} /></button>
          <a className="btn btn-outline btn-lg" href="#features">Explore Features</a>
        </div>
      </section>

      <footer className="land-footer">
        <div className="giant-word">RELAYPAY</div>
        <div className="land-foot-row">
          <span>RelayPay, programmable stablecoin payments</span>
          <span>Built for the Aevum Builder Challenge #1 by QDay</span>
          <a href="https://github.com/theButcherARC/relaypay" target="_blank" rel="noreferrer">Source on GitHub <ExternalLink size={12} /></a>
          <a href={addressUrl(RELAYPAY_ADDRESS)} target="_blank" rel="noreferrer">Contract on the explorer <ExternalLink size={12} /></a>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  const claimMatch = useMemo(() => {
    const m = window.location.hash.match(/^#claim\/(\d+)/);
    return m ? m[1] : null;
  }, []);
  const [inApp, setInApp] = useState(false);
  const [view, setView] = useState('dashboard');
  const [flowState, setFlowState] = useState(null); // { flow, rows, from }
  const [result, setResult] = useState(null);
  const { rows: draftRows } = useDraft();

  if (claimMatch !== null) return <Claim dropId={claimMatch} />;
  if (!inApp) return <Landing enter={() => setInApp(true)} />;

  const go = (key) => { setView(key); setFlowState(null); setResult(null); };

  const startFlow = (flow, rowsOverride) => {
    const source = rowsOverride ?? draftRows;
    const snapshot = source.map((r) => ({ ...r }));
    setFlowState({ flow, rows: snapshot, from: view });
    setResult(null);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="side-brand" onClick={() => setInApp(false)} title="Back to home">
          <Brand dark />
        </button>
        <nav className="side-nav">
          {NAV_GROUPS.map((group) => (
            <React.Fragment key={group.label || 'top'}>
              {group.label && <span className="side-group-label">{group.label}</span>}
              {group.items.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  className={`side-item${view === key && !flowState && !result ? ' active' : ''}`}
                  onClick={() => go(key)}
                >
                  <Icon size={16} /> {label}
                </button>
              ))}
            </React.Fragment>
          ))}
        </nav>
        <div className="side-foot">
          <span className="network-pill"><span className="live-dot small" /> Aevum Testnet</span>
          <a className="side-contract mono" href={addressUrl(RELAYPAY_ADDRESS)} target="_blank" rel="noreferrer">
            {short(RELAYPAY_ADDRESS)} <ExternalLink size={11} />
          </a>
          <span className="side-note"><ShieldCheck size={12} /> Caps enforced onchain</span>
        </div>
      </aside>

      <main className="workspace">
        <header className="ws-topbar">
          <h2>{flowState ? 'Review and sign' : result ? 'Done' : PAGE_TITLES[view]}</h2>
          <WalletButton />
        </header>

        <div className="page-enter" key={flowState ? 'review' : result ? 'success' : view}>
          {flowState ? (
            <Review
              flow={flowState.flow}
              rows={flowState.rows}
              onBack={() => setFlowState(null)}
              onDone={(res) => { setResult(res); setFlowState(null); }}
            />
          ) : result ? (
            <Success result={result} go={go} />
          ) : (
            <>
              {view === 'dashboard' && <Dashboard go={go} />}
              {view === 'bulk' && <BulkPay startFlow={startFlow} />}
              {view === 'csv' && <CsvUpload startFlow={startFlow} />}
              {view === 'ai' && <AiPage startFlow={startFlow} />}
              {view === 'scheduled' && <Scheduled />}
              {view === 'pools' && <RelayPools />}
              {view === 'drops' && <RelayDrops startFlow={startFlow} />}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
