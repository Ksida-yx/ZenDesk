const STORAGE_KEY = 'zendesk_mvp_settings_v1';

const els = {
  workTime: document.getElementById('workTime'),
  breakCount: document.getElementById('breakCount'),
  btnStartPause: document.getElementById('btnStartPause'),
  btnStop: document.getElementById('btnStop'),
  pillMode: document.getElementById('pillMode'),
  pillReminder: document.getElementById('pillReminder'),
  pillNext: document.getElementById('pillNext'),

  brightness: document.getElementById('brightness'),
  brightnessValue: document.getElementById('brightnessValue'),
  temp: document.getElementById('temp'),
  tempValue: document.getElementById('tempValue'),
  envTemp: document.getElementById('envTemp'),

  autoLight: document.getElementById('autoLight'),
  airPurifier: document.getElementById('airPurifier'),
  airBadge: document.getElementById('airBadge'),

  adviceList: document.getElementById('adviceList'),

  reminderEnabled: document.getElementById('reminderEnabled'),
  reminderInterval: document.getElementById('reminderInterval'),
  reminderType: document.getElementById('reminderType'),
  btnStartReminder: document.getElementById('btnStartReminder'),
  btnStopReminder: document.getElementById('btnStopReminder'),

  btnRequestNotifications: document.getElementById('btnRequestNotifications'),
  btnReset: document.getElementById('btnReset'),

  toasts: document.getElementById('toasts'),
};

const DEFAULTS = {
  brightness: 60,
  temp: 22,
  autoLight: false,
  airPurifier: false,
  breakCount: 0,

  reminderEnabled: false,
  reminderIntervalMin: 60,
  reminderType: 'stretch',

  // session timer
  sessionMode: 'stopped', // "running" | "paused" | "stopped"
  sessionElapsedMs: 0,
};

let state = loadState();

// ---- Session timer runtime vars ----
let sessionTick = null;
let sessionLastTs = null;

// ---- Reminder runtime vars ----
let reminderTick = null;
let reminderNextTs = null;

// ---- Advice data ----
const ADVICE = [
  'Ustani i protegni se na svakih 60 minuta.',
  'Pravilo 20-20-20: na svakih 20 min pogledaj 20 sekundi u daljinu.',
  'Popij čašu vode tokom svake duže pauze.',
  'Podesi osvetljenje da ne bude previše jako uveče.',
  'Proveri položaj leđa i ramena dok sediš.',
];

const REMINDER_MESSAGES = {
  stretch: {
    title: 'Vreme je za istezanje',
    body: 'Ustani, protegni vrat/ramena i napravi 30–60 sekundi pauze.',
  },
  walk: {
    title: 'Kratka šetnja',
    body: 'Prošetaj 2–3 minuta ili uradi par koraka po sobi.',
  },
  water: {
    title: 'Hidratacija',
    body: 'Popij malo vode. Telo i fokus će ti biti zahvalni.',
  },
  eyes: {
    title: 'Odmor za oči',
    body: 'Skloni pogled sa ekrana i fokusiraj daljinu 20 sekundi.',
  },
};

// -------------------- init --------------------
applyStateToUI();
renderAdvice();

wireEvents();

if (state.sessionMode === 'running') {
  startSessionTimer();
} else {
  updateSessionUI();
}

if (state.reminderEnabled) {
  startReminderTimer();
} else {
  updateReminderUI();
}

if (state.autoLight) {
  // apply immediately + refresh every minute
  applyAutoLight();
  setInterval(applyAutoLight, 60_000);
}

