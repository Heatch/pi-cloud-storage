(() => {
  const CP = "/cp";

  const state = {
    drive: "public",     // "public" | "private"
    path: "",            // relative path inside drive, e.g. "Photos/2026" (no leading/trailing slash)
    user: null,          // null (guest) | "heatch"
    items: [],           // { name, href, isDir, size, ts, ext }
    view: localStorage.getItem("gc_view") || "list",
    sort: localStorage.getItem("gc_sort") || "name-asc",
    filter: "",
    ctxItem: null,
    previewList: [],
    previewIdx: -1,
    moveTarget: { drive: "public", path: "" },
    dragCounter: 0,
    selected: new Set(),
    lastSelectedIdx: -1,
    suppressClick: false,
  };

  // --- DOM refs ---
  const $ = (id) => document.getElementById(id);
  const el = {
    sidebar: $("sidebar"),
    sidebarBackdrop: $("sidebar-backdrop"),
    menuBtn: $("menu-btn"),
    navPublic: $("nav-public"),
    navPrivate: $("nav-private"),
    navPrivateIcon: $("nav-private-icon"),
    privateBadge: $("private-badge"),
    usagePct: $("usage-pct"),
    usageFill: $("usage-fill"),
    usageText: $("usage-text"),
    newBtn: $("new-btn"),
    newMenu: $("new-menu"),
    searchInput: $("search-input"),
    searchBtn: $("search-btn"),
    userName: $("user-name"),
    authBtn: $("auth-btn"),
    authBtnLabel: $("auth-btn-label"),
    breadcrumbs: $("breadcrumbs"),
    fileInput: $("file-input"),
    folderInput: $("folder-input"),
    uploadBtn: $("upload-btn"),
    uploadFolderBtn: $("upload-folder-btn"),
    mkdirBtn: $("mkdir-btn"),
    sortSelect: $("sort-select"),
    viewGrid: $("view-grid"),
    viewList: $("view-list"),
    loadingState: $("loading-state"),
    emptyState: $("empty-state"),
    errorState: $("error-state"),
    errorTitle: $("error-title"),
    errorSub: $("error-sub"),
    retryBtn: $("retry-btn"),
    fileContainer: $("file-container"),
    browser: $("browser"),
    selectionBar: $("selection-bar"),
    selectionCount: $("selection-count"),
    selDownload: $("sel-download"),
    selMove: $("sel-move"),
    selDelete: $("sel-delete"),
    selClear: $("sel-clear"),
    marqueeBox: $("marquee-box"),
    dropOverlay: $("drop-overlay"),
    dropTargetLabel: $("drop-target-label"),
    uploadPanel: $("upload-panel"),
    uploadPanelTitle: $("upload-panel-title"),
    uploadPanelClose: $("upload-panel-close"),
    uploadList: $("upload-list"),
    ctxMenu: $("context-menu"),
    modalBackdrop: $("modal-backdrop"),
    loginModal: $("login-modal"),
    loginForm: $("login-form"),
    loginUser: $("login-user"),
    loginPass: $("login-pass"),
    loginError: $("login-error"),
    promptModal: $("prompt-modal"),
    promptTitle: $("prompt-title"),
    promptLabel: $("prompt-label"),
    promptInput: $("prompt-input"),
    promptError: $("prompt-error"),
    promptSubmit: $("prompt-submit"),
    promptForm: $("prompt-form"),
    moveModal: $("move-modal"),
    moveTitle: $("move-title"),
    moveDriveTabs: $("move-drive-tabs"),
    movePath: $("move-path"),
    moveList: $("move-list"),
    moveError: $("move-error"),
    moveSubmit: $("move-submit"),
    confirmModal: $("confirm-modal"),
    confirmTitle: $("confirm-title"),
    confirmMessage: $("confirm-message"),
    confirmSubmit: $("confirm-submit"),
    previewModal: $("preview-modal"),
    previewTitle: $("preview-title"),
    previewDownload: $("preview-download"),
    previewBody: $("preview-body"),
    previewPrev: $("preview-prev"),
    previewNext: $("preview-next"),
    previewMeta: $("preview-meta"),
    toastContainer: $("toast-container"),
  };

  // --- Helpers ---
  function encodePath(rel) {
    if (!rel) return "";
    return rel.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  }

  function cpUrl(drive, rel, trailingSlash = false) {
    const enc = encodePath(rel);
    const base = `${CP}/${drive}`;
    if (!enc) return trailingSlash ? `${base}/` : base;
    return trailingSlash ? `${base}/${enc}/` : `${base}/${enc}`;
  }

  function formatBytes(bytes) {
    if (bytes === 0) return "0 B";
    if (bytes == null || isNaN(bytes)) return "—";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const val = bytes / Math.pow(1024, i);
    return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
  }

  function formatDate(ts) {
    if (!ts) return "—";
    const d = new Date(ts * 1000);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "avif"]);
  const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "mkv", "m4v", "ogv"]);
  const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus"]);
  const CODE_EXTS  = new Set(["txt", "md", "json", "js", "ts", "py", "sh", "yml", "yaml", "toml", "ini", "conf", "html", "css", "xml", "csv", "log", "c", "cpp", "h", "go", "rs", "java"]);
  const ZIP_EXTS   = new Set(["zip", "tar", "gz", "tgz", "bz2", "xz", "7z", "rar"]);

  function fileKind(item) {
    if (item.isDir) return "folder";
    const ext = (item.ext || "").toLowerCase();
    if (IMAGE_EXTS.has(ext)) return "image";
    if (VIDEO_EXTS.has(ext)) return "video";
    if (AUDIO_EXTS.has(ext)) return "audio";
    if (ext === "pdf") return "pdf";
    if (CODE_EXTS.has(ext)) return "code";
    if (ZIP_EXTS.has(ext)) return "zip";
    return "file";
  }

  function iconSvg(kind) {
    const cls = `file-icon icon-${kind}`;
    switch (kind) {
      case "folder":
        return `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor"><path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z"/></svg>`;
      case "image":
        return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;
      case "video":
        return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="4" width="20" height="16" rx="2"/><polygon points="10 9 15 12 10 15 10 9" fill="currentColor"/></svg>`;
      case "audio":
        return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
      case "pdf":
        return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`;
      case "code":
        return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`;
      case "zip":
        return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>`;
      default:
        return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
    }
  }

  function toast(msg, isError = false) {
    const t = document.createElement("div");
    t.className = `toast${isError ? " error" : ""}`;
    t.textContent = msg;
    el.toastContainer.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  // --- NEW button dropdown ---
  function closeNewMenu() { el.newMenu.classList.add("hidden"); }
  el.newBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    el.newMenu.classList.toggle("hidden");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".new-wrap")) closeNewMenu();
  });
  el.searchBtn.addEventListener("click", () => {
    state.filter = el.searchInput.value;
    renderItems();
  });

  // --- Usage ---
  async function refreshUsage() {
    try {
      const res = await fetch("/usage.json", { cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      const pct = Math.min(100, Math.max(0, Number(d.percent) || 0));
      el.usagePct.textContent = `${pct.toFixed(0)}%`;
      el.usageFill.style.width = `${pct}%`;
      el.usageFill.classList.remove("warn", "danger");
      if (pct >= 95) el.usageFill.classList.add("danger");
      else if (pct >= 80) el.usageFill.classList.add("warn");
      el.usageText.textContent = `${formatBytes(d.used)} of ${formatBytes(d.total)} used`;
    } catch {
      // ignore transient error
    }
  }

  // --- Auth ---
  function updateAuthUI() {
    const loggedIn = Boolean(state.user);
    el.userName.textContent = loggedIn ? state.user : "Guest";
    el.authBtnLabel.textContent = loggedIn ? "Sign out" : "Sign in";
    el.privateBadge.textContent = loggedIn ? "" : "Locked";
    el.privateBadge.classList.toggle("unlocked", loggedIn);
    el.navPrivateIcon.innerHTML = loggedIn
      ? `<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>`
      : `<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>`;
  }

  async function checkAuth() {
    try {
      const res = await fetch(`${CP}/public/?ls`, { credentials: "same-origin" });
      if (!res.ok) return;
      const data = await res.json();
      state.user = data.acct && data.acct !== "*" ? data.acct : null;
    } catch {
      state.user = null;
    }
    updateAuthUI();
  }

  async function login(username, password) {
    const res = await fetch(`${CP}/private/?ls`, {
      credentials: "same-origin",
      headers: { PW: password },
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (data.acct && data.acct !== "*" && (!username || username === data.acct)) {
      state.user = data.acct;
      updateAuthUI();
      return true;
    }
    return false;
  }

  async function logout() {
    await fetch(`${CP}/?pw=x`, { credentials: "same-origin" });
    state.user = null;
    updateAuthUI();
    toast("Logged out");
    if (state.drive === "private") {
      navigate("public", "");
    } else {
      loadFolder();
    }
  }

  // --- Navigation & Listing ---
  function parseHash() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    if (!h) return { drive: "public", path: "" };
    const parts = h.split("/").filter(Boolean);
    const drive = parts[0] === "private" ? "private" : "public";
    return { drive, path: parts.slice(1).join("/") };
  }

  function navigate(drive, path, push = true) {
    if (drive === "private" && !state.user) {
      openLoginModal(() => navigate("private", path));
      return;
    }
    state.drive = drive;
    state.path = path.replace(/^\/+|\/+$/g, "");
    state.filter = "";
    state.selected.clear();
    state.lastSelectedIdx = -1;
    updateSelectionUI();
    el.searchInput.value = "";
    const targetHash = `#/${state.drive}${state.path ? "/" + encodePath(state.path) : ""}`;
    if (push && location.hash !== targetHash) {
      history.pushState(null, "", targetHash);
    }
    el.navPublic.classList.toggle("active", state.drive === "public");
    el.navPrivate.classList.toggle("active", state.drive === "private");
    closeMobileSidebar();
    renderBreadcrumbs();
    loadFolder();
  }

  function renderBreadcrumbs() {
    const parts = state.path ? state.path.split("/") : [];
    const driveLabel = state.drive === "private" ? "Private" : "Public";
    el.breadcrumbs.innerHTML = "";

    const rootBtn = document.createElement("button");
    rootBtn.className = `crumb-btn${parts.length === 0 ? " current" : ""}`;
    rootBtn.textContent = driveLabel;
    rootBtn.onclick = () => parts.length && navigate(state.drive, "");
    el.breadcrumbs.appendChild(rootBtn);

    let acc = "";
    parts.forEach((seg, idx) => {
      acc = acc ? `${acc}/${seg}` : seg;
      const sep = document.createElement("span");
      sep.className = "crumb-sep";
      sep.textContent = "›";
      el.breadcrumbs.appendChild(sep);

      const btn = document.createElement("button");
      const isLast = idx === parts.length - 1;
      btn.className = `crumb-btn${isLast ? " current" : ""}`;
      btn.textContent = seg;
      const target = acc;
      btn.onclick = () => !isLast && navigate(state.drive, target);
      el.breadcrumbs.appendChild(btn);
    });
  }

  async function fetchDirItems(drive, relPath) {
    const url = `${cpUrl(drive, relPath, true)}?ls`;
    const res = await fetch(url, { credentials: "same-origin" });
    if (res.status === 401 || res.status === 403) {
      throw Object.assign(new Error("Authentication required"), { code: res.status });
    }
    if (!res.ok) {
      throw Object.assign(new Error(`Server returned ${res.status}`), { code: res.status });
    }
    const data = await res.json();
    if (data.acct && data.acct !== "*") {
      state.user = data.acct;
      updateAuthUI();
    }

    const dirs = (data.dirs || []).map((d) => {
      const raw = (d.href || "").replace(/\/$/, "");
      const name = decodeURIComponent(raw);
      return { name, isDir: true, size: d.sz || 0, ts: d.ts || 0, ext: "" };
    });

    const files = (data.files || []).map((f) => {
      const name = decodeURIComponent(f.href || "");
      const ext = f.ext || (name.includes(".") ? name.split(".").pop() : "");
      return { name, isDir: false, size: f.sz || 0, ts: f.ts || 0, ext };
    });

    return [...dirs, ...files];
  }

  async function loadFolder() {
    el.fileContainer.innerHTML = "";
    el.emptyState.classList.add("hidden");
    el.errorState.classList.add("hidden");
    el.loadingState.classList.remove("hidden");

    try {
      state.items = await fetchDirItems(state.drive, state.path);
      el.loadingState.classList.add("hidden");
      renderItems();
    } catch (err) {
      el.loadingState.classList.add("hidden");
      if ((err.code === 401 || err.code === 403) && state.drive === "private") {
        state.user = null;
        updateAuthUI();
        openLoginModal(() => loadFolder());
        return;
      }
      el.errorTitle.textContent = "Could not load folder";
      el.errorSub.textContent = err.message;
      el.errorState.classList.remove("hidden");
    }
  }

  function sortedFilteredItems() {
    const q = state.filter.trim().toLowerCase();
    let list = q ? state.items.filter((i) => i.name.toLowerCase().includes(q)) : [...state.items];

    const [field, dir] = state.sort.split("-");
    const mul = dir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      if (field === "name") return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) * mul;
      if (field === "date") return (a.ts - b.ts) * mul;
      if (field === "size") return (a.size - b.size) * mul;
      return 0;
    });
    return list;
  }

  function itemRelPath(item) {
    return state.path ? `${state.path}/${item.name}` : item.name;
  }

  // --- Multi-selection helpers ---
  function getSelectedItems() {
    return sortedFilteredItems().filter((i) => state.selected.has(i.name));
  }

  function updateSelectionUI() {
    const count = state.selected.size;
    el.selectionBar.classList.toggle("hidden", count === 0);
    el.fileContainer.classList.toggle("selecting", count > 0);
    if (count > 0) {
      el.selectionCount.textContent = `${count} selected`;
    }
    el.fileContainer.querySelectorAll("[data-item-name]").forEach((node) => {
      const sel = state.selected.has(node.dataset.itemName);
      node.classList.toggle("selected", sel);
      const cb = node.querySelector(".row-check, .card-check");
      if (cb) cb.checked = sel;
    });
    const allCb = $("select-all-cb");
    if (allCb) {
      const visible = sortedFilteredItems();
      allCb.checked = visible.length > 0 && visible.every((i) => state.selected.has(i.name));
      allCb.indeterminate = count > 0 && !allCb.checked;
    }
  }

  function clearSelection() {
    if (!state.selected.size) return;
    state.selected.clear();
    state.lastSelectedIdx = -1;
    updateSelectionUI();
  }

  function toggleItemSelection(item, idx, shiftKey = false) {
    const visible = sortedFilteredItems();
    if (shiftKey && state.lastSelectedIdx >= 0 && state.lastSelectedIdx < visible.length) {
      const [lo, hi] = idx < state.lastSelectedIdx ? [idx, state.lastSelectedIdx] : [state.lastSelectedIdx, idx];
      for (let i = lo; i <= hi; i++) state.selected.add(visible[i].name);
    } else {
      if (state.selected.has(item.name)) state.selected.delete(item.name);
      else state.selected.add(item.name);
      state.lastSelectedIdx = idx;
    }
    updateSelectionUI();
  }

  function attachTouchLongPress(node, item, idx) {
    let timer = null;
    let sx = 0, sy = 0;
    node.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      timer = setTimeout(() => {
        timer = null;
        state.suppressClick = true;
        toggleItemSelection(item, idx, false);
        navigator.vibrate?.(15);
      }, 450);
    }, { passive: true });
    node.addEventListener("touchmove", (e) => {
      if (!timer) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - sx, t.clientY - sy) > 10) {
        clearTimeout(timer);
        timer = null;
      }
    }, { passive: true });
    const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
    node.addEventListener("touchend", cancel);
    node.addEventListener("touchcancel", cancel);
  }

  function renderItems() {
    const items = sortedFilteredItems();
    // Prune any selected names no longer in the folder
    const present = new Set(state.items.map((i) => i.name));
    for (const name of [...state.selected]) {
      if (!present.has(name)) state.selected.delete(name);
    }

    el.fileContainer.innerHTML = "";
    el.fileContainer.className = state.view === "grid" ? "file-grid" : "file-list";

    if (items.length === 0) {
      el.emptyState.classList.remove("hidden");
      updateSelectionUI();
      return;
    }
    el.emptyState.classList.add("hidden");

    const frag = document.createDocumentFragment();
    if (state.view === "list") {
      const hdr = document.createElement("div");
      hdr.className = "list-header";
      hdr.innerHTML = `
        <input id="select-all-cb" class="row-check" type="checkbox" aria-label="Select all" title="Select all" />
        <span></span>
        <span>Name</span>
        <span class="list-header-right list-header-date">Last modified</span>
        <span class="list-header-right">File size</span>
        <span></span>
      `;
      hdr.querySelector("#select-all-cb").addEventListener("change", (e) => {
        if (e.target.checked) items.forEach((i) => state.selected.add(i.name));
        else state.selected.clear();
        updateSelectionUI();
      });
      frag.appendChild(hdr);
    }

    items.forEach((item, idx) => {
      const kind = fileKind(item);
      const rel = itemRelPath(item);
      const url = cpUrl(state.drive, rel, item.isDir);
      const isSel = state.selected.has(item.name);

      if (state.view === "grid") {
        const card = document.createElement("div");
        card.className = `file-card${isSel ? " selected" : ""}`;
        card.dataset.itemName = item.name;
        const thumbHtml = (kind === "image" && item.ext.toLowerCase() !== "svg")
          ? `<img src="${url}?th=w" loading="lazy" alt="" onerror="this.replaceWith(document.createRange().createContextualFragment('${iconSvg(kind).replace(/'/g, "\\'")}'))" />`
          : iconSvg(kind);

        card.innerHTML = `
          <input class="card-check" type="checkbox" ${isSel ? "checked" : ""} aria-label="Select ${escapeAttr(item.name)}" />
          <div class="file-thumb">${thumbHtml}</div>
          <div class="file-card-body">
            <div class="file-card-info">
              <div class="file-name" title="${escapeAttr(item.name)}">${escapeHtml(item.name)}</div>
              <div class="file-meta">${item.isDir ? "Folder" : formatBytes(item.size)}</div>
            </div>
            <button class="more-btn" aria-label="Actions" title="Actions">⋮</button>
          </div>
        `;
        card.querySelector(".card-check").addEventListener("click", (e) => {
          e.stopPropagation();
          toggleItemSelection(item, idx, e.shiftKey);
        });
        card.addEventListener("click", (e) => {
          if (state.suppressClick) { state.suppressClick = false; return; }
          if (e.target.closest(".more-btn")) {
            e.stopPropagation();
            const r = e.target.closest(".more-btn").getBoundingClientRect();
            openContextMenu(item, r.left, r.bottom + 4);
            return;
          }
          if (e.ctrlKey || e.metaKey || e.shiftKey || state.selected.size > 0) {
            toggleItemSelection(item, idx, e.shiftKey);
            return;
          }
          openItem(item);
        });
        card.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          openContextMenu(item, e.clientX, e.clientY);
        });
        attachTouchLongPress(card, item, idx);
        frag.appendChild(card);
      } else {
        const row = document.createElement("div");
        row.className = `file-row${isSel ? " selected" : ""}`;
        row.dataset.itemName = item.name;
        const rowThumb = (kind === "image" && item.ext.toLowerCase() !== "svg")
          ? `<img class="row-thumb" src="${url}?th=w" loading="lazy" alt="" onerror="this.replaceWith(document.createRange().createContextualFragment('${iconSvg(kind).replace(/'/g, "\\'")}'))" />`
          : iconSvg(kind);
        row.innerHTML = `
          <input class="row-check" type="checkbox" ${isSel ? "checked" : ""} aria-label="Select ${escapeAttr(item.name)}" />
          ${rowThumb}
          <div class="file-name truncate" title="${escapeAttr(item.name)}">${escapeHtml(item.name)}</div>
          <div class="file-row-date">${formatDate(item.ts)}</div>
          <div class="file-row-size">${item.isDir ? "—" : formatBytes(item.size)}</div>
          <button class="more-btn" aria-label="Actions" title="Actions">⋮</button>
        `;
        row.querySelector(".row-check").addEventListener("click", (e) => {
          e.stopPropagation();
          toggleItemSelection(item, idx, e.shiftKey);
        });
        row.addEventListener("click", (e) => {
          if (state.suppressClick) { state.suppressClick = false; return; }
          if (e.target.closest(".more-btn")) {
            e.stopPropagation();
            const r = e.target.closest(".more-btn").getBoundingClientRect();
            openContextMenu(item, r.left - 130, r.bottom + 4);
            return;
          }
          if (e.ctrlKey || e.metaKey || e.shiftKey || state.selected.size > 0) {
            toggleItemSelection(item, idx, e.shiftKey);
            return;
          }
          openItem(item);
        });
        row.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          openContextMenu(item, e.clientX, e.clientY);
        });
        attachTouchLongPress(row, item, idx);
        frag.appendChild(row);
      }
    });
    el.fileContainer.appendChild(frag);
    updateSelectionUI();
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function escapeAttr(s) { return escapeHtml(s); }

  function openItem(item) {
    if (item.isDir) {
      navigate(state.drive, itemRelPath(item));
      return;
    }
    const filesOnly = sortedFilteredItems().filter((i) => !i.isDir);
    state.previewList = filesOnly;
    state.previewIdx = filesOnly.findIndex((i) => i.name === item.name);
    openPreview();
  }

  // --- Preview Modal ---
  async function openPreview() {
    const item = state.previewList[state.previewIdx];
    if (!item) return;
    const rel = itemRelPath(item);
    const url = cpUrl(state.drive, rel, false);
    const kind = fileKind(item);

    el.previewTitle.textContent = item.name;
    el.previewDownload.href = `${url}?dl`;
    el.previewDownload.setAttribute("download", item.name);
    el.previewMeta.textContent = `${formatBytes(item.size)} · ${formatDate(item.ts)} · ${state.previewIdx + 1} / ${state.previewList.length}`;
    el.previewPrev.disabled = state.previewIdx <= 0;
    el.previewNext.disabled = state.previewIdx >= state.previewList.length - 1;
    el.previewBody.innerHTML = `<div class="spinner"></div>`;

    showModal(el.previewModal);

    if (kind === "image") {
      el.previewBody.innerHTML = `<img src="${url}" alt="${escapeAttr(item.name)}" />`;
    } else if (kind === "video") {
      el.previewBody.innerHTML = `<video src="${url}" controls autoplay playsinline></video>`;
    } else if (kind === "audio") {
      el.previewBody.innerHTML = `<audio src="${url}" controls autoplay></audio>`;
    } else if (kind === "pdf") {
      el.previewBody.innerHTML = `<iframe src="${url}" title="${escapeAttr(item.name)}"></iframe>`;
    } else if (kind === "code" && item.size < 2 * 1024 * 1024) {
      try {
        const res = await fetch(url, { credentials: "same-origin" });
        const txt = await res.text();
        const pre = document.createElement("pre");
        pre.textContent = txt;
        el.previewBody.innerHTML = "";
        el.previewBody.appendChild(pre);
      } catch {
        el.previewBody.innerHTML = `<p>Could not load text preview.</p>`;
      }
    } else {
      el.previewBody.innerHTML = `
        <div class="state-box">
          ${iconSvg(kind)}
          <p class="state-title">${escapeHtml(item.name)}</p>
          <p class="state-sub">${formatBytes(item.size)} — No inline preview for this file type.</p>
          <a class="g-btn g-btn-blue" href="${url}?dl" download="${escapeAttr(item.name)}">Download file</a>
        </div>
      `;
    }
  }

  el.previewPrev.addEventListener("click", () => {
    if (state.previewIdx > 0) { state.previewIdx--; openPreview(); }
  });
  el.previewNext.addEventListener("click", () => {
    if (state.previewIdx < state.previewList.length - 1) { state.previewIdx++; openPreview(); }
  });

  // --- Context Menu ---
  function openContextMenu(item, x, y) {
    state.ctxItem = item;
    const bulk = state.selected.has(item.name) && state.selected.size > 1;
    const openBtn = el.ctxMenu.querySelector('[data-action="open"]');
    const dlBtn = el.ctxMenu.querySelector('[data-action="download"]');
    const renBtn = el.ctxMenu.querySelector('[data-action="rename"]');
    openBtn.classList.toggle("hidden", bulk);
    renBtn.classList.toggle("hidden", bulk);
    dlBtn.textContent = bulk
      ? `Download (${state.selected.size})`
      : (item.isDir ? "Download as ZIP" : "Download");
    el.ctxMenu.classList.remove("hidden");
    const rect = el.ctxMenu.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - rect.width - 8);
    const top = Math.min(y, window.innerHeight - rect.height - 8);
    el.ctxMenu.style.left = `${Math.max(8, left)}px`;
    el.ctxMenu.style.top = `${Math.max(8, top)}px`;
  }

  function closeContextMenu() {
    el.ctxMenu.classList.add("hidden");
  }

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#context-menu")) closeContextMenu();
  });

  function downloadItems(items) {
    items.forEach((it, idx) => {
      const url = cpUrl(state.drive, itemRelPath(it), it.isDir);
      const href = it.isDir ? `${url}?zip` : `${url}?dl`;
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = href;
        a.download = it.isDir ? `${it.name}.zip` : it.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, idx * 200);
    });
  }

  el.ctxMenu.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn || !state.ctxItem) return;
    const item = state.ctxItem;
    const targets = (state.selected.has(item.name) && state.selected.size > 1)
      ? getSelectedItems()
      : [item];
    const action = btn.dataset.action;
    closeContextMenu();

    if (action === "open") openItem(item);
    else if (action === "download") downloadItems(targets);
    else if (action === "rename") openRenameModal(item);
    else if (action === "move") openMoveModal(targets);
    else if (action === "delete") openDeleteModal(targets);
  });

  // --- Uploads (streaming PUT with progress & speed) ---
  function uploadFiles(entries) {
    if (!entries.length) return;
    el.uploadPanel.classList.remove("hidden");

    const targetDrive = state.drive;
    const targetBase = state.path;
    let remaining = entries.length;
    el.uploadPanelTitle.textContent = `Uploading ${remaining} file${remaining === 1 ? "" : "s"}…`;

    for (const { file, relPath } of entries) {
      const fullRel = targetBase ? `${targetBase}/${relPath}` : relPath;
      const url = cpUrl(targetDrive, fullRel, false);

      const row = document.createElement("div");
      row.className = "upload-item";
      row.innerHTML = `
        <div class="upload-item-top">
          <span class="upload-item-name" title="${escapeAttr(relPath)}">${escapeHtml(relPath)}</span>
          <span class="upload-item-status">0%</span>
        </div>
        <div class="upload-bar-track"><div class="upload-bar-fill"></div></div>
      `;
      el.uploadList.prepend(row);
      const statusEl = row.querySelector(".upload-item-status");
      const fillEl = row.querySelector(".upload-bar-fill");

      const xhr = new XMLHttpRequest();
      const started = performance.now();

      xhr.upload.onprogress = (ev) => {
        if (!ev.lengthComputable) return;
        const pct = Math.round((ev.loaded / ev.total) * 100);
        const sec = Math.max(0.1, (performance.now() - started) / 1000);
        const speed = formatBytes(ev.loaded / sec) + "/s";
        fillEl.style.width = `${pct}%`;
        statusEl.textContent = `${pct}% · ${speed}`;
      };

      const done = (ok, msg) => {
        fillEl.style.width = "100%";
        fillEl.classList.add(ok ? "done" : "err");
        statusEl.textContent = msg;
        remaining--;
        if (remaining <= 0) {
          el.uploadPanelTitle.textContent = "Uploads complete";
          loadFolder();
          refreshUsage();
        } else {
          el.uploadPanelTitle.textContent = `Uploading ${remaining} file${remaining === 1 ? "" : "s"}…`;
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) done(true, "Done");
        else done(false, `Error ${xhr.status}`);
      };
      xhr.onerror = () => done(false, "Failed");

      xhr.open("PUT", url, true);
      xhr.withCredentials = true;
      xhr.send(file);
    }
  }

  el.uploadBtn.addEventListener("click", () => { closeNewMenu(); el.fileInput.click(); });
  el.uploadFolderBtn.addEventListener("click", () => { closeNewMenu(); el.folderInput.click(); });
  el.fileInput.addEventListener("change", () => {
    const entries = [...el.fileInput.files].map((f) => ({ file: f, relPath: f.name }));
    el.fileInput.value = "";
    uploadFiles(entries);
  });
  el.folderInput.addEventListener("change", () => {
    const entries = [...el.folderInput.files].map((f) => ({
      file: f,
      relPath: f.webkitRelativePath || f.name,
    }));
    el.folderInput.value = "";
    uploadFiles(entries);
  });
  el.uploadPanelClose.addEventListener("click", () => {
    el.uploadPanel.classList.add("hidden");
    el.uploadList.innerHTML = "";
  });

  // Drag & Drop (supports folders recursively)
  async function readEntry(entry, prefix = "") {
    if (entry.isFile) {
      return new Promise((resolve) => {
        entry.file((file) => resolve([{ file, relPath: prefix ? `${prefix}/${file.name}` : file.name }]), () => resolve([]));
      });
    }
    if (entry.isDirectory) {
      const reader = entry.createReader();
      const all = [];
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      while (true) {
        const batch = await new Promise((resolve) => reader.readEntries(resolve, () => resolve([])));
        if (!batch.length) break;
        for (const child of batch) {
          all.push(...(await readEntry(child, nextPrefix)));
        }
      }
      return all;
    }
    return [];
  }

  window.addEventListener("dragenter", (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    state.dragCounter++;
    const label = `${state.drive === "private" ? "Private" : "Public"}${state.path ? "/" + state.path : ""}`;
    el.dropTargetLabel.textContent = `into ${label}`;
    el.dropOverlay.classList.remove("hidden");
  });
  window.addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types?.includes("Files")) e.preventDefault();
  });
  window.addEventListener("dragleave", () => {
    state.dragCounter = Math.max(0, state.dragCounter - 1);
    if (state.dragCounter === 0) el.dropOverlay.classList.add("hidden");
  });
  window.addEventListener("drop", async (e) => {
    e.preventDefault();
    state.dragCounter = 0;
    el.dropOverlay.classList.add("hidden");
    const items = [...(e.dataTransfer?.items || [])];
    const entries = [];
    for (const it of items) {
      const we = it.webkitGetAsEntry?.();
      if (we) entries.push(...(await readEntry(we)));
      else {
        const f = it.getAsFile?.();
        if (f) entries.push({ file: f, relPath: f.name });
      }
    }
    uploadFiles(entries);
  });

  // --- Modals ---
  function showModal(modalEl) {
    document.querySelectorAll(".modal").forEach((m) => m.classList.add("hidden"));
    el.modalBackdrop.classList.remove("hidden");
    modalEl.classList.remove("hidden");
  }
  function closeModals() {
    el.modalBackdrop.classList.add("hidden");
    document.querySelectorAll(".modal").forEach((m) => m.classList.add("hidden"));
    el.previewBody.innerHTML = "";
  }
  document.querySelectorAll(".modal-close").forEach((b) => b.addEventListener("click", closeModals));
  el.modalBackdrop.addEventListener("click", (e) => { if (e.target === el.modalBackdrop) closeModals(); });
  document.addEventListener("keydown", (e) => {
    const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    const modalOpen = !el.modalBackdrop.classList.contains("hidden");
    if (e.key === "Escape") {
      if (modalOpen) closeModals();
      else clearSelection();
      closeContextMenu();
    }
    if (!modalOpen && !inInput && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      sortedFilteredItems().forEach((i) => state.selected.add(i.name));
      updateSelectionUI();
    }
    if (!modalOpen && !inInput && e.key === "Delete" && state.selected.size > 0) {
      e.preventDefault();
      openDeleteModal(getSelectedItems());
    }
    if (!el.previewModal.classList.contains("hidden")) {
      if (e.key === "ArrowLeft") el.previewPrev.click();
      if (e.key === "ArrowRight") el.previewNext.click();
    }
  });

  // Login modal
  let onLoginSuccess = null;
  function openLoginModal(cb = null) {
    onLoginSuccess = cb;
    el.loginError.classList.add("hidden");
    el.loginPass.value = "";
    showModal(el.loginModal);
    setTimeout(() => el.loginPass.focus(), 40);
  }
  el.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.loginError.classList.add("hidden");
    const ok = await login(el.loginUser.value.trim(), el.loginPass.value);
    if (ok) {
      closeModals();
      toast(`Signed in as ${state.user}`);
      if (onLoginSuccess) onLoginSuccess();
      else loadFolder();
    } else {
      el.loginError.textContent = "Invalid username or password.";
      el.loginError.classList.remove("hidden");
    }
  });

  el.authBtn.addEventListener("click", () => {
    if (state.user) logout();
    else openLoginModal();
  });

  // New folder & Rename (Prompt Modal)
  let promptHandler = null;
  function openPrompt({ title, label, value, submitText, onSubmit }) {
    el.promptTitle.textContent = title;
    el.promptLabel.textContent = label;
    el.promptInput.value = value || "";
    el.promptSubmit.textContent = submitText || "Save";
    el.promptError.classList.add("hidden");
    promptHandler = onSubmit;
    showModal(el.promptModal);
    setTimeout(() => { el.promptInput.focus(); el.promptInput.select(); }, 40);
  }
  el.promptForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = el.promptInput.value.trim();
    if (!val || val.includes("/") || val === "." || val === "..") {
      el.promptError.textContent = "Please enter a valid name (no slashes).";
      el.promptError.classList.remove("hidden");
      return;
    }
    try {
      await promptHandler(val);
      closeModals();
      loadFolder();
      refreshUsage();
    } catch (err) {
      el.promptError.textContent = err.message || "Operation failed.";
      el.promptError.classList.remove("hidden");
    }
  });

  el.mkdirBtn.addEventListener("click", () => {
    closeNewMenu();
    openPrompt({
      title: "New folder",
      label: "Folder name",
      submitText: "Create",
      onSubmit: async (name) => {
        const fd = new FormData();
        fd.append("act", "mkdir");
        fd.append("name", name);
        const res = await fetch(cpUrl(state.drive, state.path, true), {
          method: "POST",
          credentials: "same-origin",
          body: fd,
        });
        if (!res.ok) throw new Error(`Failed to create folder (${res.status})`);
        toast(`Created "${name}"`);
      },
    });
  });

  function openRenameModal(item) {
    openPrompt({
      title: "Rename",
      label: "New name",
      value: item.name,
      submitText: "Rename",
      onSubmit: async (newName) => {
        if (newName === item.name) return;
        const src = cpUrl(state.drive, itemRelPath(item), false);
        const dstRel = state.path ? `${state.path}/${newName}` : newName;
        const dst = `/${state.drive}/${encodePath(dstRel)}`;
        const res = await fetch(`${src}?move=${encodeURIComponent(dst)}`, {
          method: "POST",
          credentials: "same-origin",
        });
        if (!res.ok) throw new Error(`Rename failed (${res.status})`);
        toast(`Renamed to "${newName}"`);
      },
    });
  }

  // Move modal (supports 1 or multiple items)
  let moveItems = [];
  async function openMoveModal(items) {
    moveItems = Array.isArray(items) ? items : [items];
    if (!moveItems.length) return;
    state.moveTarget = { drive: state.drive, path: state.path };
    el.moveTitle.textContent = moveItems.length === 1
      ? `Move "${moveItems[0].name}"`
      : `Move ${moveItems.length} items`;
    el.moveError.classList.add("hidden");
    showModal(el.moveModal);
    await renderMoveBrowser();
  }

  async function renderMoveBrowser() {
    el.moveDriveTabs.innerHTML = "";
    const drives = state.user ? ["public", "private"] : ["public"];
    for (const d of drives) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `g-btn ${state.moveTarget.drive === d ? "g-btn-blue" : ""}`;
      b.textContent = d === "private" ? "Private" : "Public";
      b.onclick = () => { state.moveTarget = { drive: d, path: "" }; renderMoveBrowser(); };
      el.moveDriveTabs.appendChild(b);
    }

    el.movePath.textContent = `/${state.moveTarget.drive}${state.moveTarget.path ? "/" + state.moveTarget.path : ""}`;
    el.moveList.innerHTML = `<div class="move-row">Loading…</div>`;

    try {
      const movingNames = new Set(moveItems.map((m) => m.name));
      const items = await fetchDirItems(state.moveTarget.drive, state.moveTarget.path);
      const dirs = items.filter((i) => i.isDir && !(state.moveTarget.drive === state.drive && state.moveTarget.path === state.path && movingNames.has(i.name)));
      el.moveList.innerHTML = "";

      if (state.moveTarget.path) {
        const up = document.createElement("div");
        up.className = "move-row";
        up.innerHTML = `<span>↩</span><span>.. (Up one folder)</span>`;
        up.onclick = () => {
          const parts = state.moveTarget.path.split("/");
          parts.pop();
          state.moveTarget.path = parts.join("/");
          renderMoveBrowser();
        };
        el.moveList.appendChild(up);
      }

      if (!dirs.length && !state.moveTarget.path) {
        el.moveList.innerHTML = `<div class="move-row" style="color:var(--text-muted)">No subfolders</div>`;
      }
      for (const d of dirs) {
        const row = document.createElement("div");
        row.className = "move-row";
        row.innerHTML = `${iconSvg("folder")}<span class="truncate">${escapeHtml(d.name)}</span>`;
        row.querySelector("svg").style.width = "18px";
        row.querySelector("svg").style.height = "18px";
        row.onclick = () => {
          state.moveTarget.path = state.moveTarget.path ? `${state.moveTarget.path}/${d.name}` : d.name;
          renderMoveBrowser();
        };
        el.moveList.appendChild(row);
      }
    } catch (err) {
      el.moveList.innerHTML = `<div class="move-row">${escapeHtml(err.message)}</div>`;
    }
  }

  el.moveSubmit.addEventListener("click", async () => {
    if (!moveItems.length) return;
    el.moveError.classList.add("hidden");
    let moved = 0;
    for (const it of moveItems) {
      const src = cpUrl(state.drive, itemRelPath(it), false);
      const dstRel = state.moveTarget.path ? `${state.moveTarget.path}/${it.name}` : it.name;
      const dst = `/${state.moveTarget.drive}/${encodePath(dstRel)}`;
      const res = await fetch(`${src}?move=${encodeURIComponent(dst)}`, {
        method: "POST",
        credentials: "same-origin",
      });
      if (!res.ok) {
        el.moveError.textContent = `Move failed for "${it.name}" (${res.status})`;
        el.moveError.classList.remove("hidden");
        if (moved > 0) loadFolder();
        return;
      }
      moved++;
    }
    closeModals();
    clearSelection();
    toast(moved === 1 ? `Moved "${moveItems[0].name}"` : `Moved ${moved} items`);
    loadFolder();
  });

  // Delete modal (supports 1 or multiple items)
  let deleteTargets = [];
  function openDeleteModal(items) {
    deleteTargets = Array.isArray(items) ? items : [items];
    if (!deleteTargets.length) return;
    if (deleteTargets.length === 1) {
      const item = deleteTargets[0];
      el.confirmTitle.textContent = `Remove ${item.isDir ? "folder" : "file"}?`;
      el.confirmMessage.textContent = `Are you sure you want to permanently remove "${item.name}"?${item.isDir ? " Everything inside it will be deleted." : ""}`;
    } else {
      el.confirmTitle.textContent = `Remove ${deleteTargets.length} items?`;
      el.confirmMessage.textContent = `Are you sure you want to permanently remove ${deleteTargets.length} selected items? This cannot be undone.`;
    }
    showModal(el.confirmModal);
  }
  el.confirmSubmit.addEventListener("click", async () => {
    if (!deleteTargets.length) return;
    const list = [...deleteTargets];
    closeModals();
    let okCount = 0;
    let lastErr = 0;
    for (const item of list) {
      const url = cpUrl(state.drive, itemRelPath(item), false);
      const res = await fetch(`${url}?delete`, { method: "POST", credentials: "same-origin" });
      if (res.ok) okCount++;
      else lastErr = res.status;
    }
    clearSelection();
    if (okCount === list.length) {
      toast(okCount === 1 ? `Removed "${list[0].name}"` : `Removed ${okCount} items`);
    } else if (okCount > 0) {
      toast(`Removed ${okCount} of ${list.length} items (last error ${lastErr})`, true);
    } else {
      toast(`Delete failed (${lastErr})`, true);
    }
    loadFolder();
    refreshUsage();
  });

  // Bulk selection bar buttons
  el.selDownload.addEventListener("click", () => downloadItems(getSelectedItems()));
  el.selMove.addEventListener("click", () => openMoveModal(getSelectedItems()));
  el.selDelete.addEventListener("click", () => openDeleteModal(getSelectedItems()));
  el.selClear.addEventListener("click", clearSelection);

  // Desktop drag-to-select (marquee rectangle)
  (() => {
    let dragging = false;
    let active = false;
    let startX = 0, startY = 0;
    let baseSelection = new Set();

    el.browser.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest("button, a, input, select, .list-header")) return;
      dragging = true;
      active = false;
      startX = e.clientX;
      startY = e.clientY;
      baseSelection = (e.ctrlKey || e.metaKey || e.shiftKey) ? new Set(state.selected) : new Set();
    });

    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!active && Math.hypot(dx, dy) < 6) return;
      if (!active) {
        active = true;
        el.marqueeBox.classList.remove("hidden");
      }
      const left = Math.min(startX, e.clientX);
      const top = Math.min(startY, e.clientY);
      const width = Math.abs(dx);
      const height = Math.abs(dy);
      el.marqueeBox.style.left = `${left}px`;
      el.marqueeBox.style.top = `${top}px`;
      el.marqueeBox.style.width = `${width}px`;
      el.marqueeBox.style.height = `${height}px`;

      const right = left + width;
      const bottom = top + height;
      const next = new Set(baseSelection);
      el.fileContainer.querySelectorAll("[data-item-name]").forEach((node) => {
        const r = node.getBoundingClientRect();
        if (r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom) {
          next.add(node.dataset.itemName);
        }
      });
      state.selected = next;
      updateSelectionUI();
    });

    window.addEventListener("mouseup", (e) => {
      if (!dragging) return;
      dragging = false;
      if (active) {
        active = false;
        el.marqueeBox.classList.add("hidden");
        state.suppressClick = true;
        setTimeout(() => { state.suppressClick = false; }, 0);
      } else if (!e.target.closest("[data-item-name]") && !(e.ctrlKey || e.metaKey || e.shiftKey)) {
        clearSelection();
      }
    });
  })();

  // --- Controls ---
  el.navPublic.addEventListener("click", () => navigate("public", ""));
  el.navPrivate.addEventListener("click", () => navigate("private", ""));
  el.searchInput.addEventListener("input", (e) => { state.filter = e.target.value; renderItems(); });
  el.sortSelect.value = state.sort;
  el.sortSelect.addEventListener("change", (e) => {
    state.sort = e.target.value;
    localStorage.setItem("gc_sort", state.sort);
    renderItems();
  });

  function setView(v) {
    state.view = v;
    localStorage.setItem("gc_view", v);
    el.viewGrid.classList.toggle("active", v === "grid");
    el.viewList.classList.toggle("active", v === "list");
    renderItems();
  }
  el.viewGrid.addEventListener("click", () => setView("grid"));
  el.viewList.addEventListener("click", () => setView("list"));
  el.retryBtn.addEventListener("click", () => loadFolder());

  // Mobile sidebar
  function closeMobileSidebar() {
    el.sidebar.classList.remove("open");
    el.sidebarBackdrop.classList.add("hidden");
  }
  el.menuBtn.addEventListener("click", () => {
    el.sidebar.classList.toggle("open");
    el.sidebarBackdrop.classList.toggle("hidden");
  });
  el.sidebarBackdrop.addEventListener("click", closeMobileSidebar);

  window.addEventListener("popstate", () => {
    const { drive, path } = parseHash();
    navigate(drive, path, false);
  });

  // --- Boot ---
  async function init() {
    el.viewGrid.classList.toggle("active", state.view === "grid");
    el.viewList.classList.toggle("active", state.view === "list");
    await checkAuth();
    refreshUsage();
    setInterval(refreshUsage, 15000);
    const { drive, path } = parseHash();
    navigate(drive, path, false);
  }

  init();
})();
