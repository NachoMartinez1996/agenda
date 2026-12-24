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

## Versión 19 — Organizador: Dinero
- [x] Pestañas Calendario / Dinero; registro separado de efectivo y digital, saldos iniciales, movimientos editables y transferencias propias.
- [x] Importes en centavos enteros, historial y resumen por período, categorías, búsqueda, borrador local y respaldo validado e independiente.
- [x] Sincronización del calendario y datos existentes intactos; Dinero no se envía a Firebase. No se modifican reglas ni autenticación.
- [x] Meta, manifiesto, versión visible, novedades acumuladas, caché y control de preparación offline actualizados en conjunto; control estático aprobado.
- [x] Pruebas Node de aritmética, validación, transferencias, edición, eliminación, filtros y respaldo aprobadas.
- [ ] Ejecutar tests/money_browser.py: Chromium del entorno de edición no pudo arrancar (binario ausente); queda pendiente verificar interfaz real, actualización pospuesta y modo offline en un dispositivo, además de restauración.

## Versión 20 — Egresos pendientes
- Saldos actuales, comprometidos y libres separados; fecha prevista opcional; confirmación manual convierte el compromiso en egreso real con el mismo ID; edición y cancelación; respaldo local compatible con datos previos.
- Pruebas unitarias de saldo, pago único, cancelación, filtros y respaldo. Prueba de navegador ampliada; verificar en un dispositivo la interfaz y el modo sin conexión.

## Versión 21 — Sincronización financiera
- Perfil local separado del perfil por UID, migración explícita y copia original conservada. Cola local persistente, revisiones por registro y tombstones; conflicto del mismo registro requiere decisión explícita. Confirmación solo desde snapshot del servidor.
- Reglas privadas users/{uid}/money; publicar en Firebase Console y verificar con dos dispositivos/usuarios, offline y reconexión. Los datos locales siguen disponibles si las reglas no están desplegadas.
- Aprobadas 11 pruebas Node (6 de sincronización, 5 de dinero) y control estático PWA. Simulación de dos dispositivos y reinicio de cola; todavía no se certifica nube real ni pruebas de navegador.
