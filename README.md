# Agenda — PWA

Una agenda personal, sencilla y offline-first. No necesita cuenta ni base de datos remota.

## Funciones

- Calendario mensual con navegación entre meses y selector para saltar a cualquier mes/año.
- Selección de día y agenda de compromisos.
- Eventos de un día o de varios días.
- Horario de inicio y finalización, o modalidad «Todo el día».
- Notas, colores y avisos opcionales.
- Edición y eliminación de eventos.
- Copia de seguridad mediante exportación e importación JSON.
- Instalación como PWA y caché de la interfaz para usarla sin conexión.

## Cómo probarla en una computadora

El service worker no funciona abriendo `index.html` directamente con `file://`. Hay que servir la carpeta desde `localhost` o desde un sitio HTTPS.

Con Python instalado, abrí una terminal dentro de esta carpeta y ejecutá:

```bash
python -m http.server 8000
```

Después entrá en `http://localhost:8000`.

## Cómo publicarla para instalarla en el celular

Subí **todo el contenido de esta carpeta** a un hosting estático con HTTPS (por ejemplo, GitHub Pages, Netlify o un hosting propio). No cambies las rutas relativas de los archivos.

- **Android / Chrome:** abrí la dirección publicada y elegí «Instalar aplicación» o «Añadir a pantalla de inicio» desde el menú del navegador.
- **iPhone / Safari:** usá Compartir → «Agregar a pantalla de inicio».

La primera carga necesita conexión para descargar la aplicación. Después de que el service worker se haya instalado correctamente, la interfaz queda disponible sin conexión.

## Datos y privacidad

Los eventos se guardan en `localStorage` del navegador de ese dispositivo. No se envían a ningún servidor. Por eso, borrar los datos del sitio o desinstalar/limpiar el navegador puede borrar la agenda. Usá periódicamente **Opciones → Exportar copia de seguridad** y guardá el JSON en un lugar seguro. Para trasladar los eventos, instalá la PWA en el otro dispositivo y usá **Importar copia de seguridad**.

## Sobre los avisos

La aplicación puede solicitar permiso para mostrar notificaciones y comprobar los avisos mientras está abierta. Los navegadores móviles no garantizan que una PWA ejecute código a una hora exacta cuando está cerrada o suspendida; por eso, los avisos no deben considerarse alarmas garantizadas. Los eventos y el calendario sí quedan guardados y disponibles offline.

## Archivos principales

- `index.html`: estructura de la aplicación.
- `styles.css`: diseño adaptable a celular y escritorio.
- `app.js`: calendario, eventos, almacenamiento, importación/exportación y avisos.
- `manifest.json`: configuración instalable de la PWA.
- `sw.js`: service worker y caché offline.
- `icons/`: iconos de instalación.
