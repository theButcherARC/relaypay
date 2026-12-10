# RelayPay, stablecoin payments for humans and AI agents

> Prepare. Review. Relay.
> Built for Aevum Builder Challenge #1 (QDay) on DoraHacks.
> Build window: 16 Nov to 11 Dec 2026. All code in this repo was written inside that window.

**Live app:** https://relaypay-tau.vercel.app/
**Demo video (3:07, every action a real Aevum Testnet transaction):** https://youtu.be/sHNF6xP5PdI
**Full 6:27 walkthrough with chapters:** https://youtu.be/pB9vvxWRKaQ
**BUIDL:** https://dorahacks.io/build/53682
**Judging notes with full proof list:** [JUDGING.md](JUDGING.md)
**Machine-readable evidence (one JSON per claim):** [evidence/](evidence/)

**Hard numbers:** 2 contracts deployed and explorer-verified on Aevum
Testnet (chain 44005), 148 of 148 Foundry tests passing, 8 app sections,
every payment flow behind a Review screen, agent payments bounded by
onchain caps the agent cannot change.

## Judges in 2 minutes

1. Open the live app. Spin the section wheel: Dashboard, Bulk Pay, CSV
   Upload, AI Draft, Scheduled Payments, RelayPools, Pay Link, RelayDrops.
2. Watch the 3:07 demo. Every action in it is a real testnet transaction.
3. Check the proof table below on the explorer: batch in one signature,
   scheduled batch executed by the agent inside its caps with no second
   signature, drop locked in escrow with a claim link.
4. Read [JUDGING.md](JUDGING.md): rubric map, trust model, honest limits.

