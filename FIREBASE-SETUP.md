# Activar la nube en Agenda

Agenda sigue funcionando sin iniciar sesión. Al entrar con Google, sincroniza los eventos y el dinero de esa cuenta con Firebase Cloud Firestore.

## 1. Registrar la app web

En Firebase Console, proyecto `agenda-5cc0e`:
1. Configuración del proyecto → Tus aplicaciones → Agregar app → Web (`</>`).
2. Nombre sugerido: `Agenda PWA`.
3. No hace falta activar Firebase Hosting.
4. La configuración web ya está incorporada en `cloud-sync.js`.

La clave `apiKey` de una app web Firebase identifica el proyecto; no es una contraseña de administrador. La protección real de los datos la aplican Authentication y las reglas de Firestore. No publiques claves de cuentas de servicio ni archivos de credenciales privadas.

## 2. Activar Google Authentication

1. Firebase Console → Authentication → Comenzar.
2. Método de acceso → Google → Habilitar.
3. Elegí un correo de asistencia y guardá.
4. En Configuración → Dominios autorizados, agregá `nachomartinez1996.github.io` si todavía no aparece.

## 3. Publicar las reglas de Firestore

En Firestore Database → Reglas, pegá el contenido completo de `firestore.rules` y pulsá Publicar.

Las reglas permiten leer y escribir dentro de `users/{uid}/events` y `users/{uid}/money` exclusivamente cuando el UID autenticado coincide con la ruta. Dinero utiliza revisiones por registro y marcas de borrado; no se permite la eliminación física. El resto de las rutas queda denegado. **Para activar Dinero en la versión 21 es imprescindible publicar las nuevas reglas en Firebase Console.**

## 4. Publicar y probar

1. Publicá los archivos de la versión actual en GitHub Pages.
2. Abrí Agenda con conexión y actualizá la PWA.
3. Abrí Opciones → Iniciar sesión con Google.
4. Elegí tu cuenta.
5. Esperá el estado «Sincronizado con Firebase · servidor confirmado».
6. Comprobá que tus eventos anteriores sigan apareciendo. Desde la versión 23 no se atribuye ninguna agenda anterior a una cuenta sin confirmación. Si hay datos anteriores, usá Recuperar datos de la versión anterior en el menú. No se borran los originales.

## Cómo se sincroniza

- Cada cuenta tiene su propia ruta de datos.
- Las altas, ediciones y eliminaciones se sincronizan entre dispositivos.
- Las eliminaciones se representan mediante marcas de borrado, para que un dispositivo que estuvo desconectado no restaure accidentalmente un evento eliminado.
- Firestore usa caché local persistente cuando el navegador lo admite. Agenda conserva además un archivo local independiente por cuenta y por modo invitado.
- Si cerrás sesión se muestra exclusivamente el modo local; los datos de la cuenta se conservan sin mezclarse. Si no hay internet y el SDK no puede recuperar la sesión, el menú permite abrir explícitamente la copia local de la última cuenta confirmada. Ningún cambio se envía hasta confirmar esa misma cuenta.
- La copia JSON sigue disponible como respaldo independiente.

## Importante

No compartas contraseñas, códigos de verificación ni credenciales privadas. Si las reglas no se publicaron o el dominio no está autorizado, el inicio de sesión o la sincronización mostrarán un error, pero los eventos locales seguirán guardados.

## Dinero (versión 21)
- Abrí Dinero con la cuenta Google conectada. Si ya habías registrado dinero sin nube, pulsá **Vincular mis datos locales** cuando el perfil remoto esté vacío, y confirmá. La copia local previa queda intacta. Si la cuenta ya tiene registros, no se combinan dos contabilidades sin tu intervención.
- Las altas, ediciones, pagos de pendientes y eliminaciones se sincronizan por ID en una colección propia. Se mantiene una cola de cambios local y se confirma únicamente una revisión observada desde el servidor. Si dos dispositivos cambian el mismo registro, revisá el conflicto y elegí qué versión conservar.
- Al cerrar sesión se muestra el perfil local, no los datos de la cuenta. Al reabrir se recupera el perfil de cuenta local, incluso si no hay conexión; estos datos no están cifrados en el dispositivo. La copia JSON exporta solo el perfil visible.
- Probá con dos dispositivos y la misma cuenta, una cuenta diferente, pérdida de red, pago de pendiente y borrado. No uses datos reales hasta confirmar las reglas y el estado «Sincronizado con Firebase».

## Calendario (versión 23)
- Funciona con las rutas y documentos de calendario de la versión 18: `users/{uid}/events/{eventId}`, con `kind: event` o `kind: deleted`. No requiere editar las reglas vigentes si ya permiten esa ruta privada; Dinero sigue requiriendo las reglas de la versión 21. No se ha verificado qué reglas están desplegadas en producción.
- La cola local por perfil conserva altas, cambios y marcas de eliminación; solo una lectura de servidor autoritativa habilita el envío transaccional, que compara el registro remoto antes de escribir. Si dos dispositivos editaron el mismo compromiso, no se sobrescribe silenciosamente. Revisá el conflicto; es posible exportar antes de decidir.
- Recuperar datos de la versión anterior permite copiar eventos y, si no existe otro, el borrador nuevo anterior. No se copian las eliminaciones históricas sin propietario verificable. Las colisiones se conservan como copias independientes. El archivo de rescate contiene los datos antiguos crudos y el perfil activo: guardalo de forma privada.
- La agenda local de invitado no se envía al iniciar sesión. Para copiarla explícitamente a una cuenta, esperá una lectura confirmada del servidor y usá Copiar agenda local a esta cuenta.
- Ante falta de espacio, corrupción o reglas denegadas, no se reemplaza por un calendario vacío. La escritura local del calendario se serializa entre pestañas mediante Web Locks si el navegador lo admite, con comprobación del valor anterior también cuando no lo admite. Las copias locales no están cifradas y no protegen frente a borrado de datos del navegador; exportá respaldos periódicamente. Un respaldo preparado para descargar no confirma que el archivo se haya guardado.

Dinero también conserva registros previamente confirmados si desaparecen sin una marca de borrado, para que la cuenta no quede vacía silenciosamente. Se revisan como conflictos; no cambia el formato remoto ni la regla requerida. Las confirmaciones e importaciones se cancelan si cambia el perfil.
