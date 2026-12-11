# RelayPay, judging evidence map

**Measured numbers:** 163/163 Foundry tests passing. Attack runs: 8 of 8 refused onchain on tUSD8, then 15 of 15 refused with 0 succeeded on the RPT test contract ([PROOF.md](PROOF.md)). Soak runs: 25/25 settled median 5,846 ms, then 200/200 settled median 6,476 ms. 2 contracts deployed
and explorer-verified on Aevum Testnet (chain 44005). 8 app sections,
every payment flow behind a Review screen. Agent payments bounded by
onchain caps (per-batch, total, expiry) the agent cannot change. A full
committee pool cycle settled onchain, and a missed-goal pool refunded
every contributor in full. Machine-readable evidence per claim:
[evidence/](evidence/).

Every claim below links to something a judge can open and check. Anything
not yet proven is marked PENDING instead of being dressed up.

## Judges in 2 minutes

1. Live app: https://relaypay-tau.vercel.app/ Spin the section wheel,
   all eight sections are one gesture away.
2. Demo (3:07): https://youtu.be/sHNF6xP5PdI Every action is a real
   Aevum Testnet transaction.
3. Proof table in README.md: batch, agent-executed schedule, escrow drop,
   each explorer-linked.
4. This file: rubric map below, then evidence per criterion.

## Rubric map

| Criterion | Evidence |
| --- | --- |
| Real-world utility | 8 sections in live app; batch, schedule, pools, pay link, drops, each with explorer proof below |
| UX and presentation | Radial section wheel, Review screen before every signature, 3:07 demo |
| Demo | 3:07 main cut plus 6:27 chaptered walkthrough, all real transactions |
| Documentation | README, this evidence map, POOLS-RUN.md, contracts/DEPLOY.md |
| Technical execution | 2 explorer-verified contracts, 163/163 Foundry tests, onchain agent caps, custody model below |
| Innovation | Agent executes scheduled batches inside caps it cannot change; committee pools cover a missed cycle from the defaulter's own deposit |
| Completeness | Eight working sections, public Pay and Claim pages, no dead ends |
| Ecosystem fit | Built on Aevum Testnet tUSD8 end to end, explorer-verified, honest limits stated |

## Real-world utility

RelayPay is a stablecoin payment app for the ways people actually pay each
other: team payroll and freelancer payouts (batch), recurring obligations
(scheduled agent payments), group saving (committee and goal pools), and
getting paid by link (Pay Link: a fixed-amount or payer-decides link the
payer settles straight to your wallet in one signature).

- Live app: https://relaypay-tau.vercel.app/
- First real batch payment on Aevum Testnet, paid through the live app:
  https://explorer-test.qday.info/tx/0x279266faf1704e739e4c9db5dbaa361de604cabb45cda174fe32c98ec922428f
- Batch paid live in the demo video (3 recipients, 0.02 tUSD8 each, one
  signature), 9 Dec 2026:
  https://explorer-test.qday.info/tx/0xac30a939fbe2b6fe4ab3c9667edf952cdb33ad1d2b5178125fdffaaa4824fa47

## User experience and presentation (15 points)

- One app, eight pages: Dashboard, Bulk Pay, CSV Upload, AI Draft,
  Scheduled Payments, RelayPools, RelayDrops, Pay Link. A radial section
  wheel switches pages live as it spins, so every section is one gesture
  away.
- Every payment flow passes a Review screen before any signature:
  recipients, amounts, totals, caps and deadlines are shown first.
  Nothing moves on a summary.
- The AI page drafts a batch from plain words (Groq). The AI never pays
  and never signs; the owner reviews and signs every payment.

## Demo (10 points)

- Demo video (3:07): https://youtu.be/sHNF6xP5PdI
  Full 6:27 walkthrough with chapters: https://youtu.be/pB9vvxWRKaQ
  Everything in it is a real transaction on Aevum Testnet, recorded in
  the live app: batch payment, CSV import, AI draft, a scheduled batch
  the agent executes on its own, explorer proof of that execution,
  RelayPools, Pay Link, and a RelayDrops drop created and locked in
  escrow.
- Live Demo Day, 15 Dec: the app stays deployed and open; the flows below
  can be run live in the call.

## Documentation (10 points)

- README with architecture, network table and status log: ./README.md
- Contract deploy notes, including the Remix route: ./contracts/DEPLOY.md
- Machine-readable evidence, one JSON per claim (tx hashes, explorer
  URLs, expected onchain result, how to verify): ./evidence/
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
- Tests: 163 of 163 Foundry tests passing (86 payments, 62 pools, 15 open drops, including fuzz and edge-case suites).
  Run them: `cd contracts && forge test`
- Agent safety model: the scheduled-payments agent acts only inside
  onchain caps (per-batch cap, total cap, expiry) set by the owner in the
  contract. The agent can never change its own limits. Cancel and revoke
  are one transaction each.
- Custody: batch and scheduled funds stay in the owner's wallet and move
  by allowance at execution; the contract never holds them. RelayDrops is
  the one escrow, by design, and unclaimed funds return to the giver after
  the deadline. The AI drafts batches only; it holds no keys, never signs,
  never pays.
- Scheduled execution proof (agent pays a due batch on its own): DONE,
  7 Dec 2026. A batch of 3 payments of 0.02 tUSD8 (0.06 total) was
  reviewed and scheduled in the live app; the runner executed it at the
  due time with no further signature, inside the onchain caps.
  Schedule creation tx:
  https://explorer-test.qday.info/tx/0xf03ce3205af0716c5cea2046d2899cf34c2241a78e307f60296214928547ebb6
  Agent execution tx:
  https://explorer-test.qday.info/tx/0x4d6a84b35ffaf55fc30dc513f05f23d9a33849455a11da3a099a444b4ba3ca67
  The schedule reads Executed onchain with all 3 recipients paid.
