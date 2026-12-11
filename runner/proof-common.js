// Shared helpers for the RelayPay proof runs (attack-run.js, soak-run.js).
// Config comes from runner.env, same as index.js. The agent key is read
// from there and never printed.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const here = dirname(fileURLToPath(import.meta.url));
export const evidenceDir = join(here, "..", "evidence");

function loadEnv(path) {
  const env = {};
  if (!existsSync(path)) return env;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

export const env = { ...loadEnv(join(here, "runner.env")), ...process.env };

export const RPC_URL = env.RPC_URL || "https://rpc-test.qday.info";
export const CONTRACT =
  env.CONTRACT_ADDRESS || "0x2E98ceB86D7601FD417D2937D1DcB543C12B7196";
export const TOKEN = env.TOKEN_ADDRESS || "0x456569838f1d43009A91ebA4263147Afd7233483";
export const OWNER = env.OWNER_ADDRESS || "0xa04C24A33Dd54cE8142319FEccDd9602C5D1AAaE";
export const EXPLORER = "https://explorer-test.qday.info";

export const aevumTestnet = defineChain({
  id: 44005,
  name: "Aevum Testnet",
  nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: "Aevum Explorer", url: EXPLORER } },
});

export function clients() {
  const key = env.AGENT_PRIVATE_KEY || "";
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error("AGENT_PRIVATE_KEY missing or malformed in runner/runner.env");
  }
  const account = privateKeyToAccount(key);
  const publicClient = createPublicClient({
    chain: aevumTestnet,
    transport: http(RPC_URL),
  });
  const walletClient = createWalletClient({
    account,
    chain: aevumTestnet,
    transport: http(RPC_URL),
  });
  return { account, publicClient, walletClient };
}

export const ABI = [
  { type: "function", name: "agentInfo", stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [
      { name: "agent", type: "address" },
      { name: "perBatchCap", type: "uint256" },
      { name: "totalCap", type: "uint256" },
      { name: "spent", type: "uint256" },
      { name: "validUntil", type: "uint256" },
    ] },
  { type: "function", name: "scheduleCount", stateMutability: "view",
    inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "getSchedule", stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [
      { name: "owner", type: "address" },
      { name: "total", type: "uint256" },
      { name: "dueTime", type: "uint256" },
      { name: "status", type: "uint8" },
      { name: "recipients", type: "address[]" },
      { name: "amounts", type: "uint256[]" },
    ] },
  { type: "function", name: "executeBatchSchedule", stateMutability: "nonpayable",
    inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { type: "function", name: "cancelSchedule", stateMutability: "nonpayable",
    inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { type: "function", name: "createBatchSchedule", stateMutability: "nonpayable",
    inputs: [
      { name: "recipients", type: "address[]" },
      { name: "amounts", type: "uint256[]" },
      { name: "dueTime", type: "uint256" },
    ],
    outputs: [{ type: "uint256" }] },
  { type: "function", name: "batchPay", stateMutability: "nonpayable",
    inputs: [
      { name: "recipients", type: "address[]" },
      { name: "amounts", type: "uint256[]" },
    ],
    outputs: [{ type: "uint256" }] },
  { type: "function", name: "dropCount", stateMutability: "view",
    inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "getDrop", stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [
      { name: "giver", type: "address" },
      { name: "total", type: "uint256" },
      { name: "claimedTotal", type: "uint256" },
      { name: "claimDeadline", type: "uint256" },
      { name: "closed", type: "bool" },
      { name: "recipients", type: "address[]" },
    ] },
  { type: "function", name: "claim", stateMutability: "nonpayable",
    inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { type: "function", name: "reclaimUnclaimed", stateMutability: "nonpayable",
    inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allocationOf", stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }, { name: "wallet", type: "address" }],
    outputs: [{ type: "uint256" }] },
  { type: "function", name: "hasClaimed", stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }, { name: "wallet", type: "address" }],
    outputs: [{ type: "bool" }] },
];

export const ERC20_ABI = [
  { type: "function", name: "balanceOf", stateMutability: "view",
    inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }],
    outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable",
    inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }],
    outputs: [{ type: "bool" }] },
];

export const STATUS = ["Pending", "Executed", "Cancelled", "Failed"];

// Pull the Solidity revert string out of a viem error chain.
export function revertReason(error) {
  let e = error;
  for (let depth = 0; e && depth < 8; depth++) {
    if (typeof e.reason === "string" && e.reason) return e.reason;
    e = e.cause;
  }
  const text = error?.shortMessage || error?.message || String(error);
  const quoted = text.match(/reverted with the following reason:\s*\n?\s*(.+)/i);
  if (quoted) return quoted[1].trim();
  return text.split("\n")[0].slice(0, 200);
}

export function jsonSafe(value) {
  return JSON.parse(
    JSON.stringify(value, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
  );
}

export function capsState(info, nowSeconds) {
  const [agent, perBatchCap, totalCap, spent, validUntil] = info;
  return {
    agent,
    per_batch_cap: perBatchCap.toString(),
    total_cap: totalCap.toString(),
    spent: spent.toString(),
    valid_until: Number(validUntil),
    valid_until_iso: validUntil > 0n ? new Date(Number(validUntil) * 1000).toISOString() : null,
    expired: validUntil <= BigInt(nowSeconds),
    agent_set: !/^0x0+$/.test(agent),
  };
}

export function renewalInstructions() {
  return [
    "Caps are expired or missing. Haroon must renew before this run:",
    "1. Open https://relaypay-tau.vercel.app/ Scheduled Payments, connect owner wallet.",
    "2. Set agent to the runner agent address, per-batch cap and total cap",
    "   covering the soak (for example 0.05 and 1 tUSD8), expiry after 15 Dec 2026.",
    "3. Sign setAgent. Confirm the token allowance to the RelayPay contract",
    "   covers the scheduled totals, and the owner tUSD8 balance covers them.",
    "4. Re-run this script.",
  ].join("\n");
}
