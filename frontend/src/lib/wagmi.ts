import { createConfig, http } from "wagmi";
import { mainnet } from "wagmi/chains";
import { injected } from "wagmi/connectors";

// Read-only usage: we connect a browser wallet (MetaMask, Rabby…) and read on-chain data.
// No transaction is ever sent.
export const config = createConfig({
  chains: [mainnet],
  connectors: [injected()],
  transports: {
    [mainnet.id]: http(process.env.NEXT_PUBLIC_RPC_URL ?? "https://ethereum-rpc.publicnode.com"),
  },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}

// Chainlink price feeds on Ethereum mainnet (USD, 8 decimals).
export const CHAINLINK_FEEDS: Record<string, `0x${string}`> = {
  ETHUSDT: "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419",
  BTCUSDT: "0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c",
  SOLUSDT: "0x4ffC43a60e009B551865A93d232E33Fce9f01507",
  BNBUSDT: "0x14e613AC84a31f709eadbdF89C6CC390fDc9540A",
};

export const aggregatorV3Abi = [
  {
    type: "function",
    name: "latestRoundData",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "roundId", type: "uint80" },
      { name: "answer", type: "int256" },
      { name: "startedAt", type: "uint256" },
      { name: "updatedAt", type: "uint256" },
      { name: "answeredInRound", type: "uint80" },
    ],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
] as const;
