// Helpers
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
const pad = (n) => String(n).padStart(2, "0");
const today = new Date();
const fmtDate = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Default data seeded for first load
const defaultState = {
  tasks: [
    {
      id: crypto.randomUUID(),
      title: "Design dashboard layout",
      description: "Create a minimal SaaS-style TaskFlow dashboard",
      status: "inProgress",
      priority: "high",
      dueDate: fmtDate(new Date(Date.now() + 2 * 86400000)),
      createdAt: new Date().toISOString(),
      completedAt: null,
    },
    {
      id: crypto.randomUUID(),
      title: "Revise course notes",
      description: "Review chapters 1–3 for tomorrow's quiz",
      status: "todo",
      priority: "medium",
      dueDate: fmtDate(new Date(Date.now() + 1 * 86400000)),
      createdAt: new Date().toISOString(),
      completedAt: null,
    },
    {
      id: crypto.randomUUID(),
      title: "Send client proposal",
      description: "Finalize scope document and send email",
      status: "completed",
      priority: "low",
      dueDate: fmtDate(new Date(Date.now() - 1 * 86400000)),
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    },
  ],
  pomodoro: {
    work: 25,
    break: 5,
    completed: 3,
    streak: 2,
    sound: true,
  },
  preferences: {
    theme: "dark",
    filter: "all",
    sort: "deadline",
    search: "",
  },
  month: new Date().toISOString().slice(0, 7),
  notifications: [],
};

function loadState() {
  try {
    const raw = localStorage.getItem("taskflow-state");
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw);
    return {
      ...defaultState,
      ...parsed,
      tasks: parsed.tasks || defaultState.tasks,
      pomodoro: { ...defaultState.pomodoro, ...(parsed.pomodoro || {}) },
      preferences: {
        ...defaultState.preferences,
        ...(parsed.preferences || {}),
      },
      notifications: parsed.notifications || [],
    };
  } catch {
    return defaultState;
  }
}

let state = loadState();

function saveState() {
  localStorage.setItem("taskflow-state", JSON.stringify(state));
}

// Toast
function showToast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2200);
}

// Simple beep using Web Audio if allowed
function beep() {
  if (!state.pomodoro.sound) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    osc.type = "sine";
    gain.gain.setValueAtTime(0.09, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
  } catch (e) {
    // ignore audio errors
  }
}

// Notifications
function pushNotification(text, urgent = false) {
  state.notifications.unshift({
    id: crypto.randomUUID(),
    text,
    time: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    urgent,
  });
  state.notifications = state.notifications.slice(0, 12);
  saveState();
  renderNotifications();
}

function checkDeadlines() {
  const now = Date.now();
  for (const task of state.tasks) {
    const due = new Date(task.dueDate + "T23:59:59").getTime();
    const diffDays = (due - now) / 86400000;
    const isOverdue = diffDays < 0 && task.status !== "completed";
    const near =
      diffDays <= 1 && diffDays >= 0 && task.status !== "completed";
    if (isOverdue) {
      const text = `Task overdue: ${task.title}`;
      if (!state.notifications.some((n) => n.text === text)) {
        pushNotification(text, true);
      }
    } else if (near) {
      const text = `Deadline near: ${task.title}`;
      if (!state.notifications.some((n) => n.text === text)) {
        pushNotification(text, true);
      }
    }
  }
}

// Timer state
const timerState = {
  running: false,
  mode: "work", // "work" or "break"
  remain: state.pomodoro.work * 60,
  endTime: null,
  intervalId: null,
};

