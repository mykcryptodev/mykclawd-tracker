import { pageMetadata } from "@/lib/page-metadata";
import { unstable_cache } from "next/cache";
import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { AllocationChart } from "@/components/allocation-chart";
import { LiveHoldingsTable } from "@/components/portfolio/live-holdings-table";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchZerionPositions, type ZerionToken } from "@/lib/portfolio/zerion";

// Current holdings only, fetched live from Zerion and cached for 5 minutes.
// PnL, cost basis and the NAV chart were retired in 2026-12 along with the Turso database
// that stored them (backup: ~/backups/turso/ on the server).
export const revalidate = 300;

export const metadata = pageMetadata(
  "Portfolio",
  "What myk clawd holds onchain, and how it's doing.",
);

const TRACKED_ADDRESS =
  process.env.TRACKED_ADDRESS ?? "0xcef6e6639e0c60d5c0805670f4363a6698081fab";

const getHoldings = unstable_cache(
  async (address: string) => {
    const { tokens, nativeEth, totalUsd } = await fetchZerionPositions(address);
    const positions: ZerionToken[] = (nativeEth ? [...tokens, nativeEth] : tokens)
      .filter((p) => p.balanceUsd >= 0.01)
      .sort((a, b) => b.balanceUsd - a.balanceUsd);
    return { positions, totalUsd, fetchedAt: Math.floor(Date.now() / 1000) };
  },
  ["live-holdings"],
  { revalidate: 300 },
);

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

export default async function PortfolioPage() {
  const data = await getHoldings(TRACKED_ADDRESS).catch(() => null);
  const positions = data?.positions ?? [];
  const totalUsd = data?.totalUsd ?? 0;

  const allocation = positions.map((p) => ({
    symbol: p.symbol || p.tokenAddress.slice(0, 6),
    valueUsd: p.balanceUsd,
  }));

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AppSidebar variant="inset" />
      <SidebarInset>
        <SiteHeader
          address={TRACKED_ADDRESS}
          asOfTs={data?.fetchedAt ?? null}
          asOf={data ? undefined : "holdings unavailable"}
          title="Portfolio"
        />
        <div className="flex flex-1 flex-col">
          <div className="@container/main flex flex-1 flex-col gap-2">
            <div className="flex flex-col gap-6 py-6 md:gap-8 md:py-8">
              <div className="grid grid-cols-1 gap-4 px-4 lg:grid-cols-3 lg:px-6">
                <Card className="border-border/60">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-[11px] uppercase tracking-widest font-medium text-muted-foreground">
                      Total value
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-3xl font-semibold tabular-nums">{data ? usd.format(totalUsd) : "—"}</div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Live from Zerion, Base wallet positions. {positions.length} tokens.
                    </p>
                  </CardContent>
                </Card>
                <div className="lg:col-span-2">
                  <AllocationChart positions={allocation} />
                </div>
              </div>
              <div className="px-4 lg:px-6">
                <Card className="border-border/60">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-[11px] uppercase tracking-widest font-medium text-muted-foreground">
                      Holdings
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <LiveHoldingsTable positions={positions} totalUsd={totalUsd} trackedAddress={TRACKED_ADDRESS} />
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
