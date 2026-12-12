// Deploy OpenDrops for RPT and create the public test drop: 100 RPT, 20 spots.
import { readFileSync } from "node:fs";
import { ERC20_ABI, clients } from "./proof-common.js";

const RPT = "0xa23ad77509b02c4d4efc27269bdadd13c91c4b0b";
const art = JSON.parse(readFileSync("../contracts/out/OpenDrops.sol/OpenDrops.json", "utf8"));
const { account, publicClient, walletClient } = clients();
const agent = account.address;

const deployHash = await walletClient.deployContract({ abi: art.abi, bytecode: art.bytecode.object, args: [RPT], gas: 1500000n });
const rc = await publicClient.waitForTransactionReceipt({ hash: deployHash });
const addr = rc.contractAddress;
console.log("opendrops_rpt", addr, "deploy", deployHash);

const perClaim = 100_000000n; // 100 RPT, 6 decimals
const spots = 20n;
const deadline = BigInt(Math.floor(Date.now() / 1000) + 3 * 24 * 3600);
const total = perClaim * spots;
const bal = await publicClient.readContract({ address: RPT, abi: ERC20_ABI, functionName: "balanceOf", args: [agent] });
console.log("agent RPT", bal.toString());
const ah = await walletClient.writeContract({ address: RPT, abi: ERC20_ABI, functionName: "approve", args: [addr, total], gas: 100000n });
await publicClient.waitForTransactionReceipt({ hash: ah });
const ch = await walletClient.writeContract({ address: addr, abi: art.abi, functionName: "createOpenDrop", args: [perClaim, spots, deadline], gas: 300000n });
const crc = await publicClient.waitForTransactionReceipt({ hash: ch });
console.log("create", ch, crc.status, "deadline", deadline.toString());
const count = await publicClient.readContract({ address: addr, abi: art.abi, functionName: "dropCount" });
console.log("dropCount", count.toString(), "dropId", (count - 1n).toString());