// Rendering functions
function renderOverview() {
  const total = state.tasks.length;
  const completed = state.tasks.filter((t) => t.status === "completed")
    .length;
  const pending = total - completed;
  const completionRate = total
    ? Math.round((completed / total) * 100)
    : 0;
  const overdueCount = state.tasks.filter(
    (t) =>
      t.status !== "completed" &&
      new Date(t.dueDate) < new Date(fmtDate(today))
  ).length;

  const metrics = [
    ["Total Tasks", total],
    ["Completed", completed],
    ["Pending", pending],
    ["Completion %", completionRate + "%"],
    ["Pomodoros", state.pomodoro.completed],
    ["Overdue", overdueCount],
  ];

  $("#overviewCards").innerHTML = metrics
    .map(
      ([label, value]) => `
      <div class="card metric-card">
        <h3>${label}</h3>
        <p>${value}</p>
      </div>
    `
    )
    .join("");

  $("#streakLabel").textContent = `${state.pomodoro.streak} days`;
  $("#pomodoroCountLabel").textContent = state.pomodoro.completed;
  $("#themeLabel").textContent =
    state.preferences.theme === "dark" ? "Dark" : "Light";
}

function filterAndSortTasks() {
  const q = (state.preferences.search || "").toLowerCase();
  let tasks = state.tasks.filter((t) => {
    const matchesQuery =
      !q ||
      [t.title, t.description, t.priority, t.status, t.dueDate]
        .join(" ")
        .toLowerCase()
        .includes(q);
    const matchesStatus =
      state.preferences.filter === "all" ||
      t.status === state.preferences.filter;
    return matchesQuery && matchesStatus;
  });

  if (state.preferences.sort === "priority") {
    const order = { high: 0, medium: 1, low: 2 };
    tasks.sort((a, b) => order[a.priority] - order[b.priority]);
  } else {
    tasks.sort(
      (a, b) =>
        new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
    );
  }

  return tasks;
}

