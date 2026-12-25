import { AeroDeltaChart } from "./aero-charts";
import { LocalDateTime } from "@/components/local-datetime";

type Move = {hash:string; ts:number; old:number; nft:number; bps:number; a:number};
type Event = {hash:string; ts:number; note:string|null; old:number|null; nft:number|null; width:number|null; a:number; bps:number|null};
type Test = {start:number; width:number; lead:number; aero:number; moves:number};
// One entry per Safe running the strategy, each measured against its own starting amounts.
type Vault = Record<"ts"|"start"|"aprStart"|"aprAero"|"nft"|"lo"|"hi"|"tick"|"lp"|"idle"|"iw"|"ib"|"hold"|"hw"|"hb"|"claimed"|"pending"|"rewards"|"gas"|"net"|"delta"|"budget"|"moves",number> & {label:string; safe:string; staked:boolean; paused:boolean; events:Event[]};
type Total = Record<"net"|"hold"|"delta"|"lp"|"idle"|"claimed"|"pending"|"rewards"|"gas"|"moves",number>;
type Snapshot = Record<"ts"|"start"|"lo"|"hi"|"tick"|"budget"|"nft"|"net"|"hold"|"lp"|"idle"|"iw"|"ib"|"gas"|"delta"|"claimed"|"pending"|"rewards"|"pa",number> & {
  staked:boolean; paused:boolean; moves:Move[]; history:[number,number,number][];
  test?:Test; events?:Event[]; hw?:number; hb?:number; vaults?:Vault[]; total?:Total; totalHistory?:[number,number,number][];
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
const signed = (n:number) => (n>0?"+":n<0?"−":"")+usd(Math.abs(n));
const tone = (n:number) => n>=0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive";
// Reward rate only: AERO earned over the period, annualized on the value in the LP. Null until 6 hours of data.
const aprOf = (v:Vault, pa:number) => { const days=(v.ts-v.aprStart)/86400; return days>=0.25 && v.lp>0 ? 100*v.aprAero*pa/v.lp*365/days : null; };
function SafeCard({v,pa}:{v:Vault;pa:number}) {
  const inside = v.tick >= v.lo && v.tick < v.hi, apr = aprOf(v,pa);
  return <div className={box}>
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="font-semibold"><a className="underline" href={"https://basescan.org/address/"+v.safe}>{v.label}</a></h3>
      <span className="text-sm text-muted-foreground">{v.staked?"Staked":"Not staked"} · {inside?"In range":"Out of range"}{v.paused?" · Paused":""}</span>
    </div>
    {Date.now()/1000-v.ts>1500 && <strong className="text-sm text-amber-500">Stale: last read <LocalDateTime ts={v.ts}/></strong>}
    <div className="mt-3 grid grid-cols-2 gap-3">
      {[["Value",usd(v.net),""],["Net vs holding",signed(v.delta),tone(v.delta)],["AERO rewards APR",apr===null?"After 6 hours":apr.toFixed(1)+"%",""],["AERO earned",(v.claimed+v.pending).toFixed(2),""]].map(([k,x,c])=><div key={k}>
        <p className="text-sm text-muted-foreground">{k}</p><b className={"text-xl "+c}>{x}</b></div>)}
    </div>
    <p className="mt-4 text-sm">NFT #{v.nft} · tick {v.tick} · {v.hi-v.lo} ticks wide</p>
    <div className="relative my-3 h-3 rounded bg-emerald-500/25"><div className="absolute -top-1 h-5 w-1 rounded bg-foreground" style={{left:Math.max(0,Math.min(100,100*(v.tick-v.lo)/(v.hi-v.lo)))+"%"}}/></div>
    <div className="flex justify-between text-xs"><span>{v.lo}</span><span>{v.hi}</span></div>
    <div className="mt-4 text-sm">
      {[["In the LP",usd(v.lp)],["Idle",usd(v.idle)],["Rebalances",v.moves.toString()],["Rebalance loss budget used",(v.budget/100).toFixed(2)+"%"],["In the strategy since",null]].map(([k,x])=><div key={k} className="flex justify-between gap-2 py-1"><span>{k}</span><b>{x ?? <LocalDateTime ts={v.start}/>}</b></div>)}
    </div>
  </div>;
}
export function Pilot({data:s}:{data:Snapshot|null}) {
  if (!s) return <p className="px-6">V2 data unavailable. Please reload later.</p>;
  if (!s.vaults?.length || !s.total) return <p className="px-6">Safe data is still loading. Please check back in 10 minutes.</p>;
  const vaults = s.vaults, t = s.total;
  const history = (s.totalHistory ?? s.history).map(([ts,stratUsd,hodlUsd])=>({ts,stratUsd,hodlUsd,deltaUsd:stratUsd-hodlUsd,aero:0,synthetic:false}));
  const events = vaults.flatMap(v=>v.events.map(e=>({...e,label:v.label}))).sort((a,b)=>b.ts-a.ts);
  // Weighted by LP value; Safes with under 6 hours of data are left out.
  const rated = vaults.filter(v=>aprOf(v,s.pa)!==null), ratedLp = rated.reduce((n,v)=>n+v.lp,0);
  const apr = ratedLp>0 ? rated.reduce((n,v)=>n+aprOf(v,s.pa)!*v.lp,0)/ratedLp : null;
  const days = s.test ? (s.ts-s.test.start)/86400 : 0;
  return <section className="grid min-w-0 gap-5 px-4 lg:px-6 tabular-nums">
    <div className="flex flex-wrap justify-between gap-3">
      <div><h2 className="text-xl font-semibold">WETH / cbBTC · {vaults.length} {vaults.length===1?"Safe":"Safes"}</h2>
      <p className="text-sm text-muted-foreground">{vaults.map(v=>v.label).join(" + ")} · Base · Since <LocalDateTime ts={s.start}/></p></div>
      <div className="text-sm">Snapshot <LocalDateTime ts={s.ts}/> · 10 min cadence
      {Date.now()/1000-s.ts>1500 && <strong className="text-amber-500"> · Stale snapshot</strong>}</div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {[
      ["Net vs holding",signed(t.delta),(100*t.delta/t.hold).toFixed(2)+"% · after gas"],
      ["Strategy value",usd(t.net),"Hold baseline "+usd(t.hold)],
      ["AERO earned",(t.claimed+t.pending).toFixed(2),usd(t.rewards)+" at $"+s.pa.toFixed(4)],
      ["AERO rewards APR",apr===null?"–":apr.toFixed(1)+"%",rated.length<vaults.length?"Leaves out Safes that just joined":"Rewards only, before gains or losses vs holding"],
    ].map(([label,value,note],i)=><div key={label} className={box}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className={"my-1 text-3xl font-semibold "+(i===0?tone(t.delta):"")}>{value}</div>
      <small>{note}</small></div>)}
    </div>
    <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">{vaults.map(v=><SafeCard key={v.safe} v={v} pa={s.pa}/>)}</div>
    {s.test && <div className={box}>
      <h3 className="font-semibold">yield.myk.eth test · {s.test.width} ticks wide</h3>
      <p className="text-sm text-muted-foreground">Since <LocalDateTime ts={s.test.start}/> · {days.toFixed(1)} days</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
      {[["Gain vs holding",signed(s.test.lead)],["AERO earned",s.test.aero.toFixed(2)],["Rebalances",s.test.moves.toString()]].map(([k,v])=><div key={k}>
        <p className="text-sm text-muted-foreground">{k}</p><b className="text-xl">{v}</b></div>)}
      </div>
      <small className="text-muted-foreground">Counts only what happened after yield.myk.eth switched from 100 ticks. Its totals above include the first three days at 100.</small>
    </div>}
    {history.length>1 ? <AeroDeltaChart history={history}/> : <p className="text-sm">Performance chart starts with the second snapshot.</p>}
    <div className={box+" min-w-0 overflow-auto"}><h3 className="mb-3 font-semibold">Rebalance history</h3>
      <table className="w-full whitespace-nowrap text-left text-sm"><thead><tr>{["Base transaction","Safe","What happened","Width","AERO","TWAP cost (bps)"].map(h=><th className="pr-5" key={h}>{h}</th>)}</tr></thead>
      <tbody>{events.map(m=><tr key={m.hash} className="border-t"><td className="py-3 pr-5"><a className="underline" href={"https://basescan.org/tx/"+m.hash}><LocalDateTime ts={m.ts}/> ↗</a></td><td className="pr-5">{m.label}</td><td className="pr-5">{m.note ?? `Rebalanced ${m.old} → ${m.nft}`}</td><td className="pr-5">{m.width ?? "–"}</td><td className="pr-5">{m.a.toFixed(3)}</td><td>{m.bps==null?"–":m.bps.toFixed(2)}</td></tr>)}</tbody></table>
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">Each Safe is compared with simply holding the WETH and cbBTC it started with: {vaults.map(v=>`${v.label} ${v.hw.toFixed(4)} WETH + ${v.hb.toFixed(5)} cbBTC`).join("; ")}. Strategy = LP + idle WETH and cbBTC + AERO earned by the strategy − gas. AERO the Safes already held isn&apos;t counted. All at current Dexscreener prices. For the added Safes, WETH or cbBTC sent in or out later moves both sides equally. APR is averaged from when each Safe went to 600 ticks, at today&apos;s AERO price, and doesn&apos;t include gains or losses vs holding. The loss budget is 1% per Safe and resets only when that Safe signs. Contract setup costs aren&apos;t included. The chart starts Dec 21, 2026, and each Safe is added when it joins.</p>
  </section>;
}
