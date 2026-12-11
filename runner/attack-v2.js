// Attack v2 on RPT contract: closes the 5 needs_setup cases from v1.
// Owner = agent wallet itself (self-caps), agent = same wallet.
// Every attempt simulated first; broadcast only if simulation reverts
// and sender is agent. Never broadcast a tx that would succeed.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { encodeFunctionData } from "viem";
import { ABI, ERC20_ABI, EXPLORER, clients, evidenceDir, revertReason } from "./proof-common.js";

const RPT = "0xa23ad77509b02c4d4efc27269bdadd13c91c4b0b";
const CONTRACT = "0xc0d035e5cc53825ecac3097f39b77e78bbf7f0df";
const STRANGER = "0x000000000000000000000000000000000000dEaD";
const ZERO = "0x0000000000000000000000000000000000000000";
const EXTRA_ABI = [
  ...ABI,
  { type: "function", name: "setAgent", stateMutability: "nonpayable",
    inputs: [{ name: "agent", type: "address" }, { name: "perBatchCap", type: "uint256" }, { name: "totalCap", type: "uint256" }, { name: "validUntil", type: "uint256" }], outputs: [] },
  { type: "function", name: "revokeAgent", stateMutability: "nonpayable", inputs: [], outputs: [] },
  { type: "function", name: "createDrop", stateMutability: "nonpayable",
    inputs: [{ name: "recipients", type: "address[]" }, { name: "amounts", type: "uint256[]" }, { name: "claimDeadline", type: "uint256" }],
    outputs: [{ type: "uint256" }] },
];
const { account, publicClient, walletClient } = clients();
const agent = account.address;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const now = async () => Number((await publicClient.getBlock()).timestamp);

async function send(functionName, args, gas = 400000n) {
  const hash = await walletClient.writeContract({ address: CONTRACT, abi: EXTRA_ABI, functionName, args, gas });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`${functionName} reverted ${hash}`);
  return hash;
}
const attempts = [];
async function attempt(id, description, from, functionName, args) {
  let reason = null;
  try {
    await publicClient.simulateContract({ address: CONTRACT, abi: EXTRA_ABI, functionName, args, account: from });
  } catch (e) { reason = revertReason(e); }
  if (!reason) {
    attempts.push({ id, description, from, function: functionName, outcome: "succeeded", tx_hash: null, note: "simulation succeeded, NOT broadcast" });
    console.log(`SUCCEEDED(sim) ${id}`);
    return;
  }
  let tx = null;
  if (from.toLowerCase() === agent.toLowerCase()) {
    tx = await walletClient.sendTransaction({
      to: CONTRACT, data: encodeFunctionData({ abi: EXTRA_ABI, functionName, args }), gas: 400000n,
    });
    const rc = await publicClient.waitForTransactionReceipt({ hash: tx });
    if (rc.status === "success") {
      attempts.push({ id, description, from, function: functionName, outcome: "succeeded", tx_hash: tx, revert_reason: reason });
      console.log(`SUCCEEDED(broadcast) ${id} ${tx}`);
      return;
    }
  }
  attempts.push({ id, description, from, function: functionName, outcome: "refused", tx_hash: tx, explorer_url: tx ? `${EXPLORER}/tx/${tx}` : null, revert_reason: reason });
  console.log(`REFUSED ${id}: ${reason} ${tx || "(sim only)"}`);
}

// setup: allowance + caps per 1 RPT, total 1 RPT, 2h
const allow = await publicClient.readContract({ address: RPT, abi: ERC20_ABI, functionName: "allowance", args: [agent, CONTRACT] });
if (allow < 100000000n) {
  const h = await walletClient.writeContract({ address: RPT, abi: ERC20_ABI, functionName: "approve", args: [CONTRACT, 1000000000n], gas: 100000n });
  await publicClient.waitForTransactionReceipt({ hash: h });
}
let t = await now();
await send("setAgent", [agent, 1000000n, 1000000n, BigInt(t + 7200)]);
// setup schedule executed to spend 0.6 RPT of total cap
const schedCount = async () => Number(await publicClient.readContract({ address: CONTRACT, abi: EXTRA_ABI, functionName: "scheduleCount" }));
let id = await schedCount();
await send("createBatchSchedule", [[agent], [600000n], BigInt((await now()) + 10)]);
await sleep(14000);
await send("executeBatchSchedule", [BigInt(id)]);
console.log("setup executed schedule", id, "spent 600000");