function renderTasks() {
  const list = $("#taskList");
  const tasks = filterAndSortTasks();
  if (!tasks.length) {
    list.innerHTML =
      '<div class="notice">No matching tasks. Add a new task to get started.</div>';
    return;
  }

  list.innerHTML = tasks
    .map((t) => {
      const isOverdue =
        t.status !== "completed" &&
        new Date(t.dueDate) < new Date(fmtDate(today));
      const statusLabel =
        t.status === "todo"
          ? "To Do"
          : t.status === "inProgress"
          ? "In Progress"
          : "Completed";
      const statusInfo =
        isOverdue && t.status !== "completed"
          ? "Overdue"
          : t.status === "completed"
          ? "Done"
          : "On track";
      return `
        <article class="task ${
          isOverdue ? "overdue" : ""
        }" data-id="${t.id}">
          <div class="task-header">
            <div>
              <div class="task-title">${t.title}</div>
              <div class="task-desc">${t.description || ""}</div>
            </div>
            <span class="badge ${t.priority}">
              ${t.priority}
            </span>
          </div>
          <div class="task-meta">
            <span>${statusLabel}</span>
            <span>Due ${t.dueDate}</span>
            <span>${statusInfo}</span>
          </div>
          <div class="task-actions">
            <button class="small-btn" data-action="advance" data-id="${
              t.id
            }">Advance</button>
            <button class="small-btn" data-action="complete" data-id="${
              t.id
            }">Complete</button>
            <button class="small-btn" data-action="delete" data-id="${
              t.id
            }">Delete</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderCalendar() {
  const currentMonth = new Date(state.month + "-01");
  const y = currentMonth.getFullYear();
  const m = currentMonth.getMonth();
  const firstDay = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();

  $("#monthLabel").textContent = currentMonth.toLocaleString(undefined, {
    month: "long",
    year: "numeric",
  });
  $("#todayLabel").textContent = `Today · ${fmtDate(today)}`;

  const cells = [];
  for (let i = 0; i < firstDay; i++) {
    cells.push('<div class="calendar-day"></div>');
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${y}-${pad(m + 1)}-${pad(day)}`;
    const tasks = state.tasks.filter((t) => t.dueDate === dateStr);
    const isToday = dateStr === fmtDate(today);
    const hasOverdue = tasks.some(
      (t) =>
        t.status !== "completed" &&
        new Date(dateStr) < new Date(fmtDate(today))
    );

    const classes = [
      "calendar-day",
      isToday ? "today" : "",
      hasOverdue ? "overdue" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const content =
      tasks
        .slice(0, 2)
        .map(
          (t) =>
            `<div class="calendar-task">${t.title}</div>`
        )
        .join("") +
      (tasks.length > 2
        ? `<div class="calendar-task">+${tasks.length - 2} more</div>`
        : "");

    cells.push(`
      <div class="${classes}">
        <strong>${day}</strong>
        ${content}
      </div>
    `);
  }

  $("#calendarGrid").innerHTML = cells.join("");
}

function renderNotifications() {
  const list = $("#notificationsList");
  const items =
    state.notifications.length
      ? state.notifications
      : [
          {
            id: "placeholder",
            text: "No notifications yet.",
            time: "Now",
            urgent: false,
          },
        ];

  list.innerHTML = items
    .map(
      (n) => `
    <div class="notice ${n.urgent ? "urgent" : ""}">
      <div>${n.text}</div>
      <div class="notice-footer">${n.time}</div>
    </div>
  `
    )
    .join("");
}

function renderAnalytics() {
  const total = state.tasks.length;
  const completed = state.tasks.filter((t) => t.status === "completed")
    .length;
  const pending = total - completed;
  const completionRate = total
    ? Math.round((completed / total) * 100)
    : 0;
  const overdueCount = state.tasks.filter(
    (t) =>
      t.status !== "completed" &&
      new Date(t.dueDate) < new Date(fmtDate(today))
  ).length;

  const metrics = [
    ["Tasks", total],
    ["Completed", completed],
    ["Pending", pending],
    ["Rate", completionRate + "%"],
    ["Overdue", overdueCount],
    ["Sessions", state.pomodoro.completed],
  ];

  $("#analyticsCards").innerHTML = metrics
    .map(
      ([label, value]) => `
      <div class="card metric-card">
        <h3>${label}</h3>
        <p>${value}</p>
      </div>
    `
    )
    .join("");

  // Simple weekly distribution for visualization
  const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const base = Math.max(1, completed || 1);
  const bars = labels.map((d, idx) => ({
    label: d,
    value: (base + idx * 2 + state.pomodoro.completed) % 10 + 1,
  }));

  $("#weeklyBars").innerHTML = bars
    .map(
      (b) => `
    <div class="bar" style="height:${b.value * 12}px">
      <span>${b.label}</span>
    </div>
  `
    )
    .join("");
}

function renderTimer() {
  const totalSeconds =
    (timerState.mode === "work"
      ? state.pomodoro.work
      : state.pomodoro.break) * 60;
  const remain = timerState.remain;
  const ratio = totalSeconds ? 1 - remain / totalSeconds : 0;
  const minutes = String(Math.floor(remain / 60)).padStart(2, "0");
  const seconds = String(remain % 60).padStart(2, "0");

  $("#timerDisplay").textContent = `${minutes}:${seconds}`;
  $("#timerRing").style.setProperty("--progress", `${ratio * 100}%`);
  $("#sessionLabel").textContent = `Session ${
    state.pomodoro.completed
  } · ${timerState.mode}`;
  $("#startPauseButton").textContent = timerState.running
    ? "Pause"
    : "Start";
}

function renderTheme() {
  document.documentElement.setAttribute("data-theme", state.preferences.theme);
}

function renderFilters() {
  const statusOptions = ["all", "todo", "inProgress", "completed"];
  $("#statusFilters").innerHTML = statusOptions
    .map(
      (v) => `
    <button class="chip ${
      state.preferences.filter === v ? "active" : ""
    }" data-filter="${v}">
      ${v}
    </button>
  `
    )
    .join("");

  const sortOpts = ["deadline", "priority"];
  $("#sortFilters").innerHTML = sortOpts
    .map(
      (v) => `
    <button class="chip ${
      state.preferences.sort === v ? "active" : ""
    }" data-sort="${v}">
      Sort ${v}
    </button>
  `
    )
    .join("");
}

function renderAll() {
  renderTheme();
  renderOverview();
  renderFilters();
  renderTasks();
  renderCalendar();
  renderNotifications();
  renderAnalytics();
  renderTimer();
  saveState();
}

// Task events
$("#taskList").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const { action, id } = btn.dataset;
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return;

  if (action === "delete") {
    state.tasks = state.tasks.filter((t) => t.id !== id);
    showToast("Task deleted");
  } else if (action === "complete") {
    task.status = "completed";
    task.completedAt = new Date().toISOString();
    state.pomodoro.streak = (state.pomodoro.streak || 0) + 1;
    showToast("Task completed");
  } else if (action === "advance") {
    task.status =
      task.status === "todo"
        ? "inProgress"
        : task.status === "inProgress"
        ? "completed"
        : "todo";
    if (task.status === "completed" && !task.completedAt) {
      task.completedAt = new Date().toISOString();
    }
    showToast("Task updated");
  }

  renderAll();
});

