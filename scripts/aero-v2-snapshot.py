"""Read-only pilot collector. Run with CDP_RPC_URL, Foundry cast, requests and the keeper log."""
import json, os, re, subprocess, time
from pathlib import Path
import requests

root = Path.home()/'.openclaw'
out = root/'reports/aero-v2-pilot.json'
cache = root/'workspace/scripts/data/aero-v2-receipts.json'
log = cache.with_name('aero_v2_keeper.log')
safe = '0x4d63da43f74e864f069f908465f2f3f13977976e'
module = '0xe4587c06bb358ceffa66bc61c1172edb5fdd9b6c'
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
def receipt(h):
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
        if l['address'].lower()==module and t[0]==event:
            tick,lo,hi,before,after,_,_=words(l['data'])
            row.update(old=int(t[1],16),nft=int(t[2],16),tick=tick,lo=lo,hi=hi,bps=10000*(before-after)/before)
    return row
rows=json.loads(cache.read_text()) if cache.exists() else {}
hashes=[mint,stake]+re.findall(r'yield\.myk\.eth rebalanced .*?tx/(0x[a-fA-F0-9]{64})',log.read_text())
for h in hashes:
    if h not in rows: rows[h]=receipt(h)
save(cache,rows)
moves=sorted((r for r in rows.values() if 'nft' in r),key=lambda r:r['ts'])
tid=8986765
for r in moves:
    if r['old']!=tid: raise ValueError('missing rebalance')
    tid=r['nft']
if call(module,'currentTokenId()')[0]!=tid: raise ValueError('incomplete keeper history')
staked=bool(call(gauge,'stakedContains(address,uint256)',safe,tid)[0])
pending=call(gauge,'earned(address,uint256[])',safe,'['+str(tid)+']')[0]/1e18
lo,hi,L=call(npm,'positions(uint256)',tid)[5:8]
sqrt,tick=call(pool,'slot0()')[:2]
a,b=1.0001**(lo/2),1.0001**(hi/2)
s=max(a,min(sqrt/2**96,b))
w=L*(b-s)/(b*s)/1e18
c=L*(s-a)/1e8
iw=sum(r['w'] for r in moves)
ib=sum(r['b'] for r in moves)
claimed=sum(r['a'] for r in moves)
gas=sum(r['gas'] for r in rows.values())
pw,pb,pa=map(price,[eth,btc,aero])
lp=w*pw+c*pb
idle=iw*pw+ib*pb
hold=-rows[mint]['w']*pw-rows[mint]['b']*pb
rewards=(claimed+pending)*pa
net=lp+idle+rewards-gas*pw
ts=timestamp(block)
history=json.loads(out.read_text())['history'] if out.exists() else []
history=[p for p in history if p[0]//600<ts//600]
history.append([ts,round(net,2),round(hold,2)])
data=dict(ts=ts,start=rows[mint]['ts'],block=int(block,16),nft=tid,staked=staked,paused=bool(call(module,'paused()')[0]),lo=lo,hi=hi,tick=tick,lp=lp,idle=idle,iw=iw,ib=ib,hold=hold,claimed=claimed,pending=pending,pa=pa,rewards=rewards,gas=gas*pw,net=net,delta=net-hold,budget=call(module,'lossUsedPpm()')[0],moves=moves[::-1],history=history[-4320:])
print({k:v for k,v in data.items() if k not in ('history','moves')},len(moves))
save(out,data)
