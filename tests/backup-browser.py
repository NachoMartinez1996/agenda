from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
import json
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(args=['--no-sandbox'])
  ctx=browser.new_context(viewport={'width':390,'height':844},accept_downloads=True)
  page=ctx.new_page()
  page.goto(f'http://127.0.0.1:{server.server_port}/')
  key='agenda-simple-events-v1'
  data={'format':'agenda-simple-backup-v3','events':[{'id':'test-1','title':'Evento ficticio','startDate':'2027-01-01','endDate':'2027-01-01','allDay':True,'repeat':None,'notes':'Respaldo de prueba','reminder':'0','color':'blue'}]}
  def upload(obj):
   page.locator('#importInput').set_input_files({'name':'test.json','mimeType':'application/json','buffer':json.dumps(obj).encode()})
  page.locator('#menuButton').wait_for()
  upload(data)
  page.locator('#pwa-dialog-cancel').click()
  assert json.loads(page.evaluate('key=>localStorage.getItem(key)||"[]"',key))==[]
  upload(data)
  page.locator('#pwa-dialog-accept').click()
  page.wait_for_function('key=>JSON.parse(localStorage.getItem(key)||"[]").length===1',arg=key)
  page.locator('#menuButton').click()
  with page.expect_download() as info:
   page.locator('#exportButton').click()
  backup=json.loads(info.value.path().read_text())
  assert backup['format']=='agenda-simple-backup-v3' and backup['events'][0]['title']=='Evento ficticio'
  upload({'events':[{'title':'Incompleto'}]})
  expect(page.locator('#toast')).to_contain_text('no parece ser una copia válida')
  assert json.loads(page.evaluate('key=>localStorage.getItem(key)',key))[0]['title']=='Evento ficticio'
  page.reload()
  page.locator('#menuButton').wait_for()
  assert json.loads(page.evaluate('key=>localStorage.getItem(key)',key))[0]['title']=='Evento ficticio'
  browser.close()
finally:
 server.shutdown()
print('OK: Agenda, respaldo, cancelación, datos inválidos y recarga.')
