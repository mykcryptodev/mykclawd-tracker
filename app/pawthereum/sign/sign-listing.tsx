"use client";

import { useEffect, useState } from "react";
import { base } from "thirdweb/chains";
import { ConnectButton, useActiveAccount } from "thirdweb/react";
import { createWallet, walletConnect } from "thirdweb/wallets";
import { Button } from "@/components/ui/button";
import listing from "@/lib/pawthereum-listing.json";
import { thirdwebClient } from "@/lib/thirdweb-client";

const WALLETS = [
  walletConnect(),
  createWallet("io.metamask"),
  createWallet("com.coinbase.wallet"),
  createWallet("me.rainbow"),
];
const MESSAGE_API = `https://api.safe.global/tx-service/base/api/v1/messages/${listing.safeMessageHash}/`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const same = (a?: string, b?: string) => a?.toLowerCase() === b?.toLowerCase();

/** How many Safe owners have signed so far; null until Safe has the message (or if it can't be read). */
function useSignatureCount() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch(MESSAGE_API);
        if (res.ok) setCount((await res.json()).confirmations?.length ?? 0);
      } catch {
        // Status only; signing doesn't depend on it.
      }
    };
    check();
    const id = setInterval(check, 10_000);
    return () => clearInterval(id);
  }, []);
  return count;
}

export function SignListing() {
  const account = useActiveAccount();
  const count = useSignatureCount();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [ownerSig, setOwnerSig] = useState("");

  const isSafe = same(account?.address, listing.safe);
  const isOwner = listing.owners.some((o) => same(o, account?.address));
  const complete = (count ?? 0) >= 2;

  async function sign() {
    if (!account) return;
    setBusy(true);
    setOwnerSig("");
    setStatus(isSafe ? "Open the Safe app and approve the signature request there." : "Approve the signature in your wallet.");
    try {
      // The Safe signs the Kyber order itself; a single owner signs the Safe's wrapper of that same order.
      const typed = isSafe ? listing.order : listing.safeTyped;
      const signature = await account.signTypedData(typed as unknown as Parameters<typeof account.signTypedData>[0]);
      if (isSafe) setStatus("The Safe has signed. Nothing else to do here.");
      else {
        setOwnerSig(`${account.address} ${signature}`);
        setStatus("Signed. Copy this and paste it in Discord.");
      }
    } catch (e) {
      const text = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      setStatus(
        isSafe
          ? `The wallet connection closed (${text.slice(0, 120)}). If you already approved in Safe, that signature still counts. The second owner can sign it in the Safe app under Transactions, then Messages.`
          : `Not signed: ${text.slice(0, 160)}`,
      );
    }
    setBusy(false);
  }

  const rows = [
    ["Selling", `$${listing.claimUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })} of Moonwell USDC claim`],
    ["For", `${listing.usdc.toFixed(2)} USDC (90¢ per $1)`],
    ["Paid to", `Pawthereum Safe ${short(listing.safe)}`],
    ["Expires", new Date(listing.expiresAt * 1000).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })],
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Sign the Pawthereum listing</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A free signature, not a transaction. Two Safe owners need to approve it.
        </p>
      </div>

      <dl className="divide-y rounded-lg border px-4 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-3">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-right font-medium">{v}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 py-3">
          <dt className="text-muted-foreground">Signatures</dt>
          <dd className="text-right font-medium">{complete ? "2 of 2 ✓" : `${count ?? 0} of 2`}</dd>
        </div>
      </dl>

      {complete ? (
        <p className="text-sm font-medium">All signed. You can close this page.</p>
      ) : (
        <>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Tap Connect and choose WalletConnect.</li>
            <li>In the Safe app, open the Pawthereum Safe on Base and paste or scan the code in its WalletConnect panel.</li>
            <li>Come back here and tap Sign with Safe, then approve it in the Safe app.</li>
            <li>The second owner signs in the Safe app, under Transactions, then Messages.</li>
          </ol>

          <ConnectButton
            client={thirdwebClient}
            chain={base}
            wallets={WALLETS}
            connectButton={{ label: "Connect" }}
            appMetadata={{ name: "myk clawd", url: "https://mykclawd.xyz" }}
          />

          {account && !isSafe && !isOwner && (
            <p className="text-sm font-medium text-destructive">
              {short(account.address)} is not the Pawthereum Safe or one of its owners. Connect a different wallet.
            </p>
          )}
          {account && (isSafe || isOwner) && (
            <Button className="w-full" size="lg" disabled={busy} onClick={sign}>
              {busy ? "Waiting for approval…" : isSafe ? "Sign with Safe" : `Sign as owner ${short(account.address)}`}
            </Button>
          )}
        </>
      )}

      <p role="status" className="min-h-6 text-sm">{status}</p>
      {ownerSig && (
        <textarea readOnly value={ownerSig} onFocus={(e) => e.target.select()} className="h-28 w-full rounded-md border p-2 font-mono text-xs" />
      )}
      <p className="break-all text-xs text-muted-foreground">Safe message hash: {listing.safeMessageHash}</p>
    </div>
  );
}
