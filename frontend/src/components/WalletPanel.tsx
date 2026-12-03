"use client";

import { formatUnits } from "viem";
import { useBalance, useConnect, useConnection, useConnectors, useDisconnect, useReadContract } from "wagmi";
import { mainnet } from "wagmi/chains";
import { aggregatorV3Abi, CHAINLINK_FEEDS } from "@/lib/wagmi";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * Web3 panel:
 * - reads the live price from the Chainlink oracle on Ethereum mainnet (no wallet needed)
 *   and compares it with the last Binance close used by the backtest;
 * - optionally connects a browser wallet to display its ETH balance (read-only).
 */
export function WalletPanel({ symbol, lastClose }: { symbol: string; lastClose?: number }) {
  const feed = CHAINLINK_FEEDS[symbol];
  const { data: round, isLoading } = useReadContract({
    address: feed,
    abi: aggregatorV3Abi,
    functionName: "latestRoundData",
    chainId: mainnet.id,
    query: { refetchInterval: 30_000 },
  });
  const onchainPrice = round ? Number(formatUnits(round[1], 8)) : undefined;
  const updatedAt = round ? new Date(Number(round[3]) * 1000) : undefined;
  const rawGap = onchainPrice && lastClose ? ((lastClose - onchainPrice) / onchainPrice) * 100 : undefined;
  const gap = rawGap !== undefined && Math.abs(rawGap) < 0.005 ? 0 : rawGap; // avoid "-0.00%"

  const connection = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const { data: balance } = useBalance({ address: connection.address, chainId: mainnet.id });

  const asset = symbol.replace("USDT", "");

  return (
    <section className="grid gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 md:grid-cols-2">
      <div>
        <h2 className="text-sm font-medium text-zinc-400">On-chain price · Chainlink {asset}/USD</h2>
        <p className="mt-1 font-mono text-2xl">
          {isLoading ? "…" : onchainPrice ? `$${onchainPrice.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "n/a"}
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          {updatedAt && `Oracle updated ${updatedAt.toLocaleString("en-GB")}`}
          {gap !== undefined && ` · Binance last close ${gap >= 0 ? "+" : ""}${gap.toFixed(2)}% vs oracle`}
        </p>
      </div>

      <div className="md:text-right">
        <h2 className="text-sm font-medium text-zinc-400">Wallet (read-only)</h2>
        {connection.isConnected && connection.address ? (
          <div className="mt-1 space-y-1">
            <p className="font-mono text-lg">{short(connection.address)}</p>
            <p className="font-mono text-sm text-zinc-400">
              {balance ? `${Number(formatUnits(balance.value, balance.decimals)).toFixed(4)} ${balance.symbol}` : "…"}
            </p>
            <button
              onClick={() => disconnect.mutate()}
              className="text-xs text-zinc-500 underline hover:text-zinc-300"
            >
              Disconnect
            </button>
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2 md:justify-end">
            {connectors.map((c) => (
              <button
                key={c.uid}
                onClick={() => connect.mutate({ connector: c })}
                disabled={connect.isPending}
                className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium hover:bg-violet-500 disabled:opacity-50"
              >
                {connect.isPending ? "Connecting…" : c.name === "Injected" ? "Connect wallet" : `Connect ${c.name}`}
              </button>
            ))}
            {connect.error && (
              <p className="mt-2 text-xs text-red-400">
                {/provider not found/i.test(connect.error.message)
                  ? "No browser wallet detected (install MetaMask or Rabby)."
                  : connect.error.message.split("\n")[0]}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
