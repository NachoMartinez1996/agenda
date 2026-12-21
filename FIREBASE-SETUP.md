# Activar la nube en Agenda

Agenda sigue funcionando sin iniciar sesión. Al entrar con Google, sincroniza los eventos de esa cuenta con Firebase Cloud Firestore.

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

Las reglas permiten leer y escribir documentos únicamente dentro de `users/{uid}/events` cuando la persona inició sesión y el UID de la ruta coincide con su propio UID. El resto de las rutas queda denegado.

## 4. Publicar y probar

1. Publicá todos los archivos de la versión 18 en GitHub Pages.
2. Abrí Agenda con conexión y actualizá la PWA.
3. Abrí Opciones → Iniciar sesión con Google.
4. Elegí tu cuenta.
5. Esperá el estado «Sincronización activa».
6. Comprobá que tus eventos anteriores sigan apareciendo. El primer inicio de sesión combina la agenda local con la nube; no borra la colección local.

## Cómo se sincroniza

- Cada cuenta tiene su propia ruta de datos.
- Las altas, ediciones y eliminaciones se sincronizan entre dispositivos.
- Las eliminaciones se representan mediante marcas de borrado, para que un dispositivo que estuvo desconectado no restaure accidentalmente un evento eliminado.
- Firestore usa caché local persistente cuando el navegador lo admite. Agenda conserva además su almacenamiento local actual.
- Si cerrás sesión, los eventos locales no se borran.
- La copia JSON sigue disponible como respaldo independiente.

## Importante

No compartas contraseñas, códigos de verificación ni credenciales privadas. Si las reglas no se publicaron o el dominio no está autorizado, el inicio de sesión o la sincronización mostrarán un error, pero los eventos locales seguirán guardados.
