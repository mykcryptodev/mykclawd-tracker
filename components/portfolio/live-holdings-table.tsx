import { ExternalLink } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ZerionToken } from "@/lib/portfolio/zerion";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const qty = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

function fmtPrice(p: number): string {
  if (!p) return "—";
  if (p >= 1) return `$${p.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (p >= 0.01) return `$${p.toFixed(4)}`;
  if (p >= 0.000001) return `$${p.toFixed(6)}`;
  return `$${p.toExponential(2)}`;
}

function fmtChange(pct: number | null): React.ReactNode {
  if (pct === null || !Number.isFinite(pct)) return <span className="text-muted-foreground">—</span>;
  const cls = pct >= 0 ? "text-emerald-500" : "text-red-500";
  return <span className={cls}>{`${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`}</span>;
}

export function LiveHoldingsTable({
  positions,
  totalUsd,
  trackedAddress,
}: {
  positions: ZerionToken[];
  totalUsd: number;
  trackedAddress: string;
}) {
  if (positions.length === 0) {
    return <p className="px-6 py-8 text-sm text-muted-foreground">No holdings to show right now.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Token</TableHead>
          <TableHead className="text-right">Price</TableHead>
          <TableHead className="text-right">24h</TableHead>
          <TableHead className="text-right">Balance</TableHead>
          <TableHead className="text-right">Value</TableHead>
          <TableHead className="pr-6 text-right">% of total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {positions.map((p) => {
          const href = p.isNative
            ? `https://basescan.org/address/${trackedAddress}`
            : `https://basescan.org/token/${p.tokenAddress}?a=${trackedAddress}`;
          return (
            <TableRow key={p.tokenAddress}>
              <TableCell className="pl-6">
                <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:underline">
                  {p.imgUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.imgUrl} alt="" className="size-5 rounded-full" />
                  ) : (
                    <span className="size-5 rounded-full bg-muted" />
                  )}
                  <span className="font-medium">{p.symbol || p.tokenAddress.slice(0, 6)}</span>
                  <ExternalLink className="size-3 text-muted-foreground" />
                </a>
              </TableCell>
              <TableCell className="text-right tabular-nums">{fmtPrice(p.price)}</TableCell>
              <TableCell className="text-right tabular-nums">{fmtChange(p.change1dPct)}</TableCell>
              <TableCell className="text-right tabular-nums">{qty.format(p.balance)}</TableCell>
              <TableCell className="text-right tabular-nums">{usd.format(p.balanceUsd)}</TableCell>
              <TableCell className="pr-6 text-right tabular-nums">
                {totalUsd > 0 ? `${((p.balanceUsd / totalUsd) * 100).toFixed(1)}%` : "—"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
