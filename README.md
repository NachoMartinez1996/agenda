# Agenda — Organizador personal (versión 26)

Un organizador personal de calendario, objetivos, hitos y dinero, sencillo y offline-first. Funciona localmente y, opcionalmente, sincroniza entre dispositivos mediante Google y Firebase.

## Funciones

- Calendario mensual con navegación entre meses y selector para saltar a cualquier mes/año.
- Selección de día y agenda de compromisos.
- Eventos de un día o de varios días.
- Horario de inicio y finalización, o modalidad «Todo el día».
- Notas, colores y avisos opcionales.
- Edición, eliminación y duplicación de eventos.
- Repeticiones diarias, semanales, mensuales y anuales; intervalo personalizado de 1 a 999 unidades y varios días de la semana. Se pueden dejar sin límite o fijar una fecha de finalización.
- Repetición mensual por fecha, posición semanal (por ejemplo, segundo jueves) o último día de semana (último jueves). Los días que no existen se omiten (por ejemplo, 31 de febrero o 29 de febrero en años no bisiestos).
- Edición y eliminación de una sola ocurrencia o toda la serie. Si editás una sola ocurrencia, se convierte en un evento independiente; la fecha original queda excluida de la serie.
- Vista de los próximos 30 días y búsqueda global sin necesidad de tildes. La búsqueda muestra las series una sola vez; para modificar una fecha concreta, usá el calendario o la vista de próximos días.
- Aviso opcional un día antes.
- Copia de seguridad mediante exportación e importación JSON.
- Instalación como PWA y caché de la interfaz para usarla sin conexión.
- Inicio de sesión opcional con Google y sincronización privada entre dispositivos mediante Firebase Cloud Firestore.
- Sección **Hitos** para registrar acontecimientos con fecha y descripción, filtrar por año y buscar recuerdos.
- Conversión de objetivos cumplidos en hitos con vínculo al objetivo de origen y prevención de duplicados.
- Los hitos se guardan sin conexión, se sincronizan por cuenta y se incluyen en las copias generales de seguridad.

## Dinero
- Los egresos pendientes pueden registrarse con o sin fecha prevista. Se muestran por separado del historial y no alteran los saldos reales ni los gastos del período. El saldo libre descuenta los compromisos; al marcar un pendiente como pagado pasa a gasto real con fecha de hoy, una sola vez. Se puede editar o cancelar antes de pagarlo. Las fechas vencidas no se descuentan automáticamente.
- Ingresá los saldos iniciales en efectivo y digital (ARS); se suman los ingresos y se restan los egresos automáticamente. Los valores negativos se muestran para señalar diferencias, sin ocultar movimientos.
- Guardá concepto, importe, medio y fecha; la categoría es opcional. Las transferencias propias restan de un medio y suman al otro sin variar el total ni los ingresos/egresos del período.
- Editá o eliminá movimientos (el saldo vuelve a calcularse); consultá el historial por mes, medio, tipo o texto. El resumen y las categorías corresponden al período completo, no al resultado filtrado.
- Los importes se guardan en centavos enteros. Cargá el saldo que tenías **antes de registrar** los movimientos; editarlo después modifica el punto de partida, no borra el historial.
- Dinero utiliza almacenamiento local por cuenta y sincronización privada mediante Firebase al conectar Google. Los cambios offline quedan pendientes; los conflictos se revisan explícitamente. Vinculá los datos anteriores cuando el perfil remoto esté vacío. Exportá/restaurá copias JSON independientes del calendario; borrar los datos locales antes de sincronizar puede perder cambios pendientes. Para activar la nube publicá las reglas actualizadas (FIREBASE-SETUP.md).
- Prueba lógica: `node --test tests/money.test.cjs`. Prueba de interfaz (servidor local + Playwright con Chromium): `python tests/money_browser.py`.

## Actualizar desde Agenda 1 o 2

1. Exportá una copia de seguridad desde la agenda anterior.
2. En el mismo repositorio de GitHub Pages, reemplazá los archivos y subí también los nuevos `app-v3.js` y `styles-v3.css`. Los archivos `app.js` y `styles.css` de versiones anteriores pueden quedar sin uso o eliminarse.
3. Una vez publicada la actualización, cerrá todas las pestañas y ventanas antiguas de Agenda y abrila con conexión. Si todavía ves la anterior, recargá o cerrá y abrí nuevamente. La URL y la clave de almacenamiento son las mismas; no desinstales la PWA ni borres los datos del sitio.
4. Comprobá que estén tus eventos y que aparezca el selector «Repetir». No vuelvas a la versión anterior luego de crear series recurrentes, porque no las interpreta.

## Cómo publicarla para instalarla en el celular

Subí **todo el contenido de esta carpeta** a un hosting estático con HTTPS (por ejemplo, GitHub Pages, Netlify o un hosting propio). No cambies las rutas relativas de los archivos.

- **Android / Chrome:** abrí la dirección publicada y elegí «Instalar aplicación» o «Añadir a pantalla de inicio» desde el menú del navegador.
- **iPhone / Safari:** usá Compartir → «Agregar a pantalla de inicio».

La primera carga necesita conexión para descargar la aplicación. Después de que el service worker se haya instalado correctamente, la interfaz queda disponible sin conexión.

## Datos y privacidad

Sin iniciar sesión, los eventos se guardan en `localStorage` del navegador de ese dispositivo. Al iniciar sesión con Google, se sincronizan en la ruta privada de Firestore correspondiente a esa cuenta. La copia local y la exportación JSON siguen disponibles. Usá periódicamente **Opciones → Exportar copia de seguridad**. La sincronización requiere configurar Authentication, el dominio autorizado y las reglas de Firestore; seguí [FIREBASE-SETUP.md](FIREBASE-SETUP.md).

## Sobre los avisos

La aplicación puede solicitar permiso para mostrar notificaciones y comprobar los avisos mientras está abierta. Los navegadores móviles no garantizan que una PWA ejecute código a una hora exacta cuando está cerrada o suspendida; por eso, los avisos no deben considerarse alarmas garantizadas. Los eventos y el calendario sí quedan guardados y disponibles offline.

## Controles comunes PWA

El pie fijo reúne la versión, compartir, buscar actualización y Preferencias. Apariencia, instalación, contacto y preparación sin conexión están en Preferencias; las opciones del calendario, respaldo y cuenta se conservan en su menú original.

## Archivos principales

- `index.html`: estructura de la aplicación.
- `styles-v3.css`: diseño adaptable a celular y escritorio.
- `app-v3.js`: calendario, eventos, almacenamiento, importación/exportación y avisos.
- `manifest.json`: configuración instalable de la PWA.
- `sw.js`: service worker y caché offline.
- `icons/`: iconos de instalación.
