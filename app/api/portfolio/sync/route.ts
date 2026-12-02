import { NextResponse } from "next/server";

// Portfolio sync retired with the Turso database (2026-12): /pnl now reads holdings live from Zerion.
export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json({ error: "portfolio sync retired; holdings are live" }, { status: 410 });
}
