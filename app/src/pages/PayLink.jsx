import React, { useState } from 'react';
import {
  Link2, Copy, Check, Wallet, ShieldCheck, User, Coins, Tag, Share2,
} from 'lucide-react';
import { useAccount } from 'wagmi';
import { TOKEN_SYMBOL } from '../config.js';
import { fmt, short, checksum, parseAmount } from '../lib.jsx';

// Build a payment link. The whole request travels inside the URL, in the
// same hash style as the claim links: #pay/<recipient> plus optional
// amount and label parameters. No backend, no contract, the payer's
// transfer is the proof.
export const payLinkFor = ({ to, amount, label }) => {
  const base = `${window.location.origin}${window.location.pathname}#pay/${checksum(to)}`;
  const parts = [];
  if (amount) parts.push(`amount=${encodeURIComponent(amount)}`);
  if (label) parts.push(`label=${encodeURIComponent(label)}`);
  return parts.length ? `${base}?${parts.join('&')}` : base;
};

// Workspace page: create a payment link pointing at the connected wallet.
// Fixed amount or payer decides, plus a short purpose label. The link and
// a ready share text update live as the form changes.
export default function PayLink() {
  const { address, isConnected } = useAccount();
  const [mode, setMode] = useState('fixed');
  const [amountStr, setAmountStr] = useState('');
  const [label, setLabel] = useState('');
  const [copied, setCopied] = useState('');

  const parsedAmount = parseAmount(amountStr);
  const amountValid = parsedAmount !== null && parsedAmount > 0n;
  const amountForLink = mode === 'fixed' && amountValid ? amountStr.trim() : '';
  const labelTrimmed = label.trim();

  const link = isConnected && address
    ? payLinkFor({ to: address, amount: amountForLink, label: labelTrimmed })
    : '';

  const shareText = !link
    ? ''
    : mode === 'fixed' && amountValid
      ? `Pay me ${amountStr.trim()} ${TOKEN_SYMBOL}${labelTrimmed ? ` for ${labelTrimmed}` : ''} on RelayPay: ${link}`
      : `Pay me in ${TOKEN_SYMBOL} on RelayPay${labelTrimmed ? ` for ${labelTrimmed}` : ''}: ${link}`;

  const copy = async (what, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(''), 2000);
    } catch { /* ignore */ }
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="row-chip head-chip"><Link2 size={18} /></span>
        <div>
          <h3>Create a payment link</h3>
          <p>
            One link that carries your wallet address, an amount and a purpose.
            Anyone who opens it can pay you in {TOKEN_SYMBOL} on Aevum Testnet,
            in one signature, straight to your wallet.
          </p>
        </div>
        <span className="status-pill"><Link2 size={14} /> Pay link</span>
      </div>

      {!isConnected ? (
        <div className="empty-state compact">
          <Wallet />
          <b>Connect your wallet</b>
          <span>The link points at your wallet address, so connect first and it is built for you.</span>
        </div>
      ) : (
        <div className="form-split">
          <div className="form-main">
            <div className="seg-toggle" role="tablist" aria-label="Amount mode">
              <button type="button" role="tab" aria-selected={mode === 'fixed'} className={mode === 'fixed' ? 'active' : ''} onClick={() => setMode('fixed')}>Fixed amount</button>
              <button type="button" role="tab" aria-selected={mode === 'open'} className={mode === 'open' ? 'active' : ''} onClick={() => setMode('open')}>Payer decides</button>
            </div>

            {mode === 'fixed' && (
              <label className="field-label">Amount ({TOKEN_SYMBOL})
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                />
                {amountStr.trim() !== '' && !amountValid && (
                  <span className="fine-print">Enter an amount above 0. Until then the link leaves the amount open for the payer.</span>
                )}
              </label>
            )}

            <label className="field-label">Purpose label (optional)
              <input
                type="text"
                placeholder="e.g. Design invoice"
                maxLength={80}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
              <span className="fine-print">Keep it short, it travels inside the link.</span>
            </label>

            <div className="claim-link-box">
              <span>Your payment link</span>
              <code>{link}</code>
              <button className="btn btn-primary" onClick={() => copy('link', link)}>
                {copied === 'link' ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy link</>}
              </button>
            </div>

            <div className="claim-link-box">
              <span>Share text</span>
              <code>{shareText}</code>
              <button className="btn btn-outline" onClick={() => copy('share', shareText)}>
                {copied === 'share' ? <><Check size={15} /> Copied</> : <><Share2 size={15} /> Copy share text</>}
              </button>
            </div>
          </div>

          <aside className="form-summary">
            <span className="form-summary-label">The payer sees</span>
            {mode === 'fixed' && amountValid ? (
              <strong className="form-summary-figure">{fmt(parsedAmount)} <small>{TOKEN_SYMBOL}</small></strong>
            ) : (
              <strong className="form-summary-figure">Payer decides</strong>
            )}
            <ul className="form-summary-lines">
              <li><User size={15} /> <span>Paid to <code>{short(address)}</code>, your connected wallet</span></li>
              <li><Coins size={15} /> <span>{mode === 'fixed' && amountValid
                ? <>Amount is fixed at <b>{fmt(parsedAmount)} {TOKEN_SYMBOL}</b></>
                : <>Amount is open, the payer types it on the pay page</>}</span></li>
              <li><Tag size={15} /> <span>{labelTrimmed ? <>Purpose: <b>{labelTrimmed}</b></> : <>No purpose label on this link</>}</span></li>
              <li><ShieldCheck size={15} /> <span>Anyone with this link can pay it. The payment goes straight to your wallet, nothing is held in between.</span></li>
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}
