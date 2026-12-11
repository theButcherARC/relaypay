import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutDashboard, Users, Upload, Sparkles, CalendarDays, Gift, PiggyBank,
  ArrowRight, ExternalLink, ShieldCheck, Wallet, LogOut, FileCode2,
  CheckCircle2, FileSpreadsheet, AlertTriangle, Lock, Link2,
  MoreHorizontal, X,
} from 'lucide-react';
import { useAccount, useConnect, useDisconnect, useChainId, useSwitchChain } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { CHAIN_ID, RELAYPAY_ADDRESS, RELAYPOOLS_ADDRESS, POOLS_DEPLOYED, addressUrl, txUrl } from './config.js';
import { useChainStats } from './hooks.js';
import { useDraft, short, CountUp } from './lib.jsx';
import Dashboard from './pages/Dashboard.jsx';
import BulkPay from './pages/BulkPay.jsx';
import CsvUpload from './pages/CsvUpload.jsx';
import AiPage from './pages/AiPage.jsx';
import Scheduled from './pages/Scheduled.jsx';
import RelayPools from './pages/RelayPools.jsx';
import RelayDrops from './pages/RelayDrops.jsx';
import Review, { Success } from './pages/Review.jsx';
import Claim from './pages/Claim.jsx';
import OpenClaim from './pages/OpenClaim.jsx';
import PayLink from './pages/PayLink.jsx';
import Pay, { parsePayLink } from './pages/Pay.jsx';

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'bulk', label: 'Bulk Pay', icon: Users },
  { key: 'csv', label: 'CSV', icon: Upload },
  { key: 'ai', label: 'AI', icon: Sparkles },
  { key: 'scheduled', label: 'Scheduled', icon: CalendarDays },
  { key: 'pools', label: 'Pools', icon: PiggyBank },
  { key: 'drops', label: 'Drops', icon: Gift },
  { key: 'paylink', label: 'Pay Link', icon: Link2 },
];

