"""Read-only pilot collector. Run with CDP_RPC_URL, Foundry cast, requests and the keeper log."""
import json, os, re, subprocess, time
from pathlib import Path
import requests

root = Path.home()/'.openclaw'
out = root/'reports/aero-v2-pilot.json'
cache = root/'workspace/scripts/data/aero-v2-receipts.json'
log = cache.with_name('aero_v2_keeper.log')
safe = '0x4d63da43f74e864f069f908465f2f3f13977976e'
old_module = '0xe4587c06bb358ceffa66bc61c1172edb5fdd9b6c'
new_module = '0x4dce71b1ec87da164b632a1d1c9e51d89830e341'
modules = (old_module, new_module)
pool = '0xec3c3755b9ded4a2960ef50c9b48c1694ce274c2'
gauge = '0xabb3fb6659e05847631896cb87a6d1b8bc0c6d8c'
npm = '0x4857db576ee0e45f10525ec59527bfd10beec60b'
eth = '0x4200000000000000000000000000000000000006'
btc = '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf'
aero = '0x3f5bf3edac59d650d8fdf9657a71f2f904a3a4ee'
event = '0x913378d893ee27b35f05fa671d86c15d7128076d33f29d49115f7907de2fc376'
mint = '0xdf5312b064ff25f2ca6cdfd5803f96895b8b0e9bcc634987dc82621fa264c673'
stake = '0xdf1be4a3ac14bca1fb3ae55987b6a5da36f8dcd2218c9af9f2c2315d3f8ac6db'
def save(p,data):
    tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,separators=(',',':'),allow_nan=False))
    tmp.replace(p)
def rpc(method,*params):
    return requests.post(os.environ['CDP_RPC_URL'],json=dict(id=1,jsonrpc='2.0',method=method,params=params),timeout=15).json()['result']
def words(raw):
    return [int.from_bytes(bytes.fromhex(raw[i:i+64]),'big',signed=True) for i in range(2,len(raw),64)]
def timestamp(n):
    return int(rpc('eth_getBlockByNumber',n,False)['timestamp'],16)
block=hex(int(rpc('eth_blockNumber'),16)-10)
def call(addr,sig,*args):
    data=subprocess.check_output([str(Path.home()/'.foundry/bin/cast'),'calldata',sig,*map(str,args)],text=True).strip()
    return words(rpc('eth_call',dict(to=addr,data=data),block))
def price(token):
    rows=requests.get('https://api.dexscreener.com/tokens/v1/base/'+token,timeout=12).json()
    pairs=[r for r in rows if r['baseToken']['address'].lower()==token and r.get('priceUsd')]
    return float(max(pairs,key=lambda r:r.get('liquidity',{}).get('usd',0))['priceUsd'])
def receipt(h,safe=safe,modules=modules):
    r=rpc('eth_getTransactionReceipt',h)
    if not r or r['status']!='0x1': raise ValueError('receipt not confirmed')
    gas=(int(r['gasUsed'],16)*int(r['effectiveGasPrice'],16)+int(r.get('l1Fee','0x0'),16))/1e18
    amounts={eth:0,btc:0,aero:0}
    for l in r['logs']:
        t=l['topics']
        token=l['address'].lower()
        if token in amounts and t[0].startswith('0xddf252ad') and len(t)==3:
            amounts[token]+=int(l['data'],16)*(int(t[2].endswith(safe[2:]))-int(t[1].endswith(safe[2:])))
    row=dict(hash=h,ts=timestamp(r['blockNumber']),gas=gas,w=amounts[eth]/1e18,b=amounts[btc]/1e8,a=amounts[aero]/1e18)
    for l in r['logs']:
        t=l['topics']
        if l['address'].lower() in modules and t[0]==event:
            tick,lo,hi,before,after,_,_=words(l['data'])
            row.update(old=int(t[1],16),nft=int(t[2],16),tick=tick,lo=lo,hi=hi,bps=10000*(before-after)/before)
    return row
module = new_module if call(new_module,'currentTokenId()')[0] else old_module
rows=json.loads(cache.read_text()) if cache.exists() else {}
# Safe-signed position changes: [{"hash":..., "nft": id tracked afterwards or null}]
manual_file=cache.with_name('aero-v2-manual.json')
manual_rows=json.loads(manual_file.read_text()) if manual_file.exists() else []
manual={m['hash']:m.get('nft') for m in manual_rows}
notes={m['hash']:m.get('note','Safe transaction') for m in manual_rows}
hashes=[mint,stake,*manual]+re.findall(r'yield\.myk\.eth rebalanced .*?tx/(0x[a-fA-F0-9]{64})',log.read_text())
for h in hashes:
    if h not in rows: rows[h]=receipt(h)
