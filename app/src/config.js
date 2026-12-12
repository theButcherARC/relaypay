import { defineChain } from 'viem';

// Aevum Testnet (QDay), chain ID 44005. Source of truth: ../network.json
export const aevumTestnet = defineChain({
  id: 44005,
  name: 'Aevum Testnet',
  nativeCurrency: { name: 'tQDAY', symbol: 'tQDAY', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://rpc-test.qday.info'] },
  },
  blockExplorers: {
    default: { name: 'Aevum Explorer', url: 'https://explorer-test.qday.info' },
  },
  testnet: true,
});

export const CHAIN_ID = 44005;
export const EXPLORER = 'https://explorer-test.qday.info';

// RelayPay contract, deployed 20 Nov 2026 (deploy tx in ../network.json).
export const RELAYPAY_ADDRESS = '0x2E98ceB86D7601FD417D2937D1DcB543C12B7196';

// RelayPools contract. Zero address until the deploy lands; the RelayPools
// page shows a deployment notice while this is unset.
export const RELAYPOOLS_ADDRESS = '0x01cF8C908eBC6b908E22bCb941eC008BE6D85B7e';
// OpenDrops contract, open first-come-first-serve drops, deployed Dec 11 2026.
export const OPENDROPS_ADDRESS = '0x985ea1Ca00457d82F499b4CDd00706F218448AeE';
// RPT test token (testnet only, no value) and its OpenDrops, Dec 12 2026.
export const RPT_ADDRESS = '0xa23ad77509b02c4d4efc27269bdadd13c91c4b0b';
export const OPENDROPS_RPT_ADDRESS = '0xe80c5d1934c4d8c39895b2bf7c8d46e1f4ce926c';
export const POOLS_DEPLOYED = RELAYPOOLS_ADDRESS !== '0x0000000000000000000000000000000000000000';

// The RelayPay agent (runner) wallet. Prefilled in the schedule review so
// users never have to paste an agent address; they only set caps and expiry.
// A user who runs their own agent can replace it in the review form.
export const DEFAULT_AGENT_ADDRESS = '0xc8233b063b90AF45Ad0a6599206c0e9aef4958FB';

// tUSD8, 6 decimals, EIP-2612 permit + EIP-3009 capable.
export const TUSD8_ADDRESS = '0x456569838f1d43009A91ebA4263147Afd7233483';
export const TOKEN_SYMBOL = 'tUSD8';
export const TOKEN_DECIMALS = 6;

export const MAX_BATCH = 50;

export const txUrl = (hash) => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (addr) => `${EXPLORER}/address/${addr}`;