// -------------------- events --------------------
function wireEvents() {
  // Session controls
  els.btnStartPause.addEventListener('click', () => {
    if (state.sessionMode === 'stopped') {
      state.sessionMode = 'running';
      sessionLastTs = Date.now();
      startSessionTimer();
      toast(
        'Sesija pokrenuta',
        "ZenDesk prati vreme rada. Klikni 'Pauza' kada praviš pauzu.",
      );
    } else if (state.sessionMode === 'running') {
      state.sessionMode = 'paused';
      stopSessionTimer();
      state.breakCount += 1;
      toast('Pauza', 'Bravo! Pauze pomažu fokusu i zdravlju.');
    } else if (state.sessionMode === 'paused') {
      state.sessionMode = 'running';
      sessionLastTs = Date.now();
      startSessionTimer();
      toast('Nastavljeno', 'Sesija nastavljena.');
    }
    persist();
    updateSessionUI();
  });

  els.btnStop.addEventListener('click', () => {
    state.sessionMode = 'stopped';
    stopSessionTimer();
    state.sessionElapsedMs = 0;
    persist();
    updateSessionUI();
    toast('Sesija zaustavljena', 'Vreme je resetovano na 00:00:00.');
  });

  // Controls
  els.brightness.addEventListener('input', (e) => {
    state.brightness = Number(e.target.value);
    state.autoLight = false;
    els.autoLight.checked = false;
    applyStateToUI();
    persist();
  });

  els.temp.addEventListener('input', (e) => {
    state.temp = Number(e.target.value);
    applyStateToUI();
    persist();
  });

  els.autoLight.addEventListener('change', (e) => {
    state.autoLight = e.target.checked;
    if (state.autoLight) {
      applyAutoLight();
      toast(
        'Auto osvetljenje uključeno',
        'Osvetljenje se prilagođava dobu dana.',
      );
    } else {
      toast('Auto osvetljenje isključeno', 'Možeš ručno podesiti osvetljenje.');
    }
    applyStateToUI();
    persist();
  });

  els.airPurifier.addEventListener('change', (e) => {
    state.airPurifier = e.target.checked;
    applyStateToUI();
    persist();
    toast(
      'Prečišćivač vazduha',
      state.airPurifier ? 'Uključen (simulacija).' : 'Isključen (simulacija).',
    );
  });

  // Reminders
  els.reminderEnabled.addEventListener('change', (e) => {
    state.reminderEnabled = e.target.checked;
    persist();
    if (state.reminderEnabled) {
      startReminderTimer();
      toast('Podsetnik uključen', 'Tajmer je spreman. Pokreni ga kad želiš.');
    } else {
      stopReminderTimer();
      toast('Podsetnik isključen', 'Nećeš dobijati tajmerske notifikacije.');
    }
    updateReminderUI();
  });

  els.reminderInterval.addEventListener('change', (e) => {
    state.reminderIntervalMin = Number(e.target.value);
    persist();
    if (state.reminderEnabled) restartReminderTimer();
    updateReminderUI();
  });

  els.reminderType.addEventListener('change', (e) => {
    state.reminderType = e.target.value;
    persist();
    if (state.reminderEnabled) restartReminderTimer();
    updateReminderUI();
  });

  els.btnStartReminder.addEventListener('click', () => {
    state.reminderEnabled = true;
    els.reminderEnabled.checked = true;
    persist();
    startReminderTimer();
    updateReminderUI();
    toast('Tajmer pokrenut', 'ZenDesk će te podsetiti kada istekne interval.');
  });

  els.btnStopReminder.addEventListener('click', () => {
    stopReminderTimer();
    toast('Tajmer zaustavljen', 'Podsetnici su pauzirani.');
    updateReminderUI();
  });

  // Notifications permission
  els.btnRequestNotifications.addEventListener('click', async () => {
    if (!('Notification' in window)) {
      toast(
        'Notifikacije nisu podržane',
        'Ovaj browser ne podržava Web Notifications.',
      );
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      toast(
        'Notifikacije omogućene',
        'Sada možeš dobijati sistemske notifikacije.',
      );
      new Notification('ZenDesk', {
        body: 'Notifikacije su uspešno omogućene.',
      });
    } else {
      toast(
        'Notifikacije odbijene',
        'Toast notifikacije će i dalje raditi unutar stranice.',
      );
    }
  });

  // Reset
  els.btnReset.addEventListener('click', () => {
    state = structuredClone(DEFAULTS);
    persist(true);
    stopSessionTimer();
    stopReminderTimer();
    applyStateToUI();
    renderAdvice();
    updateSessionUI();
    updateReminderUI();
    toast('Reset', 'Podešavanja su vraćena na podrazumevana.');
  });
}

// -------------------- UI updates --------------------
function applyStateToUI() {
  // sliders
  els.brightness.value = String(state.brightness);
  els.brightnessValue.textContent = `${state.brightness}%`;

  els.temp.value = String(state.temp);
  els.tempValue.textContent = `${state.temp}°C`;
  els.envTemp.textContent = `${state.temp}°C`;

  els.autoLight.checked = !!state.autoLight;
  els.airPurifier.checked = !!state.airPurifier;
  els.airBadge.textContent = state.airPurifier ? 'ON' : 'OFF';

  // CSS vars
  document.documentElement.style.setProperty(
    '--brightness',
    String(state.brightness),
  );
  document.documentElement.style.setProperty('--temp', String(state.temp));

  // counts
  els.breakCount.textContent = String(state.breakCount);

  updateSessionUI();
  updateReminderUI();
}

