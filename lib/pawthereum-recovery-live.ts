import { parseAbi, type Address } from "viem";
import { publicClient } from "@/lib/rpc";

const MTOKEN_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function exchangeRateStored() view returns (uint256)",
  "function getCash() view returns (uint256)",
  "function totalBorrows() view returns (uint256)",
  "function totalReserves() view returns (uint256)",
]);

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

export interface CurvePoint {
  claimUsd: number;
  outUsd: number;
}

export interface Listing {
  id: number;
  /** USDC per $1 of claim at the current exchange rate, in cents. */
  priceCents: number;
  claimLeftUsd: number;
  soldUsd: number;
  totalUsd: number;
  status: string;
  expiresAt: number;
}

export interface RecoveryLive {
  /** Our KyberSwap listings, cheapest first; null when Kyber can't be reached. */
  listings: Listing[] | null;
  /** Cheapest open listing from anyone else, in cents. */
  nextSellerCents: number | null;
  ok: boolean;
  fetchedAt: string;
  strategyClaimUsd: number | null;
  exitClaimUsd: number | null;
  marketCashUsd: number | null;
  marketBorrowsUsd: number | null;
  utilization: number | null;
  exchangeRate: number | null;
  curve: CurvePoint[];
}

async function kyberQuote(mToken: Address, mAmount: bigint): Promise<number | null> {
  try {
    const url = `https://aggregator-api.kyberswap.com/base/api/v1/routes?tokenIn=${mToken}&tokenOut=${USDC}&amountIn=${mAmount}`;
    const res = await fetch(url, {
      headers: { "x-client-id": "mykclawd-tracker" },
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const out = json?.data?.routeSummary?.amountOut;
    return out ? Number(out) / 1e6 : null;
  } catch {
    return null;
  }
}

interface KyberOrder {
  id: number;
  maker?: string;
  makerAsset: string;
  takerAsset: string;
  makingAmount: string;
  takingAmount: string;
  filledMakingAmount: string;
  filledTakingAmount: string;
  availableMakingAmount?: string;
  status?: string;
  expiredAt: number;
}

async function kyberOrders(path: string): Promise<KyberOrder[]> {
  const res = await fetch(`https://limit-order.kyberswap.com/${path}`, {
    headers: { "x-client-id": "mykclawd-tracker" },
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Kyber ${res.status}`);
  return (await res.json())?.data?.orders ?? [];
}

const sameAddress = (a?: string, b?: string) => a?.toLowerCase() === b?.toLowerCase();

async function getListings(holders: string[], mToken: string, rate: bigint) {
  const claimUsd = (m: string | bigint) => Number((BigInt(m) * rate) / 10n ** 18n) / 1e6;
  const cents = (o: KyberOrder) => (Number(o.takingAmount) / 1e6 / claimUsd(o.makingAmount)) * 100;
  const [mine, book] = await Promise.all([
    Promise.all(
      holders.flatMap((maker) =>
        ["active", "closed"].map((status) =>
          kyberOrders(`read-ks/api/v1/orders?chainId=8453&maker=${maker}&status=${status}&pageSize=100`)
        )
      )
    )
      .then((pages) => pages.flat())
      .catch(() => null),
    kyberOrders(`read-partner/api/v1/orders?chainId=8453&makerAsset=${mToken}&takerAsset=${USDC}`).catch(() => null),
  ]);
  const listings =
    mine
      ?.filter((o) => sameAddress(o.makerAsset, mToken) && sameAddress(o.takerAsset, USDC))
      .map((o) => ({
        id: o.id,
        priceCents: cents(o),
        claimLeftUsd: claimUsd(BigInt(o.makingAmount) - BigInt(o.filledMakingAmount)),
        soldUsd: Number(o.filledTakingAmount) / 1e6,
        totalUsd: Number(o.takingAmount) / 1e6,
        status: o.status ?? "open",
        expiresAt: o.expiredAt,
      }))
      .sort((a, b) => a.priceCents - b.priceCents) ?? null;
  const others = (book ?? [])
    .filter((o) => !holders.some((h) => sameAddress(h, o.maker)) && claimUsd(o.availableMakingAmount ?? "0") >= 1)
    .map(cents);
  return { listings, nextSellerCents: others.length ? Math.min(...others) : null };
}

export async function getRecoveryLive(addrs: {
  strategy: string;
  mToken: string;
  exitContract: string | null;
  /** Other addresses holding mUSDC for sale, e.g. the Safe while a listing is open. */
  listingHolders?: string[];
}): Promise<RecoveryLive> {
  const mToken = addrs.mToken as Address;
  const empty: RecoveryLive = {
    ok: false,
    fetchedAt: new Date().toISOString(),
    strategyClaimUsd: null,
    exitClaimUsd: null,
    marketCashUsd: null,
    marketBorrowsUsd: null,
    utilization: null,
    exchangeRate: null,
    curve: [],
    listings: null,
    nextSellerCents: null,
  };

  try {
    const [rate, cash, borrows, reserves, stratBal, exitBal, ...listed] = await Promise.all([
      publicClient.readContract({ address: mToken, abi: MTOKEN_ABI, functionName: "exchangeRateStored" }),
      publicClient.readContract({ address: mToken, abi: MTOKEN_ABI, functionName: "getCash" }),
      publicClient.readContract({ address: mToken, abi: MTOKEN_ABI, functionName: "totalBorrows" }),
      publicClient.readContract({ address: mToken, abi: MTOKEN_ABI, functionName: "totalReserves" }),
      publicClient.readContract({
        address: mToken,
        abi: MTOKEN_ABI,
        functionName: "balanceOf",
        args: [addrs.strategy as Address],
      }),
      addrs.exitContract
        ? publicClient.readContract({
            address: mToken,
            abi: MTOKEN_ABI,
            functionName: "balanceOf",
            args: [addrs.exitContract as Address],
          })
        : Promise.resolve(null),
      ...(addrs.listingHolders ?? []).map((holder) =>
        publicClient.readContract({ address: mToken, abi: MTOKEN_ABI, functionName: "balanceOf", args: [holder as Address] })
      ),
    ]);
    const listedBal = listed.reduce((sum, bal) => sum + bal, 0n);

    const toClaim = (m: bigint) => Number((m * rate) / 10n ** 18n) / 1e6;
    const totalM = stratBal + (exitBal ?? 0n) + listedBal;
    const supplied = cash + borrows - reserves;

    // Live Kyber bid curve: what selling slices of the remaining position would pay right now.
    const fractions = [0.25, 0.5, 0.64, 0.75, 1];
    const curve: CurvePoint[] = [];
    if (totalM > 0n) {
      const quotes = await Promise.all(
        fractions.map((f) => kyberQuote(mToken, (totalM * BigInt(Math.round(f * 1000))) / 1000n))
      );
      fractions.forEach((f, i) => {
        const out = quotes[i];
        if (out != null) curve.push({ claimUsd: toClaim(totalM) * f, outUsd: out });
      });
    }

    const { listings, nextSellerCents } = await getListings(addrs.listingHolders ?? [], mToken, rate);

    return {
      ok: true,
      listings,
      nextSellerCents,
      fetchedAt: new Date().toISOString(),
      strategyClaimUsd: toClaim(stratBal),
      exitClaimUsd: exitBal != null ? toClaim(exitBal + listedBal) : null,
      marketCashUsd: Number(cash) / 1e6,
      marketBorrowsUsd: Number(borrows) / 1e6,
      utilization: supplied > 0n ? Number(borrows) / Number(supplied) : null,
      exchangeRate: Number(rate) / 1e18,
      curve,
    };
  } catch {
    return empty;
  }
}
