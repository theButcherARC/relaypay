// RelayPay soak run: measured scale proof.
//
// Mode "batch" (default): the agent wallet sends N small batchPay
// transactions of its own tUSD8 (default 25 x 0.001 tUSD8 to the owner),
// measuring success rate, per-tx latency and gas. This proves the batch
// path under repetition with real transactions, not a simulator.
//
// Mode "schedules": the agent executes every currently due pending
// schedule inside the owner's onchain caps, timing each execution. This
// is the agent path judges care about; it needs Haroon to have created
// the schedules first (owner signature), caps renewed, runner paused so
// it does not execute them before the soak starts.
//
// Guards run before anything is sent: caps must be set, unexpired and
// naming this agent; balances and allowance must cover the run. If caps
// are expired the script aborts cleanly and prints what Haroon must renew.
//
// Usage:
//   node runner/soak-run.js                      25 batches x 0.001 tUSD8
//   node runner/soak-run.js --count 50 --amount 0.002
//   node runner/soak-run.js --mode schedules
//   node runner/soak-run.js --dry-run            guards + plan only
//
// Output: evidence/soak-run.json

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseUnits } from "viem";
import {
  ABI, CONTRACT, ERC20_ABI, EXPLORER, OWNER, STATUS, TOKEN,
  capsState, clients, evidenceDir, renewalInstructions, revertReason,
} from "./proof-common.js";

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(name);
  return i === -1 ? fallback : argv[i + 1];
};
const MODE = flag("--mode", "batch");
const COUNT = Number(flag("--count", "25"));
const AMOUNT = flag("--amount", "0.001"); // tUSD8 per batch, 6 decimals
const DRY_RUN = argv.includes("--dry-run");

const { account, publicClient, walletClient } = clients();
const agent = account.address;

async function read(address, abi, functionName, args = []) {
  return publicClient.readContract({ address, abi, functionName, args });
}

async function guards(amountBase) {
  const block = await publicClient.getBlock();
  const now = Number(block.timestamp);
  const info = await read(CONTRACT, ABI, "agentInfo", [OWNER]);
  const caps = capsState(info, now);
  const gas = await publicClient.getBalance({ address: agent });
  const agentToken = await read(TOKEN, ERC20_ABI, "balanceOf", [agent]);
  const ownerToken = await read(TOKEN, ERC20_ABI, "balanceOf", [OWNER]);
  const agentAllowance = await read(TOKEN, ERC20_ABI, "allowance", [agent, CONTRACT]);
  const ownerAllowance = await read(TOKEN, ERC20_ABI, "allowance", [OWNER, CONTRACT]);

  console.log(`contract ${CONTRACT}  owner ${OWNER}  agent ${agent}`);
  console.log(`caps: per-batch ${caps.per_batch_cap} total ${caps.total_cap} ` +
    `spent ${caps.spent} validUntil ${caps.valid_until_iso} expired=${caps.expired}`);
  console.log(`agent gas ${gas} wei, agent tUSD8 ${agentToken}, owner tUSD8 ${ownerToken}`);
  console.log(`allowance agent->contract ${agentAllowance}, owner->contract ${ownerAllowance}`);

  const problems = [];
  if (!caps.agent_set) problems.push("no agent set onchain for the owner");
  if (caps.agent_set && caps.agent.toLowerCase() !== agent.toLowerCase()) {
    problems.push(`onchain agent is ${caps.agent}, runner key is ${agent}`);
  }
  if (caps.expired) problems.push("caps expired");
  if (gas === 0n) problems.push("agent wallet has no tQDAY for gas");
  if (MODE === "batch") {
    const needed = amountBase * BigInt(COUNT);
    if (agentToken < needed) {
      problems.push(`agent tUSD8 ${agentToken} below soak total ${needed} base units; ` +
        "fund the agent wallet or lower --count/--amount");
    }
  }
  return { now, caps, gas, agentToken, ownerToken, agentAllowance, ownerAllowance, problems };
}

