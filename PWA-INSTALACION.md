# Criterio común: instalación PWA

- Mostrar una invitación persistente en la navegación web, sin superponer contenido.
- Ocultarla en modo standalone, minimal-ui, window-controls-overlay o navigator.standalone, y tras instalar desde el navegador.
- Usar beforeinstallprompt cuando esté disponible; en caso contrario, ofrecer instrucciones manuales para Android, iOS y escritorio.
- No inferir que una PWA está desinstalada solamente porque se abre en una pestaña. No todos los navegadores permiten detectar una instalación previa.
- Mantener la identidad visual, no duplicar botones y no borrar datos.
- Incrementar versión visible y caché al publicar cambios.
