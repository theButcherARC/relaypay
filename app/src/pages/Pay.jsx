import React, { useState } from 'react';
import {
  Link2, ShieldCheck, CheckCircle2, XCircle, Loader2, Wallet, ExternalLink,
} from 'lucide-react';
import { useAccount, useChainId, useConnect, usePublicClient, useSwitchChain, useWriteContract } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { CHAIN_ID, TOKEN_SYMBOL, txUrl } from '../config.js';
import { tusd8, useTokenBalance } from '../hooks.js';
import { fmt, short, checksum, parseAmount, isValidAddress } from '../lib.jsx';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

// Payment links carry the whole request in the hash, in the same style as
// the claim links: #pay/<recipient> with optional amount and label query
// parameters inside the hash. Returns null when the hash is not a pay
// link at all, and a params object (possibly incomplete) when it is one.
export function parsePayLink(hash) {
  if (!hash || !(hash === '#pay' || hash.startsWith('#pay/') || hash.startsWith('#pay?'))) return null;
  const m = hash.match(/^#pay(?:\/([^?]*))?(?:\?([\s\S]*))?$/);
  if (!m) return { to: '', amount: '', label: '' };
  const params = new URLSearchParams(m[2] || '');
  return {
    to: (m[1] || '').trim(),
    amount: (params.get('amount') || '').trim(),
    label: (params.get('label') || '').trim(),
  };
}

// Public pay page for RelayPay payment links. It shows the request first:
// who gets paid, how much, what for. Only then does it offer the Pay
// button, which is a direct tUSD8 transfer in one signature. The
// transaction is the receipt, and it links to the explorer.
export default function Pay({ link }) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { connect } = useConnect();
  const { switchChain } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const balanceQ = useTokenBalance(address);
  const [openStr, setOpenStr] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState('');
  const [noWallet, setNoWallet] = useState(false);

  const to = link?.to || '';
  const fixedStr = link?.amount || '';
  const label = link?.label || '';

  const recipientValid = isValidAddress(to) && to.toLowerCase() !== ZERO_ADDRESS;
  const fixedAmount = fixedStr ? parseAmount(fixedStr) : null;
  const fixedValid = !fixedStr || (fixedAmount !== null && fixedAmount > 0n);
  const linkValid = recipientValid && fixedValid;

  const amount = fixedStr ? fixedAmount : parseAmount(openStr);
  const balance = balanceQ.data;
  const overBalance = balance !== undefined && amount !== null && amount > balance;
  const canPay = isConnected && chainId === CHAIN_ID && amount !== null && amount > 0n && !overBalance && !busy;

  const pay = async () => {
    setError('');
    setBusy(true);
    try {
      const hash = await writeContractAsync({ ...tusd8, functionName: 'transfer', args: [checksum(to), amount] });
      await publicClient.waitForTransactionReceipt({ hash });
      setReceipt({ hash, amount });
      balanceQ.refetch();
    } catch (e) {
      setError(e?.shortMessage || e?.message || 'Payment failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="claim-page">
      <header className="topbar">
        <div className="brand static">
          <img src="/relaypay-mark.png" alt="" />
          <span>RelayPay</span>
        </div>
        <span className="network-pill"><i /> Aevum Testnet</span>
      </header>

      <main className="claim-main">
        <div className="panel narrow">
          <div className="ai-heading">
            <span><Link2 size={20} /></span>
            <div>
              <h3>Payment request</h3>
              <p>Someone shared this RelayPay link with you. Check the request, then pay in one signature.</p>
            </div>
          </div>

          {!linkValid ? (
            <div className="empty-state compact">
              <Link2 />
              <b>This payment link is not complete</b>
              <span>It is missing a valid recipient address, or the amount in it is not a valid number. Ask the sender to copy the full link from RelayPay and share it again.</span>
            </div>
          ) : receipt ? (
            <div className="success-panel">
              <svg className="drawn-check" width="54" height="54" viewBox="0 0 52 52" aria-hidden="true">
                <circle cx="26" cy="26" r="24" />
                <path d="M16 27 L23 34 L37 19" />
              </svg>
              <h3>Payment sent</h3>
              <p>
                {fmt(receipt.amount)} {TOKEN_SYMBOL} sent to {short(to)}
                {label ? <> for {label}</> : ''}. The transaction is your receipt.
              </p>
              <a className="btn btn-outline" href={txUrl(receipt.hash)} target="_blank" rel="noreferrer">
                View transaction on the explorer <ExternalLink size={15} />
              </a>
            </div>
          ) : (
            <>
              <div className="network-detail">
                <span>Paid to</span><b className="mono">{short(to)}</b>
                <span>Amount</span><b>{fixedStr ? `${fmt(fixedAmount)} ${TOKEN_SYMBOL}` : 'You choose'}</b>
                {label && <><span>Purpose</span><b>{label}</b></>}
                <span>Network</span><b>Aevum Testnet</b>
              </div>

              <div className="subtle-note"><ShieldCheck size={15} /> The payment goes straight from your wallet to the recipient. Anyone with this link can pay it.</div>

              {fixedStr ? (
                <div className="claim-amount">
                  <span>Amount to pay</span>
                  <strong>{fmt(fixedAmount)} {TOKEN_SYMBOL}</strong>
                </div>
              ) : (
                <label className="field-label">Amount to pay ({TOKEN_SYMBOL})
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={openStr}
                    onChange={(e) => setOpenStr(e.target.value)}
                  />
                  {openStr.trim() !== '' && (amount === null || amount <= 0n) && (
                    <span className="fine-print">Enter an amount above 0.</span>
                  )}
                </label>
              )}

              {!isConnected ? (
                <>
                  <button className="btn btn-primary full" onClick={() => { if (!window.ethereum) { setNoWallet(true); return; } connect({ connector: injected() }); }}>
                    <Wallet size={16} /> Connect wallet to pay
                  </button>
                  {noWallet && (
                    <div className="subtle-note" role="alert">
                      No wallet found in this browser. Install <a href="https://metamask.io/download/" target="_blank" rel="noreferrer">MetaMask</a> and reload, or open this link inside your phone wallet app browser (MetaMask or Trust Wallet), then connect on Aevum Testnet (chain 44005).
                    </div>
                  )}
                </>
              ) : chainId !== CHAIN_ID ? (
                <button className="btn btn-primary full" onClick={() => switchChain({ chainId: CHAIN_ID })}>
                  Switch to Aevum Testnet
                </button>
              ) : (
                <>
                  <button className="btn btn-primary full" onClick={pay} disabled={!canPay}>
                    {busy
                      ? <><Loader2 size={16} className="spin" /> Paying</>
                      : <>Pay {amount !== null && amount > 0n ? `${fmt(amount)} ${TOKEN_SYMBOL}` : ''}</>}
                  </button>
                  {balance !== undefined && (
                    <div className="subtle-note"><CheckCircle2 size={15} /> Your balance is {fmt(balance)} {TOKEN_SYMBOL}.</div>
                  )}
                  {overBalance && (
                    <div className="alert warning" role="status"><XCircle size={16} /> That is more than your {TOKEN_SYMBOL} balance.</div>
                  )}
                </>
              )}
              {error && <div className="alert error" role="alert"><XCircle size={16} /> {error}</div>}
            </>
          )}
        </div>
        <p className="fine-print center">RelayPay on Aevum Testnet (chain {CHAIN_ID}). Testnet funds have no real value.</p>
      </main>
    </div>
  );
}
