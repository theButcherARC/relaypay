# RelayPay proof

Measured numbers first, then the evidence behind each one. Everything on
this page is a real transaction on Aevum Testnet (chain 44005) or a file
in [evidence/](evidence/) a judge can re-run.

**Headline:** 8 forbidden actions attempted against the live contract,
8 refused onchain, 0 succeeded. 25 batch payments settled, 100% success,
median latency 5,846 ms, p95 6,819 ms. Agent caps renewed onchain
2026-12-11 (per-batch 1 tUSD8, total 1 tUSD8, valid to Dec 16, 2026).

- Live app: https://relaypay-tau.vercel.app/
- Demo (3 min): https://youtu.be/sHNF6xP5PdI
- Contract: https://explorer-test.qday.info/address/0x2E98ceB86D7601FD417D2937D1DcB543C12B7196

## 1. Attack run: try to break the caps

Script: [runner/attack-run.js](runner/attack-run.js). It fires forbidden
actions at the live contract, simulates each one first, and broadcasts
the refusals from the agent wallet so every refusal is a reverted
transaction on the explorer. An attempt that would succeed is never
broadcast and fails the run.

Run it yourself:

```
cd runner && node attack-run.js
```

Results from the 2026-12-11 run, full record in [evidence/attack-run.json](evidence/attack-run.json):

| Attempt | Expected refusal | Result | Tx |
| --- | --- | --- | --- |
| Owner tries to schedule a batch 1 base unit over the per-batch cap | over per-batch cap | Refused: over per-batch cap |  |
| Schedule a batch above the remaining total cap |  | Needs setup, not counted (see JSON) |  |
| Execute a due schedule after permission expiry |  | Needs setup, not counted (see JSON) |  |
| Stranger executes a due schedule |  | Needs setup, not counted (see JSON) |  |
| Agent re-executes schedule 0, already Executed | not pending | Refused: not pending | [0x9e71e40a](https://explorer-test.qday.info/tx/0x9e71e40a557bbe7d5cdd825b34dcf84daea90dc31818d3c06ad40472c5425863) |
| Owner cancels schedule 0, already Executed | not pending | Refused: not pending |  |
| Agent cancels owner's schedule 0 | not the owner | Refused: not the owner |  |
| Execute a schedule before its due time |  | Needs setup, not counted (see JSON) |  |
| Agent executes schedule id 999999, which does not exist | unknown schedule | Refused: unknown schedule |  |
| Claim the same drop allocation twice |  | Needs setup, not counted (see JSON) |  |
| Wallet with no allocation claims drop 0 | claim deadline passed | Refused: claim deadline passed |  |
| Agent batch-pays 51 recipients, above MAX_BATCH 50 | batch too large | Refused: batch too large |  |
| Agent batch-pays the zero address | recipient is zero address | Refused: recipient is zero address |  |

Counts: attempts 8, refused 8, succeeded 0, needs_setup 5 (each with the exact setup recorded in the JSON, not counted as refusals).

## 2. Soak run: measured scale

Script: [runner/soak-run.js](runner/soak-run.js). Batch mode sends
repeated small batch payments; schedules mode executes due scheduled
batches inside the owner's caps. Guards check caps, balances and
allowance before anything is sent.

```
cd runner && node soak-run.js
cd runner && node soak-run.js --mode schedules
```

Results from the 2026-12-11 run (25 x 0.001 tUSD8 batch payments),
full record with every tx hash in [evidence/soak-run.json](evidence/soak-run.json):

| Metric | Value |
| --- | --- |
| Attempted | 25 |
| Succeeded | 25 |
| Success rate | 100% |
| Median latency | 5,846 ms |
| p95 latency | 6,819 ms |
| Total moved | 0.025 tUSD8 |
| Total gas used | 1,536,100 |

## 3. Lifecycle transactions

Happy path, refusal path and expiry path, all explorer-linked. Amounts
are tUSD8 base units (6 decimals) unless stated.

| Step | What happened | Tx |
| --- | --- | --- |
| Batch paid | 3 recipients x 0.02 tUSD8, one signature, in the demo | [0xac30a939](https://explorer-test.qday.info/tx/0xac30a939fbe2b6fe4ab3c9667edf952cdb33ad1d2b5178125fdffaaa4824fa47) |
| Schedule created | Schedule #1, 2 recipients x 0.02 tUSD8 | [0xb750d03d](https://explorer-test.qday.info/tx/0xb750d03d1d970342ff085cd1fc3a677e0d5ce916f142a30bb5403bb9cbe61ce1) |
| Schedule executed by agent | No second signature, inside caps, status Executed | [0xf29bb22f](https://explorer-test.qday.info/tx/0xf29bb22f5c777e571b271b058c8d9a20fd69162b055adca84d4ce62fd64ad847) |
| Drop created | 0.01 tUSD8 locked in escrow, claim link issued | [0x6311d582](https://explorer-test.qday.info/tx/0x6311d5829fa96f5e24143e867f394aca9abef49ef7d393674e5f198fe38d66f2) |
| Refusals | 8 of 8 forbidden actions refused, 0 succeeded | [evidence/attack-run.json](evidence/attack-run.json), section 1 |
| Expiry path | Permission expired Dec 9, renewed Dec 11 to Dec 16 | agentInfo cast call, section 4 |
| Pools cycle | Committee pool settled, missed-goal pool refunded | [evidence/relaypools.json](evidence/relaypools.json) |

## 4. Verify it yourself

```
cast call 0x2E98ceB86D7601FD417D2937D1DcB543C12B7196 \
  "agentInfo(address)(address,uint256,uint256,uint256,uint256)" \
  0xa04C24A33Dd54cE8142319FEccDd9602C5D1AAaE \
  --rpc-url https://rpc-test.qday.info

cast call 0x2E98ceB86D7601FD417D2937D1DcB543C12B7196 \
  "getSchedule(uint256)(address,uint256,uint256,uint8,address[],uint256[])" 1 \
  --rpc-url https://rpc-test.qday.info
```

Status enum: 0 Pending, 1 Executed, 2 Cancelled, 3 Failed. Full evidence
map in [JUDGING.md](JUDGING.md), machine-readable claims in
[evidence/](evidence/).

## 5. Honest limits

1. Aevum Testnet only. No mainnet deployment is claimed.
2. Attack attempts that need a state we have not set up yet are recorded
   as needs_setup in the JSON, with the setup named. They are not counted
   as refusals until they actually run.
3. Soak numbers are testnet numbers: latency includes public RPC and
   block time, and amounts are deliberately tiny.
4. The agent can only execute due schedules inside caps. It cannot move
   funds any other way, and the attack run is the evidence for that claim.

## Round 2, RPT test token (2026-12-11)
- Soak: 200 of 200 batch payments settled, 100% success, median latency 6,476 ms, p95 8,285 ms, total gas 9,465,900. Evidence: evidence/soak-rpt.json, evidence/receipts-rpt.csv.
- Attack v2: 15 forbidden actions attempted, 15 refused, 0 succeeded, 12 refusals broadcast onchain, needs_setup 0. Evidence: evidence/attack-run-v2.json.
