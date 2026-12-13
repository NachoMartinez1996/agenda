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
  assert len(json.loads(page.evaluate('key=>localStorage.getItem(key)',key)))==1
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
  assert page.evaluate("localStorage.getItem('agenda-simple-new-event-draft-v1')")==None
  assert len(json.loads(page.evaluate('key=>localStorage.getItem(key)',key)))==2
  upload({'format':'otra-app','events':[]})
  expect(page.locator('#toast')).to_contain_text('no parece ser una copia válida')
  upload({'format':'agenda-simple-backup-v3','events':[data['events'][0],dict(data['events'][0],id='otro',allDay=False,startTime='24:59',endTime='10:00')]})
  expect(page.locator('#toast')).to_contain_text('no parece ser una copia válida')
  assert len(json.loads(page.evaluate('key=>localStorage.getItem(key)',key)))==2
  edit = page.get_by_role('button',name='Editar Evento confirmado')
  duplicate = page.get_by_role('button',name='Duplicar',exact=True).first
  edit.click()
  page.locator('#eventTitle').fill('Edición pendiente')
  page.locator('#closeDialogButton').click()
  duplicate.click()
  expect(page.locator('#eventTitle')).to_have_value('Evento confirmado')
  page.locator('#eventTitle').fill('Copia pendiente')
  page.reload()
  page.locator('#addEventButton').click()
  expect(page.locator('#eventTitle')).to_have_value('')
  page.locator('#cancelButton').click()
  edit.click()
  expect(page.locator('#eventTitle')).to_have_value('Edición pendiente')
  page.locator('#eventForm button[type=submit]').click()
  expect(page.locator('#eventDialog')).to_be_hidden()
  duplicate.click()
  expect(page.locator('#eventTitle')).to_have_value('Copia pendiente')
  page.locator('#eventForm button[type=submit]').click()
  expect(page.locator('#eventDialog')).to_be_hidden()
  values=json.loads(page.evaluate('key=>localStorage.getItem(key)',key))
  assert sorted(x['title'] for x in values)==sorted(['Evento ficticio','Edición pendiente','Copia pendiente'])
  assert len({x['id'] for x in values})==3
  browser.close()
finally:
 server.shutdown()
print('OK: Agenda, respaldo, cancelación, datos inválidos y recarga.')