// Mobile bottom tab bar (Mobbin pattern): five slots, AI rides in the
// centre as the prominent teal circle. Scheduled and CSV stay one tap
// away in the pill nav row above the content.
const TAB_ITEMS = [
  { key: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { key: 'bulk', label: 'Bulk Pay', icon: Users },
  { key: 'ai', label: 'AI', icon: Sparkles, centre: true },
  { key: 'pools', label: 'Pools', icon: PiggyBank },
  { key: 'drops', label: 'Drops', icon: Gift },
];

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
  const { connectAsync } = useConnect();
  const { disconnect } = useDisconnect();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const [noWallet, setNoWallet] = useState(false);

  if (!isConnected) {
    return (
      <span style={{ position: 'relative', display: 'inline-block' }}>
        <button
          className={`btn ${light ? 'btn-dark' : 'btn-primary'}`}
          onClick={async () => {
            if (typeof window !== 'undefined' && !window.ethereum) {
              setNoWallet((v) => !v);
              return;
            }
            try {
              await window.ethereum.request({ method: 'eth_requestAccounts' });
              await connectAsync({ connector: injected() });
            } catch {
              setNoWallet(true);
            }
          }}
        >
          <Wallet size={16} /> Connect wallet
        </button>
        {noWallet && (
          <span
            role="alert"
            style={{
              position: 'absolute', right: 0, top: 'calc(100% + 8px)', zIndex: 60,
              width: 300, display: 'block', textAlign: 'left',
              background: '#121820', color: '#F5FAF9', borderRadius: 12,
              padding: '14px 16px', fontSize: 13, lineHeight: 1.55,
              boxShadow: '0 16px 40px rgba(0,0,0,0.35)',
            }}
          >
            <b>No wallet responded in this browser.</b>
            <br />
            If you have a wallet extension, unlock it and try again. Otherwise install{' '}
            <a href="https://metamask.io/download/" target="_blank" rel="noreferrer" style={{ color: '#2DD4BF' }}>
              MetaMask
            </a>{' '}
            and reload, or open this page inside your phone wallet app browser
            (MetaMask or Trust Wallet). Then connect and switch to Aevum Testnet
            (chain 44005). No wallet is needed to watch the demo or read the proof.
          </span>
        )}
      </span>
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

const FIRST_BATCH_TX = '0x279266faf1704e739e4c9db5dbaa361de604cabb45cda174fe32c98ec922428f';

// Tabbed feature showcase (Part 2, pattern 2.6.2, option (a) approved).
// Every proof micro-line is a fact already stated on this page, or an
// explorer link. No new claims.
const FEATURES = [
  {
    n: '01', id: 'bulk', title: 'Bulk Pay',
    desc: 'Add up to 50 recipients by hand. One reviewed batch, one signature, one transaction.',
    proof: { text: 'The first RelayPay batch is already paid onchain.', href: txUrl(FIRST_BATCH_TX), label: 'View the transaction' },
  },
  {
    n: '02', id: 'csv', title: 'CSV Upload',
    desc: 'Drop in a spreadsheet export. Bad rows are flagged with reasons before anything is signed.',
    proof: { text: 'Bad rows are flagged with reasons before anything is signed.' },
  },
  {
    n: '03', id: 'ai', title: 'AI Draft',
    desc: 'Describe the payments in plain words. The AI page drafts the batch, you review and sign. The AI never pays and never signs.',
    proof: { text: 'The AI never pays and never signs. Every draft is reviewed by the owner first.' },
  },
  {
    n: '04', id: 'scheduled', title: 'Scheduled Payments',
    desc: 'Put a whole batch on a schedule. Your agent pays it at the due time inside onchain caps you set. Cancel or revoke any time.',
    proof: { text: 'The caps live in the payments contract, not in the agent.', href: addressUrl(RELAYPAY_ADDRESS), label: 'View the contract' },
  },
  {
    n: '05', id: 'pools', title: 'RelayPools',
    desc: 'Group pools with rules frozen onchain. Committee pools rotate the pot like the committee system, with a locked deposit covering a missed cycle and defaulters recorded onchain. Goal pools collect toward one target. Joining is a signed consent, and the rules sit above the join button.',
    proof: { text: 'RelayPools is deployed and verified on the explorer.', href: addressUrl(RELAYPOOLS_ADDRESS), label: 'View the contract' },
  },
  {
    n: '06', id: 'drops', title: 'RelayDrops',
    desc: 'Lock tUSD8 in escrow and share one claim link. Each listed wallet claims its own share before the deadline.',
    proof: { text: 'Drop funds sit in escrow in the RelayPay contract until claimed.', href: addressUrl(RELAYPAY_ADDRESS), label: 'View the contract' },
  },
];

// Small product visuals for the showcase panel. Illustrative, in the same
// spirit as the hero visual; they reuse the hero example figures.
function FeaturePanel({ id }) {
  if (id === 'bulk') {
    return (
      <div className="mock">
        <div className="mock-batch"><div><b>Team payout batch</b><span>Reviewed and signed by the owner</span></div><strong>525 tUSD8</strong></div>
        <div className="mock-rows">
          <div className="mock-row"><span>Design</span><b>250 tUSD8</b></div>
          <div className="mock-row"><span>Development</span><b>175 tUSD8</b></div>
          <div className="mock-row"><span>Content</span><b>100 tUSD8</b></div>
        </div>
        <div className="mock-foot"><CheckCircle2 size={14} /> One signature, one transaction</div>
      </div>
    );
  }
  if (id === 'csv') {
    return (
      <div className="mock">
        <div className="mock-file"><FileSpreadsheet size={16} /> payouts.csv <span>Parsed in your browser</span></div>
        <div className="mock-rows">
          <div className="mock-row"><span className="mono">0x1111...1111</span><b>250 tUSD8</b></div>
          <div className="mock-row"><span className="mono">0x2222...2222</span><b>175 tUSD8</b></div>
          <div className="mock-row"><span className="mono">0x3333...3333</span><b>100 tUSD8</b></div>
        </div>
        <div className="mock-foot"><AlertTriangle size={14} /> Bad rows flagged with reasons, never silently dropped</div>
      </div>
    );
  }
  if (id === 'ai') {
    return (
      <div className="mock">
        <p className="mock-quote">"Pay 250 to 0x1111... for design, 175 to 0x2222... for development and 100 to 0x3333... for content."</p>
        <div className="mock-rows">
          <div className="mock-row"><span>Design</span><b>250 tUSD8</b></div>
          <div className="mock-row"><span>Development</span><b>175 tUSD8</b></div>
          <div className="mock-row"><span>Content</span><b>100 tUSD8</b></div>
        </div>
        <div className="mock-foot"><Sparkles size={14} /> A draft only. You review and sign.</div>
      </div>
    );
  }
  if (id === 'scheduled') {
    return (
      <div className="mock">
        <div className="mock-batch"><div><b>Team payout batch</b><span>Due Friday 09:00</span></div><strong>525 tUSD8</strong></div>
        <div className="mock-rows">
          <div className="mock-row"><span>Per-batch cap</span><b>525 tUSD8</b></div>
          <div className="mock-row"><span>Total cap</span><b>1,000 tUSD8</b></div>
          <div className="mock-row"><span>Agent</span><b>Pays at the due time</b></div>
        </div>
        <div className="mock-foot"><ShieldCheck size={14} /> The agent can never change its limits</div>
      </div>
    );
  }
  if (id === 'pools') {
    return (
      <div className="mock">
        <div className="mock-batch"><div><b>Committee pool</b><span>3 members, one pot per cycle</span></div><strong>Cycle 1</strong></div>
        <div className="mock-rows">
          <div className="mock-row"><span>Member 1</span><span className="status-pill ok">Paid</span></div>
          <div className="mock-row"><span>Member 2</span><span className="status-pill ok">Paid</span></div>
          <div className="mock-row"><span>Member 3</span><span className="status-pill warn">Due</span></div>
        </div>
        <div className="progress-track" style={{ marginTop: 12 }}><div className="progress-fill" style={{ width: '66%' }} /></div>
        <div className="mock-foot"><PiggyBank size={14} /> A locked deposit covers a missed cycle</div>
      </div>
    );
  }
  return (
    <div className="mock">
      <div className="mock-link"><Lock size={14} /> <span className="mono">relaypay.../#claim/0</span></div>
      <div className="mock-rows">
        <div className="mock-row"><span>Design</span><span className="status-pill ok">Claimed</span></div>
        <div className="mock-row"><span>Development</span><span className="status-pill ok">Claimed</span></div>
        <div className="mock-row"><span>Content</span><span className="status-pill">Unclaimed</span></div>
      </div>
      <div className="mock-foot"><Gift size={14} /> Unclaimed funds return after the deadline</div>
    </div>
  );
}

function FeatureShowcase() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return undefined;
    const t = setInterval(() => setActive((a) => (a + 1) % FEATURES.length), 6000);
    return () => clearInterval(t);
  }, [paused]);
  const f = FEATURES[active];
  return (
    <div
      className="showcase"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="show-list" role="tablist" aria-label="Features">
        {FEATURES.map((item, i) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={i === active}
            className={`show-item${i === active ? ' active' : ''}`}
            onClick={() => setActive(i)}
          >
            <span className="feature-num">[ {item.n} ]</span>
            <span className="show-item-text"><b>{item.title}</b><span>{item.desc}</span></span>
            {i === active && <span key={active} className={`show-progress${paused ? ' paused' : ''}`} />}
          </button>
        ))}
      </div>
      <div className="show-panel">
        <div key={f.id} className="show-panel-inner">
          <FeaturePanel id={f.id} />
          <p className="show-proof">
            {f.proof.text}{' '}
            {f.proof.href && (
              <a href={f.proof.href} target="_blank" rel="noreferrer">{f.proof.label} <ExternalLink size={12} /></a>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

const HOW_STEPS = [
  { title: 'Prepare', text: 'Build the batch by hand, by CSV, or in words.' },
  { title: 'Review', text: 'Every recipient, amount, cap and deadline is shown before you sign. Nothing moves on a summary.' },
  { title: 'Relay', text: 'Pay now, schedule it for the agent, or drop it as a claim link. The agent can never change its limits. Only the owner can.' },
];

function Landing({ enter }) {
  const { blockNumber } = useChainStats();
  const [stuck, setStuck] = useState(false);
  const [replay, setReplay] = useState(0);
  const [howStep, setHowStep] = useState(0);
  const heroStageRef = useRef(null);

  // One reveal standard for the whole page (Part 2, pattern 2.5.2): the
  // section header first, then its group staggered at 70-90ms, once only.
  // Content stays visible if JS never runs.
  useEffect(() => {
    const els = document.querySelectorAll('.landing .reveal');
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('in');
        e.target.querySelectorAll('[data-stagger]').forEach((group) => {
          [...group.children].forEach((child, i) => {
            child.style.transitionDelay = `${i * 80}ms`;
            child.classList.add('in');
          });
        });
        io.unobserve(e.target);
      });
    }, { threshold: 0.12 });
    els.forEach((el) => {
      el.classList.add('reveal-armed');
      el.querySelectorAll('[data-stagger] > *').forEach((child) => child.classList.add('reveal-armed'));
      io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  // Sticky nav: gains only a hairline once it is stuck (pattern 2.5.5).
  useEffect(() => {
    const onScroll = () => setStuck((prev) => {
      const next = window.scrollY > 4;
      return prev === next ? prev : next;
    });
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // One-layer parallax on the hero stage only (pattern 2.5.4): the stage
  // drifts a few px slower than the copy as the hero leaves. Desktop only,
  // never under reduced motion.
  useEffect(() => {
    const el = heroStageRef.current;
    if (!el) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (window.innerWidth <= 900) { el.style.transform = ''; return; }
        const y = Math.min(window.scrollY, 700);
        el.style.transform = `translateY(${(y * 0.02).toFixed(1)}px)`;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);

  // How It Works: the active step is whichever one crosses the viewport
  // middle; it drives both the teal rail fill and the sticky card state.
  useEffect(() => {
    const els = document.querySelectorAll('[data-how-step]');
    if (!('IntersectionObserver' in window) || !els.length) return undefined;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) setHowStep(Number(e.target.getAttribute('data-how-step')));
      });
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="landing">
      <header className={`land-nav${stuck ? ' stuck' : ''}`}>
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
          <span className="hero-eyebrow"><span className="live-dot small">Live</span> On Aevum Testnet, agent caps enforced onchain</span>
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
            <span className="mask-line"><span style={{ animationDelay: '0.15s' }}>Pay individuals, distribute in batches, and schedule</span></span>
            <span className="mask-line"><span style={{ animationDelay: '0.27s' }}>payments with AI agents operating within limits you control.</span></span>
          </p>
          <div className="hero-cta">
            <button className="btn btn-dark btn-lg" onClick={enter} onMouseEnter={() => setReplay((r) => r + 1)}>Launch App <ArrowRight size={16} /></button>
            <a className="btn btn-ghost btn-lg" href="#features">Explore Features</a>
          </div>
          <p className="hero-tag">Prepare. Review. Relay.</p>
          <p className="fine-print">Branded claim pages with your name, logo and banner. Listed or open first-come drops, powered by RelayPay.</p>
          <div className="hero-proof">
            <div className="hero-proof-item"><strong>148/148</strong><span>Contract tests passing</span></div>
            <div className="hero-proof-item"><strong>8/8</strong><span>Attacks refused onchain</span></div>
            <div className="hero-proof-item"><strong>25/25</strong><span>Payments settled, median 5.8s</span></div>
          </div>
        </div>

        <div className="hero-stage" ref={heroStageRef}>
          <div className="hero-visual">
            <div className="hv-head">
              <span className="bracket">One batch, many recipients</span>
              <span className="live-dot small">Onchain</span>
            </div>
            <div className="hv-batch hv-layer-2">
              <div><b>Team payout batch</b><span>Reviewed and signed by the owner</span></div>
              <strong><CountUp value={525} duration={850} delay={250} /> tUSD8</strong>
            </div>
            <svg key={replay} className={`hv-lines${replay ? ' replay' : ''}`} viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true">
              <path pathLength="100" d="M150 0 C 150 22, 50 22, 50 44" />
              <path pathLength="100" d="M150 0 L 150 44" />
              <path pathLength="100" d="M150 0 C 150 22, 250 22, 250 44" />
            </svg>
            <div className="hv-recipients">
              <div className="hv-recipient" style={{ animationDelay: '0.55s' }}><span>Design</span><b><CountUp value={250} duration={800} delay={550} /> tUSD8</b></div>
              <div className="hv-recipient" style={{ animationDelay: '0.63s' }}><span>Development</span><b><CountUp value={175} duration={800} delay={630} /> tUSD8</b></div>
              <div className="hv-recipient" style={{ animationDelay: '0.71s' }}><span>Content</span><b><CountUp value={100} duration={800} delay={710} /> tUSD8</b></div>
            </div>
            <div className="hv-foot hv-layer-3">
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
              <div className="proof-stat"><strong>148/148</strong><span>Contract tests passing</span></div>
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
        <FeatureShowcase />
        <div className="proof-strip">
          <div className="proof-strip-item"><strong><CountUp value={2} duration={800} /></strong><span>Contracts verified onchain</span></div>
          <div className="proof-strip-item"><strong><CountUp value={40} duration={800} suffix="/40" /></strong><span>Contract tests passing</span></div>
          <div className="proof-strip-item"><strong>1st</strong><span>Batch paid onchain</span></div>
          <div className="proof-strip-links">
            <a href={addressUrl(RELAYPAY_ADDRESS)} target="_blank" rel="noreferrer">Verified on the explorer <ExternalLink size={12} /></a>
            <a href={txUrl(FIRST_BATCH_TX)} target="_blank" rel="noreferrer">View a real transaction <ExternalLink size={12} /></a>
          </div>
        </div>
      </section>

      <section className="how reveal" id="how">
        <span className="bracket">02, How it works</span>
        <div className="how-layout">
          <div className="how-card" aria-hidden="true">
            <div className={`how-state${howStep === 0 ? ' active' : ''}`}>
              <div className="mock-batch"><div><b>Team payout batch</b><span>Built by hand, by CSV, or in words</span></div><strong>525 tUSD8</strong></div>
              <div className="mock-rows">
                <div className="mock-row"><span>Design</span><b>250 tUSD8</b></div>
                <div className="mock-row"><span>Development</span><b>175 tUSD8</b></div>
                <div className="mock-row"><span>Content</span><b>100 tUSD8</b></div>
              </div>
            </div>
            <div className={`how-state${howStep === 1 ? ' active' : ''}`}>
              <div className="mock-rows">
                <div className="mock-row"><span><CheckCircle2 size={15} /> 3 recipients checked</span><b>OK</b></div>
                <div className="mock-row"><span><CheckCircle2 size={15} /> Total and balance after</span><b>525 tUSD8</b></div>
                <div className="mock-row"><span><CheckCircle2 size={15} /> Caps and deadlines shown</span><b>OK</b></div>
              </div>
              <div className="mock-foot"><ShieldCheck size={14} /> Nothing moves on a summary</div>
            </div>
            <div className={`how-state${howStep === 2 ? ' active' : ''}`}>
              <div className="mock-batch"><div><b>Batch paid</b><span>One signature, one transaction</span></div><strong>525 tUSD8</strong></div>
              <div className="mock-rows">
                <div className="mock-row"><span>Or scheduled</span><b>Agent pays at the due time</b></div>
                <div className="mock-row"><span>Or dropped</span><b>Recipients claim by link</b></div>
              </div>
              <div className="mock-foot"><CheckCircle2 size={14} /> The agent can never change its limits</div>
            </div>
          </div>
          <div className="how-steps">
            <span className="how-rail" aria-hidden="true">
              <span className="how-rail-fill" style={{ height: `${((howStep + 1) / HOW_STEPS.length) * 100}%` }} />
            </span>
            {HOW_STEPS.map((s, i) => (
              <div className={`how-step${howStep === i ? ' active' : ''}`} key={s.title} data-how-step={i}>
                <span className="step-num">0{i + 1}</span>
                <b>{s.title}</b>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="security reveal">
        <span className="bracket">03, Security</span>
        <div className="security-clusters">
          <div className="security-cluster" data-stagger>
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
          <div className="security-cluster" data-stagger>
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

// View transition system (Part 2, pattern 2.3.2): exits are mandatory.
// The old view fades and drops over 140ms, then the new view mounts and
// rises in over 240ms with a short child stagger. Total under 300ms.
function ViewSwap({ viewKey, children }) {
  const childrenRef = useRef(children);
  childrenRef.current = children;
  const displayKeyRef = useRef(viewKey);
  const [display, setDisplay] = useState({ key: viewKey, children });
  const [phase, setPhase] = useState('in');

  useEffect(() => {
    if (viewKey === displayKeyRef.current) return undefined;
    setPhase('out');
    const t = setTimeout(() => {
      displayKeyRef.current = viewKey;
      setDisplay({ key: viewKey, children: childrenRef.current });
      setPhase('in');
    }, 140);
    return () => clearTimeout(t);
  }, [viewKey]);

  const live = viewKey === display.key;
  return (
    <div className={`view-swap ${phase}`} key={display.key}>
      {live ? children : display.children}
    </div>
  );
}

// Sections that live only in the wheel (also reachable from the
// Dashboard quick actions). The bar itself carries the main six.
const WHEEL_ONLY = ['csv', 'paylink'];

// Locker-dial tick: a tiny WebAudio click, created lazily on the first
// user gesture. Sound is a bonus, never a blocker.
let tickCtx = null;
function playTick() {
  try {
    if (!tickCtx) tickCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (tickCtx.state === 'suspended') tickCtx.resume();
    const t = tickCtx.currentTime;
    const osc = tickCtx.createOscillator();
    const gain = tickCtx.createGain();
    osc.type = 'square';
    osc.frequency.value = 1900;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.05, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(gain);
    gain.connect(tickCtx.destination);
    osc.start(t);
    osc.stop(t + 0.05);
  } catch { /* audio unavailable, the wheel still works */ }
}

// GTA-style radial wheel (Haroon's design, 2026-12-08): every section
// sits on a ring around a hub. Spin the dial by drag, mouse wheel or
// arrow keys; each step ticks like a locker dial AND switches the
// page behind the wheel live, no hub press needed (Haroon's follow-up
// the same night). Clicking a segment jumps straight to it and
// closes; the hub, Esc, the X or the backdrop just close the wheel.
function WheelMenu({ view, go, onClose }) {
  const items = NAV_ITEMS;
  const step = 360 / items.length;
  const startIdx = Math.max(0, items.findIndex((i) => i.key === view));
  const [active, setActive] = useState(startIdx);
  const [rotation, setRotation] = useState(-startIdx * step);
  const [dragging, setDragging] = useState(false);
  const overlayRef = useRef(null);
  const dragRef = useRef(null);
  const wheelAccRef = useRef(0);
  const activeRef = useRef(active);
  activeRef.current = active;

  const select = (idx) => {
    const n = items.length;
    const norm = ((idx % n) + n) % n;
    if (norm !== activeRef.current) {
      playTick();
      go(items[norm].key);
    }
    setActive(norm);
    setRotation(-norm * step + 360 * Math.round((rotation + norm * step) / 360));
  };
  const spin = (dir) => {
    const next = activeRef.current + dir;
    playTick();
    const n = items.length;
    const norm = ((next % n) + n) % n;
    setActive(norm);
    setRotation((r) => r - dir * step);
    go(items[norm].key);
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); spin(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); spin(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      wheelAccRef.current += e.deltaY;
      while (wheelAccRef.current >= 50) { wheelAccRef.current -= 50; spin(1); }
      while (wheelAccRef.current <= -50) { wheelAccRef.current += 50; spin(-1); }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const angleOf = (e, el) => {
    const r = el.getBoundingClientRect();
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
  };
  const onPointerDown = (e) => {
    if (e.target.closest('.wheel-seg') || e.target.closest('.wheel-hub') || e.target.closest('.wheel-close')) return;
    dragRef.current = { angle: angleOf(e, e.currentTarget), rotation };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    let delta = angleOf(e, e.currentTarget) - d.angle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    const rot = d.rotation + delta;
    setRotation(rot);
    const idx = Math.round(-rot / step);
    const n = items.length;
    const norm = ((idx % n) + n) % n;
    if (norm !== activeRef.current) { playTick(); setActive(norm); go(items[norm].key); }
  };
  const onPointerUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    setRotation(-activeRef.current * step + 360 * Math.round((rotation + activeRef.current * step) / 360));
  };

  const ActiveIcon = items[active].icon;
  return (
    <div className="wheel-overlay" ref={overlayRef} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        className={`wheel${dragging ? ' dragging' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        role="menu"
        aria-label="All sections"
      >
        <div className="wheel-dial" aria-hidden="true" />
        <div className="wheel-ticks" style={{ transform: `rotate(${rotation}deg)` }} aria-hidden="true" />
        <span className="wheel-notch" aria-hidden="true" />
        {items.map((item, i) => {
          const a = i * step + rotation;
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              className={`wheel-seg${i === active ? ' active' : ''}${item.key === view ? ' current' : ''}`}
              style={{ transform: `rotate(${a}deg) translateY(calc(var(--wheel-r) * -1)) rotate(${-a}deg)` }}
              onClick={() => { if (i === active) onClose(); else { select(i); onClose(); } }}
              aria-label={item.label}
            >
              <Icon size={21} />
            </button>
          );
        })}
        <button type="button" className="wheel-hub" onClick={onClose}>
          <ActiveIcon size={22} />
          <span className="wheel-hub-label">{items[active].label}</span>
          <span className="wheel-hub-hint">Tap to close</span>
        </button>
        <button type="button" className="wheel-close" onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>
      <p className="wheel-tip">Spin to switch pages live, or click a section</p>
    </div>
  );
}

// Ledra top bar: brand left, a centred pill nav on a light grey track
// (the active item rides a white pill that glides, the Part 2 sliding
// indicator adapted), utilities right. No sidebar anywhere. The bar
// carries the main sections; a round More button at its end opens the
// radial wheel with every section (Haroon's design, 2026-12-08).
function TopBar({ view, go, onHome }) {
  const itemRefs = useRef({});
  const [pill, setPill] = useState({ left: 0, width: 0, opacity: 0 });
  const [wheelOpen, setWheelOpen] = useState(false);
  const barItems = NAV_ITEMS.filter((i) => !WHEEL_ONLY.includes(i.key));

  const measure = () => {
    const el = itemRefs.current[view];
    if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth, opacity: 1 });
    else setPill((p) => ({ ...p, opacity: 0 }));
  };
  useLayoutEffect(measure, [view]);
  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  return (
    <header className="app-topbar">
      <button className="topbar-brand" onClick={onHome} title="Back to home">
        <Brand />
      </button>
      <div className="pill-nav-wrap">
      <nav className="pill-nav" aria-label="Sections">
        <div className="pill-nav-inner">
          <span
            className="pill-nav-pill"
            style={{ transform: `translateX(${pill.left}px)`, width: pill.width, opacity: pill.opacity }}
            aria-hidden="true"
          />
          {barItems.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              ref={(el) => { itemRefs.current[key] = el; }}
              className={`pill-nav-item${view === key ? ' active' : ''}`}
              onClick={() => go(key)}
              aria-current={view === key ? 'page' : undefined}
            >
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>
      </nav>
      <button
        type="button"
        className={`pill-nav-more${WHEEL_ONLY.includes(view) ? ' has-active' : ''}`}
        onClick={(e) => { e.currentTarget.blur(); setWheelOpen(true); }}
        aria-label="More sections"
        title="All sections"
      >
        <MoreHorizontal size={17} />
      </button>
      </div>
      {wheelOpen && createPortal(
        <WheelMenu view={view} go={go} onClose={() => setWheelOpen(false)} />,
        document.body,
      )}
      <div className="topbar-utils">
        <span className="network-pill"><span className="live-dot small" /> Aevum Testnet</span>
        <a className="topbar-contract mono" href={addressUrl(RELAYPAY_ADDRESS)} target="_blank" rel="noreferrer">
          {short(RELAYPAY_ADDRESS)} <ExternalLink size={11} />
        </a>
        <WalletButton />
      </div>
    </header>
  );
}

function TabBar({ view, go }) {
  return (
    <nav className="tabbar" aria-label="Main sections">
      {TAB_ITEMS.map(({ key, label, icon: Icon, centre }) => (
        centre ? (
          <button
            key={key}
            className={`tabbar-centre${view === key ? ' active' : ''}`}
            onClick={() => go(key)}
            aria-label={label}
            aria-current={view === key ? 'page' : undefined}
          >
            <span className="tabbar-centre-circle"><Icon size={22} /></span>
            <span className="tabbar-label">{label}</span>
          </button>
        ) : (
          <button
            key={key}
            className={`tabbar-item${view === key ? ' active' : ''}`}
            onClick={() => go(key)}
            aria-current={view === key ? 'page' : undefined}
          >
            <Icon size={21} />
            <span className="tabbar-label">{label}</span>
          </button>
        )
      ))}
    </nav>
  );
}

export default function App() {
  const claimMatch = useMemo(() => {
    const m = window.location.hash.match(/^#claim\/(\d+)/);
    return m ? m[1] : null;
  }, []);
  const openClaimMatch = useMemo(() => {
    const m = window.location.hash.match(/^#openclaim\/(\d+)/);
    return m ? m[1] : null;
  }, []);
  const payLink = useMemo(() => parsePayLink(window.location.hash), []);
  const [inApp, setInApp] = useState(false);
  const [view, setView] = useState('dashboard');
  const [flowState, setFlowState] = useState(null); // { flow, rows, from }
  const [flowClosing, setFlowClosing] = useState(false);
  const [result, setResult] = useState(null);
  const { rows: draftRows } = useDraft();

  if (payLink !== null) return <Pay link={payLink} />;
  if (claimMatch !== null) return <Claim dropId={claimMatch} />;
  if (openClaimMatch !== null) return <OpenClaim dropId={openClaimMatch} />;
  if (!inApp) return <Landing enter={() => setInApp(true)} />;

  const go = (key) => { setView(key); setFlowState(null); setFlowClosing(false); setResult(null); };

  const startFlow = (flow, rowsOverride) => {
    const source = rowsOverride ?? draftRows;
    const snapshot = source.map((r) => ({ ...r }));
    setFlowState({ flow, rows: snapshot, from: view });
    setFlowClosing(false);
    setResult(null);
  };

  // The Review drawer always animates out (200ms) before it unmounts.
  const closeFlow = (after) => {
    setFlowClosing(true);
    setTimeout(() => {
      setFlowState(null);
      setFlowClosing(false);
      if (after) after();
    }, 200);
  };

  return (
    <div className="app-shell">
      <TopBar view={view} go={go} onHome={() => setInApp(false)} />

      <main className="workspace">
        <ViewSwap viewKey={result ? 'success' : view}>
          {result ? (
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
              {view === 'paylink' && <PayLink />}
            </>
          )}
        </ViewSwap>

        {flowState && (
          <>
            <div className={`review-scrim${flowClosing ? ' closing' : ''}`} onClick={() => closeFlow()} />
            <div className={`review-drawer${flowClosing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-label="Review and sign">
              <Review
                flow={flowState.flow}
                rows={flowState.rows}
                onBack={() => closeFlow()}
                onDone={(res) => closeFlow(() => setResult(res))}
              />
            </div>
          </>
        )}
      </main>

      <TabBar view={view} go={go} />
    </div>
  );
}