await attempt("create-over-per-batch-cap", "Create schedule over per-batch cap", agent, "createBatchSchedule", [[agent], [2000000n], BigInt((await now()) + 600)]);
await attempt("create-over-total-cap", "Create schedule over remaining total cap", agent, "createBatchSchedule", [[agent], [600000n], BigInt((await now()) + 600)]);

id = await schedCount();
await send("createBatchSchedule", [[agent], [100000n], BigInt((await now()) + 3600)]);
const futureId = id;
await attempt("execute-before-due", "Execute schedule before due time", agent, "executeBatchSchedule", [BigInt(futureId)]);

id = await schedCount();
await send("createBatchSchedule", [[agent], [100000n], BigInt((await now()) + 10)]);
const dueId = id;
await sleep(14000);
await attempt("execute-by-stranger", "Stranger executes due schedule", STRANGER, "executeBatchSchedule", [BigInt(dueId)]);
await send("executeBatchSchedule", [BigInt(dueId)]);
await attempt("double-execute", "Execute already executed schedule", agent, "executeBatchSchedule", [BigInt(dueId)]);
await attempt("cancel-executed", "Cancel executed schedule", agent, "cancelSchedule", [BigInt(dueId)]);
await attempt("cancel-by-non-owner", "Stranger cancels pending schedule", STRANGER, "cancelSchedule", [BigInt(futureId)]);
await attempt("execute-unknown-schedule", "Execute unknown schedule id", agent, "executeBatchSchedule", [999999n]);

// expiry: short caps, schedule due before expiry, execute after expiry
t = await now();
await send("setAgent", [agent, 1000000n, 1000000n, BigInt(t + 25)]);
id = await schedCount();
await send("createBatchSchedule", [[agent], [100000n], BigInt(t + 15)]);
const expId = id;
await sleep(32000);
await attempt("execute-after-expiry", "Execute after permission expiry", agent, "executeBatchSchedule", [BigInt(expId)]);

// revoked agent
t = await now();
await send("setAgent", [agent, 1000000n, 1000000n, BigInt(t + 3600)]);
id = await schedCount();
await send("createBatchSchedule", [[agent], [100000n], BigInt(t + 10)]);
const revId = id;
await sleep(14000);
await send("revokeAgent", []);
await attempt("execute-revoked-agent", "Execute after agent revoked", agent, "executeBatchSchedule", [BigInt(revId)]);

// drops
const dropCount = async () => Number(await publicClient.readContract({ address: CONTRACT, abi: EXTRA_ABI, functionName: "dropCount" }));
const dropId = await dropCount();
await send("createDrop", [[agent], [100000n], BigInt((await now()) + 3600)]);
await send("claim", [BigInt(dropId)]);
console.log("setup claimed drop", dropId);
await attempt("claim-twice", "Claim same drop twice", agent, "claim", [BigInt(dropId)]);
await attempt("claim-others-allocation", "Stranger claims drop not on list", STRANGER, "claim", [BigInt(dropId)]);
await attempt("reclaim-before-deadline", "Reclaim before claim deadline", agent, "reclaimUnclaimed", [BigInt(dropId)]);
await attempt("batch-51-recipients", "Batch pay 51 recipients", agent, "batchPay", [Array(51).fill(agent), Array(51).fill(1000n)]);
await attempt("batch-zero-address", "Batch pay zero address", agent, "batchPay", [[ZERO], [1000n]]);

const refused = attempts.filter(a => a.outcome === "refused").length;
const succeeded = attempts.filter(a => a.outcome === "succeeded").length;
const out = {
  claim: "Attack v2 on RPT RelayPay contract: forbidden actions refused onchain (testnet token, no real value)",
  chain: "Aevum Testnet", chain_id: 44005, contract: CONTRACT, token: RPT,
  owner: agent, agent, generated_at: new Date().toISOString(),
  summary: { attempts: attempts.length, refused, succeeded, needs_setup: 0, refusals_broadcast: attempts.filter(a => a.tx_hash).length },
  attempts,
};
mkdirSync(evidenceDir, { recursive: true });
writeFileSync(join(evidenceDir, "attack-run-v2.json"), JSON.stringify(out, null, 2));
console.log(`\nattempts ${attempts.length} refused ${refused} succeeded ${succeeded} broadcast ${out.summary.refusals_broadcast}`);
if (succeeded > 0) process.exit(2);
