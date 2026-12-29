import { Badge } from "@/components/ui/badge";
import { CheckCircle2Icon, CircleDashedIcon, CircleIcon, ExternalLinkIcon, LoaderIcon } from "lucide-react";
import type { Listing, RecoveryLive } from "@/lib/pawthereum-recovery-live";

export interface RecoveryStep {
  id: string;
  title: string;
  status: "done" | "in_progress" | "pending" | "blocked" | "optional";
  summary: string;
  results: string[];
  links: { label: string; url: string }[];
}

export interface Recovery {
  id?: string;
  date: string;
  method: string;
  claimUsd: number;
  receivedUsd: number;
  tx: string | null;
}

export interface RecoveryData {
  updatedAt: string;
  summary: string;
  addresses: {
    safe: string;
    strategy: string;
    mToken: string;
    exitContract: string | null;
    operator: string;
    listingHolders?: string[];
  };
  baseline: { claimUsd: number; asOf: string };
  recoveries: Recovery[];
  steps: RecoveryStep[];
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usdCents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
/** Sales under $1 show cents, so they don't round to $0 or $1. */
const saleUsd = (r: { claimUsd: number; receivedUsd: number }) => (Math.min(r.claimUsd, r.receivedUsd) < 1 ? usdCents : usd);
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

const STATUS: Record<RecoveryStep["status"], { label: string; cls: string; Icon: typeof CircleIcon }> = {
  done: { label: "Done", cls: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300", Icon: CheckCircle2Icon },
  in_progress: { label: "In progress", cls: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300", Icon: LoaderIcon },
  pending: { label: "Next", cls: "bg-muted text-muted-foreground", Icon: CircleIcon },
  blocked: { label: "Blocked", cls: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300", Icon: CircleIcon },
  optional: { label: "Optional", cls: "bg-muted text-muted-foreground", Icon: CircleDashedIcon },
};

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-card px-4 py-4 flex flex-col gap-1">
      <p className="text-[11px] uppercase tracking-widest font-medium text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums truncate">{value}</p>
      {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Addr({ label, address }: { label: string; address: string }) {
  return (
    <a
      href={`https://basescan.org/address/${address}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
    >
      {label} <span className="font-mono">{short(address)}</span>
    </a>
  );
}

const LISTING_STATUS: Record<string, string> = {
  open: "For sale",
  partially_filled: "Selling",
  filled: "Sold out",
  expired: "Expired",
  cancelled: "Cancelled",
};

function Listings({ listings, nextSellerCents }: { listings: Listing[] | null; nextSellerCents: number | null }) {
  const open = (l: Listing) => l.status === "open" || l.status === "partially_filled";
  const active = listings?.filter(open) ?? [];
  const left = active.reduce((sum, l) => sum + l.claimLeftUsd, 0);
  return (
    <div className="rounded-xl border border-border/60 bg-card p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[11px] uppercase tracking-widest font-medium text-muted-foreground">Our listings on KyberSwap</p>
        {active.length > 0 && <p className="text-xs text-muted-foreground tabular-nums">{usd.format(left)} of claim for sale</p>}
      </div>
      {listings === null ? (
        <p className="text-sm text-muted-foreground">KyberSwap can&apos;t be reached right now.</p>
      ) : listings.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing is listed right now.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-[11px] text-muted-foreground text-left">
                <th className="font-medium pb-2 pr-3">Price per $1</th>
                <th className="font-medium pb-2 pr-3">Claim left</th>
                <th className="font-medium pb-2 pr-3">Sold</th>
                <th className="font-medium pb-2 pr-3">Status</th>
                <th className="font-medium pb-2">Expires</th>
              </tr>
            </thead>
            <tbody>
              {listings.map((l) => (
                <tr key={l.id} className={`border-t border-border/40 ${open(l) ? "" : "text-muted-foreground"}`}>
                  <td className="py-2 pr-3 font-medium">{l.priceCents.toFixed(1)}¢</td>
                  <td className="py-2 pr-3">{usd.format(l.claimLeftUsd)}</td>
                  <td className="py-2 pr-3">
                    <span className="whitespace-nowrap">
                      {usd.format(l.soldUsd)} of {usd.format(l.totalUsd)}
                    </span>
                    <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-green-500" style={{ width: `${Math.min(100, (l.soldUsd / l.totalUsd) * 100)}%` }} />
                    </div>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">{LISTING_STATUS[l.status] ?? l.status}</td>
                  <td className="py-2 whitespace-nowrap">
                    {new Date(l.expiresAt * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">
        {nextSellerCents != null && `Cheapest from other sellers: ${nextSellerCents.toFixed(1)}¢. `}
        Prices slip slightly as the claim earns interest. Refreshed every 5 minutes.
      </p>
    </div>
  );
}

export function RecoveryTab({ data, live }: { data: RecoveryData; live: RecoveryLive }) {
  const recovered = data.recoveries.reduce((s, r) => s + r.receivedUsd, 0);
  const claimSold = data.recoveries.reduce((s, r) => s + r.claimUsd, 0);
  const remaining =
    live.ok && live.strategyClaimUsd != null
      ? live.strategyClaimUsd + (live.exitClaimUsd ?? 0)
      : data.baseline.claimUsd - claimSold;
  const done = data.steps.filter((s) => s.status === "done").length;
  const required = data.steps.filter((s) => s.status !== "optional").length;
  const progress = data.steps.filter((s) => s.status !== "optional");

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-3xl text-sm text-muted-foreground">{data.summary}</p>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Recovered" value={usd.format(recovered)} sub={claimSold > 0 ? `${pct(recovered / claimSold)} of claim sold` : "USDC to the Safe"} />
        <Stat label="Price-impact loss" value={usd.format(claimSold - recovered)} sub="claim sold − USDC received" />
        <Stat label="Still stuck" value={usd.format(remaining)} sub={live.ok ? "live claim" : "estimate"} />
        <Stat label="Starting claim" value={usd.format(data.baseline.claimUsd)} sub={data.baseline.asOf} />
        <Stat label="Plan progress" value={`${done}/${required}`} sub="steps done" />
        <Stat
          label="Market cash"
          value={live.marketCashUsd != null ? usd.format(live.marketCashUsd) : "—"}
          sub={live.marketBorrowsUsd != null ? `${usd.format(live.marketBorrowsUsd)} borrowed` : undefined}
        />
        <Stat label="Utilization" value={live.utilization != null ? pct(live.utilization) : "—"} sub="borrowed ÷ supplied (Moonwell)" />
      </div>

      <Listings listings={live.listings} nextSellerCents={live.nextSellerCents} />

      <div className="rounded-xl border border-border/60 bg-card p-4">
        <p className="mb-3 text-[11px] uppercase tracking-widest font-medium text-muted-foreground">Plan</p>
        <div className="mb-4 flex h-2 overflow-hidden rounded-full bg-muted">
          {progress.map((s) => (
            <div
              key={s.id}
              className={`flex-1 border-r border-background last:border-0 ${
                s.status === "done" ? "bg-green-500" : s.status === "in_progress" ? "bg-blue-500" : s.status === "blocked" ? "bg-red-500" : ""
              }`}
            />
          ))}
        </div>
        <ol className="flex flex-col gap-3">
          {data.steps.map((s, i) => {
            const st = STATUS[s.status];
            return (
              <li
                key={s.id}
                className={`rounded-lg border px-3 py-3 ${
                  s.status === "in_progress" ? "border-blue-500/40 bg-blue-50/50 dark:bg-blue-900/10" : "border-border/60 bg-background/40"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <st.Icon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="text-sm font-medium">
                      {i + 1}. {s.title}
                    </span>
                  </div>
                  <Badge className={`border-0 ${st.cls}`}>{st.label}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{s.summary}</p>
                {s.results.length > 0 && (
                  <ul className="mt-2 list-disc pl-5 text-xs flex flex-col gap-0.5">
                    {s.results.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
                {s.links.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                    {s.links.map((l) => (
                      <a
                        key={l.url}
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {l.label} <ExternalLinkIcon className="size-3" />
                      </a>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border/60 bg-card p-4">
          <p className="mb-3 text-[11px] uppercase tracking-widest font-medium text-muted-foreground">
            Live Kyber bids for the position
          </p>
          {live.curve.length === 0 ? (
            <p className="text-sm text-muted-foreground">Quotes unavailable right now.</p>
          ) : (
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-[11px] text-muted-foreground text-left">
                  <th className="font-medium pb-2">Sell claim</th>
                  <th className="font-medium pb-2">USDC out</th>
                  <th className="font-medium pb-2">Avg price</th>
                </tr>
              </thead>
              <tbody>
                {live.curve.map((p) => (
                  <tr key={p.claimUsd} className="border-t border-border/40">
                    <td className="py-1.5">{usd.format(p.claimUsd)}</td>
                    <td className="py-1.5">{usd.format(p.outUsd)}</td>
                    <td className="py-1.5">{((p.outUsd / p.claimUsd) * 100).toFixed(1)}¢</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            Aggregator quotes, refreshed every 5 minutes. Bids can be pulled at any time.
          </p>
        </div>

        <div className="rounded-xl border border-border/60 bg-card p-4">
          <p className="mb-3 text-[11px] uppercase tracking-widest font-medium text-muted-foreground">Recoveries</p>
          {data.recoveries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing recovered yet. Sales start after the audits and deploy.</p>
          ) : (
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-[11px] text-muted-foreground text-left">
                  <th className="font-medium pb-2">Date</th>
                  <th className="font-medium pb-2">Method</th>
                  <th className="font-medium pb-2">Claim</th>
                  <th className="font-medium pb-2">USDC</th>
                </tr>
              </thead>
              <tbody>
                {[...data.recoveries].reverse().map((r) => (
                  <tr key={r.id ?? `${r.date}-${r.tx}`} className="border-t border-border/40">
                    <td className="py-1.5">{r.date}</td>
                    <td className="py-1.5">
                      {r.tx ? (
                        <a href={`https://basescan.org/tx/${r.tx}`} target="_blank" rel="noopener noreferrer" className="hover:underline">
                          {r.method}
                        </a>
                      ) : (
                        r.method
                      )}
                    </td>
                    <td className="py-1.5">{saleUsd(r).format(r.claimUsd)}</td>
                    <td className="py-1.5">{saleUsd(r).format(r.receivedUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <Addr label="Safe" address={data.addresses.safe} />
        <Addr label="Mamo strategy" address={data.addresses.strategy} />
        <Addr label="Moonwell USDC" address={data.addresses.mToken} />
        {data.addresses.exitContract && <Addr label="MamoExit" address={data.addresses.exitContract} />}
        <span>
          Plan updated {new Date(data.updatedAt).toUTCString().replace(" GMT", " UTC")} · live data{" "}
          {live.ok ? new Date(live.fetchedAt).toUTCString().replace(" GMT", " UTC") : "unavailable"}
        </span>
      </div>
    </div>
  );
}
