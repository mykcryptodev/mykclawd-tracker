"""Daily read-only scoreboard: what other range widths would have earned in the Aero WETH/cbBTC pool.
Never signs or changes anything. Messages Discord only if another width clearly beats the current one, or if this script fails.
Model: samples every 1500 blocks (5 min), 10-min TWAP, spot and TWAP both outside, recenter on spot, 600 s cooldown,
2 bps of the position lost per rebalance (our real moves averaged 1.85), 2 cents gas each, rewards from on-chain reward growth diluted by our own liquidity.
Every range starts centred, and each window is averaged over 12 start times so one lucky start cannot decide it.
All AERO is marked at the current price, like the tracker. Usage: aero_width_scoreboard.py [--dry]"""
import json, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import requests

ROOT = Path.home()/'.openclaw'
DATA = ROOT/'workspace/scripts/data'
TICKS = DATA/'aero-width-ticks.json'          # every sample ever taken
LOG = DATA/'aero-width-scoreboard.jsonl'      # one line per daily result
STATE = DATA/'aero-width-scoreboard-state.json'
OUT = ROOT/'reports/aero-width-scoreboard.json'
PILOT = ROOT/'reports/aero-v2-pilot.json'
CAST = str(Path.home()/'.foundry/bin/cast')
POOL = '0xeC3c3755b9DED4a2960ef50C9b48C1694CE274C2'
CHANNEL = '1509710904932044840'
WIDTHS = (100, 200, 400, 600, 1000, 2000)
STEP, DT, DAY = 1500, 300, 288
STARTS = 12                                   # start times, spread over the first tenth of each window
MARGIN = 2.0                                  # % better than the current width over 30 days
FIRST = (-264414, -264314)                    # original pilot range, before any logged move
Q96, Q128 = 2**96, 2**128
DRY = '--dry' in sys.argv

def save(p, text):
    tmp = p.with_suffix('.tmp'); tmp.write_text(text); tmp.replace(p)

def discord(msg):
    if DRY: print('DRY discord:', msg); return
    r = requests.post(f'https://discord.com/api/v10/channels/{CHANNEL}/messages', json=dict(content=msg),
                      headers=dict(Authorization='Bot '+os.environ['DISCORD_BOT_TOKEN']), timeout=15)
    r.raise_for_status()

# ---------- samples
def urls():
    u = [os.environ[k] for k in ('CDP_RPC_URL', 'THIRDWEB_RPC_URL') if os.environ.get(k)]
    if not u: raise RuntimeError('no RPC configured')
    return u

def collect(rows):
    U = urls()
    sel = [subprocess.check_output([CAST, 'sig', s], text=True).strip() for s in
           ('slot0()', 'rewardGrowthGlobalX128()', 'stakedLiquidity()', 'liquidity()')]
    head = int(requests.post(U[0], json=dict(jsonrpc='2.0', id=1, method='eth_blockNumber', params=[]), timeout=15).json()['result'], 16)-50
    word = lambda h, i=0: int(h[2+64*i:66+64*i], 16)
    def one(b):
        body = [dict(jsonrpc='2.0', id=i, method='eth_call', params=[dict(to=POOL, data=d), hex(b)]) for i, d in enumerate(sel)]
        err = None
        for n in range(6):
            try:
                r = {x['id']: x['result'] for x in requests.post(U[n % len(U)], json=body, timeout=20).json()}
                k = word(r[0], 1)
                return [b, word(r[0]), k-2**256 if k >= 2**255 else k, word(r[1]), word(r[2]), word(r[3])]
            except Exception as e: err = e; time.sleep(1+n)
        raise RuntimeError(f'sample {b}: {type(err).__name__}')
    todo = range(rows[-1][0]+STEP, head, STEP)
    with ThreadPoolExecutor(8) as ex: return rows+list(ex.map(one, todo))

# ---------- replay
sq = lambda k: 1.0001**(k/2)
def amt(L, s, lo, hi):
    a, b = sq(lo), sq(hi); s = max(a, min(s, b)); return L*(b-s)/(b*s), L*(s-a)
def value(L, s, lo, hi):
    x, y = amt(L, s, lo, hi); return x*s*s+y

