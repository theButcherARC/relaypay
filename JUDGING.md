# RelayPay, judging evidence map

Every claim below links to something a judge can open and check. Anything
not yet proven is marked PENDING instead of being dressed up.

## Real-world utility

RelayPay is a stablecoin payment app for the ways people actually pay each
other: team payroll and freelancer payouts (batch), recurring obligations
(scheduled agent payments), and group saving (committee and goal pools).

- Live app: https://relaypay-tau.vercel.app/
- First real batch payment on Aevum Testnet, paid through the live app:
  https://explorer-test.qday.info/tx/0x279266faf1704e739e4c9db5dbaa361de604cabb45cda174fe32c98ec922428f

## User experience and presentation (15 points)

- One app, seven pages: Dashboard, Bulk Pay, CSV Upload, AI Draft,
  Scheduled Payments, RelayPools, RelayDrops.
- Every payment flow passes a Review screen before any signature:
  recipients, amounts, totals, caps and deadlines are shown first.
  Nothing moves on a summary.
- The AI page drafts a batch from plain words (Groq). The AI never pays
  and never signs; the owner reviews and signs every payment.

## Demo (10 points)

- Demo video: PENDING (script written, recording after the scheduled
  execution proof below)
- Live Demo Day, 15 Dec: the app stays deployed and open; the flows below
  can be run live in the call.

## Documentation (10 points)

- README with architecture, network table and status log: ./README.md
- Contract deploy notes, including the Remix route: ./contracts/DEPLOY.md
- This evidence map.

## Technical execution and Aevum integration

- RelayPay contract, deployed and live on Aevum Testnet (chain 44005):
  https://explorer-test.qday.info/address/0x2E98ceB86D7601FD417D2937D1DcB543C12B7196
  Deploy tx:
  https://explorer-test.qday.info/tx/0xb72fb4bb183b9dd4642685f9b94099a123656e09ed7f0184f13dc4057dba6e3c
- RelayPools contract: 0x01cF8C908eBC6b908E22bCb941eC008BE6D85B7e
  https://explorer-test.qday.info/address/0x01cF8C908eBC6b908E22bCb941eC008BE6D85B7e
  Deploy tx:
  https://explorer-test.qday.info/tx/0x5db1bffed3f4e9990d3ebe7c43d115cac89087b9b9c6f9ba35a7112b5d41b384
  (deployed 5 Dec 2026; token() verified onchain as tUSD8)
- Tests: 40 of 40 Foundry tests passing (27 payments, 13 pools).
  Run them: `cd contracts && forge test`
- Agent safety model: the scheduled-payments agent acts only inside
  onchain caps (per-batch cap, total cap, expiry) set by the owner in the
  contract. The agent can never change its own limits. Cancel and revoke
  are one transaction each.
- Scheduled execution proof (agent pays a due batch on its own): PENDING
  (runner live and polling; the onchain execution tx lands here)

## What makes RelayPools different

Committee pools with a locked deposit: a missed cycle is covered from
the member's own deposit, so the pot pays in full. A member whose deposit
runs out is removed and recorded as a defaulter onchain. Most ROSCA
entries in this challenge record defaulters without covering the miss;
RelayPools covers it.

- RelayPools full run (one committee cycle and one goal pool, every tx
  linked): PENDING (produced right after the deploy)

## Honest limits

- Aevum Testnet only. No mainnet deployment is claimed.
- No ERC-8004: it is not available for external use in this program.
- Explorer source verification will be attempted for both contracts; until
  it succeeds, the full source is public in this repo.
