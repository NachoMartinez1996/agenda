(() => {
  "use strict";

  const STORAGE_KEY = "agenda-simple-events-v1";
  const REMINDER_KEY = "agenda-simple-reminders-v1";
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
  let events = loadEvents();
  let editingId = null;
  let selectedColor = "blue";
  let deferredInstallPrompt = null;
  let toastTimeout = null;
  let swRegistration = null;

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
    return item && typeof item.id === "string" && typeof item.title === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.startDate) && /^\d{4}-\d{2}-\d{2}$/.test(item.endDate) &&
      item.endDate >= item.startDate;
  }

  function saveEvents() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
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
    return events.filter((event) => event.startDate <= dateKey && event.endDate >= dateKey)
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
      if (key === toDateKey(today)) button.classList.add("today");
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
      delete sent[id];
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
    const list = eventsForDate(selectedDate);
    elements.eventCount.textContent = `${list.length} ${list.length === 1 ? "evento" : "eventos"}`;
    elements.dayEvents.replaceChildren();

    if (!list.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const icon = document.createElement("div");
      icon.className = "empty-icon";
      icon.textContent = "✳";
      const strong = document.createElement("strong");
      strong.textContent = "Este día está libre";
      const hint = document.createElement("span");
      hint.textContent = "Agregá un evento para organizar tu jornada.";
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
      edit.textContent = "···";
      edit.addEventListener("click", () => openEventDialog(event));
      card.append(accent, copy, edit);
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

  function openEventDialog(event = null) {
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
    setColor(event?.color || "blue");
    updateTimeFields();
    if (typeof elements.eventDialog.showModal === "function") elements.eventDialog.showModal();
    else elements.eventDialog.setAttribute("open", "");
    setTimeout(() => elements.eventTitle.focus(), 60);
  }

  function closeEventDialog() {
    if (typeof elements.eventDialog.close === "function") elements.eventDialog.close();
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
    if (!startDate || !endDate) return showFormError("Elegí la fecha de inicio y de finalización.");
    if (endDate < startDate) return showFormError("La fecha de finalización no puede ser anterior a la de inicio.");
    if (!allDay && (!startTime || !endTime)) return showFormError("Completá el horario de inicio y de finalización.");
    if (!allDay && startDate === endDate && endTime <= startTime) return showFormError("La hora de finalización debe ser posterior a la de inicio.");

    const existing = events.find((item) => item.id === editingId);
    const newEvent = {
      id: editingId || makeId(), title, startDate, endDate, allDay,
      startTime: allDay ? "" : startTime,
      endTime: allDay ? "" : endTime,
      notes: elements.eventNotes.value.trim(),
      reminder: elements.reminder.value,
      color: selectedColor,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (editingId) events = events.map((item) => item.id === editingId ? newEvent : item);
    else events.push(newEvent);
    if (!existing || reminderSignature(existing) !== reminderSignature(newEvent)) clearSentReminder(newEvent.id);

    if (saveEvents()) {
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

  function deleteCurrentEvent() {
    const event = events.find((item) => item.id === editingId);
    if (!event) return;
    if (!window.confirm(`¿Eliminar «${event.title}»?`)) return;
    events = events.filter((item) => item.id !== editingId);
    clearSentReminder(editingId);
    saveEvents();
    closeEventDialog();
    render();
    showToast("Evento eliminado.");
  }

  function moveMonth(amount) {
    currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + amount, 1);
    selectedDate = toDateKey(currentMonth);
    render();
  }

  function exportBackup() {
    const payload = {
      format: "agenda-simple-backup-v1",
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
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const incoming = Array.isArray(parsed) ? parsed : parsed?.events;
        if (!Array.isArray(incoming) || !incoming.every(isValidEvent)) throw new Error("Formato inválido");
        if (!window.confirm(`La copia contiene ${incoming.length} eventos. Al importarla, reemplazará la agenda actual (${events.length} eventos). ¿Continuar?`)) return;
        events = incoming.map((item) => ({
          id: item.id || makeId(), title: item.title, startDate: item.startDate, endDate: item.endDate,
          allDay: Boolean(item.allDay), startTime: item.startTime || "", endTime: item.endTime || "",
          notes: item.notes || "", reminder: item.reminder || "0", color: COLORS.includes(item.color) ? item.color : "blue",
          createdAt: item.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString()
        }));
        try { localStorage.removeItem(REMINDER_KEY); } catch (_) { /* Sin estado previo de avisos. */ }
        saveEvents();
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
    events.forEach((event) => {
      const due = reminderTimestamp(event);
      if (due === null || sent[event.id]) return;
      const difference = now - due;
      if (difference >= 0 && difference <= 90_000) {
        const title = event.title;
        const options = { body: event.allDay ? "Tu compromiso de hoy comienza." : `Comienza a las ${event.startTime}.`, icon: "./icons/icon-192.png", tag: `agenda-${event.id}` };
        if (swRegistration?.showNotification) swRegistration.showNotification(title, options).catch(() => new Notification(title, options));
        else new Notification(title, options);
        sent[event.id] = true;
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
    elements.prevMonth.addEventListener("click", () => moveMonth(-1));
    elements.nextMonth.addEventListener("click", () => moveMonth(1));
    elements.todayButton.addEventListener("click", () => {
      const now = new Date();
      selectedDate = toDateKey(now);
      currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      render();
    });
    elements.monthPicker.addEventListener("change", () => {
      if (!elements.monthPicker.value) return;
      const [year, month] = elements.monthPicker.value.split("-").map(Number);
      currentMonth = new Date(year, month - 1, 1);
      selectedDate = toDateKey(currentMonth);
      render();
    });
    elements.addEventButton.addEventListener("click", () => openEventDialog());
    elements.closeDialogButton.addEventListener("click", closeEventDialog);
    elements.cancelButton.addEventListener("click", closeEventDialog);
    elements.eventForm.addEventListener("submit", handleFormSubmit);
    elements.deleteEventButton.addEventListener("click", deleteCurrentEvent);
    elements.allDay.addEventListener("change", updateTimeFields);
    elements.startDate.addEventListener("change", () => {
      if (elements.endDate.value < elements.startDate.value) elements.endDate.value = elements.startDate.value;
      elements.endDate.min = elements.startDate.value;
    });
    elements.endDate.addEventListener("change", () => { elements.endDate.min = elements.startDate.value; });
    document.querySelectorAll(".color-choice").forEach((button) => button.addEventListener("click", () => setColor(button.dataset.color)));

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
    window.addEventListener("online", updateConnectionStatus);
    window.addEventListener("offline", updateConnectionStatus);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) checkReminders(); });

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
    attachEvents();
    render();
    updateConnectionStatus();
    registerServiceWorker();
    if ("Notification" in window && Notification.permission === "granted") {
      elements.notificationButton.innerHTML = "<span>✓</span> Avisos activados";
    }
    checkReminders();
    setInterval(checkReminders, 30_000);
  }

  init();
})();
