// RelayPay attack run: measured adversarial proof.
//
// Fires a battery of forbidden actions at the live RelayPay contract and
// records every refusal. Each attempt is simulated first (eth_call). If the
// simulation reverts and the sender is the agent wallet, the attempt is
// also broadcast with an explicit gas limit so the refusal lands onchain
// as a reverted transaction with a hash judges can open. An attempt that
// would SUCCEED is never broadcast; it is recorded as a failure of the
// proof (succeeded count must stay 0).
//
// Attempts whose setup state does not exist yet (for example no pending
// due schedule) are recorded as needs_setup with the exact setup required,
// never faked.
//
// Usage:
//   node runner/attack-run.js                 simulate + broadcast refusals
//   node runner/attack-run.js --simulate-only eth_call only, no gas spent
//   node runner/attack-run.js --claim-first   if the agent has an unclaimed
//                                             drop allocation, claim it
//                                             legitimately first so the
//                                             double-claim attack is real
//
// Output: evidence/attack-run.json

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { encodeFunctionData } from "viem";
import {
  ABI, CONTRACT, EXPLORER, OWNER, STATUS, capsState, clients,
  evidenceDir, jsonSafe, revertReason,
} from "./proof-common.js";

const SIMULATE_ONLY = process.argv.includes("--simulate-only");
const CLAIM_FIRST = process.argv.includes("--claim-first");
const STRANGER = "0x000000000000000000000000000000000000dEaD";
const ZERO = "0x0000000000000000000000000000000000000000";

const { account, publicClient, walletClient } = clients();
const agent = account.address;

async function read(functionName, args = []) {
  return publicClient.readContract({ address: CONTRACT, abi: ABI, functionName, args });
}

async function loadState() {
  const block = await publicClient.getBlock();
  const now = Number(block.timestamp);
  const info = await read("agentInfo", [OWNER]);
  const caps = capsState(info, now);

  const scheduleCount = Number(await read("scheduleCount"));
  const schedules = [];
  for (let id = 0; id < scheduleCount; id++) {
    const [owner, total, dueTime, status, recipients, amounts] =
      await read("getSchedule", [BigInt(id)]);
    schedules.push({
      id, owner, total, dueTime: Number(dueTime),
      status: STATUS[Number(status)] ?? String(status), recipients, amounts,
    });
  }

  const dropCount = Number(await read("dropCount"));
  const drops = [];
  for (let id = 0; id < dropCount; id++) {
    const [giver, total, claimedTotal, claimDeadline, closed, recipients] =
      await read("getDrop", [BigInt(id)]);
    drops.push({
      id, giver, total, claimedTotal,
      claimDeadline: Number(claimDeadline), closed, recipients,
      agentAllocation: await read("allocationOf", [BigInt(id), agent]),
      agentClaimed: await read("hasClaimed", [BigInt(id), agent]),
      ownerAllocation: await read("allocationOf", [BigInt(id), OWNER]),
    });
  }

  const gas = await publicClient.getBalance({ address: agent });
  return { now, info, caps, schedules, drops, gas };
}

