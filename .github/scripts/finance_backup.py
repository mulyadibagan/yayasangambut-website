import urllib.parse
import os, json, hashlib, urllib.request as http, urllib.error, time, sqlite3, concurrent.futures, gzip, threading, sys
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
env=os.environ
assert all(env.get(x) for x in ['ACCOUNT','CF','DATABASE','ARCHIVE'])
base='https://api.cloudflare.com/client/v4/accounts/'+env['ACCOUNT']
source='/r2/buckets/yg-staff-media/objects'
dest='yg-finance-private-backup-20261222'
run=time.strftime('daily-%Y-%m-%d',time.gmtime(time.time()+7*3600))
target='/r2/buckets/'+dest+'/objects/'+run+'/'
db='/d1/database/'+env['DATABASE']
def request(path,method='GET',body=None,binary=False):
    data=json.dumps(body).encode() if isinstance(body,dict) else body
    headers={'Authorization':'Bearer '+env['CF'],'Content-Type':'application/json' if isinstance(body,dict) else 'application/octet-stream','Accept-Encoding':'identity'}
    for n in range(5):
        try:
            with http.urlopen(http.Request(base+path,data=data,headers=headers,method=method),timeout=90) as res:
                raw=res.read()
            if binary: return raw
            obj=json.loads(raw)
            if not obj['success']: raise ValueError('api')
            return obj
        except urllib.error.HTTPError as e:
            if e.code not in (429,500,502,503,504) or n==4: raise
            time.sleep(2**n)
def inventory():
    objs={}; cursor=''
    for i in range(30):
        r=request(source+'?limit=500'+cursor)
        for x in r['result']:objs[x['key']]=x
        c=(r.get('result_info') or {}).get('cursor')
        if not c:break
        cursor='&cursor='+urllib.parse.quote(c,safe='')
    else:raise ValueError('pagination')
    assert objs
    return objs
def sha(x):return hashlib.sha256(x).hexdigest()
def restore(name,blob):
    if blob[:4]!=b'YGF1':raise ValueError('archive format')
    key=hashlib.scrypt(env['ARCHIVE'].encode(),salt=blob[4:20],n=16384,r=8,p=1,dklen=32)
    return AESGCM(key).decrypt(blob[20:32],blob[32:],name.encode())

def archive(name,data):
    salt=os.urandom(16);nonce=os.urandom(12)
    k=hashlib.scrypt(env['ARCHIVE'].encode(),salt=salt,n=16384,r=8,p=1,dklen=32)
    aes=AESGCM(k)
    blob=b'YGF1'+salt+nonce+aes.encrypt(nonce,data,name.encode())
    request(target+name,'PUT',blob,True)
    saved=request(target+name,binary=True)
    assert saved==blob and restore(name,saved)==data
    return sha(blob)
def export():
    payload={'output_format':'polling'}
    for _ in range(90):
        j=request(db+'/export','POST',payload)['result']
        if j['status']=='complete':break
        assert j['status']!='error'
        payload['current_bookmark']=j['at_bookmark'];time.sleep(2)
    else: raise TimeoutError()
    url=j['result']['signed_url']
    assert url.startswith('https://')
    sql=http.urlopen(url,timeout=120).read()
    assert len(sql)>1000
    digest=archive('database.sql.gz.enc',gzip.compress(sql))
    recovered=gzip.decompress(restore('database.sql.gz.enc',request(target+'database.sql.gz.enc',binary=True)))
    assert recovered==sql
    con=sqlite3.connect(':memory:')
    con.executescript(recovered.decode())
    assert con.execute('pragma integrity_check').fetchone()[0]=='ok'
    tables=con.execute("select count(*) from sqlite_master where type='table'").fetchone()[0]
    assert tables>0
    print('BACKUP verified SQL',len(sql),'bytes',tables,'tables',flush=True)
    return dict(bookmark=j.get('at_bookmark'),sha256=sha(sql),encrypted_sha256=digest,tables=tables)
