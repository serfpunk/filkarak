import os, subprocess, time, urllib.request, urllib.error, json, hashlib, hmac, urllib.parse, uuid, socket
from concurrent.futures import ThreadPoolExecutor
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
db_url=os.environ.get('TEST_DATABASE_URL')
if not db_url: raise SystemExit('Укажите TEST_DATABASE_URL для отдельной тестовой базы (нужно право CREATE SCHEMA).')
schema='creatorhub_test_'+uuid.uuid4().hex
with socket.socket() as sock:
 sock.bind(('127.0.0.1', 0)); port=sock.getsockname()[1]
base_env={**os.environ, 'TEST_SCHEMA':schema}
subprocess.run(['node','tests/test-db.cjs','create'],cwd=root,env=base_env,check=True)

token='123456789:abcdefghijklmnopqrstuvwxyz_ABCDEF'
secret='test_secret_12345678901234'
env={**os.environ,'NODE_ENV':'production','HOST':'127.0.0.1','PORT':str(port),'DATABASE_URL':db_url,'PGOPTIONS':f'-c search_path={schema}','TELEGRAM_BOT_TOKEN':token,'TELEGRAM_WEBHOOK_SECRET':secret,'ADMIN_PASSWORD':'local-test-password-very-long','SESSION_SECRET':'session-test-secret-very-long','TELEGRAM_SETUP':'false','DEV_PREVIEW':'false'}
def start():
 p=subprocess.Popen(['./node_modules/.bin/tsx','server.ts'],cwd=root,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
 for _ in range(100):
  try:
   req('GET','/api/admin/auth-status'); return p
  except Exception:
   if p.poll() is not None: raise RuntimeError(p.stderr.read().decode())
   time.sleep(.1)
 raise RuntimeError('server did not start')
def req(method,path,body=None,headers={}):
 r=urllib.request.Request(f'http://127.0.0.1:{port}'+path,method=method,data=json.dumps(body).encode() if body is not None else None,headers={'Content-Type':'application/json',**headers})
 try:
  with urllib.request.urlopen(r,timeout=5) as resp: return resp.status,json.load(resp)
 except urllib.error.HTTPError as e:
  try: return e.code,json.load(e)
  except json.JSONDecodeError: return e.code,{}
def init(uid, age=0):
 data={'auth_date':str(int(time.time())-age),'query_id':'abc','user':json.dumps({'id':uid,'first_name':'Test'},separators=(',',':'))}
 check='\n'.join(k+'='+v for k,v in sorted(data.items()))
 key=hmac.new(b'WebAppData',token.encode(),hashlib.sha256).digest()
 data['hash']=hmac.new(key,check.encode(),hashlib.sha256).hexdigest()
 return urllib.parse.urlencode(data)
a={'x-telegram-init-data':init(101)}; b={'x-telegram-init-data':init(202)}
p=None
try:
 p=start()
 assert req('GET','/api/bootstrap',headers={'x-user-id':'tg_101'})[0]==401
 assert req('GET','/api/bootstrap',headers={'x-telegram-init-data':init(101,90000)})[0]==401
 assert req('POST','/api/admin/claim',{'password':'bad'})[0]==403
 assert req('GET','/api/admin/dashboard')[0]==401
 assert req('POST','/api/telegram/webhook',{})[0]==401
 status,login=req('POST','/api/admin/login',{'password':'local-test-password-very-long'});assert status==200
 adm={'Authorization':'Bearer '+login['token']}
 status,boot=req('GET','/api/bootstrap',headers=a);assert status==200 and boot['orders']==[] and boot['services']==[]
 status,service=req('POST','/api/admin/services',{'title':'Тестовая сигна','description':'Описание тестовой услуги','category':'sign','priceRub':1000,'executionDays':5,'instructionsHint':'Пожелания'},adm);assert status==201,service
 subprocess.run(['node','tests/test-db.cjs','update-service'],cwd=root,env=base_env,check=True)
 assert req('GET','/api/bootstrap',headers=a)[1]['services'][0]['priceRub']==1500
 status,order=req('POST','/api/orders',{'serviceId':service['service']['id'],'customInstructions':'Тест'},a);assert status==201,order
 o=order['order'];assert o['status']=='in_progress' and o['paymentStatus']=='not_requested' and 'paidAt' not in o and 'paymentId' not in o and o['executionDays']==5
 from datetime import datetime
 assert (datetime.fromisoformat(o['deadlineAt'].replace('Z','+00:00'))-datetime.fromisoformat(o['acceptedAt'].replace('Z','+00:00'))).days==5
 assert o['amountRub']==1500
 with ThreadPoolExecutor(max_workers=5) as executor:
  results=list(executor.map(lambda _: req('POST','/api/orders',{'serviceId':service['service']['id'],'customInstructions':'Параллельный тест'},a),range(5)))
 assert all(status == 201 for status,body in results), results
 assert len(set(body['order']['id'] for status,body in results))==5
 assert len(req('GET','/api/bootstrap',headers=a)[1]['orders'])==6
 assert len(req('GET','/api/bootstrap',headers=b)[1]['orders'])==0
 assert req('GET','/api/bootstrap',headers={'x-user-id':'tg_101','x-telegram-init-data':init(202)})[1]['customer']['userId']=='tg_202'
 subprocess.run(['node','tests/websocket-check.cjs'], cwd=root, check=True, env={**env,'TEST_PORT':str(port),'TEST_INIT_A':a['x-telegram-init-data'],'TEST_INIT_B':b['x-telegram-init-data'],'TEST_ORDER':o['id'],'TEST_ADMIN':login['token']})
 assert req('POST','/api/payments/sandbox-confirm',{'orderId':o['id']},a)[0] in (404,405)
 p.terminate();p.wait(timeout=5);p=start()
 assert len(req('GET','/api/bootstrap',headers=a)[1]['orders'])==6
 print('PASS: unauthenticated/spoofed requests rejected; expired auth rejected; admin setup protected; webhook protected; empty data; unpaid order; 5-day deadline; isolation; concurrent writes; SQL updates; PostgreSQL persistence.')
finally:
 if p is not None and p.poll() is None: p.terminate();p.wait(timeout=5)
 subprocess.run(['node','tests/test-db.cjs','drop'],cwd=root,env=base_env,check=True)