function updateSessionUI() {
  els.breakCount.textContent = String(state.breakCount);

  const label =
    state.sessionMode === 'stopped'
      ? 'MODE: STOPPED'
      : state.sessionMode === 'running'
        ? 'MODE: RUNNING'
        : 'MODE: PAUSED';
  els.pillMode.textContent = label;

  if (state.sessionMode === 'stopped') els.btnStartPause.textContent = 'Start';
  if (state.sessionMode === 'running') els.btnStartPause.textContent = 'Pauza';
  if (state.sessionMode === 'paused') els.btnStartPause.textContent = 'Nastavi';

  els.workTime.textContent = formatTime(state.sessionElapsedMs);
}

function updateReminderUI() {
  els.pillReminder.textContent = state.reminderEnabled
    ? 'REMINDER: ON'
    : 'REMINDER: OFF';

  // show next time if running
  if (reminderNextTs && reminderTick) {
    els.pillNext.textContent = `NEXT: ${new Date(
      reminderNextTs,
    ).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } else {
    els.pillNext.textContent = 'NEXT: —';
  }

  els.reminderEnabled.checked = !!state.reminderEnabled;
  els.reminderInterval.value = String(state.reminderIntervalMin);
  els.reminderType.value = state.reminderType;
}

function renderAdvice() {
  els.adviceList.innerHTML = '';
  ADVICE.forEach((tip) => {
    const li = document.createElement('li');
    li.textContent = tip;
    els.adviceList.appendChild(li);
  });
}

// -------------------- session timer --------------------
function startSessionTimer() {
  stopSessionTimer(); // avoid duplicates
  sessionLastTs = Date.now();
  sessionTick = setInterval(() => {
    if (state.sessionMode !== 'running') return;

    const now = Date.now();
    const delta = now - sessionLastTs;
    sessionLastTs = now;

    state.sessionElapsedMs += delta;
    els.workTime.textContent = formatTime(state.sessionElapsedMs);

    // persist occasionally (not every tick)
    if (state.sessionElapsedMs % 5000 < 250) persist();
  }, 250);
}

function stopSessionTimer() {
  if (sessionTick) clearInterval(sessionTick);
  sessionTick = null;
  sessionLastTs = null;
}

// -------------------- reminder timer --------------------
function startReminderTimer() {
  stopReminderTimer();
  if (!state.reminderEnabled) return;

  const intervalMs = state.reminderIntervalMin * 60_000;
  reminderNextTs = Date.now() + intervalMs;
  updateReminderUI();

  reminderTick = setInterval(() => {
    if (!reminderNextTs) return;

    const now = Date.now();
    if (now >= reminderNextTs) {
      const msg =
        REMINDER_MESSAGES[state.reminderType] || REMINDER_MESSAGES.stretch;
      toast(msg.title, msg.body);
      notify(msg.title, msg.body);

      reminderNextTs = Date.now() + intervalMs;
      updateReminderUI();
    }
  }, 500);
}

function restartReminderTimer() {
  if (!state.reminderEnabled) return;
  startReminderTimer();
}

function stopReminderTimer() {
  if (reminderTick) clearInterval(reminderTick);
  reminderTick = null;
  reminderNextTs = null;
  updateReminderUI();
}

// -------------------- auto light --------------------
function applyAutoLight() {
  if (!state.autoLight) return;

  const hour = new Date().getHours(); // 0..23
  // simple mapping: night 0-6, morning 6-10, day 10-17, evening 17-22, night 22-24
  let b = 55;
  if (hour >= 0 && hour < 6) b = 25;
  else if (hour >= 6 && hour < 10) b = 55;
  else if (hour >= 10 && hour < 17) b = 75;
  else if (hour >= 17 && hour < 22) b = 50;
  else b = 30;

  state.brightness = b;
  applyStateToUI();
  persist();
}

// -------------------- toast + notifications --------------------
function toast(title, body) {
  const el = document.createElement('div');
  el.className = 'toast';

  const h = document.createElement('p');
  h.className = 'toast-title';
  h.textContent = title;

  const p = document.createElement('p');
  p.className = 'toast-body';
  p.textContent = body;

  const meta = document.createElement('div');
  meta.className = 'toast-meta';

  const time = document.createElement('small');
  time.textContent = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Zatvori';
  btn.addEventListener('click', () => el.remove());

  meta.appendChild(time);
  meta.appendChild(btn);

  el.appendChild(h);
  el.appendChild(p);
  el.appendChild(meta);

  els.toasts.appendChild(el);

  // auto-remove after 8s
  setTimeout(() => {
    if (el.isConnected) el.remove();
  }, 8000);
}

function notify(title, body) {
  try {
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    new Notification(title, { body });
  } catch {
    // ignore
  }
}

// -------------------- storage --------------------
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw);
    return { ...structuredClone(DEFAULTS), ...parsed };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

function persist(clear = false) {
  try {
    if (clear) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

// -------------------- helpers --------------------
function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}
function pad(n) {
  return String(n).padStart(2, '0');
}
