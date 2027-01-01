# Novedades de actualizaciones PWA

El aviso incorpora un desplegable «¿Qué trae esta actualización?», cerrado por defecto. La versión pendiente responde por MessageChannel a PWA_GET_RELEASE_NOTES con PWA_RELEASE_NOTES, version y notes. Así se muestra la información del worker exacto en espera, incluso sin conexión, sin instalarlo ni cambiar el consentimiento existente.

En cada publicación: actualizar la versión de caché y el bloque de novedades en el service worker, con un resumen breve y comprensible de cambios reales. Si el worker no responde, el aviso informa que no hay detalles disponibles. La primera migración requiere que la interfaz nueva se cargue; las interfaces antiguas no pueden mostrar el desplegable retrospectivamente.


Versión 26: nueva sección Hitos. Permite registrar acontecimientos con fecha y descripción, convertir objetivos cumplidos sin duplicarlos, filtrar y buscar recuerdos. Los hitos se conservan offline, se sincronizan por cuenta y se incluyen en las copias generales de seguridad.


Versión 28: Agenda recuerda la última sección abierta (Calendario, Objetivos y tareas, Hitos o Dinero) y la restaura al volver a iniciar la aplicación.
