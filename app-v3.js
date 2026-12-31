(() => {
  "use strict";

  const LEGACY_EVENTS = "agenda-simple-events-v1";
  const LEGACY_TOMBSTONES = "agenda-cloud-deleted-events-v1";
  const LEGACY_DRAFT = "agenda-simple-new-event-draft-v1";
  const LEGACY_REMINDERS = "agenda-simple-reminders-v1";
  const core = window.AgendaCalendarCore;
  const PROFILE_PREFIX = "agenda-calendar-v2:";
  const LAST_ACCOUNT = "agenda-calendar-last-confirmed-v2";
  const profile = uid => uid ? "uid:" + encodeURIComponent(uid) : "guest";
  const stateKey = uid => PROFILE_PREFIX + profile(uid);
  const draftKey = () => PROFILE_PREFIX + profile(cloudUser?.uid) + ":draft";
  const reminderKey = () => PROFILE_PREFIX + profile(cloudUser?.uid) + ":reminders";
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
  let profileEpoch = 0, envelope = core.fresh(), raw = null, readable = true, serverReady = false, editingSnapshot = null;
  let cloudMessage = "Modo local · tus eventos quedan en este dispositivo", cloudKind = "info";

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

  function isValidEvent(item) {
    return item && core.idOK(item.id) && typeof item.title === "string" && item.title.trim().length > 0 && validDate(item.startDate) && validDate(item.endDate) && item.endDate >= item.startDate && validRule(item.repeat) && (!item.repeat?.until || item.repeat.until >= item.startDate) && (item.excludedDates == null || (Array.isArray(item.excludedDates) && item.excludedDates.every(validDate)));
  }
  function activeKey(){return stateKey(cloudUser?.uid);}
  function readProfile(){
    try{
      raw=localStorage.getItem(activeKey());envelope=raw===null?core.fresh():core.validate(JSON.parse(raw),isValidEvent);
      events=core.events(envelope);readable=true;
    }catch(error){
      readable=false;events=[];envelope=core.fresh();console.error("No se pudo leer el perfil; no se sobrescribirá.",error);
    }
  }
  async function persist(change,guard=()=>true){
    const epoch=profileEpoch,key=activeKey(),expected=raw;
    const write=()=>{
      try{
        if(epoch!==profileEpoch||key!==activeKey()||!guard())return false;
        if(!readable)throw Error("Los datos guardados no están disponibles.");
        const current=localStorage.getItem(key);
        if(current!==raw){readProfile();render();}
        if(typeof change!=="function"&&expected!==raw)throw Error("Otra pestaña cambió la agenda. Revisá los cambios y volvé a intentar.");
        if(!readable)throw Error("Los datos guardados no están disponibles.");
        const next=typeof change==="function"?change(envelope):change;
        core.validate(next,isValidEvent);
        if(core.equal(envelope,next))return true;
        const serialized=JSON.stringify(next);
        localStorage.setItem(key,serialized);
        if(localStorage.getItem(key)!==serialized)throw Error("No se pudo verificar la escritura.");
        raw=serialized;envelope=next;events=core.events(envelope);render();return true;
      }catch(error){
        console.error(error);showToast("No se guardó el cambio. "+error.message);return false;
      }
    };
    try{return navigator.locks?.request?await navigator.locks.request(key,{mode:"exclusive"},write):write();}
    catch(error){showToast("No se pudo bloquear el archivo local. Reintentá.");return false;}
  }
  function legacyRaw(){
    try{return Object.fromEntries([LEGACY_EVENTS,LEGACY_TOMBSTONES,LEGACY_DRAFT,LEGACY_REMINDERS].map(k=>[k,localStorage.getItem(k)]));}
    catch{return null;}
  }
  function hasLegacy(){const old=legacyRaw();return old&&Object.values(old).some(v=>v!==null);}
  function guestData(){
    try{const v=localStorage.getItem(stateKey(null));return v===null?[]:core.events(core.validate(JSON.parse(v),isValidEvent));}
    catch{return null;}
  }
  function lastAccount(){try{const v=JSON.parse(localStorage.getItem(LAST_ACCOUNT)||"null");return v&&typeof v.uid==="string"&&v.uid?v:null;}catch{return null;}}
  function updateAccountUI(){
    const count=Object.keys(envelope.pending).length, conflicts=core.conflicts(envelope);
    const status=$("cloudStatus"),localStatus=$("calendarProfileStatus");
    const legacy=hasLegacy(),guest=cloudUser?guestData():null;
    status.textContent=!readable?"No se pudieron leer los datos de este perfil. No se sobrescribirán.":cloudMessage;
    status.dataset.state=!readable?"error":cloudKind;
    localStatus.textContent=!readable?"Datos locales no disponibles · exportá el rescate antes de continuar.":cloudUser?(cloudUser.offline?"Copia local de la última cuenta · sin sesión confirmada":serverReady?(conflicts.length?conflicts.length+" conflictos por revisar":count?count+" cambios pendientes de confirmación":"Cuenta Google · copia local propia"):"Cuenta Google · esperando servidor; cambios guardados localmente"):"Modo local · independiente de las cuentas Google";
    $("calendarRecoveryNotice").hidden=!legacy&&readable&&!conflicts.length;
    $("calendarRecoveryNotice").textContent=!readable?"No se pudieron leer los datos locales. Abrí el menú para descargar el rescate.":conflicts.length?"Hay cambios distintos de otros dispositivos. Abrí el menú para revisar los conflictos.":"Se conservaron datos de la versión anterior sin atribuirlos a una cuenta. Podés recuperarlos desde el menú.";
    $("cloudSyncNow").hidden=!cloudUser||cloudUser.offline===true;
    $("calendarOfflineProfile").hidden=!!cloudUser||navigator.onLine||!lastAccount();
    $("cloudConflict").hidden=!cloudUser||!conflicts.length;
    $("cloudConflict").textContent="Revisar conflicto ("+conflicts.length+")";
    $("calendarLegacy").hidden=!legacy||!readable||Boolean(cloudUser&&!serverReady);
    $("calendarGuest").hidden=!cloudUser||!serverReady||!readable||!guest?.length;
    $("calendarRescue").hidden=!legacy&&readable;
    elements.addEventButton.disabled=!readable;
    elements.importButton.disabled=!readable;
    elements.exportButton.disabled=!readable;
  }
  function scheduleCloudSync() {
    if(cloudUser&&!cloudUser.offline&&window.AgendaCloud?.reconcile)void window.AgendaCloud.reconcile();
  }
  function updateCloudStatus(message,kind="info") {
    cloudMessage=message;cloudKind=kind;if(kind==="offline"||kind==="error"&&!message.includes("conflictos"))serverReady=false;else if(kind==="ok")serverReady=true;
    updateAccountUI();
  }
  function handleCloudAuth(user,offline=false) {
    if(!offline){
      try{if(user)localStorage.setItem(LAST_ACCOUNT,JSON.stringify({uid:user.uid,email:user.email||""}));else localStorage.removeItem(LAST_ACCOUNT);}catch{}
    }
    if((user?.uid||null)===(cloudUser?.uid||null)){cloudUser=user;updateAccountUI();return;}
    profileEpoch++;
    // Preserve unfinished new-event draft in its original scope before hiding the UI.
    if(elements.eventDialog.open){storeEventDraft();closeEventDialog();}
    if($("pwa-dialog-cancel")?.closest("dialog")?.open)$("pwa-dialog-cancel").click();
    $("scopeDialog").close();scopeAction=null;editingId=null;editingSnapshot=null;editingOccurrence=null;newEventDraftActive=false;
    elements.eventForm.reset();$("searchEvents").value="";selectView("day");closeMenu();
    cloudUser=user;serverReady=false;
    $("cloudSignIn").hidden=Boolean(user); $("cloudSignOut").hidden=!user;
    $("cloudAccountEmail").hidden=!user;$("cloudAccountEmail").textContent=user?.email||"";
    cloudMessage=user?(offline?"Copia local de la última cuenta · sin sesión confirmada":"Cuenta conectada · preparando sincronización"):"Sin sesión · agenda local independiente";cloudKind="info";
    readProfile();render();
  }
  function configureCloud(){
    if(!window.AgendaCloud)return;
    if(window.AgendaCloud.isAuthReady?.())handleCloudAuth(window.AgendaCloud.getUser());
    window.AgendaCloud.setCallbacks({
      getLocal:uid=>uid===cloudUser?.uid&&readable?envelope:null,
      async receive(uid,docs,guard){
        const epoch=profileEpoch;
        if(uid!==cloudUser?.uid||!readable)return false;
        const records=core.remoteRecords(docs,isValidEvent);
        if(!await persist(current=>core.accept(current,records,isValidEvent),guard)||epoch!==profileEpoch||!guard())return false;
        serverReady=true;updateAccountUI();return true;
      },
      acknowledge(uid,k,op,guard){
        if(uid!==cloudUser?.uid||!readable)return false;
        return persist(current=>core.acknowledge(current,k,op,isValidEvent),guard);
      },
      status:updateCloudStatus
    });
  }
  async function saveEvents(next=events){
    const epoch=profileEpoch;
    try{
      const changed=core.edit(envelope,next,isValidEvent);
      if(!await persist(cloudUser?changed:core.localOnly(changed))||epoch!==profileEpoch)return false;
      if(cloudUser)cloudMessage="Cambios guardados localmente · pendientes de confirmación";
      updateAccountUI();scheduleCloudSync();return true;
    }catch(error){showToast("No se pudo guardar el evento. "+error.message);return false;}
  }
  function downloadJSON(payload,name){
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function rescue(){
    let activeRaw=null;try{activeRaw=localStorage.getItem(activeKey());}catch{}
    downloadJSON({format:"agenda-calendar-rescue-v1",exportedAt:new Date().toISOString(),profile:profile(cloudUser?.uid),activeRaw,legacy:legacyRaw()},"agenda-rescate-"+toDateKey(new Date())+".json");
    showToast("Archivo de rescate preparado. Guardalo en un lugar privado.");
  }
  async function copyLocal(source){
    const epoch=profileEpoch,legacy=source==="legacy",prior=legacy?legacyRaw():null;
    if(!readable||cloudUser&&!serverReady)return;
    try{
      const incoming=legacy?JSON.parse(prior?.[LEGACY_EVENTS]||"[]"):guestData();
      if(!Array.isArray(incoming)||!incoming.every(isValidEvent)||new Set(incoming.map(e=>e.id)).size!==incoming.length)throw Error("Los datos anteriores no son válidos; descargá el rescate.");
      const oldDraft=legacy&&prior?.[LEGACY_DRAFT]?JSON.parse(prior[LEGACY_DRAFT]):null;
      if(!await window.PWADialogs.confirm("¿Copiar "+incoming.length+" eventos "+(legacy?"de la versión anterior":"del modo local")+" a "+(cloudUser?"esta cuenta de Google":"la agenda local")+"? No se eliminará ni reemplazará ningún evento existente. Las eliminaciones históricas sin propietario no se copian."))return;
      if(epoch!==profileEpoch||cloudUser&&!serverReady)return;
      const next=[...events],existing=new Map(next.map(e=>[e.id,e]));
      let added=0;
      for(const e of incoming){
        const match=existing.get(e.id);
        if(match&&core.equal(match,e))continue;
        // Existing server tombstones are also protected: a recovery is a fresh copy, never a resurrection.
        const k=core.key(e.id),collision=match||envelope.records[k]||envelope.pending[k];
        const copied=collision?{...e,id:makeId(),updatedAt:new Date().toISOString()}:e;
        if(next.some(x=>core.equal({...x,id:e.id,updatedAt:e.updatedAt},e)))continue;
        next.push(copied);existing.set(copied.id,copied);added++;
      }
      if(!await saveEvents(next))return;
      if(oldDraft&&!loadEventDraft()&&!localStorage.getItem(draftKey())){
        try{localStorage.setItem(draftKey(),JSON.stringify(oldDraft));}catch{}
      }
      closeMenu();showToast(added+" eventos copiados. Los originales se conservaron.");
    }catch(error){showToast(error.message);}
  }
  async function reviewConflict(){
    const epoch=profileEpoch,k=core.conflicts(envelope)[0];if(!k)return;
    const p=envelope.pending[k],r=envelope.records[k]||null;
    const describe=v=>!v?"Sin registro":v.kind==="deleted"?"Eliminado":v.event.title+" · "+v.event.startDate;
    const local=await window.PWADialogs.confirm("Versión local: "+describe(p.value)+"\nVersión del servidor: "+describe(r)+"\n¿Conservar el cambio local en la nube? Cancelar permite conservar el servidor.",{title:"Conflicto de calendario",accept:"Conservar local"});
    if(epoch!==profileEpoch||!core.equal(envelope.pending[k],p)||!core.equal(envelope.records[k]||null,r))return;
    if(!local&&!await window.PWADialogs.confirm("¿Conservar la versión del servidor? El cambio local quedará descartado. Podés cancelar y exportar una copia antes de decidir.",{accept:"Conservar servidor"}))return;
    if(epoch!==profileEpoch||!core.equal(envelope.pending[k],p)||!core.equal(envelope.records[k]||null,r))return;
    if(await persist(core.resolve(envelope,k,local?"local":"remote",isValidEvent))&&epoch===profileEpoch)scheduleCloudSync();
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
      const sent = JSON.parse(localStorage.getItem(reminderKey()) || "{}");
      for (const key of Object.keys(sent)) if (key === id || key.startsWith(id + "|")) delete sent[key];
      localStorage.setItem(reminderKey(), JSON.stringify(sent));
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
    elements.eventCount.textContent = readable?`${list.length} ${list.length === 1 ? "evento" : "eventos"}`:"Eventos no disponibles";
    elements.dayEvents.replaceChildren();
    if(!readable){const unavailable=document.createElement("p");unavailable.textContent="No se pudieron leer los eventos; no se sobrescribirán.";elements.dayEvents.append(unavailable);return;}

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
    updateAccountUI();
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

  const DRAFT_FIELDS = ["eventTitle","startDate","endDate","startTime","endTime","eventNotes","reminder","repeatKind","repeatInterval","repeatUnit","monthMode","repeatEndKind","repeatUntil"];
  let newEventDraftActive = false;
  function loadEventDraft() {
    try {
      const d=JSON.parse(localStorage.getItem(draftKey())||"null");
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
    try {localStorage.setItem(draftKey(),JSON.stringify(draft));eventDraftStatus("Borrador guardado en este dispositivo. Todavía no es un evento.",true);}
    catch (_) {eventDraftStatus("No se pudo guardar el borrador. Conservá el formulario abierto.",Boolean(loadEventDraft()));}
  }
  function clearEventDraft() {
    try {localStorage.removeItem(draftKey());return true;}catch(_){return false;}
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
    if(!readable)return;
    newEventDraftActive = !event;
    $("eventDraftPanel").hidden=!newEventDraftActive;
    elements.cancelButton.textContent=newEventDraftActive?"Cerrar":"Cancelar";
    editingOccurrence = occurrence;
    editingId = event ? event.id : null;
    editingSnapshot = event ? events.find(x=>x.id===event.id) : null;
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

  let savingForm=false;
  async function handleFormSubmit(event) {
    event.preventDefault();
    if(savingForm)return;
    if(!elements.eventDialog.open||!readable)return;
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
    if (editingId && !core.equal(existing,editingSnapshot)) return showFormError("El evento cambió en otro dispositivo. Cerrá y revisá la versión actual.");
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
    savingForm=true;const saved=await saveEvents(next);savingForm=false;
    if (saved) {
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
    const epoch=profileEpoch,event = events.find((item) => item.id === id);
    if (!event) return;
    const question = occurrence ? `¿Eliminar solo la repetición de «${event.title}» del ${dateLabel(occurrence)}?` : event.repeat ? `¿Eliminar TODA la serie de «${event.title}»? Las fechas editadas por separado se conservan.` : `¿Eliminar «${event.title}»?`;
    if (!await window.PWADialogs.confirm(question)) return;
    if(epoch!==profileEpoch||!core.equal(event,events.find(x=>x.id===id)))return showToast("La agenda cambió. Revisá el evento antes de eliminarlo.");
    if (!await saveEvents(occurrence ? events.map(item=>item.id===id ? excludeOccurrence(item,occurrence) : item) : events.filter(item => item.id !== id))) return;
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
      format: "agenda-simple-backup-v5",
      exportedAt: new Date().toISOString(),
      events,
      goals: window.AgendaTasksBackup?.exportData?.() || [],
      milestones: window.AgendaTasksBackup?.exportMilestones?.() || []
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
    showToast("Copia de seguridad preparada para descargar.");
  }

  function importBackup(file) {
    if (!file) return;
    const epoch=profileEpoch, expected=raw;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const incoming = Array.isArray(parsed) ? parsed : parsed?.events;
        const hasGoals = !Array.isArray(parsed) && Object.prototype.hasOwnProperty.call(parsed, "goals");
        const hasMilestones = !Array.isArray(parsed) && Object.prototype.hasOwnProperty.call(parsed, "milestones");
        const incomingGoals = hasGoals ? window.AgendaTasksBackup.validate(parsed.goals) : null;
        const incomingMilestones = hasMilestones ? window.AgendaTasksBackup.validateMilestones(parsed.milestones) : null;
        if (!Array.isArray(incoming) || !incoming.every(isValidEvent) || new Set(incoming.map(e=>e.id)).size !== incoming.length) throw new Error("Formato inválido");
        const counts = (hasGoals ? ", " + incomingGoals.length + " objetivos" : "") + (hasMilestones ? " y " + incomingMilestones.length + " hitos" : "");
        const question = "La copia contiene " + incoming.length + " eventos" + counts + ". Al importarla, reemplazará la agenda actual (" + events.length + " eventos). ¿Continuar?";
        if (!await window.PWADialogs.confirm(question)) return;
        if(epoch!==profileEpoch||expected!==raw)return showToast("Cambió la agenda; volvé a elegir el archivo.");
        if(events.length)downloadJSON({format:"agenda-simple-backup-v3",exportedAt:new Date().toISOString(),events},"agenda-antes-de-restaurar-"+toDateKey(new Date())+".json");
        const next = incoming.map((item) => ({
          id: item.id || makeId(), title: item.title, startDate: item.startDate, endDate: item.endDate,
          repeat: item.repeat || null, excludedDates: [...new Set(item.excludedDates || [])],
          allDay: Boolean(item.allDay), startTime: item.startTime || "", endTime: item.endTime || "",
          notes: typeof item.notes === "string" ? item.notes : "", reminder: String(item.reminder || "0"), color: COLORS.includes(item.color) ? item.color : "blue",
          createdAt: item.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString()
        }));
        if (!await saveEvents(next)) return;
        if (hasGoals || hasMilestones) window.AgendaTasksBackup.restore(hasGoals ? incomingGoals : undefined, hasMilestones ? incomingMilestones : undefined);
        try { localStorage.removeItem(reminderKey()); } catch (_) { /* Sin estado previo de avisos. */ }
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
    try { sent = JSON.parse(localStorage.getItem(reminderKey()) || "{}"); } catch (_) { sent = {}; }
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
    try { localStorage.setItem(reminderKey(), JSON.stringify(sent)); } catch (_) { /* El aviso ya fue mostrado. */ }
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
    window.addEventListener("storage", e => {
      if(e.key===activeKey()){
        readProfile();render();scheduleCloudSync();
      }else if(e.key===stateKey(null)||[LEGACY_EVENTS,LEGACY_DRAFT,LEGACY_TOMBSTONES].includes(e.key))updateAccountUI();
    });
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
      const epoch=profileEpoch;
      if(!newEventDraftActive||!await window.PWADialogs.confirm("¿Descartar el borrador de este evento nuevo?")||epoch!==profileEpoch)return;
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
    $("cloudSignOut").addEventListener("click",async()=>{try{if(cloudUser?.offline){handleCloudAuth(null);return;}await window.AgendaCloud.signOut();updateCloudStatus("Sesión cerrada. Tus eventos locales se conservaron.");}catch(error){console.error(error);updateCloudStatus("No se pudo cerrar la sesión.","error");}});
    window.addEventListener("agenda-cloud-auth",event=>handleCloudAuth(event.detail));
    window.addEventListener("agenda-calendar-transport-ready",configureCloud);
    $("cloudSyncNow").addEventListener("click",()=>window.AgendaCloud?.retry());
    $("calendarOfflineProfile").addEventListener("click",async()=>{
      const account=lastAccount(),epoch=profileEpoch;
      if(!account||navigator.onLine||cloudUser)return;
      if(!await window.PWADialogs.confirm("¿Abrir la copia local de la última cuenta usada en este dispositivo? No se enviarán cambios hasta autenticar esa misma cuenta."))return;
      if(epoch!==profileEpoch||navigator.onLine||cloudUser||!core.equal(account,lastAccount()))return;
      handleCloudAuth({...account,offline:true},true);
    });
    $("cloudConflict").addEventListener("click",reviewConflict);
    $("calendarLegacy").addEventListener("click",()=>copyLocal("legacy"));
    $("calendarGuest").addEventListener("click",()=>copyLocal("guest"));
    $("calendarRescue").addEventListener("click",rescue);
    window.addEventListener("online",()=>window.AgendaCloud?.retry());
    window.addEventListener("online",()=>{updateConnectionStatus();updateAccountUI();if(cloudUser?.offline){handleCloudAuth(null,true);showToast("Conexión recuperada. Iniciá sesión para sincronizar tu cuenta.");}});
    window.addEventListener("offline",()=>{updateConnectionStatus();updateAccountUI();});
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { render(); checkReminders(); window.AgendaCloud?.retry(); } });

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
    readProfile();
    attachEvents();
    render();
    updateConnectionStatus();
    configureCloud();
    registerServiceWorker();
    if ("Notification" in window && Notification.permission === "granted") {
      elements.notificationButton.innerHTML = "<span>✓</span> Avisos activados";
    }
    checkReminders();
    setInterval(checkReminders, 30_000);
  }

  init();
})();