for h,i in manual.items(): rows[h].update(manual=True,**({'nft':i} if i else {}))
save(cache,rows)
flows=sorted((r for h,r in rows.items() if h not in (mint,stake)),key=lambda r:r['ts'])
moves=[r for r in flows if not r.get('manual')]
tid=8986765
for r in flows:
    if not r.get('manual') and r['old']!=tid: raise ValueError('missing rebalance')
    tid=r.get('nft',tid)
if call(module,'currentTokenId()')[0]!=tid: raise ValueError('incomplete keeper history')
staked=bool(call(gauge,'stakedContains(address,uint256)',safe,tid)[0])
pending=call(gauge,'earned(address,uint256[])',safe,'['+str(tid)+']')[0]/1e18
lo,hi,L=call(npm,'positions(uint256)',tid)[5:8]
sqrt,tick=call(pool,'slot0()')[:2]
a,b=1.0001**(lo/2),1.0001**(hi/2)
s=max(a,min(sqrt/2**96,b))
w=L*(b-s)/(b*s)/1e18
c=L*(s-a)/1e8
iw=sum(r['w'] for r in flows)
ib=sum(r['b'] for r in flows)
# cbBTC that sat in the Safe before the pilot joins the strategy under the new module: same amount on both sides
extra=0.00072121 if module==new_module else 0
ib+=extra
claimed=sum(r['a'] for r in flows)
gas=sum(r['gas'] for r in rows.values())
pw,pb,pa=map(price,[eth,btc,aero])
lp=w*pw+c*pb
idle=iw*pw+ib*pb
hold=-rows[mint]['w']*pw-rows[mint]['b']*pb+extra*pb
rewards=(claimed+pending)*pa
net=lp+idle+rewards-gas*pw
ts=timestamp(block)
history=json.loads(out.read_text())['history'] if out.exists() else []
history=[p for p in history if p[0]//600<ts//600]
history.append([ts,round(net,2),round(hold,2)])
data=dict(ts=ts,start=rows[mint]['ts'],block=int(block,16),nft=tid,staked=staked,paused=bool(call(module,'paused()')[0]),lo=lo,hi=hi,tick=tick,lp=lp,idle=idle,iw=iw,ib=ib,hold=hold,claimed=claimed,pending=pending,pa=pa,rewards=rewards,gas=gas*pw,net=net,delta=net-hold,budget=call(module,'lossUsedPpm()')[0],moves=moves[::-1],history=history[-4320:])
print({k:v for k,v in data.items() if k not in ('history','moves')},len(moves))
# 600-tick test, measured from the first snapshot after the position was opened (so excludes the cost of switching)
T0=1797982617
data['test']=dict(start=T0,width=600,lead=round(net-hold-6.1467,2),aero=claimed+pending-341.146977-0.128243,moves=sum(r['ts']>T0 for r in moves))
data['events']=[dict(hash=r['hash'],ts=r['ts'],note=notes.get(r['hash']),old=r.get('old'),nft=r.get('nft'),width=r['hi']-r['lo'] if 'lo' in r else None,a=r['a'],bps=r.get('bps')) for r in flows[::-1]]
data['hw']=-rows[mint]['w'];data['hb']=-rows[mint]['b']+extra

# ---------- all Safes. Added Safes run the same audited module with every WETH/cbBTC in the Safe belonging to the strategy.
# Baseline = Safe balances just before the first rebalance + the ~$1 starter position. WETH/cbBTC sent in or out later
# (balance not explained by rebalances) moves the baseline by the same amount, so it never counts as profit or loss.
ADDED=[dict(label='wishlist.holiday',safe='0xfac5f38f795bc4f39950cca8527eea00d5bb0ef7',module='0xac6f21a205df9d9b62c89d377fdfa33d0d5c681a',seed=9899843),
       dict(label='mykclawd',safe='0xf142022273602c6a6c0ea7a044d21082273bd686',module='0xf05f5147e282c40a65a79996d61073cb17717381',seed=9900427)]
def amounts(L,sq,lo,hi):
    a,b=1.0001**(lo/2),1.0001**(hi/2);x=max(a,min(sq,b));return L*(b-x)/(b*x)/1e18,L*(x-a)/1e8
def archive(addr,sig,n,*args):
    data_=subprocess.check_output([str(Path.home()/'.foundry/bin/cast'),'calldata',sig,*map(str,args)],text=True).strip()
    for u in (os.environ['THIRDWEB_RPC_URL'],os.environ['CDP_RPC_URL']):
        j=requests.post(u,json=dict(id=1,jsonrpc='2.0',method='eth_call',params=[dict(to=addr,data=data_),hex(n)]),timeout=20).json()
        if j.get('result','0x')!='0x': return words(j['result'])
    raise ValueError('archive read failed')
def added(v,old):
    sf,mod=v['safe'],v['module'];nft=call(mod,'currentTokenId()')[0]
    hs=re.findall(re.escape(v['label'])+r' rebalanced .*?tx/(0x[a-fA-F0-9]{64})',log.read_text())
    if not nft or not hs: return None                       # not live yet
    f=cache.with_name('aero-vault-'+v['label']+'.json');st=json.loads(f.read_text()) if f.exists() else {'rows':{}}
    for h in hs:
        if h not in st['rows']: st['rows'][h]=receipt(h,sf,(mod,))
    mv=sorted(st['rows'].values(),key=lambda q:q['ts'])
    if 'w0' not in st:
        n=int(rpc('eth_getTransactionReceipt',mv[0]['hash'])['blockNumber'],16)-1
        l,u,q=archive(npm,'positions(uint256)',n,v['seed'])[5:8];x,y=amounts(q,archive(pool,'slot0()',n)[0]/2**96,l,u)
        st.update(bw=archive(eth,'balanceOf(address)',n,sf)[0]/1e18,bb=archive(btc,'balanceOf(address)',n,sf)[0]/1e8);st.update(w0=st['bw']+x,b0=st['bb']+y)
    save(f,st)
    t_=v['seed']
    for q in mv:
        if q['old']!=t_: raise ValueError('missing rebalance')
        t_=q['nft']
    if t_!=nft: raise ValueError('incomplete keeper history')
    l,u,q=call(npm,'positions(uint256)',nft)[5:8];x,y=amounts(q,sqrt/2**96,l,u)
    iw_,ib_=call(eth,'balanceOf(address)',sf)[0]/1e18,call(btc,'balanceOf(address)',sf)[0]/1e8
    dw,db=iw_-st['bw']-sum(m['w'] for m in mv),ib_-st['bb']-sum(m['b'] for m in mv)
    pend=call(gauge,'earned(address,uint256[])',sf,'['+str(nft)+']')[0]/1e18;cl=sum(m['a'] for m in mv);g=sum(m['gas'] for m in mv)*pw
    hw_,hb_=st['w0']+dw,st['b0']+db;hold_=hw_*pw+hb_*pb;lp_=x*pw+y*pb;idle_=iw_*pw+ib_*pb;net_=lp_+idle_+(cl+pend)*pa-g
    hist=[p for p in (old or {}).get('history',[]) if p[0]//600<ts//600]+[[ts,round(net_,2),round(hold_,2)]]
    return dict(label=v['label'],safe=sf,ts=ts,start=mv[0]['ts'],aprStart=mv[0]['ts'],nft=nft,staked=bool(call(gauge,'stakedContains(address,uint256)',sf,nft)[0]),paused=bool(call(mod,'paused()')[0]),lo=l,hi=u,tick=tick,lp=lp_,idle=idle_,iw=iw_,ib=ib_,hold=hold_,hw=hw_,hb=hb_,claimed=cl,pending=pend,aprAero=cl+pend,rewards=(cl+pend)*pa,gas=g,net=net_,delta=net_-hold_,budget=call(mod,'lossUsedPpm()')[0],moves=len(mv),
        events=[dict(hash=m['hash'],ts=m['ts'],note='Joined the strategy' if m is mv[0] else None,old=m['old'],nft=m['nft'],width=m['hi']-m['lo'],a=m['a'],bps=m['bps']) for m in mv[::-1]],history=hist[-4320:])
prev=json.loads(out.read_text()) if out.exists() else {}
was={v['label']:v for v in prev.get('vaults',[])}
main_={k:data[k] for k in('ts','start','nft','staked','paused','lo','hi','tick','lp','idle','iw','ib','hold','hw','hb','claimed','pending','rewards','gas','net','delta','budget','events')}
vaults=[dict(main_,label='yield.myk.eth',safe=safe,aprStart=T0,aprAero=data['test']['aero'],moves=len(moves))]
for v in ADDED:
    try: e=added(v,was.get(v['label']))
    except Exception as err:
        print(v['label'],'not updated:',type(err).__name__,str(err)[:150]);e=was.get(v['label'])   # keep the last good reading; its own ts shows the age
    if e: vaults.append(e)
data['vaults']=vaults
data['total']={k:sum(v[k] for v in vaults) for k in('net','hold','delta','lp','idle','claimed','pending','rewards','gas','moves')}
# combined chart: before a Safe joins it adds nothing to either line
tot=[]
for t,n_,h_ in data['history']:
    for v in vaults[1:]:
        q=[p for p in v['history'] if p[0]<=t]
        if q: n_+=q[-1][1];h_+=q[-1][2]
    tot.append([t,round(n_,2),round(h_,2)])
data['totalHistory']=tot
save(out,data)
