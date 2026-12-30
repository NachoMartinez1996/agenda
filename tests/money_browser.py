from playwright.sync_api import sync_playwright, expect
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import json, threading, functools, os
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=str(Path(__file__).resolve().parents[1])))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
 c=b.new_context(viewport={'width':320,'height':740},timezone_id='America/Argentina/Cordoba',accept_downloads=True)
 page=c.new_page();page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 # Offline calendar and money must work without the optional remote Firebase SDK.
 page.route('https://www.gstatic.com/**',lambda r:r.abort())
 page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded')
 expect(page.locator('#calendarPanel')).to_be_visible()
 page.click('#tabMoney')
 page.click('#moneyOpeningButton');page.fill('#moneyOpeningCash','20000');page.fill('#moneyOpeningDigital','50000');page.click('#moneyOpeningForm button[type=submit]');expect(page.locator('#moneyOpeningDialog')).not_to_be_visible()
 def balance(cash,digital,total):
  for id,n in [('Cash',cash),('Digital',digital),('Total',total)]: 
   page.wait_for_function('([id,n])=>Math.abs(Number(document.getElementById("moneyBalance"+id).textContent.replace(/[^0-9,.-]/g,"").replaceAll(".","").replace(",","."))-n)<0.01',arg=[id,n])
   actual=page.locator('#moneyBalance'+id).inner_text().replace('$','').replace(' ','').replace('\xa0','').replace('.','').replace(',','.')
   assert abs(float(actual)-n)<0.01,(id,actual,n)
 def add(kind,account,amount,title):
  page.select_option('#moneyKind',kind);page.select_option('#moneyAccount',account);page.fill('#moneyAmount',amount);page.fill('#moneyTitle',title);page.click('#moneySave');expect(page.locator('#moneyAmount')).to_have_value('');expect(page.locator('#moneyStatus')).to_contain_text('guardado')
 balance(20000,50000,70000)
 add('pending','cash','5000','Devolver a mamá');balance(20000,50000,70000)
 expect(page.locator('#moneyPendingList')).to_contain_text('Sin fecha prevista')
 page.get_by_role('button',name='Marcar pagado Devolver a mamá').click();page.click('#pwa-dialog-accept');expect(page.locator('#moneyStatus')).to_contain_text('Pago registrado');balance(15000,50000,65000)
 expect(page.locator('#moneyPendingCount')).to_have_text('0 egresos pendientes')
 page.get_by_role('button',name='Eliminar Devolver a mamá').click();page.click('#pwa-dialog-accept');expect(page.locator('#moneyStatus')).to_contain_text('eliminado');balance(20000,50000,70000)
 add('pending','digital','1000','Pago cancelado')
 page.get_by_role('button',name='Cancelar pendiente Pago cancelado').click();page.click('#pwa-dialog-accept');expect(page.locator('#moneyStatus')).to_contain_text('cancelado');balance(20000,50000,70000)
 add('expense','cash','3500','Colectivo');balance(16500,50000,66500)
 add('income','digital','10000','Honorarios');balance(16500,60000,76500)
 add('transfer','digital','5000','Retiro');balance(21500,55000,76500)
 page.get_by_role('button',name='Editar Colectivo').click();page.fill('#moneyAmount','4000');page.click('#moneySave');expect(page.locator('#moneyStatus')).to_contain_text('actualizado');balance(21000,55000,76000)
 page.get_by_role('button',name='Eliminar Colectivo').click();page.click('#pwa-dialog-accept');expect(page.locator('#moneyStatus')).to_contain_text('eliminado');balance(25000,55000,80000)
 page.fill('#moneySearch','honorarios');expect(page.locator('#moneyCount')).to_have_text('1 movimiento');page.fill('#moneySearch','')
 page.fill('#moneyTitle','Borrador');page.fill('#moneyAmount','12,34')
 page.reload(wait_until='domcontentloaded');page.click('#tabMoney');expect(page.locator('#moneyTitle')).to_have_value('Borrador');balance(25000,55000,80000)
 assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 page.click('#pwa-settings-open');page.click('[data-pwa-appearance-choice=dark]');expect(page.locator('html')).to_have_attribute('data-pwa-theme','dark');page.click('#pwa-settings-close');assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 page.locator('.money-backup summary').click()
 with page.expect_download() as dl: page.click('#moneyExport')
 data=json.loads(open(dl.value.path()).read());assert data['data']['opening']['cash']==2000000
 page.locator('#moneyImportFile').set_input_files({'name':'backup.json','mimeType':'application/json','buffer':json.dumps(data).encode()});page.click('#pwa-dialog-accept');expect(page.locator('#moneyStatus')).to_contain_text('restaurada');balance(25000,55000,80000)
 page.click('#tabCalendar');expect(page.locator('#calendarPanel')).to_be_visible();page.click('#addEventButton');page.fill('#eventTitle','Prueba calendario');page.click('#eventForm button[type=submit]');expect(page.locator('#dayEvents')).to_contain_text('Prueba calendario')
 page.wait_for_function('navigator.serviceWorker.controller !== null',timeout=10000)
 c.set_offline(True);page.reload(wait_until='domcontentloaded');page.click('#tabMoney');balance(25000,55000,80000);add('expense','cash','1','Sin conexión');balance(24999,55000,79999)
 page.click('#tabCalendar');expect(page.locator('#dayEvents')).to_contain_text('Prueba calendario')
 print('PASS: saldos, CRUD, transferencias, filtros, borrador, exportación/restauración, calendario, tema, móvil 320px y escritura offline real')
 print('Errores JS:',errors)
 assert not [e for e in errors if 'dynamically imported' not in e and 'Failed to fetch' not in e],errors
 b.close()

server.shutdown()