function stats(rows) {
  const ok = rows.filter((r) => r.status === "success");
  const latencies = ok.map((r) => r.latency_ms).sort((a, b) => a - b);
  const pick = (q) => latencies.length
    ? latencies[Math.min(latencies.length - 1, Math.floor(q * latencies.length))]
    : null;
  return {
    attempted: rows.length,
    succeeded: ok.length,
    failed: rows.length - ok.length,
    success_rate: rows.length ? ok.length / rows.length : null,
    latency_ms: {
      min: latencies[0] ?? null,
      median: pick(0.5),
      p95: pick(0.95),
      max: latencies[latencies.length - 1] ?? null,
    },
    total_gas_used: ok.reduce((sum, r) => sum + BigInt(r.gas_used), 0n).toString(),
    total_moved_base_units: ok
      .reduce((sum, r) => sum + BigInt(r.amount_base_units), 0n).toString(),
  };
}

async function soakBatch(amountBase, state) {
  const needed = amountBase * BigInt(COUNT);
  if (state.agentAllowance < needed) {
    console.log(`approving contract for ${needed} base units from agent wallet`);
    if (!DRY_RUN) {
      const hash = await walletClient.writeContract({
        address: TOKEN, abi: ERC20_ABI, functionName: "approve",
        args: [CONTRACT, needed], gas: 100000n,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      console.log(`approve tx ${hash}`);
    }
  }
  const rows = [];
  for (let i = 0; i < COUNT; i++) {
    const started = Date.now();
    try {
      if (DRY_RUN) throw new Error("dry-run");
      const hash = await walletClient.writeContract({
        address: CONTRACT, abi: ABI, functionName: "batchPay",
        args: [[OWNER], [amountBase]], gas: 300000n,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      rows.push({
        index: i, status: receipt.status, tx_hash: hash,
        explorer_url: `${EXPLORER}/tx/${hash}`,
        block: Number(receipt.blockNumber),
        gas_used: receipt.gasUsed.toString(),
        amount_base_units: amountBase.toString(),
        latency_ms: Date.now() - started,
      });
      console.log(`batch ${i + 1}/${COUNT} ${receipt.status} ${hash} ${rows[i].latency_ms}ms`);
    } catch (error) {
      if (DRY_RUN) {
        rows.push({ index: i, status: "dry-run", amount_base_units: amountBase.toString(),
          gas_used: "0", latency_ms: 0 });
      } else {
        rows.push({ index: i, status: "failed", amount_base_units: amountBase.toString(),
          gas_used: "0", latency_ms: Date.now() - started,
          error: revertReason(error) });
        console.log(`batch ${i + 1}/${COUNT} FAILED ${rows[i].error}`);
      }
    }
  }
  return rows;
}

async function soakSchedules(state) {
  const count = Number(await read(CONTRACT, ABI, "scheduleCount"));
  const due = [];
  for (let id = 0; id < count; id++) {
    const [owner, total, dueTime, status] =
      await read(CONTRACT, ABI, "getSchedule", [BigInt(id)]);
    if (STATUS[Number(status)] === "Pending" && Number(dueTime) <= state.now) {
      due.push({ id, owner, total });
    }
  }
  console.log(`due pending schedules: ${due.length} (${due.map((d) => d.id).join(", ") || "none"})`);
  if (due.length === 0) {
    console.log("Nothing to execute. Haroon: create small schedules due in " +
      "~2 minutes (caps renewed first), pause the runner, rerun --mode schedules.");
  }
  const rows = [];
  for (const schedule of due) {
    const started = Date.now();
    try {
      if (DRY_RUN) throw new Error("dry-run");
      const hash = await walletClient.writeContract({
        address: CONTRACT, abi: ABI, functionName: "executeBatchSchedule",
        args: [BigInt(schedule.id)],
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      // A schedule can land Failed (insufficient balance/allowance) without
      // reverting; read the final status so the soak never overclaims.
      const after = await read(CONTRACT, ABI, "getSchedule", [BigInt(schedule.id)]);
      const finalStatus = STATUS[Number(after[3])] ?? String(after[3]);
      rows.push({
        schedule_id: schedule.id,
        status: receipt.status === "success" && finalStatus === "Executed"
          ? "success" : "failed",
        schedule_final_status: finalStatus,
        tx_hash: hash, explorer_url: `${EXPLORER}/tx/${hash}`,
        block: Number(receipt.blockNumber),
        gas_used: receipt.gasUsed.toString(),
        amount_base_units: schedule.total.toString(),
        latency_ms: Date.now() - started,
      });
      console.log(`schedule ${schedule.id} ${rows[rows.length - 1].status} ` +
        `(${finalStatus}) ${hash} ${rows[rows.length - 1].latency_ms}ms`);
    } catch (error) {
      if (DRY_RUN) {
        rows.push({ schedule_id: schedule.id, status: "dry-run",
          amount_base_units: schedule.total.toString(), gas_used: "0", latency_ms: 0 });
      } else {
        rows.push({ schedule_id: schedule.id, status: "failed",
          amount_base_units: schedule.total.toString(), gas_used: "0",
          latency_ms: Date.now() - started, error: revertReason(error) });
        console.log(`schedule ${schedule.id} FAILED ${rows[rows.length - 1].error}`);
      }
    }
  }
  return rows;
}

async function main() {
  if (!["batch", "schedules"].includes(MODE)) {
    console.error(`unknown --mode ${MODE}, use batch or schedules`);
    process.exit(1);
  }
  const amountBase = parseUnits(AMOUNT, 6);
  const state = await guards(amountBase);

  if (state.problems.length > 0) {
    console.log("\nABORT, guards failed:");
    for (const p of state.problems) console.log(`- ${p}`);
    console.log("\n" + renewalInstructions());
    process.exit(3);
  }
  console.log(`\nsoak mode=${MODE}` +
    (MODE === "batch" ? ` count=${COUNT} amount=${AMOUNT} tUSD8` : "") +
    (DRY_RUN ? " (dry run, nothing sent)" : ""));

  const started = Date.now();
  const rows = MODE === "batch"
    ? await soakBatch(amountBase, state)
    : await soakSchedules(state);
  const summary = stats(rows);

  const report = {
    claim: MODE === "batch"
      ? "Repeated batch payments settle on Aevum Testnet at the measured " +
        "success rate and latency below, every row a real transaction."
      : "The agent executes due scheduled batches inside onchain caps at " +
        "the measured success rate and latency below, every row a real transaction.",
    chain: "Aevum Testnet", chain_id: 44005,
    contract: CONTRACT,
    contract_explorer_url: `${EXPLORER}/address/${CONTRACT}`,
    owner: OWNER, agent, mode: MODE,
    generated_at: new Date().toISOString(),
    caps_at_run: state.caps,
    parameters: MODE === "batch"
      ? { count: COUNT, amount_tusd8_per_batch: AMOUNT, recipient: OWNER }
      : { source: "all due pending schedules at run start" },
    wall_time_ms: Date.now() - started,
    summary, rows,
    how_to_verify: [
      "Open any row explorer_url: BatchPaid or BatchScheduleExecuted event, status Success.",
      "Re-run: node runner/soak-run.js" + (MODE === "schedules" ? " --mode schedules" : ""),
    ],
  };

  if (!DRY_RUN) {
    mkdirSync(evidenceDir, { recursive: true });
    const out = join(evidenceDir, "soak-run.json");
    writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
    console.log(`wrote ${out}`);
  }
  console.log(`\nattempted ${summary.attempted} succeeded ${summary.succeeded} ` +
    `failed ${summary.failed} success_rate ${summary.success_rate} ` +
    `median ${summary.latency_ms.median}ms p95 ${summary.latency_ms.p95}ms`);
  if (summary.failed > 0) process.exit(2);
}

main().catch((error) => {
  console.error(`fatal: ${error.shortMessage || error.message}`);
  process.exit(1);
});