// New task
$("#newTaskButton").addEventListener("click", () => {
  const title = prompt("Task title?");
  if (!title) return;
  const due = prompt("Due date (YYYY-MM-DD)?", fmtDate(today));
  const description = prompt("Description?") || "";
  const priority =
    prompt("Priority (low/medium/high)?", "medium") || "medium";

  state.tasks.unshift({
    id: crypto.randomUUID(),
    title,
    description,
    status: "todo",
    priority,
    dueDate: due || fmtDate(today),
    createdAt: new Date().toISOString(),
    completedAt: null,
  });

  showToast("Task added");
  renderAll();
});

// Search
$("#searchInput").addEventListener("input", (e) => {
  state.preferences.search = e.target.value;
  renderAll();
});

// Filters
$("#statusFilters").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-filter]");
  if (!chip) return;
  state.preferences.filter = chip.dataset.filter;
  renderFilters();
  renderAll();
});

// Sort Filters
$("#sortFilters").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-sort]");
  if (!chip) return;
  state.preferences.sort = chip.dataset.sort;
  renderFilters();
  renderAll();
});

// Export CSV
$("#exportButton").addEventListener("click", () => {
  const rows = [
    "title,status,priority,dueDate,description",
    ...state.tasks.map((t) =>
      [
        t.title,
        t.status,
        t.priority,
        t.dueDate,
        (t.description || "").replace(/,/g, ";"),
      ].join(",")
    ),
  ];
  const blob = new Blob([rows.join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "taskflow-tasks.csv";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Tasks exported as CSV");
});

// Calendar controls
$("#prevMonthButton").addEventListener("click", () => {
  const d = new Date(state.month + "-01");
  d.setMonth(d.getMonth() - 1);
  state.month = d.toISOString().slice(0, 7);
  renderCalendar();
});

// Next Month
$("#nextMonthButton").addEventListener("click", () => {
  const d = new Date(state.month + "-01");
  d.setMonth(d.getMonth() + 1);
  state.month = d.toISOString().slice(0, 7);
  renderCalendar();
});

// Theme toggle
$("#themeToggle").addEventListener("click", () => {
  state.preferences.theme =
    state.preferences.theme === "dark" ? "light" : "dark";
  renderTheme();
  saveState();
  showToast("Theme updated");
});

// Pomodoro controls
$("#workInput").addEventListener("change", (e) => {
  const value = Math.max(1, Number(e.target.value) || 25);
  state.pomodoro.work = value;
  if (timerState.mode === "work" && !timerState.running) {
    timerState.remain = value * 60;
  }
  saveState();
  renderTimer();
});

// Break Input
$("#breakInput").addEventListener("change", (e) => {
  const value = Math.max(1, Number(e.target.value) || 5);
  state.pomodoro.break = value;
  saveState();
  renderTimer();
});

// Sound Toggle
$("#soundToggleButton").addEventListener("click", () => {
  state.pomodoro.sound = !state.pomodoro.sound;
  saveState();
  showToast(`Sound ${state.pomodoro.sound ? "enabled" : "muted"}`);
});

// Start/Pause Button
$("#startPauseButton").addEventListener("click", () => {
  if (timerState.running) {
    clearInterval(timerState.intervalId);
    timerState.running = false;
    renderTimer();
    return;
  }
  timerState.running = true;
  timerState.endTime = Date.now() + timerState.remain * 1000;

  timerState.intervalId = setInterval(() => {
    const now = Date.now();
    timerState.remain = Math.max(
      0,
      Math.ceil((timerState.endTime - now) / 1000)
    );
    if (timerState.remain <= 0) {
      beep();
      state.pomodoro.completed++;
      pushNotification("Pomodoro session ended", false);
      if (timerState.mode === "work") {
        timerState.mode = "break";
        timerState.remain = state.pomodoro.break * 60;
        state.pomodoro.streak = Math.max(
          state.pomodoro.streak,
          (state.pomodoro.streak || 0) + 1
        );
      } else {
        timerState.mode = "work";
        timerState.remain = state.pomodoro.work * 60;
      }
      timerState.endTime = Date.now() + timerState.remain * 1000;
      saveState();
    }
    renderTimer();
  }, 1000);

  renderTimer();
});

// Reset Timer
$("#resetTimerButton").addEventListener("click", () => {
  clearInterval(timerState.intervalId);
  timerState.running = false;
  timerState.mode = "work";
  timerState.remain = state.pomodoro.work * 60;
  renderTimer();
  showToast("Timer reset");
});

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  if (e.key === "n" || e.key === "N") {
    navigateToView("tasks");
    $("#newTaskButton").click();
  } else if (e.key === "t" || e.key === "T") {
    if (!["tasks", "pomodoro"].includes(document.body.dataset.activeView)) {
      navigateToView("pomodoro");
    }
    $("#startPauseButton").click();
  } else if (e.key === "/") {
    e.preventDefault();
    navigateToView("tasks");
    $("#searchInput").focus();
  } else if (e.key === "Escape") {
    document.activeElement.blur();
  }
});