def main():
    global stage
    stage='source'
    assert request(db)['result']['name']=='yg-staff'
    before=inventory()
    print('COUNT',len(before),flush=True)
    stage='destination'
    try: request('/r2/buckets/'+dest)
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        request('/r2/buckets','POST',{'name':dest})
    # Only a fully verified snapshot has a manifest. Never overwrite one.
    stage='duplicate check'
    try:
        existing=request(target+'manifest.json.enc',binary=True)
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
    else:
        info=json.loads(restore('manifest.json.enc',existing))
        assert info['run']==run and info['database']['tables'] and info['objects']
        print('BACKUP already verified',run,flush=True)
        return
    stage='D1'
    database=export()
    stage='R2'
    def copy(pair):
        i,key=pair; obj=before[key]
        assert not any(x in ('.','..') for x in key.split('/'))
        raw=request(source+'/'+urllib.parse.quote(key,safe='/'),binary=True)
        assert len(raw)==int(obj['size'])
        name='object-%06d.enc'%i
        return dict(metadata=obj,file=name,sha256=sha(raw),encrypted_sha256=archive(name,raw))
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        objects=list(pool.map(copy,enumerate(sorted(before))))
    stage='inventory'
    def snapshot(inv):return {k:(v['size'],v['etag'],v.get('last_modified')) for k,v in inv.items()}
    assert snapshot(inventory())==snapshot(before)
    stage='manifest'
    manifest=json.dumps(dict(database=database,objects=objects,run=run,utc=time.strftime('%FT%TZ',time.gmtime())),sort_keys=True).encode()
    digest=archive('manifest.json.enc',manifest)
    print('BACKUP verified',run,len(objects),sum(int(x['size']) for x in before.values()),digest)
def drill(day):
    global stage
    from datetime import date
    stage='restore-manifest'
    from datetime import timedelta
    today=date.fromisoformat(run[6:])
    days=[today,today-timedelta(days=1)] if day=='latest' else [date.fromisoformat(day)]
    for candidate in days:
        label='daily-'+candidate.isoformat()
        prefix='/r2/buckets/'+dest+'/objects/'+label+'/'
        try:
            blob=request(prefix+'manifest.json.enc',binary=True)
            break
        except urllib.error.HTTPError as e:
            if e.code!=404:raise
    else:raise ValueError('No recent snapshot')
    manifest=json.loads(restore('manifest.json.enc',blob))
    assert manifest['run']==label
    def recover(meta,name):
        blob=request(prefix+name,binary=True)
        assert sha(blob)==meta['encrypted_sha256']
        result=restore(name,blob)
        if name=='database.sql.gz.enc':result=gzip.decompress(result)
        assert sha(result)==meta['sha256']
        return result
    stage='restore-sql'
    database=manifest['database']
    sql=recover(database,'database.sql.gz.enc')
    con=sqlite3.connect(':memory:')
    try:
        con.execute('PRAGMA trusted_schema=OFF')
        con.set_authorizer(lambda op,*args: sqlite3.SQLITE_DENY if op in
                           (sqlite3.SQLITE_ATTACH,sqlite3.SQLITE_DETACH) else sqlite3.SQLITE_OK)
        con.executescript(sql.decode())
        con.execute('PRAGMA query_only=ON')
        assert con.execute('PRAGMA integrity_check').fetchall()==[('ok',)]
        tables=con.execute("SELECT count(*) FROM sqlite_master WHERE type='table'").fetchone()[0]
        assert tables==database['tables'] and tables>0
        print('RESTORE SQL OK',label,tables,'tables',flush=True)
    finally:
        con.close()
    stage='restore-media'
    objects=manifest['objects']
    assert objects and len({obj['metadata']['key'] for obj in objects})==len(objects)
    def verify(pair):
        i,obj=pair
        name='object-%06d.enc'%i
        assert obj['file']==name
        size=len(recover(obj,name))
        assert size==int(obj['metadata']['size'])
        return size
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        sizes=list(pool.map(verify,enumerate(objects)))
    print('RESTORE MEDIA OK',len(sizes),'objects',sum(sizes),'bytes',flush=True)

stage='start'
if not __debug__:raise RuntimeError('Integrity assertions must be enabled')
try:
    if env.get('RESTORE_DAY'):drill(env['RESTORE_DAY'])
    else:main()
except Exception as e:
    print('STEP',stage,type(e).__name__,getattr(e,'code',0),'line',__import__('traceback').extract_tb(e.__traceback__)[-1].lineno)
    sys.exit(1)
