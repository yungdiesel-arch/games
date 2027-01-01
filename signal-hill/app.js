(() => {
  "use strict";

  const SAVE_KEY = "signal_hill_save_v1";
  const SETTINGS_KEY = "signal_hill_settings_v1";

  let SCRIPT = null;
  let state = {
    started: false,
    sceneId: "scene_intro",
    beatIndex: 0,
    clues: [],
    deductions: [],
    visitedLocations: ["office"],
    endingsUnlocked: []
  };

  let settings = {
    voiceOn: true,
    speed: "normal",
    volVoice: 0.95,
    volMusic: 0.32,
    volAmb: 0.28,
    muted: false
  };

  let selectedBoardClues = new Set();
  let selectedMapLocId = "derrick";
  let typingTimer = null;
  let isTyping = false;
  let currentFullText = "";
  let deferredInstallPrompt = null;

  // Audio elements (iOS Safari & Android Chrome compatible)
  const voiceAudio = new Audio();
  const musicAudio = new Audio();
  const ambAudio = new Audio();
  musicAudio.loop = true;
  ambAudio.loop = true;
  let currentMusicId = null;
  let currentAmbId = null;

  const $ = id => document.getElementById(id);

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) settings = { ...settings, ...JSON.parse(raw) };
    } catch {}
    $("opt-voice").checked = settings.voiceOn;
    $("opt-speed").value = settings.speed;
    $("opt-vol-voice").value = settings.volVoice;
    $("opt-vol-music").value = settings.volMusic;
    $("opt-vol-amb").value = settings.volAmb;
    applyAudioVolumes();
  }

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
    applyAudioVolumes();
  }

  function applyAudioVolumes() {
    const m = settings.muted ? 0 : 1;
    voiceAudio.volume = settings.voiceOn ? settings.volVoice * m : 0;
    musicAudio.volume = settings.volMusic * m;
    ambAudio.volume = settings.volAmb * m;
    $("btn-audio-toggle").textContent = settings.muted ? "🔇" : "🔊";
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = { ...state, ...parsed };
      }
    } catch {}
  }

  function persistSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {}
  }

  function showToast(msg) {
    const el = $("global-toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  function setMusicAndAmb(musicId, ambId) {
    if (musicId && musicId !== currentMusicId) {
      currentMusicId = musicId;
      musicAudio.src = `assets/music/${musicId}.mp3`;
      applyAudioVolumes();
      musicAudio.play().catch(() => {});
    }
    if (ambId && ambId !== currentAmbId) {
      currentAmbId = ambId;
      ambAudio.src = `assets/ambience/${ambId}.mp3`;
      applyAudioVolumes();
      ambAudio.play().catch(() => {});
    }
  }

  function playVoice(lineId) {
    voiceAudio.pause();
    if (!settings.voiceOn || settings.muted || !lineId) return;
    voiceAudio.src = `assets/voice/${lineId}.mp3`;
    voiceAudio.currentTime = 0;
    applyAudioVolumes();
    voiceAudio.play().catch(() => {});
  }

  function showScreen(screenId) {
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
    $(screenId).classList.add("active");
    if (screenId === "title-screen") {
      voiceAudio.pause();
      updateTitleButtons();
    }
  }

  function showView(viewName) {
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    $("view-" + viewName).classList.add("active");
    document.querySelectorAll(".nav-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.view === viewName);
    });
    if (viewName === "notebook") renderNotebook();
    if (viewName === "board") renderBoard();
    if (viewName === "map") renderMap();
  }

  function updateTitleButtons() {
    $("btn-continue").classList.toggle("hidden", !state.started);
    $("btn-new-game").textContent = state.started ? "New Investigation" : "Begin Investigation";
    const hasChapters = state.endingsUnlocked.length > 0;
    $("btn-chapters-title").classList.toggle("hidden", !hasChapters);
  }

  function updateBadges() {
    $("badge-clues").textContent = String(state.clues.length);
    const coreUnlocked = SCRIPT.deductions.filter(d => d.core && state.deductions.includes(d.id)).length;
    $("badge-board").textContent = `${coreUnlocked}/3`;
    $("nb-clue-count").textContent = String(state.clues.length);
    $("core-ded-count").textContent = `${coreUnlocked} / 3`;
  }

  function grantClues(clueIds) {
    if (!clueIds || !clueIds.length) return;
    const newlyAdded = [];
    for (const cid of clueIds) {
      if (!state.clues.includes(cid)) {
        state.clues.push(cid);
        newlyAdded.push(SCRIPT.clues[cid]?.title || cid);
      }
    }
    if (newlyAdded.length) {
      persistSave();
      updateBadges();
      const toast = $("clue-toast");
      $("clue-toast-title").textContent = newlyAdded.join(" • ");
      toast.classList.remove("hidden");
      clearTimeout(toast._t);
      toast._t = setTimeout(() => toast.classList.add("hidden"), 3800);
    }
  }

  function startScene(sceneId, beatIdx = 0) {
    const sc = SCRIPT.scenes[sceneId];
    if (!sc) return;
    state.started = true;
    state.sceneId = sceneId;
    state.beatIndex = beatIdx;
    if (sc.location && !state.visitedLocations.includes(sc.location)) {
      state.visitedLocations.push(sc.location);
    }
    persistSave();
    showScreen("game-shell");
    showView("scene");
    setMusicAndAmb(sc.music, sc.ambience);
    renderCurrentBeat();
  }

  function typeText(fullText) {
    clearInterval(typingTimer);
    currentFullText = fullText;
    const el = $("dialogue-text");
    if (settings.speed === "instant") {
      el.textContent = fullText;
      isTyping = false;
      return;
    }
    const msPerChar = settings.speed === "fast" ? 10 : 22;
    el.textContent = "";
    isTyping = true;
    let i = 0;
    typingTimer = setInterval(() => {
      i += 2;
      if (i >= fullText.length) {
        el.textContent = fullText;
        clearInterval(typingTimer);
        isTyping = false;
      } else {
        el.textContent = fullText.slice(0, i);
      }
    }, msPerChar);
  }

  function finishTypingImmediately() {
    if (!isTyping) return false;
    clearInterval(typingTimer);
    $("dialogue-text").textContent = currentFullText;
    isTyping = false;
    return true;
  }

  function renderCurrentBeat() {
    const sc = SCRIPT.scenes[state.sceneId];
    const beat = sc.beats[state.beatIndex];
    if (!beat) return;

    const loc = SCRIPT.locations.find(l => l.id === sc.location);
    $("hud-location").textContent = loc ? loc.name : sc.location;

    const panelImg = $("panel-img");
    const targetSrc = `assets/panels/${beat.panel}.webp`;
    if (!panelImg.src.endsWith(targetSrc)) {
      panelImg.style.opacity = "0.25";
      panelImg.src = targetSrc;
      panelImg.onload = () => { panelImg.style.opacity = "1"; };
    }

    const ch = SCRIPT.characters[beat.speaker] || { name: beat.speaker, color: "#e2a84b" };
    $("speaker-name").textContent = ch.name;
    $("speaker-name").style.color = ch.color;
    $("beat-counter").textContent = `${state.beatIndex + 1} / ${sc.beats.length}`;

    grantClues(beat.grantClues);
    typeText(beat.text);
    playVoice(beat.id);

    const isLastBeat = state.beatIndex >= sc.beats.length - 1;
    const choicesBox = $("choices-container");
    const advRow = $("advance-row");

    if (isLastBeat && sc.choices && sc.choices.length) {
      choicesBox.innerHTML = "";
      for (const c of sc.choices) {
        if (c.requireClue && !state.clues.includes(c.requireClue)) continue;
        const btn = document.createElement("button");
        btn.className = "choice-btn" + (c.style === "accent" ? " accent" : "") + (c.requireClue ? " evidence" : "");
        btn.textContent = c.label;
        btn.addEventListener("click", () => handleChoice(c));
        choicesBox.appendChild(btn);
      }
      choicesBox.classList.remove("hidden");
      advRow.classList.add("hidden");
    } else {
      choicesBox.classList.add("hidden");
      advRow.classList.remove("hidden");
      $("btn-next").textContent = isLastBeat && sc.endingId ? "View Case Verdict ▸" : "Continue ▸";
    }
    updateBadges();
  }

  function advanceBeat() {
    if (finishTypingImmediately()) return;
    const sc = SCRIPT.scenes[state.sceneId];
    if (state.beatIndex < sc.beats.length - 1) {
      state.beatIndex++;
      persistSave();
      renderCurrentBeat();
    } else if (sc.nextScene) {
      startScene(sc.nextScene, 0);
    } else if (sc.endingId) {
      showEnding(sc);
    }
  }

  function handleChoice(choice) {
    voiceAudio.pause();
    if (choice.action === "goto" && choice.target) {
      startScene(choice.target, 0);
    } else if (choice.action === "open_map") {
      showView("map");
    } else if (choice.action === "open_board") {
      showView("board");
    } else if (choice.action === "accuse") {
      resolveAccusation(choice.suspect);
    }
  }

  function resolveAccusation(suspectId) {
    const coreIds = SCRIPT.deductions.filter(d => d.core).map(d => d.id);
    const hasAllCore = coreIds.every(id => state.deductions.includes(id));

    if (suspectId === "kowalski") {
      if (hasAllCore) {
        startScene("ending_kowalski_choice", 0);
      } else {
        startScene("ending_partial_truth", 0);
      }
    } else if (suspectId === "vic" && state.clues.includes("c_skimming")) {
      startScene("ending_partial_truth", 0);
    } else {
      startScene("ending_wrong_collar", 0);
    }
  }

  function showEnding(sc) {
    if (!state.endingsUnlocked.includes(sc.endingId)) {
      state.endingsUnlocked.push(sc.endingId);
      persistSave();
    }
    $("ending-title").textContent = sc.endingTitle || "Case Closed";
    $("ending-subtitle").textContent = sc.endingSubtitle || "";
    const coreUnlocked = SCRIPT.deductions.filter(d => d.core && state.deductions.includes(d.id)).length;
    $("ending-stats").innerHTML =
      `Clues Found: ${state.clues.length} / ${Object.keys(SCRIPT.clues).length}<br/>` +
      `Core Deductions: ${coreUnlocked} / 3<br/>` +
      `Endings Discovered: ${state.endingsUnlocked.length} / 4`;
    $("ending-modal").classList.remove("hidden");
  }

  function renderNotebook() {
    const cluesEl = $("notebook-clues-list");
    cluesEl.innerHTML = "";
    if (!state.clues.length) {
      cluesEl.innerHTML = '<div class="clue-card"><p class="clue-body">No clues recorded yet. Inspect Signal Hill Derrick #7 to begin gathering evidence.</p></div>';
    } else {
      for (const cid of state.clues) {
        const c = SCRIPT.clues[cid];
        if (!c) continue;
        const card = document.createElement("div");
        card.className = "clue-card";
        card.innerHTML =
          `<div class="clue-card-top"><span class="clue-title">${c.title}</span><span class="clue-tag">${c.tag}</span></div>` +
          `<div class="clue-loc">${c.category} &bull; ${c.location}</div>` +
          `<p class="clue-body">${c.summary}</p>`;
        cluesEl.appendChild(card);
      }
    }

    const suspEl = $("notebook-suspects-list");
    suspEl.innerHTML = "";
    const suspectIds = ["evelyn", "vic", "clara", "ruby", "eddie", "kowalski"];
    for (const sid of suspectIds) {
      const ch = SCRIPT.characters[sid];
      const card = document.createElement("div");
      card.className = "suspect-card";
      card.innerHTML =
        `<div class="clue-card-top"><span class="clue-title" style="color:${ch.color}">${ch.name}</span><span class="clue-tag">${ch.role}</span></div>` +
        `<p class="clue-body">${ch.bio}</p>`;
      suspEl.appendChild(card);
    }
  }

  function renderBoard() {
    updateBadges();
    const insEl = $("board-insights");
    insEl.innerHTML = "";
    for (const d of SCRIPT.deductions) {
      const unlocked = state.deductions.includes(d.id);
      const pill = document.createElement("div");
      pill.className = "insight-pill" + (unlocked ? "" : " locked");
      if (unlocked) {
        pill.innerHTML = `<strong>✓ ${d.title} ${d.core ? "(Core Proof)" : "(Bonus)"}</strong>${d.insight}`;
      } else {
        pill.innerHTML = `<strong>🔒 ${d.title} (${d.requiredClues.length} clues needed)</strong>Link the matching clues below to unlock this insight.`;
      }
      insEl.appendChild(pill);
    }

    const grid = $("board-clues-grid");
    grid.innerHTML = "";
    if (!state.clues.length) {
      grid.innerHTML = '<div class="clue-card" style="grid-column:1/-1"><p class="clue-body">Gather clues across Long Beach first, then return here to pin and link them.</p></div>';
    } else {
      const usedSet = new Set();
      for (const d of SCRIPT.deductions) {
        if (state.deductions.includes(d.id)) d.requiredClues.forEach(c => usedSet.add(c));
      }
      for (const cid of state.clues) {
        const c = SCRIPT.clues[cid];
        const node = document.createElement("div");
        node.className = "board-node" + (selectedBoardClues.has(cid) ? " selected" : "") + (usedSet.has(cid) ? " used" : "");
        node.innerHTML = `<div class="board-node-title">${c.title}</div><div class="board-node-tag">${c.tag}</div>`;
        node.addEventListener("click", () => {
          if (selectedBoardClues.has(cid)) selectedBoardClues.delete(cid);
          else if (selectedBoardClues.size < 3) selectedBoardClues.add(cid);
          else showToast("Select at most 3 clues at once");
          renderBoard();
        });
        grid.appendChild(node);
      }
    }
    $("board-selection-status").textContent = selectedBoardClues.size
      ? `${selectedBoardClues.size} clue(s) selected`
      : "Select 2 or 3 related clues";
  }

  function tryLinkSelectedClues() {
    const fb = $("board-feedback");
    if (selectedBoardClues.size < 2) {
      fb.className = "board-feedback err";
      fb.textContent = "Select at least 2 clues to test a connection.";
      fb.classList.remove("hidden");
      return;
    }
    const selArr = [...selectedBoardClues].sort();
    let matched = null;
    for (const d of SCRIPT.deductions) {
      const req = [...d.requiredClues].sort();
      if (req.length === selArr.length && req.every((v, i) => v === selArr[i])) {
        matched = d;
        break;
      }
    }
    if (matched) {
      if (!state.deductions.includes(matched.id)) {
        state.deductions.push(matched.id);
        persistSave();
      }
      selectedBoardClues.clear();
      fb.className = "board-feedback ok";
      fb.textContent = `Insight unlocked: ${matched.title}!`;
      fb.classList.remove("hidden");
      renderBoard();
    } else {
      fb.className = "board-feedback err";
      fb.textContent = "Those clues don't form a complete link yet. Check tags & times in your Notebook (some deductions need 3 clues).";
      fb.classList.remove("hidden");
    }
  }

  function renderMap() {
    const pinsEl = $("map-pins");
    pinsEl.innerHTML = "";
    const curLocId = SCRIPT.scenes[state.sceneId]?.location || "office";
    if (!selectedMapLocId) selectedMapLocId = curLocId;

    for (const loc of SCRIPT.locations) {
      const btn = document.createElement("button");
      const visited = state.visitedLocations.includes(loc.id);
      btn.className = "map-pin" + (loc.id === curLocId ? " current" : "") + (loc.id === selectedMapLocId ? " selected" : "");
      btn.style.left = loc.x + "%";
      btn.style.top = loc.y + "%";
      btn.textContent = (visited ? "✓ " : "") + loc.name.replace("Signal Hill — ", "").replace("Press-Dispatch ", "");
      btn.addEventListener("click", () => {
        selectedMapLocId = loc.id;
        renderMap();
      });
      pinsEl.appendChild(btn);
    }

    const sel = SCRIPT.locations.find(l => l.id === selectedMapLocId) || SCRIPT.locations[0];
    const card = $("map-detail-card");
    card.innerHTML =
      `<div><h3 class="map-detail-title">${sel.name}</h3>` +
      `<div class="map-detail-dist">${sel.district} &bull; 1947 LONG BEACH</div>` +
      `<p class="map-detail-desc">${sel.summary}</p></div>` +
      `<div style="display:flex;gap:8px;">` +
      `<button id="btn-travel-loc" class="btn btn-primary" style="flex:1">Travel Here</button>` +
      `<button id="btn-map-accuse" class="btn btn-ghost">Make Accusation</button>` +
      `</div>`;
    $("btn-travel-loc").addEventListener("click", () => startScene(sel.sceneId, 0));
    $("btn-map-accuse").addEventListener("click", () => startScene("scene_accuse_start", 0));
  }

  function renderChaptersInSettings() {
    const unlocked = state.endingsUnlocked.length > 0;
    const sec = $("chapters-section");
    sec.classList.toggle("hidden", !unlocked);
    if (!unlocked) return;
    const list = $("chapters-list");
    list.innerHTML = "";
    for (const ch of SCRIPT.chapters) {
      const btn = document.createElement("button");
      btn.className = "btn btn-ghost btn-compact";
      btn.textContent = ch.title;
      btn.addEventListener("click", () => {
        $("settings-modal").classList.add("hidden");
        $("ending-modal").classList.add("hidden");
        startScene(ch.sceneId, 0);
      });
      list.appendChild(btn);
    }
  }

  async function shareGame(customText) {
    const url = window.location.href.split("#")[0];
    const title = "The Signal Hill Affair — 1947 Noir Mystery";
    const text = customText || "Play The Signal Hill Affair — an interactive, fully voiced 1947 Long Beach noir murder mystery.";
    if (navigator.share) {
      try { await navigator.share({ title, text, url }); return; } catch {}
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      showToast("Share link copied to clipboard!");
    } catch {
      showToast("Copy this URL to share!");
    }
  }

  function initRain() {
    const canvas = $("rain-canvas");
    const ctx = canvas.getContext("2d");
    let drops = [];
    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      drops = Array.from({ length: 48 }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        len: 14 + Math.random() * 22,
        vy: 6 + Math.random() * 7
      }));
    }
    resize();
    window.addEventListener("resize", resize);
    function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "rgba(170, 200, 225, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const d of drops) {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 2, d.y + d.len);
        d.y += d.vy;
        d.x -= 0.7;
        if (d.y > canvas.height) { d.y = -d.len; d.x = Math.random() * canvas.width; }
      }
      ctx.stroke();
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  async function init() {
    const resp = await fetch("data/script.json");
    SCRIPT = await resp.json();
    loadSettings();
    loadSave();
    updateTitleButtons();
    updateBadges();
    initRain();

    // Register service worker for offline PWA
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
    window.addEventListener("beforeinstallprompt", e => {
      e.preventDefault();
      deferredInstallPrompt = e;
      $("btn-install").classList.remove("hidden");
    });

    // Wire Title Screen
    $("btn-continue").addEventListener("click", () => startScene(state.sceneId, state.beatIndex));
    $("btn-new-game").addEventListener("click", () => {
      state = {
        started: true,
        sceneId: "scene_intro",
        beatIndex: 0,
        clues: [],
        deductions: [],
        visitedLocations: ["office"],
        endingsUnlocked: state.endingsUnlocked
      };
      selectedBoardClues.clear();
      persistSave();
      startScene("scene_intro", 0);
    });
    $("btn-chapters-title").addEventListener("click", () => {
      renderChaptersInSettings();
      $("settings-modal").classList.remove("hidden");
    });
    $("btn-share-title").addEventListener("click", () => shareGame());
    $("btn-install").addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      deferredInstallPrompt = null;
      $("btn-install").classList.add("hidden");
    });

    // Wire Scene controls
    $("btn-next").addEventListener("click", advanceBeat);
    $("dialogue-text").addEventListener("click", () => finishTypingImmediately());
    $("btn-replay-voice").addEventListener("click", () => {
      const sc = SCRIPT.scenes[state.sceneId];
      const beat = sc?.beats[state.beatIndex];
      if (beat) playVoice(beat.id);
    });

    // Wire Top HUD
    $("btn-home").addEventListener("click", () => showScreen("title-screen"));
    $("btn-audio-toggle").addEventListener("click", () => {
      settings.muted = !settings.muted;
      saveSettings();
      if (settings.muted) voiceAudio.pause();
    });
    $("btn-share-hud").addEventListener("click", () => shareGame());
    $("btn-settings").addEventListener("click", () => {
      renderChaptersInSettings();
      $("settings-modal").classList.remove("hidden");
    });
    $("btn-close-settings").addEventListener("click", () => $("settings-modal").classList.add("hidden"));

    // Wire Settings controls
    $("opt-voice").addEventListener("change", e => { settings.voiceOn = e.target.checked; saveSettings(); });
    $("opt-speed").addEventListener("change", e => { settings.speed = e.target.value; saveSettings(); });
    $("opt-vol-voice").addEventListener("input", e => { settings.volVoice = parseFloat(e.target.value); saveSettings(); });
    $("opt-vol-music").addEventListener("input", e => { settings.volMusic = parseFloat(e.target.value); saveSettings(); });
    $("opt-vol-amb").addEventListener("input", e => { settings.volAmb = parseFloat(e.target.value); saveSettings(); });
    $("btn-reset-save").addEventListener("click", () => {
      localStorage.removeItem(SAVE_KEY);
      state = { started: false, sceneId: "scene_intro", beatIndex: 0, clues: [], deductions: [], visitedLocations: ["office"], endingsUnlocked: [] };
      selectedBoardClues.clear();
      $("settings-modal").classList.add("hidden");
      showScreen("title-screen");
      showToast("Case file reset.");
    });

    // Wire Bottom Dock
    document.querySelectorAll(".nav-btn").forEach(btn => {
      btn.addEventListener("click", () => showView(btn.dataset.view));
    });

    // Wire Notebook Subtabs
    document.querySelectorAll(".subtab").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".subtab").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        const tab = btn.dataset.subtab;
        $("notebook-clues-list").classList.toggle("hidden", tab !== "clues");
        $("notebook-suspects-list").classList.toggle("hidden", tab !== "suspects");
      });
    });

    // Wire Deduction Board
    $("btn-clear-sel").addEventListener("click", () => {
      selectedBoardClues.clear();
      $("board-feedback").classList.add("hidden");
      renderBoard();
    });
    $("btn-link-clues").addEventListener("click", tryLinkSelectedClues);

    // Wire Ending Modal
    $("btn-ending-share").addEventListener("click", () => {
      shareGame(`I just unlocked "${$("ending-title").textContent}" in The Signal Hill Affair (1947 Long Beach noir mystery)!`);
    });
    $("btn-ending-chapters").addEventListener("click", () => {
      $("ending-modal").classList.add("hidden");
      renderChaptersInSettings();
      $("settings-modal").classList.remove("hidden");
    });
    $("btn-ending-title").addEventListener("click", () => {
      $("ending-modal").classList.add("hidden");
      showScreen("title-screen");
    });
  }

  init().catch(err => console.error("Init error:", err));
})();
