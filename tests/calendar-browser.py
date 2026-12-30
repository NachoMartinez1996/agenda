"""Synthetic Firebase transport through the real Agenda entry point. Never reaches production."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
import json, os
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
app="export function initializeApp(){return {}};"
auth="""
const a={currentUser:null};let listener;
window.fakeAuth=uid=>{a.currentUser=uid?{uid,email:uid+'@example.test'}:null;listener(a.currentUser)};
export const getAuth=()=>a, browserLocalPersistence={};
export function setPersistence(){return Promise.resolve()}
export class GoogleAuthProvider{setCustomParameters(){}}
export function onAuthStateChanged(_,fn){listener=fn;queueMicrotask(()=>fn(a.currentUser))}
export function signInWithPopup(){window.fakeAuth('A');return Promise.resolve()}
export function signOut(){window.fakeAuth(null);return Promise.resolve()}
"""
firestore="""
const subscriptions=[];const remote={};const writes=[];let failRead=false,denied=false,delayed=null;
const makeSnap=(data,meta={})=>({metadata:{fromCache:false,hasPendingWrites:false,...meta},docs:Object.entries(data).map(([id,d])=>({id,data:()=>structuredClone(d)}))});
window.fakeDB={
 writes,remote,subscriptions,
 snapshot(uid,data,meta={}){if(!meta.fromCache&&!meta.hasPendingWrites)remote[uid]=structuredClone(data);for(const s of subscriptions.filter(s=>s.active&&s.uid===uid&&s.type==='events'))s.fn(makeSnap(data,meta))},
 late(index,data){subscriptions[index].fn(makeSnap(data))},
 failRead(value=true){failRead=value},
 deny(value=true){denied=value},
 delay(){delayed={};delayed.promise=new Promise(resolve=>delayed.release=resolve)},
 release(){const d=delayed;delayed=null;d?.release()},
};
export const getFirestore=()=>({}), initializeFirestore=()=>({}), persistentLocalCache=()=>({}), persistentMultipleTabManager=()=>({});
export const collection=(_,root,uid,type)=>({uid,type});
export const doc=(_,root,uid,type,id)=>({uid,type,id});
export function onSnapshot(ref,opts,fn,err){
 const s={...ref,fn,err,active:true};subscriptions.push(s);
 if(ref.type==='money'||failRead)queueMicrotask(()=>{s.active=false;err(Object.assign(new Error('permission-denied'),{code:'permission-denied'}))});
 return ()=>{s.active=false};
}
export async function runTransaction(_,fn){
 if(denied)throw Object.assign(new Error('permission-denied'),{code:'permission-denied'});
 const changes=[];await fn({get:async ref=>{if(delayed)await delayed.promise;const value=remote[ref.uid]?.[ref.id];return {exists:()=>!!value,data:()=>structuredClone(value)}},set:(ref,value)=>changes.push({ref,value})}).then(result=>{window.fakeLastResult=result});
 for(const {ref,value} of changes){
  if(ref.type!=='events')throw Error('Unexpected write');
  (remote[ref.uid]??={})[ref.id]=structuredClone(value);writes.push({uid:ref.uid,id:ref.id,value});
 }
 if(changes.length){const uid=changes[0].ref.uid;queueMicrotask(()=>window.fakeDB.snapshot(uid,remote[uid]));}
 return window.fakeLastResult;
}
"""
event=lambda i,title: {'id':i,'title':title,'startDate':'2027-01-01','endDate':'2027-01-01','allDay':True,'repeat':None,'notes':'Prueba','reminder':'0','color':'blue','updatedAt':'2026-12-30T00:00:00Z'}
doc=lambda e: {'kind':'event','id':e['id'],'event':e,'updatedAt':e['updatedAt']}

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
  ctx=browser.new_context(viewport={'width':390,'height':844},accept_downloads=True,service_workers='block')
  # Old version data has ambiguous ownership. It must not upload on login.
  legacy=event('legacy','Agenda antigua privada')
  ctx.add_init_script("localStorage.getItem('agenda-simple-events-v1')||localStorage.setItem('agenda-simple-events-v1',"+json.dumps(json.dumps([legacy]))+");")
  page=ctx.new_page()
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  def route(r):
   name=r.request.url.split('/')[-1]
   r.fulfill(status=200,content_type='application/javascript',headers={'access-control-allow-origin':'*'},body={'firebase-app.js':app,'firebase-auth.js':auth,'firebase-firestore.js':firestore}[name])
  page.route('https://www.gstatic.com/**',route)
  page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded')
  page.wait_for_function('window.fakeAuth&&window.fakeDB&&window.AgendaCloud?.isAuthReady()')
  def search(title):
   page.locator('#searchEvents').fill(title)
   return page.locator('#dayEvents')
  def menu():
   if not page.locator('#settingsMenu').is_visible():page.locator('#menuButton').click()
  def add(title):
   page.locator('#addEventButton').click()
   page.locator('#eventTitle').fill(title)
   page.locator('#eventForm button[type=submit]').click()
   expect(page.locator('#eventDialog')).to_be_hidden()
  def snap(uid,data,meta={}):page.evaluate('([u,d,m])=>window.fakeDB.snapshot(u,d,m)',[uid,data,meta])
  def env(uid):return page.evaluate('u=>JSON.parse(localStorage.getItem("agenda-calendar-v2:"+u)||"null")',uid)
  def auth_as(uid):page.evaluate('u=>window.fakeAuth(u)',uid)
  def transaction_count():return page.evaluate('window.fakeDB.writes.length')
  assert 'Agenda antigua privada' not in search('Agenda antigua privada').inner_text()
  expect(page.locator('#calendarRecoveryNotice')).to_be_visible()
  page.locator('#searchEvents').fill('')
  add('Solo invitado')
  assert env('guest')['records']
  auth_as('A')
  assert 'Solo invitado' not in search('Solo invitado').inner_text()
  add('A sin confirmar')
  assert transaction_count()==0
  snap('A',{}, {'fromCache':True})
  assert transaction_count()==0
  a=event('remoteA','A remoto')
  snap('A',{'remoteA':doc(a)})
  page.wait_for_function('window.fakeDB.writes.length===1')
  expect(search('A remoto')).to_contain_text('A remoto')
  menu();expect(page.locator('#cloudStatus')).to_contain_text('Sincronizado')
  assert not env('uid:A')['pending']
  assert transaction_count()==1
  # Recovery of legacy records is explicit, and leaves original bytes intact.
  page.locator('#calendarLegacy').click()
  page.locator('#pwa-dialog-cancel').click()
  assert transaction_count()==1
  menu();page.locator('#calendarLegacy').click()
  page.locator('#pwa-dialog-accept').click()
  page.wait_for_function('window.fakeDB.writes.length===2')
  assert json.loads(page.evaluate("localStorage.getItem('agenda-simple-events-v1')"))==[legacy]
  expect(search('Agenda antigua privada')).to_contain_text('Agenda antigua privada')
  # Drafts are scoped too; opening another account must not reveal A's draft.
  page.locator('#addEventButton').click();page.locator('#eventTitle').fill('Borrador privado de A')
  expect(page.locator('#eventDraftStatus')).to_contain_text('Borrador guardado')
  # Sign out and then another account; a late callback from A cannot populate B.
  old=page.evaluate("window.fakeDB.subscriptions.findIndex(s=>s.uid==='A'&&s.type==='events')")
  auth_as(None);expect(search('Solo invitado')).to_contain_text('Solo invitado')
  assert 'A remoto' not in search('A remoto').inner_text()
  auth_as('B');snap('B',{})
  page.locator('#addEventButton').click();expect(page.locator('#eventTitle')).to_have_value('');page.locator('#closeDialogButton').click()
  assert page.evaluate("JSON.parse(localStorage.getItem('agenda-calendar-v2:uid:A:draft')).fields.eventTitle")== 'Borrador privado de A'
  page.evaluate('([i,d])=>window.fakeDB.late(i,d)',[old,{'remoteA':doc(a)}])
  assert 'A remoto' not in search('A remoto').inner_text()
  assert 'Agenda antigua privada' not in search('Agenda antigua privada').inner_text()
  # Permission denied after server read preserves pending data; retry only after read.
  page.evaluate('window.fakeDB.deny(true)')
  add('B pendiente')
  menu();expect(page.locator('#cloudStatus')).to_contain_text('No se pudo confirmar')
  assert len(env('uid:B')['pending'])==1
  assert transaction_count()==2
  page.evaluate('window.fakeDB.deny(false)')
  page.locator('#cloudSyncNow').click()
  # Current transport is already ready; retry the queued write.
  page.wait_for_function('window.fakeDB.writes.length===3')
  expect(page.locator('#cloudStatus')).to_contain_text('Sincronizado')
  # Pending conflict must be preserved and no blind overwrite allowed.
  bkey=page.evaluate("Object.keys(window.fakeDB.remote.B)[0]")
  bdoc=page.evaluate("k=>window.fakeDB.remote.B[k]",bkey)
  page.evaluate('window.fakeDB.deny(true)')
  menu()
  page.locator('#menuButton').click()
  expect(search('B pendiente')).to_contain_text('B pendiente')
  page.locator('#dayEvents').get_by_role('button',name='Editar B pendiente').click()
  page.locator('#eventTitle').fill('B cambio local')
  page.locator('#eventForm button[type=submit]').click()
  bdoc['event']['title']='B cambio de otra pantalla'
  snap('B',{bkey:bdoc})
  menu();expect(page.locator('#cloudConflict')).to_be_visible()
  assert transaction_count()==3
  page.evaluate('window.fakeDB.deny(false)')
  page.locator('#cloudConflict').click()
  page.locator('#pwa-dialog-accept').click()
  page.wait_for_function('window.fakeDB.writes.length===4')
  expect(page.locator('#cloudStatus')).to_contain_text('Sincronizado')
  expect(search('B cambio local')).to_contain_text('B cambio local')
  # Account change interrupts in-flight transaction before write.
  page.evaluate('window.fakeDB.delay()')
  add('B bloqueado')
  page.wait_for_timeout(100)
  auth_as('C');snap('C',{})
  page.evaluate('window.fakeDB.release()')
  page.wait_for_timeout(150)
  assert 'B bloqueado' not in search('B bloqueado').inner_text()
  assert transaction_count()==4
  assert env('uid:B')['pending']
  # Malformed storage must remain unchanged; cannot silently save a new blank calendar.
  auth_as(None)
  page.evaluate("localStorage.setItem('agenda-calendar-v2:uid:D','{malformado')")
  auth_as('D');snap('D',{})
  expect(page.locator('#addEventButton')).to_be_disabled()
  assert page.evaluate("localStorage.getItem('agenda-calendar-v2:uid:D')")=='{malformado'
  assert not errors,errors
  auth_as('A');snap('A',page.evaluate('window.fakeDB.remote.A'))
  page.wait_for_function("localStorage.getItem('agenda-calendar-last-confirmed-v2')!==null")
  page.unroute('https://www.gstatic.com/**');page.route('https://www.gstatic.com/**',lambda r:r.abort())
  page.add_init_script("Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});")
  page.reload(wait_until='domcontentloaded')
  assert 'A remoto' not in search('A remoto').inner_text()
  menu();expect(page.locator('#calendarOfflineProfile')).to_be_visible();page.locator('#calendarOfflineProfile').click()
  page.locator('#pwa-dialog-accept').click();expect(search('A remoto')).to_contain_text('A remoto')
  page.locator('#addEventButton').click();expect(page.locator('#eventTitle')).to_have_value('Borrador privado de A')
  page.locator('#closeDialogButton').click()
  assert not errors,errors
  browser.close()
finally:
 server.shutdown()
print('OK: separación de perfiles, autenticación, confirmación inicial, conflicto, reintento, respuesta tardía, recuperación y corrupción.')
