import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { formatUnits, parseUnits, isAddress, getAddress } from 'viem';
import { TOKEN_DECIMALS, MAX_BATCH } from './config.js';

export const fmt = (value, decimals = TOKEN_DECIMALS) => {
  if (value === undefined || value === null) return '0';
  const s = formatUnits(BigInt(value), decimals);
  const [whole, frac = ''] = s.split('.');
  const trimmed = frac.replace(/0+$/, '');
  return trimmed ? `${whole}.${trimmed}` : whole;
};

export const parseAmount = (str) => {
  try {
    if (str === '' || str === null || str === undefined) return null;
    return parseUnits(String(str).trim(), TOKEN_DECIMALS);
  } catch {
    return null;
  }
};

export const short = (addr = '') =>
  addr && addr.length > 13 ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr;

export const isValidAddress = (a) => {
  try {
    return isAddress(a, { strict: false });
  } catch {
    return false;
  }
};

export const checksum = (a) => {
  try {
    return getAddress(a);
  } catch {
    return a;
  }
};

let rowSeq = 1;
export const newRow = (address = '', amount = '', label = '') => ({
  id: rowSeq++,
  address,
  amount: String(amount),
  label,
});

// Validate a batch draft. Returns { errors: Map<rowId, string>, warnings: string[], valid: boolean, total: bigint }
export function validateBatch(rows) {
  const errors = new Map();
  const warnings = [];
  let total = 0n;
  const seen = new Map();
  if (!rows.length) warnings.push('Batch is empty. Add at least one recipient.');
  if (rows.length > MAX_BATCH) {
    warnings.push(`Batch has ${rows.length} recipients, the contract allows at most ${MAX_BATCH}.`);
  }
  for (const r of rows) {
    const addr = (r.address || '').trim();
    if (!addr) {
      errors.set(r.id, 'Address is missing.');
      continue;
    }
    if (!isValidAddress(addr)) {
      errors.set(r.id, 'Not a valid address.');
      continue;
    }
    const key = addr.toLowerCase();
    if (seen.has(key)) warnings.push(`Duplicate address ${short(addr)} appears more than once.`);
    seen.set(key, true);
    const amt = parseAmount(r.amount);
    if (amt === null) errors.set(r.id, 'Amount is not a valid number.');
    else if (amt <= 0n) errors.set(r.id, 'Amount must be more than 0.');
    else total += amt;
  }
  return { errors, warnings, valid: errors.size === 0 && rows.length > 0 && rows.length <= MAX_BATCH, total };
}

// Shared CSV parser (CSV Upload page and RelayDrops use the same columns and
// the same rules): address, amount, label. Rows that cannot be used are
// skipped and reported in `issues` with the reason and the line number,
// never silently dropped. Returns { rows, issues }.
export function parseCsvText(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return { rows: [], issues: ['The file is empty.'] };
  const header = lines[0].toLowerCase();
  const hasHeader = header.includes('address') || header.includes('amount');
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const rows = [];
  const issues = [];
  dataLines.forEach((line, i) => {
    const cells = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const [address = '', amount = '', label = ''] = cells;
    const lineNo = hasHeader ? i + 2 : i + 1;
    if (!address && !amount) return;
    if (!isValidAddress(address)) {
      issues.push(`Line ${lineNo}: "${address || '(empty)'}" is not a valid address, row skipped.`);
      return;
    }
    const amt = parseAmount(amount);
    if (amt === null || amt <= 0n) {
      issues.push(`Line ${lineNo}: amount "${amount || '(empty)'}" is not a number above 0, row skipped.`);
      return;
    }
    rows.push(newRow(address, amount, label));
  });
  const seen = new Set();
  for (const r of rows) {
    const k = r.address.toLowerCase();
    if (seen.has(k)) issues.push(`Duplicate address ${r.address} appears more than once. It is kept, check before signing.`);
    seen.add(k);
  }
  return { rows, issues };
}

// Count-up figure (Part 2, patterns 2.1.2 and 2.6.4): counts once when it
// first enters view, on the house easing character, then holds. Reduced
// motion users get the final value immediately.
export function CountUp({ value, duration = 800, delay = 0, suffix = '' }) {
  const ref = useRef(null);
  const started = useRef(false);
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) { setDisplay(value); return undefined; }
    let raf = 0;
    const io = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting || started.current) return;
      started.current = true;
      io.disconnect();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setDisplay(value); return; }
      const t0 = performance.now() + delay;
      const tick = (t) => {
        const p = Math.min(1, Math.max(0, (t - t0) / duration));
        const eased = 1 - Math.pow(1 - p, 4);
        setDisplay(Math.round(value * eased));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value, duration, delay]);
  return <span ref={ref}>{display}{suffix}</span>;
}

// Animated progress ring (Ledra pass): the stroke sweeps to its value on
// mount over ~750ms on the house easing; the centre content is passed as
// children. Reduced motion is handled by the global CSS kill-switch,
// which also disables the transition, so the ring simply appears set.
export function ProgressRing({ pct = 0, size = 132, stroke = 11, color = '#0d9488', track = '#e2eae7', children }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true)));
    return () => cancelAnimationFrame(raf);
  }, []);
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={on ? c * (1 - clamped / 100) : c}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.75s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="ring-centre">{children}</div>
    </div>
  );
}

// Kite blur reveal: elements marked with [data-reveal] inside the container
// start slightly blurred (about 6px) and at low opacity, then sharpen as
// they enter the viewport, once only. Content stays visible if JS or the
// observer never runs, and the global reduced-motion CSS disables the
// transition so elements simply appear complete.
export function useBlurReveal(containerRef, deps = []) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root || !('IntersectionObserver' in window)) return undefined;
    const els = root.querySelectorAll('[data-reveal]');
    if (!els.length) return undefined;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.08 });
    els.forEach((el) => { el.classList.add('kite-armed'); io.observe(el); });
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

// ---------------------------------------------------------------------------
// Shared batch draft: one draft shared by Bulk Pay, CSV Upload, AI and
// RelayDrops, exactly like the plan's BatchDraft model.
// ---------------------------------------------------------------------------
const DraftContext = createContext(null);

export function DraftProvider({ children }) {
  const [rows, setRows] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('relaypay-draft') || 'null');
      if (saved && Array.isArray(saved.rows)) {
        rowSeq = saved.rows.reduce((m, r) => Math.max(m, r.id || 0), 0) + 1;
        return saved.rows;
      }
    } catch { /* ignore */ }
    return [newRow()];
  });
  const [source, setSource] = useState('manual');

  useEffect(() => {
    try {
      localStorage.setItem('relaypay-draft', JSON.stringify({ rows }));
    } catch { /* ignore */ }
  }, [rows]);

  const value = useMemo(
    () => ({ rows, setRows, source, setSource }),
    [rows, source],
  );
  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

export const useDraft = () => useContext(DraftContext);

// Ticking clock for countdowns (1s).
export function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function timeLeft(unixSeconds, now) {
  const diff = Number(unixSeconds) - now;
  if (diff <= 0) return 'due now';
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  if (m > 0) return `${m}m ${s}s left`;
  return `${s}s left`;
}

export const fmtDateTime = (unixSeconds) =>
  new Date(Number(unixSeconds) * 1000).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