| Proof | Transaction |
| --- | --- |
| Batch paid, 3 recipients, one signature | [0xac30a939...](https://explorer-test.qday.info/tx/0xac30a939fbe2b6fe4ab3c9667edf952cdb33ad1d2b5178125fdffaaa4824fa47) |
| Scheduled batch executed by agent inside caps, no second signature | [0xf29bb22f...](https://explorer-test.qday.info/tx/0xf29bb22f5c777e571b271b058c8d9a20fd69162b055adca84d4ce62fd64ad847) |
| Drop created in escrow with claim link | [0x6311d582...](https://explorer-test.qday.info/tx/0x6311d5829fa96f5e24143e867f394aca9abef49ef7d393674e5f198fe38d66f2) |

## Screenshots

| Dashboard | Section wheel |
| --- | --- |
| ![Dashboard](docs/screenshots/dash-top.png) | ![Section wheel](docs/screenshots/wheel-open.png) |
| Bulk Pay | RelayDrops |
| ![Bulk Pay](docs/screenshots/bulkpay.png) | ![RelayDrops](docs/screenshots/drops.png) |

## Problem

Paying people in stablecoins is still one transfer at a time, and paying
through an AI agent today means either handing the agent your keys or
signing again at the exact moment the payment is due. RelayPay fixes both
on Aevum Testnet: build a batch once, then pay it now, or schedule the
whole batch and let an agent pay it at due time inside caps you set.

## What it does

Eight sections, one radial wheel to move between them:

- **Dashboard** - tUSD8 balance, network status, upcoming scheduled
  batches, recent activity from contract events, agent permission summary.
- **Bulk Pay** - build a batch by hand (address + amount rows), review, sign once.
- **CSV Upload** - upload a CSV, invalid rows are flagged with reasons,
  clean rows become a batch.
- **AI** - describe a batch in plain words, the AI drafts it, you edit,
  review and sign. The AI never pays and never signs.
- **Scheduled Payments** - put a schedule on a whole batch. At due time
  the agent pays it automatically, no second signature, inside onchain
  caps (per-batch cap, total cap, expiry). Cancel a schedule or revoke
  the agent at any time.
- **RelayPools** - group pools with the rules frozen in the contract at
  creation. Committee pools rotate the pot like the committee (ROSCA)
  system: everyone pays the same amount each cycle, one member takes the
  pot in turn, joining is a signed consent recorded onchain, and a locked
  deposit covers a missed cycle (a member whose deposit runs out is
  removed and recorded as a defaulter onchain). Goal pools collect
  toward one target with fixed or flexible contributions; the refund
  setting chosen at creation decides what happens if the deadline passes
  before the goal is reached.
- **RelayDrops** - the reverse of Bulk Pay. The giver locks a total into
  contract escrow for a list of wallets and shares a claim page. Each
  listed wallet claims its own amount, once. Anything unclaimed returns
  to the giver after the claim deadline, so funds are never wasted on
  dead wallets.
- **Pay Link** - create a payment link with a fixed amount, or let the
  payer decide, and share it anywhere. The payer pays straight to your
  wallet in one signature, no account needed on either side.

Every flow passes a Review screen before any signature: recipients,
amounts, total, and sanity checks (balance, duplicates, new payees, cap
headroom for schedules).

## How scheduling works

1. The owner sets an agent permission onchain: `setAgent` with a
   per-batch cap, a total cap and an expiry. Caps live in the contract,
   not in the runner, so the runner cannot exceed them.
2. The owner creates a batch in the app and schedules it:
   `createBatchSchedule` stores the whole batch onchain. Caps are checked
   at creation, so a schedule that could never execute is never created.
3. A small runner watches `dueScheduleIds()`. When a batch is due, it
   calls `executeBatchSchedule`. The contract re-checks everything, then
   pays from the owner's wallet via allowance. Funds are never in the
   contract's custody.
4. If the owner's balance or allowance is gone at due time, the schedule
   is marked `Failed` with a reason onchain instead of paying partially.

## Architecture

```
contracts/   Solidity + Foundry, EVM Shanghai
  src/RelayPay.sol    batchPay, setAgent, revokeAgent,
                      createBatchSchedule, executeBatchSchedule,
                      cancelSchedule, views for app and runner
  src/RelayPools.sol  committee and goal pools: createCommitteePool,
                      createGoalPool, joinPool (consent), contribute,
                      markMissed, closeGoalPool, withdrawRefund
  test/               148 Foundry tests, dependency-free (forge test)
runner/      Node + viem poller that executes due schedules (see its README)
evidence/    machine-readable proof, one JSON per claim (txs + verify steps)
app/         React + Vite frontend, wagmi + viem (design per brand kit v1.0)
```

## Network (verified 16 Nov 2026)

| Item | Value |
| --- | --- |
| Chain | Aevum Testnet |
| Chain ID | 44005 (`0xabe5`) |
| RPC | https://rpc-test.qday.info |
| Explorer | https://explorer-test.qday.info (Blockscout) |
| Token | tUSD8, `0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals |
| Gas token | tQDAY (testnet) |

Contract address: `0x2E98ceB86D7601FD417D2937D1DcB543C12B7196`
([explorer](https://explorer-test.qday.info/address/0x2E98ceB86D7601FD417D2937D1DcB543C12B7196)),
deployed 20 Nov 2026, deploy tx
`0xb72fb4bb183b9dd4642685f9b94099a123656e09ed7f0184f13dc4057dba6e3c`.
RelayPools address: `0x01cF8C908eBC6b908E22bCb941eC008BE6D85B7e`,
deployed 5 Dec 2026, deploy tx
`0x5db1bffed3f4e9990d3ebe7c43d115cac89087b9b9c6f9ba35a7112b5d41b384`.
Both contracts are verified on the explorer (source published, 5 Dec
2026): RelayPay and RelayPools show as verified at their addresses
above. The full source is also in this repo under `contracts/src/`.

## Real-world utility

- Freelancer and team payroll: one batch, one signature, or scheduled
  for payday with the agent paying inside caps.
- Merchant and supplier payments: a batch built from a CSV of invoices,
  scheduled for the due date.
- Agent workflows: an AI agent executes due batches inside limits its
  owner set, with a full onchain audit trail and revoke at any time.

## Setup

```bash
# Contracts and tests
cd contracts && forge test

# Frontend (once the app lands in app/)
cd app && npm install && npm run dev
```

## Submission

- Hackathon: https://dorahacks.io/hackathon/qday
- Prize pool: $1,500 USDT (1st $800 / 2nd $500 / 3rd $200)
- Deadline: 11 Dec 2026, 1:00 PM PKT. Our submit target: 9 Dec 2026.

## Status

- Day 1 (16 Nov): network and token verified, repo and scaffold set up.
- 19 Nov: renamed AevumPay to RelayPay, brand kit v1.0 locked, frontend
  design prototype received as the design reference.
- Contract phase: `RelayPay.sol` written, 27 Foundry tests passing,
  including the RelayDrops functions (escrow drops + claims) that were
  added to the plan on 19 Nov, all before the testnet deploy so the
  deployed contract will not need to change.
- 20 Nov: contract deployed to Aevum Testnet at
  `0x2E98ceB86D7601FD417D2937D1DcB543C12B7196` and verified live via
  RPC (code present, `token()` returns tUSD8). Runner code is ready and
  goes live once the agent wallet exists. Frontend is next.
- 5 Dec: RelayPools added as the third headline feature (Pools,
  Payments, Schedules). `RelayPools.sol` written with 13 Foundry tests
  (148 of 148 across both contracts), the RelayPools page is live in the
  app, and the pools contract deployment is in progress.
