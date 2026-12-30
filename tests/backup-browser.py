from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
import json, os
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
  ctx=browser.new_context(viewport={'width':390,'height':844},accept_downloads=True)
  page=ctx.new_page()
  page.route('https://www.gstatic.com/**',lambda r:r.abort())
  page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded')
  key='agenda-calendar-v2:guest'
  def events():
   return page.evaluate('key=>Object.values((JSON.parse(localStorage.getItem(key)||"null")||{records:{}}).records).filter(v=>v.kind==="event").map(v=>v.event)',key)
  data={'format':'agenda-simple-backup-v3','events':[{'id':'test-1','title':'Evento ficticio','startDate':'2027-01-01','endDate':'2027-01-01','allDay':True,'repeat':None,'notes':'Respaldo de prueba','reminder':'0','color':'blue'}]}
  def upload(obj):
   page.locator('#importInput').set_input_files({'name':'test.json','mimeType':'application/json','buffer':json.dumps(obj).encode()})
  page.locator('#menuButton').wait_for()
  upload(data)
  page.locator('#pwa-dialog-cancel').click()
  assert events()==[]
  upload(data)
  page.locator('#pwa-dialog-accept').click()
  page.wait_for_function('key=>Object.values((JSON.parse(localStorage.getItem(key)||"null")||{records:{}}).records).filter(v=>v.kind==="event").length===1',arg=key)
  page.locator('#menuButton').click()
  with page.expect_download() as info:
   page.locator('#exportButton').click()
  backup=json.loads(info.value.path().read_text())
  assert backup['format']=='agenda-simple-backup-v3' and backup['events'][0]['title']=='Evento ficticio'
  upload({'events':[{'title':'Incompleto'}]})
  expect(page.locator('#toast')).to_contain_text('no parece ser una copia válida')
  assert events()[0]['title']=='Evento ficticio'
  page.reload()
  page.locator('#menuButton').wait_for()
  assert events()[0]['title']=='Evento ficticio'
  # Los borradores nuevos no se convierten en eventos hasta guardar.
  page.locator('#addEventButton').click()
  page.locator('#eventTitle').fill('Evento todavía sin guardar')
  page.locator('#eventNotes').fill('Borrador de notas')
  page.locator('#repeatKind').select_option('weekly')
  page.locator('[data-color=purple]').click()
  expect(page.locator('#eventDraftStatus')).to_contain_text('Borrador guardado')
  page.reload()
  page.locator('#addEventButton').click()
  expect(page.locator('#eventTitle')).to_have_value('Evento todavía sin guardar')
  expect(page.locator('#eventNotes')).to_have_value('Borrador de notas')
  expect(page.locator('#repeatKind')).to_have_value('weekly')
  expect(page.locator('[data-color=purple]')).to_have_attribute('aria-pressed','true')
  assert len(events())==1
  page.locator('#discardEventDraft').click()
  page.locator('#pwa-dialog-cancel').click()
  expect(page.locator('#eventTitle')).to_have_value('Evento todavía sin guardar')
  page.locator('#discardEventDraft').click()
  page.locator('#pwa-dialog-accept').click()
  expect(page.locator('#eventDialog')).to_be_hidden()
  page.locator('#addEventButton').click()
  expect(page.locator('#eventTitle')).to_have_value('')
  page.locator('#eventTitle').fill('Evento confirmado')
  page.locator('label[for=allDay]').click()
  expect(page.locator('#allDay')).to_be_checked()
  page.locator('#eventForm button[type=submit]').click()
  expect(page.locator('#eventDialog')).to_be_hidden()
  assert page.evaluate("localStorage.getItem('agenda-calendar-v2:guest:draft')")==None
  assert len(events())==2
  browser.close()
finally:
 server.shutdown()
print('OK: Agenda, respaldo, cancelación, datos inválidos y recarga.')