// Sidebar routing
const validViews = new Set(["tasks", "calendar", "analytics", "pomodoro"]);

function getRouteView() {
  const route = window.location.hash.replace("#", "").trim().toLowerCase();
  return validViews.has(route) ? route : "tasks";
}

function elementSupportsView(el, view) {
  return (el.dataset.views || "").split(/\s+/).includes(view);
}

function applyActiveView(view) {
  document.body.dataset.activeView = view;

  $$("[data-views]").forEach((el) => {
    el.hidden = !elementSupportsView(el, view);
  });

  $$("main.main > section.grid").forEach((section) => {
    if (section.dataset.views) return;
    const blocks = Array.from(section.querySelectorAll(":scope > [data-views]"));
    section.hidden = blocks.length > 0 && blocks.every((block) => block.hidden);
  });

  $$("#nav button[data-view]").forEach((btn) => {
    const isActive = btn.dataset.view === view;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-current", isActive ? "page" : "false");
  });
}

function navigateToView(view) {
  if (!validViews.has(view)) return;
  if (window.location.hash.slice(1) !== view) {
    window.location.hash = view;
  }
  applyActiveView(view);
}

$("#nav").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-view]");
  if (!btn) return;
  navigateToView(btn.dataset.view);
  showToast(btn.querySelector("span")?.textContent || btn.dataset.view);
});

window.addEventListener("hashchange", () => {
  applyActiveView(getRouteView());
});

// Deadline checks
setInterval(() => {
  checkDeadlines();
  renderNotifications();
}, 60000);

// Initial render
(function init() {
  // Apply persisted theme
  document.documentElement.setAttribute("data-theme", state.preferences.theme);
  $("#workInput").value = state.pomodoro.work;
  $("#breakInput").value = state.pomodoro.break;
  timerState.remain = state.pomodoro.work * 60;
  renderAll();
  checkDeadlines();
  applyActiveView(getRouteView());
})();