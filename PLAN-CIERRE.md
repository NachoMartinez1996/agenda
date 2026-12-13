# Hoja de ruta PWA — agenda

## 13/12/2026
- [x] Guía común, comprobación estática y versión visible corregida.
- Evidencia de código y alcance: Respaldo JSON y estados de guardado y conexión existentes; comprobar restauración, recordatorios y formularios sin conexión.
- [ ] Confirmar CI y pruebas reales (offline, actualización pospuesta, accesibilidad móvil, copia/restauración).
- [ ] Revisar continuidad de borradores y feedback de errores según cada flujo; no reemplazar módulos propios sin pruebas.
- [ ] Registrar evidencia antes de marcar tareas verificadas.

## Versión 15 — Borrador de evento nuevo
- Guardado local automático de campos, fecha, horario, recurrencia, notas y color; al abrir Agregar evento se recupera el borrador. Cerrar conserva; descartar requiere confirmación; guardar elimina el borrador.
- No se crean eventos automáticamente. Edición de eventos existentes y duplicación quedan fuera de esta primera implementación para evitar sobrescrituras.
- Prueba de recarga, cancelación, descarte y guardado añadida; confirmar CI.