- The same flow, end to end in the demo video, 9 Dec 2026: Schedule #1
  (2 recipients, 0.02 tUSD8 each) created in the app, then executed by
  the agent with no further signature.
  Schedule creation tx:
  https://explorer-test.qday.info/tx/0xb750d03d1d970342ff085cd1fc3a677e0d5ce916f142a30bb5403bb9cbe61ce1
  Agent execution tx:
  https://explorer-test.qday.info/tx/0xf29bb22f5c777e571b271b058c8d9a20fd69162b055adca84d4ce62fd64ad847
- RelayDrops proof, created live in the demo video, 9 Dec 2026: 0.01
  tUSD8 locked in escrow for one recipient, claimable from the link
  https://relaypay-tau.vercel.app/#claim/0
  Drop creation tx:
  https://explorer-test.qday.info/tx/0x6311d5829fa96f5e24143e867f394aca9abef49ef7d393674e5f198fe38d66f2

## What makes RelayPools different

Committee pools with a locked deposit: a missed cycle is covered from
the member's own deposit, so the pot pays in full. A member whose deposit
runs out is removed and recorded as a defaulter onchain. Most ROSCA
entries in this challenge record defaulters without covering the miss;
RelayPools covers it.

- RelayPools full run (every tx linked): ./POOLS-RUN.md, completed
  7-8 Dec 2026. The committee pool ran a full cycle: all 3 members
  joined with signed consent and locked deposits, all 3 contributed,
  and the third contribution settled the 0.03 tUSD8 pot to the cycle
  recipient onchain. The goal pool exercised the missed-goal path: the
  deadline passed at 0.02 of 0.03 collected, the creator closed it, and
  both contributors withdrew their full refunds from the contract.

## Verify it yourself

Every command below was run against the live RPC before being written
here. Amounts are tUSD8 base units (6 decimals), so 20000 = 0.02 tUSD8.

```bash
RPC=https://rpc-test.qday.info
RP=0x2E98ceB86D7601FD417D2937D1DcB543C12B7196
POOL=0x01cF8C908eBC6b908E22bCb941eC008BE6D85B7e
OWNER=0xa04C24A33Dd54cE8142319FEccDd9602C5D1AAaE

# Chain and contracts are live; both report token() = tUSD8
cast chain-id --rpc-url $RPC
# 44005
cast call $RP "token()(address)" --rpc-url $RPC
cast call $POOL "token()(address)" --rpc-url $RPC
# both: 0x456569838f1d43009A91ebA4263147Afd7233483
cast code $RP --rpc-url $RPC   # non-empty bytecode

# Schedule #1 from the demo: status 1 = Executed, total 40000, 2 x 20000 paid
cast call $RP "getSchedule(uint256)(address,uint256,uint256,uint8,address[],uint256[])" 1 --rpc-url $RPC
# Agent caps live in the contract: agent, perBatchCap, totalCap, spent, validUntil
cast call $RP "agentInfo(address)(address,uint256,uint256,uint256,uint256)" $OWNER --rpc-url $RPC

# Drop #0: giver, total 10000, claimedTotal, claimDeadline, closed, recipients
cast call $RP "getDrop(uint256)(address,uint256,uint256,uint256,bool,address[])" 0 --rpc-url $RPC
cast call $RP "allocationOf(uint256,address)(uint256)" 0 0xc8233b063b90AF45Ad0a6599206c0e9aef4958FB --rpc-url $RPC
# 10000

# Pools: committee pool 0 settled cycle 0 (currentCycle reads 1, 3 of 3 joined)
cast call $POOL "poolCount()(uint256)" --rpc-url $RPC
cast call $POOL "membersOf(uint256)(address[])" 0 --rpc-url $RPC
cast call $POOL "getPool(uint256)((address,uint8,uint8,uint256,uint256,uint256,bool,bool,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256))" 0 --rpc-url $RPC
# Goal pool 1: mode 1, status 3 (Closed after missed goal, refunds paid)
cast call $POOL "getPool(uint256)((address,uint8,uint8,uint256,uint256,uint256,bool,bool,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256))" 1 --rpc-url $RPC

# Demo batch and agent execution receipts
cast receipt 0xac30a939fbe2b6fe4ab3c9667edf952cdb33ad1d2b5178125fdffaaa4824fa47 status --rpc-url $RPC
cast receipt 0xf29bb22f5c777e571b271b058c8d9a20fd69162b055adca84d4ce62fd64ad847 status --rpc-url $RPC
# both: true

# Tests
cd contracts && forge test
# 163 tests passed, 0 failed
```

Status enums: Schedule 0 Pending, 1 Executed, 2 Cancelled, 3 Failed.
Pool mode 0 Committee, 1 Goal. Pool status 0 Forming, 1 Active,
2 Completed, 3 Closed. Verified source for both contracts is on the
explorer at their addresses above; the same source is in
`contracts/src/`. Per-claim JSON with every tx hash: [evidence/](evidence/).

## Honest limits

1. Aevum Testnet only. No mainnet deployment is claimed.
2. No ERC-8004: it is not available for external use in this program.
3. The AI drafts batches only. It holds no keys, never signs, never pays;
   the owner reviews and signs every payment.
4. Scheduled execution needs the runner online at the due time; caps are
   enforced onchain either way, and a missed window never moves funds.
5. RelayPools has run a full committee cycle and a missed-goal refund
   onchain (POOLS-RUN.md); larger pools are untested.
6. Both contracts are verified on the explorer (source published,
   5 Dec 2026), and the full source is public in this repo.
