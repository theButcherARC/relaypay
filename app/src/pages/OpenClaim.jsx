import React, { useState } from 'react';
import { Gift, ShieldCheck, CheckCircle2, XCircle, Loader2, Wallet, Clock3, Users } from 'lucide-react';
import { useAccount, useChainId, useConnect, usePublicClient, useReadContract, useSwitchChain, useWriteContract } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { CHAIN_ID, TOKEN_SYMBOL } from '../config.js';
import { opendrops, opendropsRpt } from '../hooks.js';
import { fmt, short, useNow, timeLeft, fmtDateTime } from '../lib.jsx';

// Open first-come-first-serve claim page. Anyone can claim once per
// wallet until the spots run out or the deadline passes.
export default function OpenClaim({ dropId }) {
  const params = new URLSearchParams(window.location.hash.split('?')[1] || '');
  const customTitle = (params.get('t') || '').slice(0, 60);
  const customMessage = (params.get('m') || '').slice(0, 140);
  const themeColors = { teal: '#0d9488', ink: '#121820', violet: '#7c3aed', amber: '#d97706' };
  const themeColor = themeColors[params.get('theme')] || themeColors.teal;
  const giverName = (params.get('f') || '').slice(0, 40);
  const reason = (params.get('r') || '').slice(0, 100);
  const giverLogo = /^https:\/\//.test(params.get('logo') || '') ? params.get('logo').slice(0, 200) : '';
  const banner = /^https:\/\//.test(params.get('banner') || '') ? params.get('banner').slice(0, 200) : '';
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { connect } = useConnect();
  const { switchChain } = useSwitchChain();
  const now = useNow();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [noWallet, setNoWallet] = useState(false);
  const [bannerOk, setBannerOk] = useState(true);
  const [logoOk, setLogoOk] = useState(true);

  const isRpt = params.get('token') === 'rpt';
  const contract = isRpt ? opendropsRpt : opendrops;
  const symbol = isRpt ? 'RPT' : TOKEN_SYMBOL;
  const dropQ = useReadContract({
    ...contract, functionName: 'getOpenDrop', args: [BigInt(dropId)],
    query: { refetchInterval: 10000 },
  });
  const claimedQ = useReadContract({
    ...contract, functionName: 'hasClaimed', args: address ? [BigInt(dropId), address] : undefined,
    query: { enabled: !!address, refetchInterval: 10000 },
  });
  const d = dropQ.data ? {
    creator: dropQ.data[0], amountPerClaim: dropQ.data[1], maxClaimants: dropQ.data[2],
    claimedCount: dropQ.data[3], claimDeadline: Number(dropQ.data[4]), closed: dropQ.data[5],
  } : null;
  const spotsLeft = d ? Number(d.maxClaimants - d.claimedCount) : 0;
  const expired = d ? now > d.claimDeadline : false;
  const alreadyClaimed = claimedQ.data ?? false;

  const claim = async () => {
    setError(''); setBusy(true);
    try {
      const hash = await writeContractAsync({ ...contract, functionName: 'claim', args: [BigInt(dropId)] });
      await publicClient.waitForTransactionReceipt({ hash });
      setDone(true); dropQ.refetch(); claimedQ.refetch();
    } catch (e) {
      setError(e?.shortMessage || e?.message || 'Claim failed.');
    } finally { setBusy(false); }
  };

  return (
    <div className="claim-page">
      <header className="topbar">
        <div className="brand static"><img src="/relaypay-mark.png" alt="" /><span>RelayPay</span></div>
        <span className="network-pill"><i /> Aevum Testnet</span>
      </header>
      <main className="claim-main">
        <div className="panel narrow" style={{ borderTop: `5px solid ${themeColor}` }}>
          <div className="claim-banner" style={{ background: `linear-gradient(120deg, ${themeColor}, #14b8a6)` }}>
            <img src={banner && bannerOk ? banner : '/drop-banner.svg'} alt="" onError={() => setBannerOk(false)} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 14 }} />
          </div>
          <div className="ai-heading">
            <span>{giverLogo && logoOk ? <img src={giverLogo} alt="" onError={() => setLogoOk(false)} style={{ width: 40, height: 40, objectFit: 'contain', borderRadius: 10 }} /> : <Gift size={20} />}</span>
            <div>
              <h3>{customTitle || `Open Drop #${dropId}`}</h3>
              {giverName && <p><b>From {giverName}</b></p>}
              <p>{customMessage || 'Open drop, first come first serve. Anyone can claim once per wallet.'}</p>
              {reason && <p>Why: {reason}</p>}
            </div>
          </div>
          {dropQ.isLoading || !d ? (
            <div className="empty-state compact"><Loader2 className="spin" /><b>Reading the drop from the chain</b><span>One moment.</span></div>
          ) : (
            <>
              <div className="network-detail">
                <span>Created by</span><b className="mono">{short(d.creator)}</b>
                <span>Per claim</span><b>{fmt(d.amountPerClaim)} {symbol}</b>
                <span>Spots left</span><b>{spotsLeft} of {Number(d.maxClaimants)}</b>
                <span>Claim deadline</span><b>{fmtDateTime(d.claimDeadline)}</b>
                <span>Status</span><b>{d.closed ? 'Closed' : expired ? 'Deadline passed' : spotsLeft === 0 ? 'Sold out' : `Open, ${timeLeft(d.claimDeadline, now)}`}</b>
              </div>
              <div className="subtle-note"><ShieldCheck size={15} /> Open drop: anyone can claim, once per wallet, first come first serve. Unclaimed funds return to the creator after the deadline.</div>
              {!isConnected ? (
                <>
                  <button className="btn btn-primary full" onClick={() => { if (!window.ethereum) { setNoWallet(true); return; } connect({ connector: injected() }); }}>
                    <Wallet size={16} /> Connect wallet to claim
                  </button>
                  {noWallet && <div className="subtle-note" role="alert">No wallet found in this browser. Install <a href="https://metamask.io/download/" target="_blank" rel="noreferrer">MetaMask</a> and reload, or open this link inside your phone wallet app browser, then connect on Aevum Testnet (chain 44005).</div>}
                </>
              ) : chainId !== CHAIN_ID ? (
                <button className="btn btn-primary full" onClick={() => switchChain({ chainId: CHAIN_ID })}>Switch to Aevum Testnet</button>
              ) : done || alreadyClaimed ? (
                <div className="alert success" role="status"><CheckCircle2 size={16} /> {done ? 'Claimed. It is in your wallet.' : 'This wallet has already claimed.'}</div>
              ) : expired ? (
                <div className="alert warning" role="status"><Clock3 size={16} /> The claim deadline has passed for this drop.</div>
              ) : spotsLeft === 0 ? (
                <div className="alert warning" role="status"><Users size={16} /> All spots are claimed. This drop is sold out.</div>
              ) : (
                <button className="btn btn-primary full" onClick={claim} disabled={busy}>
                  {busy ? <><Loader2 size={16} className="spin" /> Claiming</> : <>Claim {fmt(d.amountPerClaim)} {symbol}</>}
                </button>
              )}
              {error && <div className="alert error" role="alert"><XCircle size={16} /> {error}</div>}
            </>
          )}
        </div>
        <p className="fine-print center">Powered by RelayPay on Aevum Testnet (chain {CHAIN_ID}). Testnet funds have no real value.</p>
      </main>
    </div>
  );
}
