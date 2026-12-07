(() => {
  const VALID_KEYS = new Set([]);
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

  const APP_BUILD = "2026-12-07-6";
  let updateAlertShown = false;
  async function watchForSiteUpdates() {
    try {
      const response = await fetch("/api/version", { cache: "no-store" });
      if (!response.ok) return;
      const info = await response.json();
      if (info.build && info.build !== APP_BUILD && !updateAlertShown) {
        updateAlertShown = true;
        showForcedUpdateAlert();
      }
    } catch (error) {
      console.debug("Update check unavailable", error);
    }
  }
  function showForcedUpdateAlert() {
    const overlay = document.createElement("div");
    overlay.id = "forcedUpdateAlert";
    overlay.innerHTML = '<div class="forced-update-card" role="alertdialog" aria-modal="true" aria-labelledby="forcedUpdateTitle"><div class="forced-update-pulse">⚡ IMPORTANT GAME PULSE UPDATE</div><h2 id="forcedUpdateTitle">A new version is ready!</h2><p>Game Pulse will refresh automatically in a few seconds. Save anything you are doing.</p><button id="forcedUpdateNow" type="button">Refresh Game Pulse now</button><small>Automatic refresh in 10 seconds</small></div>';
    document.body.appendChild(overlay);
    let audio;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audio = new AudioContextClass();
        if (audio.state === "running") {
          let count = 0;
          const beep = () => {
            if (count++ >= 5 || !document.getElementById("forcedUpdateAlert")) return;
            const oscillator = audio.createOscillator();
            const gain = audio.createGain();
            oscillator.frequency.value = 880;
            gain.gain.value = 0.12;
            oscillator.connect(gain); gain.connect(audio.destination);
            oscillator.start(); oscillator.stop(audio.currentTime + 0.18);
            setTimeout(beep, 450);
          };
          beep();
        }
      }
    } catch (_) {}
    document.getElementById("forcedUpdateNow").addEventListener("click", () => location.reload());
    setTimeout(() => location.reload(), 10000);
  }
  setInterval(watchForSiteUpdates, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) watchForSiteUpdates(); });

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
      : "Leaks access is not available yet — see Pricing";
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

  let updateSearchTerm = "";
  function renderFeed() {
    const elChecked = $("#lastChecked");
    if (elChecked) elChecked.textContent = formatRelative(state.lastChecked);

    const filter = state.filter || "all";
    let items = state.recent || [];
    if (filter !== "all") items = items.filter((i) => i.game === filter);
    if (updateSearchTerm) items = items.filter((i) => (i.title + " " + gameLabel(i.game)).toLowerCase().includes(updateSearchTerm));

    const el = $("#feed");
    if (!el) return;

    if (!items.length) {
      el.innerHTML = updateSearchTerm
        ? '<div class="empty">No game updates matched your search.</div>'
        : `<div class="empty">No updates yet. Click <strong>Check now</strong> to fetch the latest.</div>`;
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

  const globalSearch = $("#globalSearch");
  if (globalSearch) globalSearch.addEventListener("input", () => {
    updateSearchTerm = globalSearch.value.trim().toLowerCase();
    renderFeed();
    if (updateSearchTerm) showView("home");
  });

  const sidebar = $("#rightSidebar");
  const sidebarToggle = $("#sidebarToggle");
  if (sidebar && sidebarToggle) {
    const savedCollapsed = localStorage.getItem("gamepulse_sidebar_collapsed") === "true";
    sidebar.classList.toggle("is-collapsed", savedCollapsed);
    document.body.classList.toggle("sidebar-is-collapsed", savedCollapsed);
    sidebarToggle.setAttribute("aria-expanded", String(!savedCollapsed));
    sidebarToggle.title = savedCollapsed ? "Expand sidebar" : "Collapse sidebar";
    sidebarToggle.addEventListener("click", () => {
      const collapsed = sidebar.classList.toggle("is-collapsed");
      document.body.classList.toggle("sidebar-is-collapsed", collapsed);
      localStorage.setItem("gamepulse_sidebar_collapsed", String(collapsed));
      sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
      sidebarToggle.title = collapsed ? "Expand sidebar" : "Collapse sidebar";
    });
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
    alert("Online checkout is not connected yet. No payment has been taken.");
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
      err.textContent = "License activation is not available yet. Check back soon.";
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


  // Friends: browser-local demo until accounts and a realtime backend are connected.
  const FRIENDS_KEY = "gamepulse_friends_v1";
  let friends = [];
  let friendFilter = "all";
  let activeFriendId = null;
  try {
    friends = JSON.parse(localStorage.getItem(FRIENDS_KEY) || "null") || [
      {id:"demo-alex",name:"AlexPlays",online:true,activity:"Playing Minecraft",messages:[]},
      {id:"demo-sam",name:"SamBuilds",online:true,activity:"Playing Roblox",messages:[]},
      {id:"demo-jordan",name:"JordanGG",online:false,activity:"Last seen recently",messages:[]}
    ];
  } catch (_) { friends = []; }
  const saveFriends = () => localStorage.setItem(FRIENDS_KEY, JSON.stringify(friends));
  const friendEscape = (s) => escapeHtml(String(s));
  function renderSidebarFriends() {
    const box = $("#sidebarFriendList");
    if (!box) return;
    const onlineFriends = friends.filter(f => f.online);
    const shown = (onlineFriends.length ? onlineFriends : friends).slice(0, 5);
    box.innerHTML = shown.length ? shown.map(f =>
      '<button type="button" class="sidebar-friend '+(f.online?'online':'')+'" data-sidebar-friend="'+friendEscape(f.id)+'"><span class="sidebar-friend-avatar">'+friendEscape(f.name.slice(0,1).toUpperCase())+'</span><span class="sidebar-friend-meta"><strong>'+friendEscape(f.name)+'</strong><small>'+(f.online?'Online':'Offline')+'</small></span></button>'
    ).join("") : '<div class="sidebar-empty">No friends yet. Add some in Friends!</div>';
  }
  function renderFriends() {
    const list = $("#friendList");
    if (!list) return;
    const q = ($("#friendSearch").value || "").trim().toLowerCase();
    const online = friends.filter(f => f.online).length;
    $("#onlineCount").textContent = online;
    $("#friendNavCount").textContent = friends.length;
    $("#requestCount").textContent = "0";
    renderSidebarFriends();
    let shown = friends.filter(f => f.name.toLowerCase().includes(q));
    if (friendFilter === "online") shown = shown.filter(f => f.online);
    if (friendFilter === "requests") shown = [];
    if (!shown.length) {
      list.innerHTML = '<div class="friend-empty">' + (friendFilter === "requests" ? "No friend requests right now." : "No friends found. Add someone by username!") + '</div>';
      return;
    }
    list.innerHTML = shown.map(f => '<article class="friend-card '+(f.online?'online':'')+'"><div class="friend-avatar">'+friendEscape(f.name.slice(0,1).toUpperCase())+'</div><div class="friend-info"><strong>'+friendEscape(f.name)+'</strong><small>'+(f.online?'● Online · ':'○ Offline · ')+friendEscape(f.activity)+'</small></div><div class="friend-actions"><button data-chat-friend="'+friendEscape(f.id)+'">Message</button><button data-remove-friend="'+friendEscape(f.id)+'" title="Remove friend">Remove</button></div></article>').join("");
  }
  $("#friendSearch").addEventListener("input", renderFriends);
  $("#sidebarSeeAll").addEventListener("click", () => showView("friends"));
  const sidebarJoinVoice = $("#sidebarJoinVoice");
  if (sidebarJoinVoice) sidebarJoinVoice.addEventListener("click", () => showView("voice"));
  $("#sidebarFriendList").addEventListener("click", e => {
    const button = e.target.closest("[data-sidebar-friend]");
    if (!button) return;
    activeFriendId = button.dataset.sidebarFriend;
    const friend = friends.find(f => f.id === activeFriendId);
    if (!friend) return;
    $("#chatFriendName").textContent = friend.name;
    $("#friendChatPanel").classList.remove("hidden");
    showView("friends");
    renderFriendMessages();
    $("#friendChatPanel").scrollIntoView({behavior:"smooth",block:"nearest"});
  });

  $$(".friend-filter").forEach(b => b.addEventListener("click", () => {
    $$(".friend-filter").forEach(x => x.classList.toggle("active", x === b));
    friendFilter = b.dataset.friendFilter; renderFriends();
  }));
  $("#addFriendForm").addEventListener("submit", e => {
    e.preventDefault();
    const input = $("#newFriendName");
    const name = input.value.trim().replace(/^@/,"");
    if (!name) return;
    if (friends.some(f => f.name.toLowerCase() === name.toLowerCase())) { alert("That friend is already on your list."); return; }
    friends.unshift({id:"local-"+Date.now(),name,online:false,activity:"Added locally",messages:[]});
    saveFriends(); input.value = ""; friendFilter = "all";
    $$(".friend-filter").forEach(x => x.classList.toggle("active", x.dataset.friendFilter === "all"));
    renderFriends();
  });
  $("#friendList").addEventListener("click", e => {
    const chat = e.target.closest("[data-chat-friend]");
    const remove = e.target.closest("[data-remove-friend]");
    if (remove) {
      friends = friends.filter(f => f.id !== remove.dataset.removeFriend);
      if (activeFriendId === remove.dataset.removeFriend) { activeFriendId = null; $("#friendChatPanel").classList.add("hidden"); }
      saveFriends(); renderFriends(); return;
    }
    if (chat) {
      activeFriendId = chat.dataset.chatFriend;
      const friend = friends.find(f => f.id === activeFriendId);
      if (!friend) return;
      $("#chatFriendName").textContent = friend.name;
      $("#friendChatPanel").classList.remove("hidden");
      renderFriendMessages();
      $("#friendChatPanel").scrollIntoView({behavior:"smooth",block:"nearest"});
    }
  });
  function renderFriendMessages() {
    const friend = friends.find(f => f.id === activeFriendId);
    if (!friend) return;
    const box = $("#friendMessages");
    box.innerHTML = (friend.messages || []).length ? friend.messages.map(m => '<div class="friend-message">'+friendEscape(m)+'</div>').join("") : '<p class="friend-chat-empty">Your private conversation starts here. Messages in this preview stay in this browser.</p>';
    box.scrollTop = box.scrollHeight;
  }
  $("#closeFriendChat").addEventListener("click", () => $("#friendChatPanel").classList.add("hidden"));
  $("#friendMessageForm").addEventListener("submit", e => {
    e.preventDefault();
    const input = $("#friendMessageInput"), message = input.value.trim();
    const friend = friends.find(f => f.id === activeFriendId);
    if (!friend || !message) return;
    friend.messages = friend.messages || [];
    friend.messages.push(message); saveFriends(); input.value = ""; renderFriendMessages();
  });
  saveFriends();
  renderFriends();


  // Gaming profile: editable local preview until secure accounts are connected.
  const PROFILE_KEY = "gamepulse_profile_v1";
  const defaultProfile = {username:"PlayerOne",displayName:"Your Player Name",avatar:"🎮",bio:"Your bio will appear here.",games:[]};
  let profile = {...defaultProfile};
  try { profile = {...defaultProfile,...JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}")}; } catch (_) {}
  const profileForm = $("#profileForm");
  const profileFields = {username:$("#profileUsername"),displayName:$("#profileDisplayName"),avatar:$("#profileAvatar"),bio:$("#profileBio")};
  function selectedProfileGames(){return $$("input[name=\"profileGame\"]:checked").map(input=>input.value);}
  function renderProfilePreview(){
    if(!profileForm)return;
    const username=profileFields.username.value.trim()||"yourusername";
    const displayName=profileFields.displayName.value.trim()||username;
    $("#profilePreviewAvatar").textContent=profileFields.avatar.value;
    $("#profilePreviewName").textContent=displayName;
    $("#profilePreviewHandle").textContent="@"+username.replace(/^@/,"");
    $("#profilePreviewBio").textContent=profileFields.bio.value.trim()||"Your bio will appear here.";
    const games=selectedProfileGames();
    $("#profilePreviewGames").innerHTML=games.length?games.map(game=>"<span>"+escapeHtml(game)+"</span>").join(""):"<span>Choose your games</span>";
  }
  if(profileForm){
    profileFields.username.value=profile.username||"";
    profileFields.displayName.value=profile.displayName||"";
    profileFields.avatar.value=profile.avatar||"🎮";
    profileFields.bio.value=profile.bio||"";
    $$("input[name=\"profileGame\"]").forEach(input=>{input.checked=(profile.games||[]).includes(input.value);});
    Object.values(profileFields).forEach(input=>input.addEventListener("input",renderProfilePreview));
    profileFields.avatar.addEventListener("change",renderProfilePreview);
    $$("input[name=\"profileGame\"]").forEach(input=>input.addEventListener("change",renderProfilePreview));
    profileForm.addEventListener("submit",event=>{
      event.preventDefault();
      const username=profileFields.username.value.trim().replace(/^@/,"");
      if(!/^[a-zA-Z0-9_]{3,20}$/.test(username)){
        $("#profileSaveMessage").textContent="Use 3–20 letters, numbers, or underscores for your username.";return;
      }
      profile={username,displayName:profileFields.displayName.value.trim().slice(0,30)||username,avatar:profileFields.avatar.value,bio:profileFields.bio.value.trim().slice(0,160),games:selectedProfileGames()};
      try{localStorage.setItem(PROFILE_KEY,JSON.stringify(profile));$("#profileSaveMessage").textContent="Profile saved on this device!";}
      catch(_){$("#profileSaveMessage").textContent="Could not save this profile in your browser.";}
      renderProfilePreview();
    });
    renderProfilePreview();
  }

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