class Replay:
    def __init__(self, rows, hw, hb, aero_btc, gas_btc, own):
        """hw/hb raw token units; aero_btc = raw cbBTC per AERO; own = our real staked liquidity at each sample."""
        self.S = [r[1]/Q96 for r in rows]; self.K = [r[2] for r in rows]; self.G = [r[3] for r in rows]; self.SL = [r[4] for r in rows]
        self.hw, self.hb, self.pa, self.gas, self.own = hw, hb, aero_btc, gas_btc, own
    def run(self, width, n0, n1):
        S, K, G, SL = self.S, self.K, self.G, self.SL
        lo = K[n0]-width//2; hi = lo+width
        L = (self.hw*S[n0]**2+self.hb)/value(1, S[n0], lo, hi)
        x0, y0 = amt(L, S[n0], lo, hi)
        aero = moves = inside = 0; gas = 0.; last = -9
        for i in range(n0, n1):
            j = i+1; ins = lo <= K[i] < hi; inside += ins
            if ins and lo <= K[j] < hi and SL[i]:
                aero += L*((G[j]-G[i]) % 2**256)/Q128/1e18*SL[i]/(max(SL[i]-self.own[i], 1)+L)
            if j-last < 2: continue
            tw = K[max(0, j-2):j+1]; tw = sum(tw)/len(tw); sp = K[j]
            if not (sp < lo and tw < lo or sp >= hi and tw >= hi): continue
            mv = sp-tw if sp >= hi else tw-sp
            nlo = sp-width//2
            if not -20 <= mv <= 10 or not nlo <= tw < nlo+width: continue
            v = value(L, S[j], lo, hi)*(1-2/1e4)
            lo, hi = nlo, nlo+width; L = v/value(1, S[j], lo, hi); moves += 1; gas += self.gas; last = j
        h = x0*S[n1]**2+y0
        rew = aero*self.pa/h; lp = (value(L, S[n1], lo, hi)-gas)/h-1
        return dict(net=100*(rew+lp), rewards=100*rew, price=100*lp, moves=moves, inside=100*inside/(n1-n0))
    def avg(self, width, n0, n1):
        o = [self.run(width, n0+(n1-n0)*i//(10*STARTS), n1) for i in range(STARTS)]
        r = {k: sum(x[k] for x in o)/len(o) for k in o[0]}
        r.update(low=min(x['net'] for x in o), high=max(x['net'] for x in o)); return r

def own_liquidity(rows, ts, P):
    """Our real liquidity in the staked total, so simulated widths are not diluted by it."""
    seg = [(P['start'], *FIRST)]+[(e['ts'], e['lo'], e['hi']) for e in P['ranges']]
    out = []
    for r, t in zip(rows, ts):
        now = [g for g in seg if g[0] <= t]
        if not now or not now[-1][1] <= r[2] < now[-1][2]: out.append(0); continue
        s = r[1]/Q96; out.append((P['hw']*1e18*s*s+P['hb']*1e8)/value(1, s, *now[-1][1:]))
    return out

def score(rows, P):
    ts = [P['ts']-(P['block']-r[0])*.2 for r in rows]
    s = rows[-1][1]/Q96
    hw, hb = P['hw']*1e18, P['hb']*1e8
    btc = P['hold']/(hw*s*s+hb)               # USD per raw cbBTC unit
    R = Replay(rows, hw, hb, P['pa']/btc, .02/btc, own_liquidity(rows, ts, P))
    n1 = len(rows)-1; n0 = max(0, n1-30*DAY); mid = (n0+n1)//2
    t0 = next((i for i, t in enumerate(ts) if t >= P['test']['start']), None)
    res = []
    for w in WIDTHS:
        r = R.avg(w, n0, n1)
        r.update(width=w, first=R.avg(w, n0, mid)['net'], second=R.avg(w, mid, n1)['net'], week=R.avg(w, n1-7*DAY, n1)['net'],
                 test=R.run(w, t0, n1)['net'] if t0 is not None and n1-t0 >= 12 else None)
        res.append({k: round(v, 3) if isinstance(v, float) else v for k, v in r.items()})
    return res, (n1-n0)/DAY

def verdict(res, current):
    cur = next((r for r in res if r['width'] == current), None)
    if not cur: return None
    ok = [r for r in res if r['net']-cur['net'] >= MARGIN and r['first'] > cur['first'] and r['second'] > cur['second']]
    return max(ok, key=lambda r: r['net']) if ok else None

def main():
    P = json.loads(PILOT.read_text())
    if time.time()-P['ts'] > 3600: raise RuntimeError('pilot snapshot is stale')
    rec = json.loads((DATA/'aero-v2-receipts.json').read_text()).values()
    manual = json.loads((DATA/'aero-v2-manual.json').read_text())
    P['ranges'] = sorted([dict(ts=r['ts'], lo=r['lo'], hi=r['hi']) for r in rec if 'lo' in r]+
                         [dict(ts=m['ts'], lo=m['lo'], hi=m['hi']) for m in manual if 'lo' in m], key=lambda r: r['ts'])
    rows = collect(json.loads(TICKS.read_text()))
    if any(b[0]-a[0] != STEP for a, b in zip(rows, rows[1:])): raise RuntimeError('gap in samples')
    if not DRY: save(TICKS, json.dumps(rows))
    res, days = score(rows, P)
    current = P['hi']-P['lo']
    win = verdict(res, current) if days >= 29.9 else None
    now = int(time.time())
    out = dict(ts=now, days=round(days, 1), current=current, margin=MARGIN, aeroPrice=P['pa'], widths=res,
               winner=win['width'] if win else None,
               real=dict(start=P['test']['start'], net=round(100*P['test']['lead']/P['hold'], 3)))
    print(json.dumps(out))
    if DRY: return
    save(OUT, json.dumps(out, separators=(',', ':'), allow_nan=False))
    with LOG.open('a') as f: f.write(json.dumps(out)+'\n')
    st = json.loads(STATE.read_text()) if STATE.exists() else {}
    if win and (st.get('width') != win['width'] or now-st.get('ts', 0) > 7*86400):
        cur = next(r for r in res if r['width'] == current)
        discord(f"📊 Aero width scoreboard: **{win['width']} ticks** has beaten our {current} for 30 days, "
                f"{win['net']:+.1f}% vs {cur['net']:+.1f}% against holding, and was ahead in both halves. "
                f"This is a replay, not real earnings. Nothing has changed; switching needs your signature. <https://mykclawd.xyz/aero>")
        save(STATE, json.dumps(dict(width=win['width'], ts=now)))

if __name__ == '__main__':
    try: main()
    except Exception as e:
        msg = f'{type(e).__name__}: {str(e)[:150]}' if isinstance(e, (RuntimeError, KeyError, ValueError)) else type(e).__name__
        try: discord(f'⚠️ Aero width scoreboard did not update today ({msg}). The LP and keeper are not affected.')
        finally: raise