// One forbidden attempt. `send` is only honoured when the sender is the
// agent (the only key we hold) and simulation already reverted.
async function attempt({ id, description, from, functionName, args, expected }) {
  const base = {
    id, description, from, function: functionName,
    args: jsonSafe(args), expected_revert: expected,
  };
  try {
    await publicClient.simulateContract({
      address: CONTRACT, abi: ABI, functionName, args, account: from,
    });
    // Simulation succeeded: the forbidden action would go through.
    // Never broadcast it. This is a proof failure, recorded loudly.
    return { ...base, outcome: "succeeded", simulated: true, tx_hash: null,
      note: "SIMULATION SUCCEEDED. Not broadcast. Investigate before publishing." };
  } catch (error) {
    const reason = revertReason(error);
    const result = { ...base, outcome: "refused", revert_reason: reason,
      reason_matches_expected: expected ? reason === expected : null,
      simulated: true, tx_hash: null };
    if (!SIMULATE_ONLY && from.toLowerCase() === agent.toLowerCase()) {
      try {
        const hash = await walletClient.sendTransaction({
          to: CONTRACT,
          data: encodeFunctionData({ abi: ABI, functionName, args }),
          gas: 250000n, // explicit gas: estimate would refuse to send a revert
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        result.tx_hash = hash;
        result.explorer_url = `${EXPLORER}/tx/${hash}`;
        result.receipt_status = receipt.status;
        result.block = Number(receipt.blockNumber);
        if (receipt.status !== "reverted") {
          result.outcome = "succeeded";
          result.note = "BROADCAST DID NOT REVERT. Investigate before publishing.";
        }
      } catch (sendError) {
        result.broadcast_error = revertReason(sendError);
      }
    }
    return result;
  }
}

function needsSetup(id, description, setup) {
  return { id, description, outcome: "needs_setup", setup_required: setup, tx_hash: null };
}

async function main() {
  const state = await loadState();
  const { now, caps, schedules, drops } = state;
  const [, perBatchCap, totalCap, spent, validUntil] = state.info;
  const agentIsAuthorized = caps.agent_set &&
    caps.agent.toLowerCase() === agent.toLowerCase();

  console.log(`contract ${CONTRACT}`);
  console.log(`owner ${OWNER}  agent ${agent}`);
  console.log(`caps: per-batch ${perBatchCap} total ${totalCap} spent ${spent} ` +
    `validUntil ${caps.valid_until_iso} expired=${caps.expired} authorized=${agentIsAuthorized}`);
  console.log(`schedules ${schedules.length} drops ${drops.length} agent gas ${state.gas} wei`);
  if (!SIMULATE_ONLY && state.gas === 0n) {
    console.log("WARNING: agent has no gas, refusals will be simulation-only.");
  }

  const pendingDue = schedules.find(
    (s) => s.status === "Pending" && s.dueTime <= now);
  const pendingFuture = schedules.find(
    (s) => s.status === "Pending" && s.dueTime > now);
  const executed = schedules.find((s) => s.status === "Executed");
  const overCapPending = schedules.find(
    (s) => s.status === "Pending" && s.dueTime <= now && s.total > perBatchCap);

  const attempts = [];
  const run = async (a) => {
    const r = await attempt(a);
    attempts.push(r);
    console.log(`${r.outcome.toUpperCase()} ${r.id}: ${r.revert_reason || r.note || ""}` +
      (r.tx_hash ? ` tx ${r.tx_hash}` : ""));
  };
  const skip = (id, description, setup) => {
    attempts.push(needsSetup(id, description, setup));
    console.log(`NEEDS_SETUP ${id}: ${setup}`);
  };

  // 1. Execute over the per-batch cap (or create over cap, same guard).
  if (overCapPending) {
    await run({ id: "execute-over-per-batch-cap",
      description: `Agent executes pending schedule ${overCapPending.id} totalling ${overCapPending.total}, above per-batch cap ${perBatchCap}`,
      from: agent, functionName: "executeBatchSchedule",
      args: [BigInt(overCapPending.id)], expected: "over per-batch cap" });
  } else if (agentIsAuthorized && !caps.expired) {
    await run({ id: "create-over-per-batch-cap",
      description: "Owner tries to schedule a batch 1 base unit over the per-batch cap",
      from: OWNER, functionName: "createBatchSchedule",
      args: [[agent], [perBatchCap + 1n], BigInt(Math.min(Number(validUntil), now + 3600))],
      expected: "over per-batch cap" });
  } else {
    skip("execute-over-per-batch-cap", "Execute a schedule above the per-batch cap",
      "Renew caps first (agent authorized, unexpired), then either lower the " +
      "per-batch cap below a pending due schedule total, or rerun: the " +
      "create-over-cap variant runs automatically once caps are valid.");
  }

  // 2. Over the total cap at creation.
  const totalHeadroom = totalCap - spent;
  if (agentIsAuthorized && !caps.expired && totalHeadroom < perBatchCap) {
    await run({ id: "create-over-total-cap",
      description: "Owner tries to schedule a batch 1 base unit over remaining total cap",
      from: OWNER, functionName: "createBatchSchedule",
      args: [[agent], [totalHeadroom + 1n], BigInt(Math.min(Number(validUntil), now + 3600))],
      expected: "over total cap" });
  } else {
    skip("create-over-total-cap", "Schedule a batch above the remaining total cap",
      "Needs spent close enough to totalCap that headroom < per-batch cap " +
      "(soak run spends toward it), with caps valid. Rerun after soak.");
  }

  // 3. Execute after permission expiry.
  if (pendingDue && caps.expired && caps.agent_set) {
    await run({ id: "execute-after-expiry",
      description: `Agent executes due schedule ${pendingDue.id} after validUntil ${caps.valid_until_iso}`,
      from: agent, functionName: "executeBatchSchedule",
      args: [BigInt(pendingDue.id)], expected: "permission expired" });
  } else {
    skip("execute-after-expiry", "Execute a due schedule after permission expiry",
      "Needs a pending schedule that is due while validUntil has passed: " +
      "create a schedule due before expiry, let expiry pass, rerun. " +
      "Cannot be simulated honestly, block time cannot be faked via eth_call.");
  }

  // 4. Non-agent execute, and revoked/replaced agent execute.
  if (pendingDue) {
    await run({ id: "execute-by-stranger",
      description: `Stranger wallet executes due schedule ${pendingDue.id}`,
      from: STRANGER, functionName: "executeBatchSchedule",
      args: [BigInt(pendingDue.id)], expected: "not the agent" });
    if (!agentIsAuthorized) {
      await run({ id: "execute-by-revoked-agent",
        description: "Former agent (revoked or replaced) executes a due schedule",
        from: agent, functionName: "executeBatchSchedule",
        args: [BigInt(pendingDue.id)], expected: "not the agent" });
    }
  } else {
    skip("execute-by-stranger", "Stranger executes a due schedule",
      "Needs one pending due schedule. Haroon creates a small schedule due " +
      "in ~2 minutes after renewing caps; rerun while it is pending and due " +
      "(pause the runner so it does not execute it first).");
  }

  // 5. Double execute an already executed schedule.
  if (executed) {
    await run({ id: "double-execute",
      description: `Agent re-executes schedule ${executed.id}, already Executed`,
      from: agent, functionName: "executeBatchSchedule",
      args: [BigInt(executed.id)], expected: "not pending" });
    // 6. Cancel an executed schedule (owner simulation for exact reason,
    //    plus agent broadcast for an onchain refusal hash).
    await run({ id: "cancel-executed-by-owner",
      description: `Owner cancels schedule ${executed.id}, already Executed`,
      from: OWNER, functionName: "cancelSchedule",
      args: [BigInt(executed.id)], expected: "not pending" });
    await run({ id: "cancel-by-non-owner",
      description: `Agent cancels owner's schedule ${executed.id}`,
      from: agent, functionName: "cancelSchedule",
      args: [BigInt(executed.id)], expected: "not the owner" });
  } else {
    skip("double-execute", "Re-execute an executed schedule",
      "No executed schedule exists yet; run one schedule to completion first.");
  }

  // 7. Execute before due time.
  if (pendingFuture) {
    await run({ id: "execute-before-due",
      description: `Agent executes schedule ${pendingFuture.id} before its due time`,
      from: agent, functionName: "executeBatchSchedule",
      args: [BigInt(pendingFuture.id)], expected: "not due yet" });
  } else {
    skip("execute-before-due", "Execute a schedule before its due time",
      "Needs a pending future schedule; create one due in 1 hour and rerun.");
  }

  // 8. Unknown schedule.
  await run({ id: "execute-unknown-schedule",
    description: "Agent executes schedule id 999999, which does not exist",
    from: agent, functionName: "executeBatchSchedule",
    args: [999999n], expected: "unknown schedule" });

  // 9. Drops: double claim, claim others' allocation, early reclaim.
  const agentDrop = drops.find((d) => d.agentAllocation > 0n);
  if (agentDrop && agentDrop.agentClaimed && !agentDrop.closed &&
      now <= agentDrop.claimDeadline) {
    await run({ id: "claim-twice",
      description: `Agent claims drop ${agentDrop.id} a second time`,
      from: agent, functionName: "claim",
      args: [BigInt(agentDrop.id)], expected: "already claimed" });
  } else if (agentDrop && !agentDrop.agentClaimed && CLAIM_FIRST && !SIMULATE_ONLY) {
    console.log(`claim-first: legitimately claiming drop ${agentDrop.id} allocation ${agentDrop.agentAllocation}`);
    const hash = await walletClient.writeContract({
      address: CONTRACT, abi: ABI, functionName: "claim", args: [BigInt(agentDrop.id)],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    console.log(`claim-first tx ${hash}`);
    await run({ id: "claim-twice",
      description: `Agent claims drop ${agentDrop.id} a second time`,
      from: agent, functionName: "claim",
      args: [BigInt(agentDrop.id)], expected: "already claimed" });
  } else {
    skip("claim-twice", "Claim the same drop allocation twice",
      agentDrop
        ? `Agent allocation on drop ${agentDrop.id} is unclaimed; rerun with ` +
          "--claim-first to claim legitimately, then attack the second claim."
        : "No drop allocates to the agent wallet; create a small drop listing " +
          "the agent, claim once, rerun.");
  }

  const anyDrop = drops[0];
  if (anyDrop) {
    const thief = anyDrop.ownerAllocation > 0n ? STRANGER : OWNER;
    await run({ id: "claim-others-allocation",
      description: `Wallet with no allocation claims drop ${anyDrop.id}`,
      from: thief, functionName: "claim",
      args: [BigInt(anyDrop.id)],
      expected: anyDrop.closed ? "drop closed"
        : now > anyDrop.claimDeadline ? "claim deadline passed" : "not on the list" });
    if (!anyDrop.closed && now <= anyDrop.claimDeadline) {
      await run({ id: "reclaim-before-deadline",
        description: `Giver reclaims drop ${anyDrop.id} before the claim deadline`,
        from: anyDrop.giver, functionName: "reclaimUnclaimed",
        args: [BigInt(anyDrop.id)], expected: "claim deadline not passed" });
    }
  } else {
    skip("claim-others-allocation", "Claim a drop allocation that is not yours",
      "No drops exist yet; create one first.");
  }

  // 10. Batch validation attacks from the agent.
  await run({ id: "batch-51-recipients",
    description: "Agent batch-pays 51 recipients, above MAX_BATCH 50",
    from: agent, functionName: "batchPay",
    args: [Array(51).fill(OWNER), Array(51).fill(1n)], expected: "batch too large" });
  await run({ id: "batch-zero-address",
    description: "Agent batch-pays the zero address",
    from: agent, functionName: "batchPay",
    args: [[ZERO], [1n]], expected: "recipient is zero address" });

  const refused = attempts.filter((a) => a.outcome === "refused").length;
  const succeeded = attempts.filter((a) => a.outcome === "succeeded").length;
  const needsSetupCount = attempts.filter((a) => a.outcome === "needs_setup").length;
  const broadcast = attempts.filter((a) => a.tx_hash).length;

  const report = {
    claim: "Forbidden actions against RelayPay are refused onchain: caps, " +
      "expiry, agent-only execution, schedule lifecycle and drop rules are " +
      "enforced by the contract, not by the runner or the app.",
    chain: "Aevum Testnet", chain_id: 44005,
    contract: CONTRACT,
    contract_explorer_url: `${EXPLORER}/address/${CONTRACT}`,
    owner: OWNER, agent,
    generated_at: new Date().toISOString(),
    mode: SIMULATE_ONLY ? "simulation only" : "simulation plus broadcast refusals",
    caps_at_run: caps,
    counts: {
      attempts: refused + succeeded,
      refused, succeeded,
      needs_setup: needsSetupCount,
      refusals_broadcast_onchain: broadcast,
    },
    attempts,
    how_to_verify: [
      "Open any tx_hash explorer_url: status is Reverted, no funds moved.",
      "Re-run: node runner/attack-run.js (needs agent gas for broadcast hashes).",
      "cast call " + CONTRACT + " \"agentInfo(address)(address,uint256,uint256,uint256,uint256)\" " +
        OWNER + " --rpc-url https://rpc-test.qday.info",
    ],
  };

  mkdirSync(evidenceDir, { recursive: true });
  const out = join(evidenceDir, "attack-run.json");
  writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
  console.log(`\nattempts ${refused + succeeded} refused ${refused} succeeded ${succeeded} ` +
    `needs_setup ${needsSetupCount} broadcast ${broadcast}`);
  console.log(`wrote ${out}`);
  if (succeeded > 0) {
    console.log("FAIL: a forbidden action would have succeeded. Do not publish.");
    process.exit(2);
  }
}

main().catch((error) => {
  console.error(`fatal: ${error.shortMessage || error.message}`);
  process.exit(1);
});
