# Hoja de ruta PWA — agenda

## Revisión PWA del 13/12/2026 · 16

- [x] Se recuperan por separado altas, ediciones y duplicados, con alcance por serie u ocurrencia. Si cambió el original, se evita sobrescribirlo. La importación valida horarios y permite hacer una copia previa.
- [x] Pruebas locales con datos ficticios. Recarga, descarte, confirmación, duplicación, datos inválidos y restauración con Playwright.
- [x] Guía común v1.1, versión visible, caché y novedades comprobadas. En Chromium se probaron los tres temas, la copia de enlace e invitación, los enlaces de contacto sin envío, teclado y foco del diálogo, reapertura sin red y actualización fallida y pospuesta.
- [ ] Instalar en Android e iOS y validar orientación, zoom, lector de pantalla, compartir y apertura de canales externos. Probar recordatorios y permisos en el teléfono.

Los resultados corresponden a la rama de trabajo. La revisión no modifica las reglas ni los datos de producción.

## Antecedentes del 13/12/2026
- [x] Guía común, comprobación estática y versión visible corregida.
- Evidencia de código y alcance: Respaldo JSON y estados de guardado y conexión existentes; comprobar restauración, recordatorios y formularios sin conexión.

## Versión 15 — Borrador de evento nuevo
- Guardado local automático de campos, fecha, horario, recurrencia, notas y color; al abrir Agregar evento se recupera el borrador. Cerrar conserva; descartar requiere confirmación; guardar elimina el borrador.
- No se crean eventos automáticamente. Edición de eventos existentes y duplicación quedan fuera de esta primera implementación para evitar sobrescrituras.
- Prueba de recarga, cancelación, descarte y guardado añadida. La [revisión corregida](https://github.com/NachoMartinez1996/agenda/actions/runs/49176595932) pasó la prueba.
