import { LocalDateTime } from "@/components/local-datetime";

type Row = {width:number; net:number; low:number; high:number; rewards:number; price:number; moves:number; week:number; test:number|null};
type Board = {ts:number; days:number; current:number; margin:number; aeroPrice:number; winner:number|null; widths:Row[]; real:{start:number; net:number}};
export async function getWidthBoard(): Promise<Board|null> {
  try {
    const res = await fetch("https://reports.mykclawd.xyz/aero-width-scoreboard.json", {cache:"no-store",signal:AbortSignal.timeout(5000)});
    if (!res.ok) return null;
    const b:Board = await res.json();
    return Array.isArray(b.widths) && b.widths.length>0 && b.widths.every(r=>Number.isFinite(r.net)) ? b : null;
  } catch { return null; }
}
const pct = (n:number, d=1) => (n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(d)+"%";
const tone = (n:number) => n>=0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive";
export function WidthScoreboard({data:b}:{data:Board|null}) {
  if (!b) return null;
  const max = Math.max(...b.widths.map(r=>Math.abs(r.net)),1);
  return <section className="mx-4 min-w-0 rounded-xl border bg-card p-5 shadow-sm tabular-nums lg:mx-6">
    <h3 className="font-semibold">Width scoreboard · last {Math.round(b.days)} days vs holding</h3>
    <p className="text-sm text-muted-foreground">Simulated, not real earnings · Updated <LocalDateTime ts={b.ts}/> · once a day
    {Date.now()/1000-b.ts>30*3600 && <strong className="text-amber-500"> · Stale</strong>}</p>
    <div className="mt-4 grid gap-2">
    {b.widths.map(r=><div key={r.width} className="grid grid-cols-[6.5rem_1fr_4rem] items-center gap-3 text-sm">
      <span className={r.width===b.current?"font-semibold":""}>{r.width.toLocaleString("en-US")} ticks{r.width===b.current && <small className="block text-muted-foreground">ours now</small>}</span>
      <div className="h-3 rounded bg-muted"><div className={"h-3 rounded "+(r.net>=0?"bg-emerald-500":"bg-red-500")} style={{width:Math.max(1,100*Math.abs(r.net)/max)+"%"}}/></div>
      <b className={"text-right "+tone(r.net)}>{pct(r.net)}</b>
    </div>)}
    </div>
    <p className="mt-4 text-sm">{b.winner ? <strong>{b.winner.toLocaleString("en-US")} ticks is clearly ahead of ours.</strong> : `No width is clearly beating ours. That takes a ${b.margin}% lead over 30 days, and being ahead in both halves.`}</p>
    <div className="mt-4 overflow-auto"><table className="w-full whitespace-nowrap text-left text-sm">
      <thead><tr>{["Width","AERO rewards","Price moves + costs","Range of results","Rebalances","Last 7 days","This test"].map(h=><th className="pr-5" key={h}>{h}</th>)}</tr></thead>
      <tbody>
      {b.widths.map(r=><tr key={r.width} className="border-t"><td className="py-2 pr-5">{r.width.toLocaleString("en-US")}</td><td className="pr-5">{pct(r.rewards)}</td><td className="pr-5">{pct(r.price)}</td><td className="pr-5">{pct(r.low)} to {pct(r.high)}</td><td className="pr-5">{Math.round(r.moves)}</td><td className="pr-5">{pct(r.week)}</td><td>{r.test==null?"–":pct(r.test,2)}</td></tr>)}
      <tr className="border-t font-semibold"><td className="py-2 pr-5" colSpan={6}>Our real result, this test</td><td>{pct(b.real.net,2)}</td></tr>
      </tbody></table></div>
    <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Replays each width on real pool prices and rewards, with all AERO at today&apos;s ${b.aeroPrice.toFixed(3)}. Each result averages 12 start times. Assumes 2 bps lost and 2 cents of gas per rebalance. Checked against our 3-day, 100-tick pilot: AERO earned matched within about 1%, but the net result came out a little under 1 point too low. &quot;This test&quot; starts <LocalDateTime ts={b.real.start}/>.</p>
  </section>;
}
