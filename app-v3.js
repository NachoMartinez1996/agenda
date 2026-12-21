(() => {
  "use strict";

  const STORAGE_KEY = "agenda-simple-events-v1";
  const REMINDER_KEY = "agenda-simple-reminders-v1";
  const CLOUD_TOMBSTONE_KEY = "agenda-cloud-deleted-events-v1";
  const COLORS = ["blue", "green", "orange", "purple", "pink"];
  const $ = (id) => document.getElementById(id);

  const elements = {
    monthTitle: $("monthTitle"), monthPicker: $("monthPicker"), calendarGrid: $("calendarGrid"),
    prevMonth: $("prevMonth"), nextMonth: $("nextMonth"), todayButton: $("todayButton"),
    selectedDateTitle: $("selectedDateTitle"), eventCount: $("eventCount"), dayEvents: $("dayEvents"),
    addEventButton: $("addEventButton"), eventDialog: $("eventDialog"), eventForm: $("eventForm"),
    dialogTitle: $("dialogTitle"), formEyebrow: $("formEyebrow"), closeDialogButton: $("closeDialogButton"),
    cancelButton: $("cancelButton"), deleteEventButton: $("deleteEventButton"), eventTitle: $("eventTitle"),
    startDate: $("startDate"), endDate: $("endDate"), allDay: $("allDay"), timeFields: $("timeFields"),
    startTime: $("startTime"), endTime: $("endTime"), eventNotes: $("eventNotes"), reminder: $("reminder"),
    formError: $("formError"), toast: $("toast"), menuButton: $("menuButton"), settingsMenu: $("settingsMenu"),
    exportButton: $("exportButton"), importButton: $("importButton"), importInput: $("importInput"),
    notificationButton: $("notificationButton"), connectionStatus: $("connectionStatus"),
    connectionText: $("connectionText"), installButton: $("installButton")
  };

  const today = new Date();
  let currentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  let selectedDate = toDateKey(today);
  let events = [];
  let editingId = null;
  let selectedColor = "blue";
  let deferredInstallPrompt = null;
  let toastTimeout = null;
  let swRegistration = null;
  let cloudUser = null;
  let cloudTombstones = loadCloudTombstones();

  function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function fromDateKey(key) {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function dateLabel(key, options = { weekday: "long", day: "numeric", month: "long" }) {
    return new Intl.DateTimeFormat("es-AR", options).format(fromDateKey(key));
  }

  function monthKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }

  // Calendar-day arithmetic is timezone independent; local time is used only for reminders.
  const DAY_MS = 86400000;
  const UNITS = ["daily", "weekly", "monthly", "yearly"];
  const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const weekdayInputs = () => [...$("repeatWeekdays").querySelectorAll("input")];
  function dayIndex(key) { return Date.parse(key + "T00:00:00Z") / DAY_MS; }
  function keyAt(day) { return new Date(day * DAY_MS).toISOString().slice(0, 10); }
  function validDate(key) { return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(dayIndex(key)) && keyAt(dayIndex(key)) === key && key >= "1000-01-01"; }
  function dayOfWeek(day) { return ((day + 4) % 7 + 7) % 7; }
  function monday(day) { return day - (dayOfWeek(day) + 6) % 7; }
  function dateParts(day) { const d = new Date(day * DAY_MS); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; }
  function validRule(rule) {
    return rule == null || (typeof rule === "object" && UNITS.includes(rule.unit) && Number.isInteger(rule.interval) && rule.interval >= 1 && rule.interval <= 999 && (!rule.until || validDate(rule.until)) && (rule.unit !== "weekly" || (Array.isArray(rule.weekdays) && rule.weekdays.length > 0 && rule.weekdays.every(d => Number.isInteger(d) && d >= 0 && d <= 6))) && (rule.unit !== "monthly" || ["date", "weekday", "last"].includes(rule.monthMode || "date")));
  }
  function matchesDay(event, day, base) {
    const r = event.repeat;
    if (day < base || (r.until && day > dayIndex(r.until))) return false;
    if (r.unit === "daily") return (day - base) % r.interval === 0;
    if (r.unit === "weekly") return ((monday(day) - monday(base)) / 7) % r.interval === 0 && r.weekdays.includes(dayOfWeek(day));
    const [y, m, d] = dateParts(day), [by, bm, bd] = dateParts(base);
    if (r.unit === "yearly") return (y - by) % r.interval === 0 && m === bm && d === bd;
    if (((y - by) * 12 + m - bm) % r.interval !== 0) return false;
    if (r.monthMode === "weekday") return dayOfWeek(day) === dayOfWeek(base) && Math.floor((d - 1) / 7) === Math.floor((bd - 1) / 7);
    if (r.monthMode === "last") return dayOfWeek(day) === dayOfWeek(base) && dateParts(day + 7)[1] !== m;
    return d === bd;
  }
  // A series is stored once. Occurrences are derived only for the requested window.
  function occurrences(event, from, to) {
    if (!event.repeat) return event.startDate <= to && event.endDate >= from ? [event] : [];
    const base = dayIndex(event.startDate), duration = dayIndex(event.endDate) - base;
    const first = Math.max(base, dayIndex(from) - duration), last = Math.min(dayIndex(to), event.repeat.until ? dayIndex(event.repeat.until) : Infinity);
    const excluded = new Set(event.excludedDates || []), result = [];
    for (let day = first; day <= last; day++) {
      if (!matchesDay(event, day, base)) continue;
      const startDate = keyAt(day);
      if (excluded.has(startDate)) continue;
      const endDate = keyAt(day + duration);
      if (!validDate(endDate)) continue;
      result.push({...event, startDate, endDate, occurrenceDate: startDate});
    }
    return result;
  }
  function repeatLabel(event) {
    const r = event.repeat;
    if (!r) return "";
    const units = {daily: ["día", "días"], weekly: ["semana", "semanas"], monthly: ["mes", "meses"], yearly: ["año", "años"]};
    let label = r.interval === 1 ? `Cada ${units[r.unit][0]}` : `Cada ${r.interval} ${units[r.unit][1]}`;
    if (r.unit === "weekly") label += ` · ${[1,2,3,4,5,6,0].filter(d=>r.weekdays.includes(d)).map(d=>WEEKDAYS[d]).join(", ")}`;
    if (r.unit === "monthly" && r.monthMode === "weekday") label += " · mismo ordinal semanal";
    if (r.unit === "monthly" && r.monthMode === "last") label += " · último día semanal";
    return label + (r.until ? ` · hasta ${dateLabel(r.until,{day:"numeric",month:"short",year:"numeric"})}` : "");
  }
  function byDate(a,b) { return a.startDate.localeCompare(b.startDate) || Number(Boolean(b.allDay))-Number(Boolean(a.allDay)) || (a.startTime || "").localeCompare(b.startTime || "") || a.title.localeCompare(b.title,"es"); }
  let editingOccurrence = null, viewMode = "day";
  let scopeAction = null;
  function chooseScope(event, action) {
    if (!event.repeat || !event.occurrenceDate) { action("all"); return; }
    $("scopeTitle").textContent = "Actividad recurrente";
    $("scopeDescription").textContent = `${event.title} · ${dateLabel(event.occurrenceDate,{weekday:"long",day:"numeric",month:"long",year:"numeric"})}. ¿Qué querés modificar?`;
    scopeAction = action;
    $("scopeDialog").showModal();
  }
  function finishScope(scope) {
    const callback = scopeAction; scopeAction = null;
    $("scopeDialog").close();
    if (scope && callback) callback(scope);
  }
  function selectView(mode) {
    viewMode = mode;
    $("dayView").setAttribute("aria-pressed", String(mode === "day"));
    $("upcomingView").setAttribute("aria-pressed", String(mode === "upcoming"));
  }

  function loadEvents() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.filter(isValidEvent) : [];
    } catch (error) {
      console.warn("No se pudieron leer los eventos guardados.", error);
      return [];
    }
  }

  function isValidEvent(item) {
    return item && typeof item.id === "string" && item.id.length > 0 && typeof item.title === "string" && item.title.trim().length > 0 && validDate(item.startDate) && validDate(item.endDate) && item.endDate >= item.startDate && validRule(item.repeat) && (!item.repeat?.until || item.repeat.until >= item.startDate) && (item.excludedDates == null || (Array.isArray(item.excludedDates) && item.excludedDates.every(validDate)));
  }

  function loadCloudTombstones() {
    try { const value=JSON.parse(localStorage.getItem(CLOUD_TOMBSTONE_KEY)||"{}"); return value&&typeof value==="object"&&!Array.isArray(value)?value:{}; }
    catch (_) { return {}; }
  }
  function saveCloudTombstones() {
    try { localStorage.setItem(CLOUD_TOMBSTONE_KEY,JSON.stringify(cloudTombstones)); return true; }
    catch (error) { console.warn("No se pudo guardar el registro local de eliminaciones.",error); return false; }
  }
  function scheduleCloudSync() {
    if(cloudUser&&window.AgendaCloud?.reconcile) void window.AgendaCloud.reconcile();
  }
  function applyCloudState(state) {
    const incoming=Array.isArray(state.events)?state.events.filter(isValidEvent):[];
    try {
      localStorage.setItem(STORAGE_KEY,JSON.stringify(incoming));
      localStorage.setItem(CLOUD_TOMBSTONE_KEY,JSON.stringify(state.tombstones||{}));
      events=incoming; cloudTombstones=state.tombstones||{}; render();
    } catch(error) {
      console.error("No se pudo guardar la agenda sincronizada localmente.",error);
      showToast("La nube respondió, pero no se pudo guardar la copia local. Revisá el espacio disponible.");
    }
  }
  function updateCloudStatus(message,kind="info") {
    const node=$("cloudStatus"); if(!node)return;
    node.textContent=message; node.dataset.state=kind;
  }
  function handleCloudAuth(user) {
    cloudUser=user;
    $("cloudSignIn").hidden=Boolean(user); $("cloudSignOut").hidden=!user;
    $("cloudAccountEmail").hidden=!user; $("cloudAccountEmail").textContent=user?.email||"";
    updateCloudStatus(user?"Cuenta conectada · preparando sincronización":"Sin sesión · los eventos quedan guardados en este dispositivo");
    if(user&&window.AgendaCloud) {
      window.AgendaCloud.setCallbacks({
        getLocal:()=>({events,tombstones:cloudTombstones}),
        apply:applyCloudState,
        status:updateCloudStatus
      });
    }
  }
  function saveEvents(next = events) {
    try {
      const nextIds=new Set(next.map(item=>item.id));
      for(const old of events) if(!nextIds.has(old.id)) cloudTombstones[old.id]=Date.now();
      for(const item of next) {
        const stamp=Date.parse(item.updatedAt||item.createdAt||"")||Date.now();
        if(cloudTombstones[item.id]&&stamp>Number(cloudTombstones[item.id])) delete cloudTombstones[item.id];
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      saveCloudTombstones();
      events = next;
      scheduleCloudSync();
      return true;
    } catch (error) {
      console.error("No se pudieron guardar los eventos.", error);
      showToast("No se pudieron guardar los cambios. Revisá el espacio disponible.");
      return false;
    }
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("show");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => elements.toast.classList.remove("show"), 2800);
  }

  function eventsForDate(dateKey) {
    return events.flatMap(event => occurrences(event, dateKey, dateKey))
      .sort((a, b) => {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        return (a.startTime || "00:00").localeCompare(b.startTime || "00:00") || a.title.localeCompare(b.title, "es");
      });
  }

  function renderCalendar() {
    const monthName = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" }).format(currentMonth);
    elements.monthTitle.textContent = monthName;
    elements.monthPicker.value = monthKey(currentMonth);
    elements.calendarGrid.replaceChildren();

    const firstDay = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
    const offset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
    const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;

    for (let index = 0; index < totalCells; index += 1) {
      const dayNumber = index - offset + 1;
      const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), dayNumber);
      const key = toDateKey(date);
      const inMonth = date.getMonth() === currentMonth.getMonth();
      const dayEvents = eventsForDate(key);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "day-cell";
      button.setAttribute("role", "gridcell");
      button.setAttribute("aria-label", `${dateLabel(key)}, ${dayEvents.length} ${dayEvents.length === 1 ? "evento" : "eventos"}`);
      button.setAttribute("aria-pressed", String(key === selectedDate));
      if (!inMonth) button.classList.add("outside-month");
      if (key === toDateKey(new Date())) button.classList.add("today");
      if (key === selectedDate) button.classList.add("selected");

      const number = document.createElement("span");
      number.className = "day-number";
      number.textContent = String(date.getDate());
      button.append(number);

      const dots = document.createElement("span");
      dots.className = "day-dots";
      dots.setAttribute("aria-hidden", "true");
      dayEvents.slice(0, 3).forEach((event) => {
        const dot = document.createElement("i");
        dot.className = `day-dot ${COLORS.includes(event.color) ? event.color : "blue"}`;
        dots.append(dot);
      });
      button.append(dots);
      button.addEventListener("click", () => {
        selectedDate = key;
        $("searchEvents").value = ""; selectView("day");
        if (!inMonth) currentMonth = new Date(date.getFullYear(), date.getMonth(), 1);
        render();
      });
      elements.calendarGrid.append(button);
    }
  }

  function eventDateDescription(event) {
    if (event.startDate === event.endDate) return dateLabel(event.startDate, { day: "numeric", month: "short" });
    const startDate = fromDateKey(event.startDate);
    const endDate = fromDateKey(event.endDate);
    const start = dateLabel(event.startDate, { day: "numeric", month: "short", ...(startDate.getFullYear() !== endDate.getFullYear() ? { year: "numeric" } : {}) });
    const end = dateLabel(event.endDate, { day: "numeric", month: "short", year: "numeric" });
    return `${start} – ${end}`;
  }

  function reminderSignature(event) {
    return [event.startDate, event.startTime, event.allDay, event.reminder].join("|");
  }

  function clearSentReminder(id) {
    try {
      const sent = JSON.parse(localStorage.getItem(REMINDER_KEY) || "{}");
      for (const key of Object.keys(sent)) if (key === id || key.startsWith(id + "|")) delete sent[key];
      localStorage.setItem(REMINDER_KEY, JSON.stringify(sent));
    } catch (_) { /* La agenda sigue funcionando aunque no se pueda actualizar el registro de avisos. */ }
  }

  function eventTimeDescription(event) {
    if (event.allDay) return event.startDate === event.endDate ? "Todo el día" : `Todo el día · ${eventDateDescription(event)}`;
    const time = `${event.startTime || ""}${event.endTime ? ` – ${event.endTime}` : ""}`;
    return event.startDate === event.endDate ? time : `${time} · ${eventDateDescription(event)}`;
  }

  function renderAgenda() {
    elements.selectedDateTitle.textContent = dateLabel(selectedDate);
    const query = $("searchEvents").value.trim().toLocaleLowerCase("es");
    const normalize = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
    const now = toDateKey(new Date());
    const list = query ? events.filter(e => normalize(`${e.title} ${e.notes || ""}`).includes(normalize(query))).sort(byDate) : viewMode === "upcoming" ? events.flatMap(e => occurrences(e, now, keyAt(dayIndex(now)+29))).sort(byDate) : eventsForDate(selectedDate);
    if (!query && viewMode === "upcoming") elements.selectedDateTitle.textContent = "Próximos 30 días";
    if (query) elements.selectedDateTitle.textContent = "Resultados de búsqueda";
    elements.eventCount.textContent = `${list.length} ${list.length === 1 ? "evento" : "eventos"}`;
    elements.dayEvents.replaceChildren();

    if (!list.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const icon = document.createElement("div");
      icon.className = "empty-icon";
      icon.textContent = "✳";
      const strong = document.createElement("strong");
      strong.textContent = query ? "Sin coincidencias" : viewMode === "upcoming" ? "Sin compromisos próximos" : "Este día está libre";
      const hint = document.createElement("span");
      hint.textContent = query ? "Probá con otra palabra." : "Agregá un evento para organizar tu jornada.";
      empty.append(icon, strong, hint);
      elements.dayEvents.append(empty);
      return;
    }

    list.forEach((event) => {
      const card = document.createElement("article");
      card.className = "event-card";
      const accent = document.createElement("span");
      accent.className = `event-accent ${COLORS.includes(event.color) ? event.color : "blue"}`;
      const copy = document.createElement("div");
      copy.className = "event-copy";
      const title = document.createElement("h3");
      title.className = "event-title";
      title.textContent = event.title;
      const meta = document.createElement("p");
      meta.className = "event-meta";
      meta.textContent = `${eventTimeDescription(event)}${event.reminder && event.reminder !== "0" ? " · Con aviso" : ""}`;
      copy.append(title, meta);
      if (event.notes) {
        const notes = document.createElement("p");
        notes.className = "event-notes";
        notes.textContent = event.notes;
        copy.append(notes);
      }
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "event-edit";
      edit.setAttribute("aria-label", `Editar ${event.title}`);
      edit.title = "Editar evento";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => chooseScope(event, scope => openEventDialog(scope === "one" ? event : events.find(e=>e.id===event.id), scope === "one" ? event.occurrenceDate : null)));
      const actions = document.createElement("div");
      actions.className = "event-actions";
      const remove = document.createElement("button");
      remove.type = "button"; remove.className = "event-remove"; remove.textContent = "Eliminar";
      remove.setAttribute("aria-label", `Eliminar ${event.title}`);
      remove.addEventListener("click", () => chooseScope(event, scope => deleteEvent(event.id, scope === "one" ? event.occurrenceDate : null)));
      const duplicate = document.createElement("button");
      duplicate.type = "button"; duplicate.className = "event-edit"; duplicate.textContent = "Duplicar";
      duplicate.addEventListener("click", () => { openEventDialog({...event, repeat: null}); editingId = null; editingOccurrence = null; elements.dialogTitle.textContent = "Duplicar evento"; elements.formEyebrow.textContent = "NUEVO COMPROMISO"; elements.deleteEventButton.hidden = true; });
      actions.append(edit, duplicate, remove);
      if (query || viewMode === "upcoming") meta.textContent = `${dateLabel(event.startDate,{weekday:"short",day:"numeric",month:"short",year:"numeric"})} · ${eventTimeDescription(event)}`;
      if (event.repeat) { const r = document.createElement("p"); r.className = "event-repeat"; r.textContent = `↻ ${repeatLabel(event)}`; copy.append(r); }
      card.append(accent, copy, actions);
      elements.dayEvents.append(card);
    });
  }

  function render() {
    renderCalendar();
    renderAgenda();
  }

  function setColor(color) {
    selectedColor = COLORS.includes(color) ? color : "blue";
    document.querySelectorAll(".color-choice").forEach((button) => {
      const active = button.dataset.color === selectedColor;
      button.classList.toggle("selected", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function updateTimeFields() {
    const allDay = elements.allDay.checked;
    elements.timeFields.hidden = allDay;
    elements.startTime.required = !allDay;
    elements.endTime.required = !allDay;
  }

  function clearFormError() {
    elements.formError.hidden = true;
    elements.formError.textContent = "";
  }

  const DRAFT_KEY = "agenda-simple-new-event-draft-v1";
  const DRAFT_FIELDS = ["eventTitle","startDate","endDate","startTime","endTime","eventNotes","reminder","repeatKind","repeatInterval","repeatUnit","monthMode","repeatEndKind","repeatUntil"];
  let newEventDraftActive = false;
  function loadEventDraft() {
    try {
      const d=JSON.parse(localStorage.getItem(DRAFT_KEY)||"null");
      return d?.version===1&&d.fields&&typeof d.fields==="object"&&Array.isArray(d.weekdays)&&COLORS.includes(d.color)?d:null;
    } catch (_) { return null; }
  }
  function eventDraftStatus(message,discard=false) {
    $("eventDraftStatus").textContent=message;
    $("discardEventDraft").hidden=!discard;
  }
  function storeEventDraft() {
    if(!newEventDraftActive||!elements.eventDialog.open)return;
    const draft={version:1,fields:Object.fromEntries(DRAFT_FIELDS.map(id=>[id,$(id).value])),allDay:elements.allDay.checked,weekdays:weekdayInputs().filter(x=>x.checked).map(x=>Number(x.value)),color:selectedColor};
    try {localStorage.setItem(DRAFT_KEY,JSON.stringify(draft));eventDraftStatus("Borrador guardado en este dispositivo. Todavía no es un evento.",true);}
    catch (_) {eventDraftStatus("No se pudo guardar el borrador. Conservá el formulario abierto.",Boolean(loadEventDraft()));}
  }
  function clearEventDraft() {
    try {localStorage.removeItem(DRAFT_KEY);return true;}catch(_){return false;}
  }
  function restoreEventDraft() {
    const d=loadEventDraft();
    if(!d)return false;
    for(const id of DRAFT_FIELDS)if(typeof d.fields[id]==="string")$(id).value=d.fields[id];
    elements.allDay.checked=d.allDay===true;
    weekdayInputs().forEach(x=>x.checked=d.weekdays.includes(Number(x.value)));
    elements.endDate.min=elements.startDate.value;
    setColor(d.color);updateRepeatFields();updateTimeFields();
    return true;
  }
  function openEventDialog(event = null, occurrence = null) {
    newEventDraftActive = !event;
    $("eventDraftPanel").hidden=!newEventDraftActive;
    elements.cancelButton.textContent=newEventDraftActive?"Cerrar":"Cancelar";
    editingOccurrence = occurrence;
    editingId = event ? event.id : null;
    elements.eventForm.reset();
    clearFormError();
    elements.dialogTitle.textContent = event ? "Editar evento" : "Agregar evento";
    elements.formEyebrow.textContent = event ? "MODIFICAR COMPROMISO" : "NUEVO COMPROMISO";
    elements.deleteEventButton.hidden = !event;
    elements.eventTitle.value = event?.title || "";
    elements.startDate.value = event?.startDate || selectedDate;
    elements.endDate.value = event?.endDate || selectedDate;
    elements.endDate.min = elements.startDate.value;
    elements.allDay.checked = Boolean(event?.allDay);
    elements.startTime.value = event?.startTime || "09:00";
    elements.endTime.value = event?.endTime || "10:00";
    elements.eventNotes.value = event?.notes || "";
    elements.reminder.value = event?.reminder || "0";
    $("repeatSection").hidden = Boolean(occurrence);
    const r = occurrence ? null : event?.repeat;
    $("repeatKind").value = r ? (r.interval === 1 ? r.unit : "custom") : "none";
    $("repeatInterval").value = r?.interval || 1;
    $("repeatUnit").value = r?.unit || "weekly";
    $("monthMode").value = r?.monthMode || "date";
    $("repeatEndKind").value = r?.until ? "until" : "never";
    $("repeatUntil").value = r?.until || "";
    weekdayInputs().forEach(input => input.checked = (r?.weekdays || [dayOfWeek(dayIndex(elements.startDate.value))]).includes(Number(input.value)));
    updateRepeatFields();
    if (occurrence) elements.formEyebrow.textContent = "SOLO ESTA FECHA";
    else if (r) elements.formEyebrow.textContent = "MODIFICAR TODA LA SERIE";
    setColor(event?.color || "blue");
    updateTimeFields();
    if (typeof elements.eventDialog.showModal === "function") elements.eventDialog.showModal();
    else elements.eventDialog.setAttribute("open", "");
    if(newEventDraftActive){
      const restored=restoreEventDraft();
      eventDraftStatus(restored?"Borrador recuperado. Revisalo antes de guardar.":"Los cambios de este evento nuevo se guardarán como borrador.",restored);
    }
    setTimeout(() => elements.eventTitle.focus(), 60);
  }

  function updateRepeatFields() {
    const kind = $("repeatKind").value, unit = kind === "custom" ? $("repeatUnit").value : kind;
    $("repeatDetails").hidden = kind === "none";
    $("customRepeat").hidden = kind !== "custom";
    $("repeatWeekdays").hidden = unit !== "weekly";
    $("monthlyOptions").hidden = unit !== "monthly";
    $("repeatUntilField").hidden = $("repeatEndKind").value !== "until";
    $("repeatUntil").min = elements.startDate.value;
    const d = elements.startDate.value;
    let hint = "";
    if (validDate(d)) {
      if (unit === "weekly") hint = "Elegí uno o más días. La fecha de inicio marca la primera semana.";
      if (unit === "monthly") hint = $("monthMode").value === "date" ? "Los meses sin ese número de día se omiten." : "Se usa el día de semana de la fecha inicial. Si no existe esa posición, se omite el mes.";
      if (unit === "yearly") hint = "El 29 de febrero se repite solamente en años bisiestos.";
    }
    $("repeatHint").textContent = hint;
  }
  function readRepeat(startDate) {
    const kind = $("repeatKind").value;
    if (editingOccurrence || kind === "none") return null;
    const unit = kind === "custom" ? $("repeatUnit").value : kind;
    const interval = kind === "custom" ? Number($("repeatInterval").value) : 1;
    const until = $("repeatEndKind").value === "until" ? $("repeatUntil").value : null;
    const rule = {unit, interval, until};
    if (unit === "weekly") rule.weekdays = weekdayInputs().filter(i=>i.checked).map(i=>Number(i.value));
    if (unit === "monthly") rule.monthMode = $("monthMode").value;
    if (!validRule(rule)) throw new Error("Elegí una frecuencia válida (1 a 999) y al menos un día semanal si corresponde.");
    if ($("repeatEndKind").value === "until" && (!validDate(until) || until < startDate)) throw new Error("La fecha límite debe ser igual o posterior al inicio.");
    return rule;
  }
  function excludeOccurrence(event, date) { return {...event, excludedDates: [...new Set([...(event.excludedDates || []), date])], updatedAt: new Date().toISOString()}; }

  function closeEventDialog() {
    if (typeof elements.eventDialog.close === "function") { if (elements.eventDialog.open) elements.eventDialog.close(); }
    else elements.eventDialog.removeAttribute("open");
  }

  function makeId() {
    return window.crypto?.randomUUID ? window.crypto.randomUUID() : `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    clearFormError();
    const title = elements.eventTitle.value.trim();
    const startDate = elements.startDate.value;
    const endDate = elements.endDate.value;
    const allDay = elements.allDay.checked;
    const startTime = elements.startTime.value;
    const endTime = elements.endTime.value;

    if (!title) return showFormError("Escribí un nombre para el evento.");
    if (!validDate(startDate) || !validDate(endDate)) return showFormError("Elegí la fecha de inicio y de finalización.");
    if (endDate < startDate) return showFormError("La fecha de finalización no puede ser anterior a la de inicio.");
    if (!allDay && (!startTime || !endTime)) return showFormError("Completá el horario de inicio y de finalización.");
    if (!allDay && startDate === endDate && endTime <= startTime) return showFormError("La hora de finalización debe ser posterior a la de inicio.");

    let repeat;
    try { repeat = readRepeat(startDate); } catch (err) { return showFormError(err.message); }
    const existing = events.find((item) => item.id === editingId);
    if (editingId && !existing) return showFormError("Este evento ya no existe. Cerrá el formulario y volvé a intentarlo.");
    const newEvent = {
      id: editingOccurrence ? makeId() : editingId || makeId(), title, startDate, endDate, allDay, repeat,
      excludedDates: repeat && existing ? (existing.excludedDates || []) : [],
      startTime: allDay ? "" : startTime,
      endTime: allDay ? "" : endTime,
      notes: elements.eventNotes.value.trim(),
      reminder: elements.reminder.value,
      color: selectedColor,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const next = editingOccurrence ? [...events.map(item=>item.id===editingId ? excludeOccurrence(item,editingOccurrence) : item), newEvent] : editingId ? events.map(item => item.id === editingId ? newEvent : item) : [...events, newEvent];
    if (saveEvents(next)) {
      if(newEventDraftActive&&!clearEventDraft())showToast("Evento guardado; no se pudo eliminar el borrador anterior.");
      newEventDraftActive=false;
      if (!existing || reminderSignature(existing) !== reminderSignature(newEvent)) clearSentReminder(newEvent.id);
      $("searchEvents").value = ""; selectView("day");
      selectedDate = startDate;
      currentMonth = new Date(fromDateKey(startDate).getFullYear(), fromDateKey(startDate).getMonth(), 1);
      closeEventDialog();
      render();
      showToast(editingId ? "Evento actualizado." : "Evento guardado.");
    }
  }

  function showFormError(message) {
    elements.formError.textContent = message;
    elements.formError.hidden = false;
  }

  function deleteCurrentEvent() { deleteEvent(editingId, editingOccurrence); }
  async function deleteEvent(id, occurrence = null) {
    const event = events.find((item) => item.id === id);
    if (!event) return;
    const question = occurrence ? `¿Eliminar solo la repetición de «${event.title}» del ${dateLabel(occurrence)}?` : event.repeat ? `¿Eliminar TODA la serie de «${event.title}»? Las fechas editadas por separado se conservan.` : `¿Eliminar «${event.title}»?`;
    if (!await window.PWADialogs.confirm(question)) return;
    if (!saveEvents(occurrence ? events.map(item=>item.id===id ? excludeOccurrence(item,occurrence) : item) : events.filter(item => item.id !== id))) return;
    clearSentReminder(id);
    closeEventDialog();
    render();
    showToast("Evento eliminado.");
  }

  function moveMonth(amount) {
    currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + amount, 1);
    selectedDate = toDateKey(currentMonth);
    $("searchEvents").value = ""; selectView("day"); render();
  }

  function exportBackup() {
    const payload = {
      format: "agenda-simple-backup-v3",
      exportedAt: new Date().toISOString(),
      events
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `agenda-copia-${toDateKey(new Date())}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    closeMenu();
    showToast("Copia de seguridad descargada.");
  }

  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const incoming = Array.isArray(parsed) ? parsed : parsed?.events;
        if (!Array.isArray(incoming) || !incoming.every(isValidEvent) || new Set(incoming.map(e=>e.id)).size !== incoming.length) throw new Error("Formato inválido");
        if (!await window.PWADialogs.confirm(`La copia contiene ${incoming.length} eventos. Al importarla, reemplazará la agenda actual (${events.length} eventos). ¿Continuar?`)) return;
        const next = incoming.map((item) => ({
          id: item.id || makeId(), title: item.title, startDate: item.startDate, endDate: item.endDate,
          repeat: item.repeat || null, excludedDates: [...new Set(item.excludedDates || [])],
          allDay: Boolean(item.allDay), startTime: item.startTime || "", endTime: item.endTime || "",
          notes: typeof item.notes === "string" ? item.notes : "", reminder: String(item.reminder || "0"), color: COLORS.includes(item.color) ? item.color : "blue",
          createdAt: item.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString()
        }));
        if (!saveEvents(next)) return;
        try { localStorage.removeItem(REMINDER_KEY); } catch (_) { /* Sin estado previo de avisos. */ }
        render();
        showToast("Copia de seguridad importada.");
      } catch (error) {
        showToast("El archivo no parece ser una copia válida de Agenda.");
      } finally {
        elements.importInput.value = "";
      }
    };
    reader.onerror = () => showToast("No se pudo leer el archivo.");
    reader.readAsText(file);
  }

  function closeMenu() {
    elements.settingsMenu.hidden = true;
    elements.menuButton.setAttribute("aria-expanded", "false");
  }

  function updateConnectionStatus() {
    const online = navigator.onLine;
    elements.connectionStatus.classList.toggle("offline", !online);
    elements.connectionText.textContent = online ? "En línea" : "Sin conexión";
  }

  async function enableNotifications() {
    if (!("Notification" in window)) {
      showToast("Este navegador no permite notificaciones.");
      return;
    }
    try {
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission === "granted") {
        elements.notificationButton.innerHTML = "<span>✓</span> Avisos activados";
        closeMenu();
        showToast("Avisos activados. La agenda debe estar abierta para comprobarlos.");
        checkReminders();
      } else {
        showToast("No se concedió permiso para enviar avisos.");
      }
    } catch (error) {
      showToast("No se pudieron activar los avisos en este navegador.");
    }
  }

  function reminderTimestamp(event) {
    if (!event.reminder || event.reminder === "0") return null;
    const time = event.allDay ? "09:00" : (event.startTime || "09:00");
    const [year, month, day] = event.startDate.split("-").map(Number);
    const [hour, minute] = time.split(":").map(Number);
    const start = new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
    const minutes = event.reminder === "0-start" ? 0 : Number(event.reminder);
    return Number.isFinite(minutes) ? start - minutes * 60_000 : null;
  }

  function checkReminders() {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const now = Date.now();
    let sent = {};
    try { sent = JSON.parse(localStorage.getItem(REMINDER_KEY) || "{}"); } catch (_) { sent = {}; }
    const nowKey = toDateKey(new Date(now));
    const relevant = events.flatMap(event => occurrences(event, keyAt(dayIndex(nowKey)-1), keyAt(dayIndex(nowKey)+2)));
    for (const key of Object.keys(sent)) if (typeof sent[key] !== "number" || now - sent[key] > 7 * DAY_MS) delete sent[key];
    relevant.forEach((event) => {
      const due = reminderTimestamp(event);
      const signature = `${event.id}|${reminderSignature(event)}`;
      if (due === null || sent[signature]) return;
      const difference = now - due;
      if (difference >= 0 && difference <= 90_000) {
        const title = event.title;
        const options = { body: event.allDay ? "Tu compromiso de hoy comienza." : `Comienza a las ${event.startTime}.`, icon: "./icons/icon-192.png", tag: `agenda-${event.id}-${event.startDate}` };
        try {
          if (swRegistration?.showNotification) swRegistration.showNotification(title, options).catch(error => console.warn("Aviso no disponible",error));
          else new Notification(title, options);
          sent[signature] = now;
        } catch (error) { console.warn("Aviso no disponible",error); }
      }
    });
    try { localStorage.setItem(REMINDER_KEY, JSON.stringify(sent)); } catch (_) { /* El aviso ya fue mostrado. */ }
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("./sw.js")
      .then((registration) => { swRegistration = registration; })
      .catch((error) => console.warn("No se pudo registrar el service worker.", error));
  }

  function attachEvents() {
    $("dayView").addEventListener("click", () => { $("searchEvents").value = ""; selectView("day"); renderAgenda(); });
    $("upcomingView").addEventListener("click", () => { $("searchEvents").value = ""; selectView("upcoming"); renderAgenda(); });
    $("scopeOne").addEventListener("click", () => finishScope("one"));
    $("scopeAll").addEventListener("click", () => finishScope("all"));
    $("scopeCancel").addEventListener("click", () => finishScope(null));
    $("scopeDialog").addEventListener("cancel", () => {scopeAction=null;});
    ["repeatKind","repeatUnit","repeatInterval","monthMode","repeatEndKind"].forEach(id=>$(id).addEventListener("change",updateRepeatFields));
    $("searchEvents").addEventListener("input", renderAgenda);
    $("clearSearch").addEventListener("click", () => { $("searchEvents").value = ""; renderAgenda(); });
    window.addEventListener("storage", e => { if (e.key === STORAGE_KEY) { events = loadEvents(); render(); } });
    elements.prevMonth.addEventListener("click", () => moveMonth(-1));
    elements.nextMonth.addEventListener("click", () => moveMonth(1));
    elements.todayButton.addEventListener("click", () => {
      const now = new Date();
      selectedDate = toDateKey(now);
      $("searchEvents").value = ""; selectView("day");
      currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      render();
    });
    elements.monthPicker.addEventListener("change", () => {
      if (!elements.monthPicker.value) return;
      const [year, month] = elements.monthPicker.value.split("-").map(Number);
      currentMonth = new Date(year, month - 1, 1);
      selectedDate = toDateKey(currentMonth);
      $("searchEvents").value = ""; selectView("day"); render();
    });
    elements.addEventButton.addEventListener("click", () => openEventDialog());
    elements.closeDialogButton.addEventListener("click", closeEventDialog);
    elements.cancelButton.addEventListener("click", closeEventDialog);
    elements.eventForm.addEventListener("submit", handleFormSubmit);
    elements.eventForm.addEventListener("input",storeEventDraft);
    elements.eventForm.addEventListener("change",storeEventDraft);
    $("discardEventDraft").addEventListener("click",async()=>{
      if(!newEventDraftActive||!await window.PWADialogs.confirm("¿Descartar el borrador de este evento nuevo?"))return;
      if(!clearEventDraft()){eventDraftStatus("No se pudo descartar el borrador.",true);return;}
      newEventDraftActive=false;closeEventDialog();showToast("Borrador descartado.");
    });
    elements.deleteEventButton.addEventListener("click", deleteCurrentEvent);
    elements.allDay.addEventListener("change", updateTimeFields);
    elements.startDate.addEventListener("change", () => {
      if (elements.endDate.value < elements.startDate.value) elements.endDate.value = elements.startDate.value;
      elements.endDate.min = elements.startDate.value;
      if (!editingId && validDate(elements.startDate.value) && weekdayInputs().filter(i=>i.checked).length <= 1) weekdayInputs().forEach(i=>i.checked=Number(i.value)===dayOfWeek(dayIndex(elements.startDate.value)));
      updateRepeatFields();
    });
    elements.endDate.addEventListener("change", () => { elements.endDate.min = elements.startDate.value; });
    document.querySelectorAll(".color-choice").forEach((button) => button.addEventListener("click", () => {setColor(button.dataset.color);storeEventDraft();}));

    elements.menuButton.addEventListener("click", () => {
      const open = elements.settingsMenu.hidden;
      elements.settingsMenu.hidden = !open;
      elements.menuButton.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (event) => {
      if (!elements.settingsMenu.hidden && !elements.settingsMenu.contains(event.target) && !elements.menuButton.contains(event.target)) closeMenu();
    });
    elements.exportButton.addEventListener("click", exportBackup);
    elements.importButton.addEventListener("click", () => { closeMenu(); elements.importInput.click(); });
    elements.importInput.addEventListener("change", () => importBackup(elements.importInput.files?.[0]));
    elements.notificationButton.addEventListener("click", enableNotifications);
    $("cloudSignIn").addEventListener("click",async()=>{try{if(!window.AgendaCloud)throw Error("El módulo de nube todavía está cargando.");updateCloudStatus("Abriendo Google…");await window.AgendaCloud.signIn();}catch(error){console.error("Agenda: no se pudo iniciar sesión",error);updateCloudStatus(error.code==="auth/unauthorized-domain"?"Este dominio todavía no está autorizado en Firebase Authentication.":error.code==="auth/operation-not-allowed"?"Activá Google en Firebase Authentication → Método de acceso.":"No se pudo iniciar sesión. Probá nuevamente y revisá la configuración de Firebase.","error");}});
    $("cloudSignOut").addEventListener("click",async()=>{try{await window.AgendaCloud.signOut();updateCloudStatus("Sesión cerrada. Tus eventos locales se conservaron.");}catch(error){console.error(error);updateCloudStatus("No se pudo cerrar la sesión.","error");}});
    window.addEventListener("agenda-cloud-auth",event=>handleCloudAuth(event.detail));
    window.addEventListener("online",()=>scheduleCloudSync());
    window.addEventListener("online", updateConnectionStatus);
    window.addEventListener("offline", updateConnectionStatus);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { render(); checkReminders(); } });

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
      elements.installButton.hidden = false;
    });
    elements.installButton.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      elements.installButton.hidden = true;
    });
    window.addEventListener("appinstalled", () => {
      elements.installButton.hidden = true;
      showToast("Agenda quedó instalada.");
    });
  }

  function init() {
    events = loadEvents();
    attachEvents();
    render();
    updateConnectionStatus();
    if(window.AgendaCloud?.getUser()) handleCloudAuth({email:window.AgendaCloud.getUser().email||""});
    registerServiceWorker();
    if ("Notification" in window && Notification.permission === "granted") {
      elements.notificationButton.innerHTML = "<span>✓</span> Avisos activados";
    }
    checkReminders();
    setInterval(checkReminders, 30_000);
  }

  init();
})();
