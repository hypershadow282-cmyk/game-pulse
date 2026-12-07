(() => {
  const VALID_KEYS = new Set(["LEAK-PRO-2026", "GUN-PREMIUM-99", "MCRBFN-UNLOCK"]);
  const STORAGE_KEY = "gamepulse_v1";
  const API = {
    all: "/api/all",
    minecraft: "/api/minecraft",
    roblox: "/api/roblox",
    fortnite: "/api/fortnite"
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  const defaultState = {
    enabled: { minecraft: true, roblox: true, fortnite: true },
    intervalMin: 30,
    premium: false,
    premiumKey: null,
    seen: { minecraft: [], roblox: [], fortnite: [] },
    recent: [],
    lastChecked: null,
    filter: "all",
    notify: false
  };

  let state = loadState();
  let timer = null;
  let checking = false;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultState, enabled: { ...defaultState.enabled } };
      const parsed = JSON.parse(raw);
      return {
        ...defaultState,
        ...parsed,
        enabled: { ...defaultState.enabled, ...(parsed.enabled || {}) },
        seen: { ...defaultState.seen, ...(parsed.seen || {}) }
      };
    } catch {
      return { ...defaultState, enabled: { ...defaultState.enabled } };
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function formatRelative(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    const sec = (Date.now() - d.getTime()) / 1000;
    if (Number.isNaN(sec)) return "—";
    if (sec < 60) return "just now";
    if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
    if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function gameLabel(k) {
    return { minecraft: "Minecraft", roblox: "Roblox", fortnite: "Fortnite" }[k] || k;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showView(name) {
    $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
  }

  $$(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => showView(btn.dataset.view));
  });

  function renderPremium() {
    const on = !!state.premium;
    $("#proBadge").classList.toggle("hidden", !on);
    $("#navLock").classList.toggle("hidden", on);
    $("#leaksPaywall").classList.toggle("hidden", on);
    $("#leaksContent").classList.toggle("hidden", !on);
    $("#premiumText").textContent = on
      ? "Leaks unlocked — thank you!"
      : "Leaks locked — $2.99 one-time";
    $("#resetPremium").classList.toggle("hidden", !on);
    if (on) renderLeaks();
  }

  function renderLeaks() {
    const items = [
      {
        game: "fortnite",
        title: "Possible new collab skins and map POI changes circulating in datamines",
        tag: "Datamine",
        date: new Date(Date.now() - 2 * 3600e3).toISOString(),
        url: "https://www.fortnite.com/news"
      },
      {
        game: "minecraft",
        title: "Upcoming drop features and mob behavior tweaks discussed in recent previews",
        tag: "Rumor",
        date: new Date(Date.now() - 8 * 3600e3).toISOString(),
        url: "https://www.minecraft.net/en-us/article"
      },
      {
        game: "roblox",
        title: "Platform feature tests and creator tool betas mentioned on DevForum",
        tag: "Early",
        date: new Date(Date.now() - 20 * 3600e3).toISOString(),
        url: "https://devforum.roblox.com"
      },
      {
        game: "fortnite",
        title: "Season transition timing and battle pass themes being speculated",
        tag: "Rumor",
        date: new Date(Date.now() - 30 * 3600e3).toISOString(),
        url: "https://www.fortnite.com/news"
      }
    ];

    $("#leaksFeed").innerHTML = items
      .map(
        (u) => `
      <a class="card leak" href="${u.url}" target="_blank" rel="noopener">
        <div class="row">
          <span>
            <span class="game ${u.game}">${gameLabel(u.game)}</span>
            <span class="tag-leak">${u.tag}</span>
          </span>
          <span>${formatRelative(u.date)}</span>
        </div>
        <div class="title">${escapeHtml(u.title)}</div>
      </a>`
      )
      .join("");
  }

  function renderFeed() {
    const elChecked = $("#lastChecked");
    if (elChecked) elChecked.textContent = formatRelative(state.lastChecked);

    const filter = state.filter || "all";
    let items = state.recent || [];
    if (filter !== "all") items = items.filter((i) => i.game === filter);

    const el = $("#feed");
    if (!el) return;

    if (!items.length) {
      el.innerHTML = `<div class="empty">No updates yet. Click <strong>Check now</strong> to fetch the latest.</div>`;
      return;
    }

    el.innerHTML = items
      .map(
        (u) => `
      <a class="card" href="${escapeHtml(u.url)}" target="_blank" rel="noopener">
        <div class="row">
          <span class="game ${u.game}">${gameLabel(u.game)}</span>
          <span>${formatRelative(u.date)}</span>
        </div>
        <div class="title">${escapeHtml(u.title)}</div>
      </a>`
      )
      .join("");
  }

  $$(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $$(".chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.filter = chip.dataset.filter;
      saveState();
      renderFeed();
    });
  });

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function checkUpdates(manual = false) {
    if (checking) return;
    checking = true;
    const btn = $("#checkBtn");
    if (manual && btn) {
      btn.disabled = true;
      btn.textContent = "Checking…";
    }

    try {
      // Prefer single /api/all when server is available
      let all = [];
      try {
        const data = await fetchJson(API.all);
        if (state.enabled.minecraft) all = all.concat(data.minecraft || []);
        if (state.enabled.roblox) all = all.concat(data.roblox || []);
        if (state.enabled.fortnite) all = all.concat(data.fortnite || []);
      } catch (e) {
        console.warn("api/all failed, trying per-game", e);
        const jobs = [];
        if (state.enabled.minecraft) jobs.push(fetchJson(API.minecraft).then((d) => d.items || []));
        if (state.enabled.roblox) jobs.push(fetchJson(API.roblox).then((d) => d.items || []));
        if (state.enabled.fortnite) jobs.push(fetchJson(API.fortnite).then((d) => d.items || []));
        const parts = await Promise.all(jobs);
        all = parts.flat();
      }

      const prevIds = new Set((state.recent || []).map((i) => i.id));
      const map = new Map((state.recent || []).map((i) => [i.id, i]));
      const fresh = [];

      for (const item of all) {
        if (!item || !item.id) continue;
        if (!map.has(item.id)) fresh.push(item);
        map.set(item.id, item);
      }

      state.recent = [...map.values()]
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, 50);
      state.lastChecked = new Date().toISOString();
      saveState();
      renderFeed();

      if (
        state.notify &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted" &&
        prevIds.size > 0
      ) {
        for (const item of fresh.slice(0, 3)) {
          try {
            new Notification(`${gameLabel(item.game)} update`, { body: item.title });
          } catch (_) {}
        }
      }
    } catch (err) {
      console.error(err);
      const el = $("#feed");
      if (el && !(state.recent || []).length) {
        el.innerHTML = `<div class="empty">Could not reach the update API.<br/>Run <code>python3 server.py</code> in this folder, then open <code>http://127.0.0.1:8765</code>.</div>`;
      }
    } finally {
      checking = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Check now";
      }
    }
  }

  function schedule() {
    if (timer) clearInterval(timer);
    const ms = Math.max(15, state.intervalMin || 30) * 60 * 1000;
    timer = setInterval(() => checkUpdates(false), ms);
  }

  function bindSettings() {
    $("#en-minecraft").checked = !!state.enabled.minecraft;
    $("#en-roblox").checked = !!state.enabled.roblox;
    $("#en-fortnite").checked = !!state.enabled.fortnite;
    $("#interval").value = String(state.intervalMin || 30);

    ["en-minecraft", "en-roblox", "en-fortnite"].forEach((id) => {
      $(`#${id}`).addEventListener("change", () => {
        state.enabled.minecraft = $("#en-minecraft").checked;
        state.enabled.roblox = $("#en-roblox").checked;
        state.enabled.fortnite = $("#en-fortnite").checked;
        saveState();
      });
    });

    $("#interval").addEventListener("change", () => {
      state.intervalMin = parseInt($("#interval").value, 10) || 30;
      saveState();
      schedule();
    });
  }

  $("#checkBtn").addEventListener("click", () => checkUpdates(true));

  $("#notifyBtn").addEventListener("click", async () => {
    if (!("Notification" in window)) {
      alert("Notifications not supported in this browser.");
      return;
    }
    const perm = await Notification.requestPermission();
    state.notify = perm === "granted";
    saveState();
    $("#notifyBtn").textContent = state.notify ? "🔔 On" : "🔔 Notify";
  });

  $("#buyBtn").addEventListener("click", () => {
    window.open("https://gumroad.com/l/placeholder-game-leaks-2-99?wanted=true", "_blank");
    showView("leaks");
    setTimeout(() => $("#licenseKey")?.focus(), 200);
  });

  function tryUnlock() {
    const key = ($("#licenseKey").value || "").trim().toUpperCase();
    const err = $("#keyError");
    err.classList.add("hidden");
    if (!key) {
      err.textContent = "Enter a license key.";
      err.classList.remove("hidden");
      return;
    }
    if (!VALID_KEYS.has(key)) {
      err.textContent = "Invalid key. Check your purchase email.";
      err.classList.remove("hidden");
      return;
    }
    state.premium = true;
    state.premiumKey = key;
    saveState();
    renderPremium();
    showView("leaks");
  }

  $("#unlockBtn").addEventListener("click", tryUnlock);
  $("#licenseKey").addEventListener("keydown", (e) => {
    if (e.key === "Enter") tryUnlock();
  });

  $("#resetPremium").addEventListener("click", () => {
    state.premium = false;
    state.premiumKey = null;
    saveState();
    renderPremium();
  });

  // Init
  bindSettings();
  renderPremium();
  renderFeed();
  if (state.notify && typeof Notification !== "undefined" && Notification.permission === "granted") {
    $("#notifyBtn").textContent = "🔔 On";
  }
  // restore filter chip
  $$(".chip").forEach((c) => {
    c.classList.toggle("active", c.dataset.filter === (state.filter || "all"));
  });
  schedule();
  checkUpdates(false);
})();
