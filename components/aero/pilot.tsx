import { AeroDeltaChart } from "./aero-charts";
import { LocalDateTime } from "@/components/local-datetime";

type Move = {hash:string; ts:number; old:number; nft:number; bps:number; a:number};
type Event = {hash:string; ts:number; note:string|null; old:number|null; nft:number|null; width:number|null; a:number; bps:number|null};
type Test = {start:number; width:number; lead:number; aero:number; moves:number};
type Snapshot = Record<"ts"|"start"|"lo"|"hi"|"tick"|"budget"|"nft"|"net"|"hold"|"lp"|"idle"|"iw"|"ib"|"gas"|"delta"|"claimed"|"pending"|"rewards"|"pa",number> & {
  staked:boolean; paused:boolean; moves:Move[]; history:[number,number,number][];
  test?:Test; events?:Event[]; hw?:number; hb?:number;
};
export async function getPilot(): Promise<Snapshot|null> {
  try {
    const res = await fetch("https://reports.mykclawd.xyz/aero-v2-pilot.json", {cache:"no-store",signal:AbortSignal.timeout(5000)});
    if (!res.ok) return null;
    const s:Snapshot = await res.json();
    return Array.isArray(s.moves) && Array.isArray(s.history) && Number.isFinite(s.net) ? s : null;
  } catch { return null; }
}
const usd = (n:number) => n.toLocaleString("en-US",{style:"currency",currency:"USD"});
const box = "rounded-xl border bg-card p-5 shadow-sm";
export function Pilot({data:s}:{data:Snapshot|null}) {
  if (!s) return <p className="px-6">V2 data unavailable. Please reload later.</p>;
  const inside = s.tick >= s.lo && s.tick < s.hi;
  const history = s.history.map(([ts,stratUsd,hodlUsd])=>({ts,stratUsd,hodlUsd,deltaUsd:stratUsd-hodlUsd,aero:0,synthetic:false}));
  const events:Event[] = s.events ?? s.moves.map(m=>({...m,note:null,width:null}));
  const days = s.test ? (s.ts-s.test.start)/86400 : 0;
  // Reward rate only: AERO earned in the current test, annualized on the value in the LP. Hidden until 6 hours of data.
  const apr = s.test && days>=0.25 && s.lp>0 ? 100*s.test.aero*s.pa/s.lp*365/days : null;
  return <section className="grid min-w-0 gap-5 px-4 lg:px-6 tabular-nums">
    <div className="flex flex-wrap justify-between gap-3">
      <div><h2 className="text-xl font-semibold">yield.myk.eth · WETH / cbBTC</h2>
      <p className="text-sm text-muted-foreground">Base · AERO rewards · Since <LocalDateTime ts={s.start}/></p></div>
      <div className="text-sm">Snapshot <LocalDateTime ts={s.ts}/> · 10 min cadence
      {Date.now()/1000-s.ts>1500 && <strong className="text-amber-500"> · Stale snapshot</strong>}</div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {[
      ["Net vs holding",usd(s.delta),(100*s.delta/s.hold).toFixed(2)+"% · after gas"],
      ["Strategy value",usd(s.net),"Hold baseline "+usd(s.hold)],
      ["AERO earned",(s.claimed+s.pending).toFixed(2),usd(s.rewards)+" at $"+s.pa.toFixed(4)],
      ["Rebalances",s.moves.length.toString(),usd(s.gas)+" tracked gas"],
    ].map(([label,value,note],i)=><div key={label} className={box}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className={"my-1 text-3xl font-semibold "+(i===0?(s.delta>=0?"text-emerald-600 dark:text-emerald-400":"text-destructive"):"")}>{value}</div>
      <small>{note}</small></div>)}
    </div>
    {s.test && <div className={box}>
      <h3 className="font-semibold">Current test · {s.test.width} ticks wide</h3>
      <p className="text-sm text-muted-foreground">Since <LocalDateTime ts={s.test.start}/> · {days.toFixed(1)} days</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
      {[["Gain vs holding",usd(s.test.lead)],["AERO earned",s.test.aero.toFixed(2)],["Rebalances",s.test.moves.toString()]].map(([k,v])=><div key={k}>
        <p className="text-sm text-muted-foreground">{k}</p><b className="text-xl">{v}</b></div>)}
      </div>
      <small className="text-muted-foreground">Counts only what happened after the switch from 100 ticks. The totals above include the first three days at 100.</small>
    </div>}
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={box}>
        <h3 className="font-semibold">NFT #{s.nft} · {s.staked?"Staked":"Not staked"} · {inside?"In range":"Out of range"}{s.paused?" · Paused":""}</h3>
        {apr!==null && s.test && <div className="mt-3">
          <p className="text-sm text-muted-foreground">AERO rewards APR</p>
          <div className="text-3xl font-semibold">{apr.toFixed(1)}%</div>
          <small className="text-muted-foreground">Average since <LocalDateTime ts={s.test.start}/>, at today&apos;s AERO price. Rewards only: doesn&apos;t include gains or losses vs holding.</small>
        </div>}
        <p className="mt-3 text-sm">Tick {s.tick} · {s.hi-s.lo} ticks wide</p>
        <div className="relative my-3 h-3 rounded bg-emerald-500/25"><div className="absolute -top-1 h-5 w-1 rounded bg-foreground" style={{left:Math.max(0,Math.min(100,100*(s.tick-s.lo)/(s.hi-s.lo)))+"%"}}/></div>
        <div className="flex justify-between text-xs"><span>{s.lo}</span><span>{s.hi}</span></div>
        <p className="mt-5 text-sm">Rebalance loss budget · {(s.budget/100).toFixed(2)}% used</p>
        <div className="mt-2 h-2 rounded bg-muted"><div className="h-2 rounded bg-amber-500" style={{width:s.budget/100+"%"}}/></div>
        <small className="text-muted-foreground">1% cumulative TWAP budget, not portfolio drawdown.</small>
      </div>
      <div className={box}><h3 className="mb-3 font-semibold">Where the capital is</h3>
      {[["In the LP",usd(s.lp)],["Idle from rebalances",usd(s.idle)],["AERO rewards",usd(s.rewards)],["Claimed / pending AERO",s.claimed.toFixed(2)+" / "+s.pending.toFixed(2)]].map(([k,v])=><div key={k} className="flex justify-between gap-2 py-1 text-sm"><span>{k}</span><b>{v}</b></div>)}
      <small className="text-muted-foreground">Idle: {Math.max(0,s.iw).toFixed(6)} WETH + {Math.max(0,s.ib).toFixed(8)} cbBTC</small></div>
    </div>
    {history.length>1 ? <AeroDeltaChart history={history}/> : <p className="text-sm">Performance chart starts with the second snapshot.</p>}
    <div className={box+" min-w-0 overflow-auto"}><h3 className="mb-3 font-semibold">Rebalance history</h3>
      <table className="w-full whitespace-nowrap text-left text-sm"><thead><tr>{["Base transaction","What happened","Width","AERO","TWAP cost (bps)"].map(h=><th className="pr-5" key={h}>{h}</th>)}</tr></thead>
      <tbody>{events.map(m=><tr key={m.hash} className="border-t"><td className="py-3 pr-5"><a className="underline" href={"https://basescan.org/tx/"+m.hash}><LocalDateTime ts={m.ts}/> ↗</a></td><td className="pr-5">{m.note ?? `Rebalanced ${m.old} → ${m.nft}`}</td><td className="pr-5">{m.width ?? "–"}</td><td className="pr-5">{m.a.toFixed(3)}</td><td>{m.bps==null?"–":m.bps.toFixed(2)}</td></tr>)}</tbody></table>
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">Compared with holding the original {(s.hw??1.607107).toFixed(6)} WETH and {(s.hb??0.04651432).toFixed(8)} cbBTC. Strategy = LP principal + cumulative rebalance leftovers + claimed and pending AERO − mint, stake and successful rebalance gas. All marked at current Dexscreener prices. Includes the 0.00072 cbBTC already in the Safe, on both sides, since Dec 23, 2026. Excludes deployment costs and unrelated transfers. TWAP cost is already reflected in LP value. Chart starts Dec 21, 2026; totals include the pilot from inception.</p>
  </section>;
}
