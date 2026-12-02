import { redirect } from "next/navigation";

// Per-token PnL detail was retired with the Turso database (2026-12). Send old links to the holdings page.
export default function TokenDetailRedirect() {
  redirect("/pnl");
}
