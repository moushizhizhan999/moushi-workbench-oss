/* 全局「我的笔记」右侧可放大/缩小、可左/底/左下角拖拽缩放、支持笔记库保存/打开/新建/删除 */
(function () {
  const LS_KEY = "moushi_collect_notes_ui_v2";
  const st = {
    activeId: null,     // 当前正在编辑的笔记库 id（null = 未入库新草稿）
    title: "",
    notes: "",
    tagsText: "",
    libItems: [],
    showLib: false,
    open: false,
    wide: false,
    width: 420,
    height: 620,
    fontSize: 16,
  };

  let saveTimer = null;
  let rootEl = null;

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
  }

  function loadUiPrefs() {
    try {
      const raw = localStorage.getItem(LS_KEY) || localStorage.getItem("moushi_collect_notes_ui_v1");
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p.width === "number" && p.width >= 280 && p.width <= 980) st.width = p.width;
        if (typeof p.height === "number" && p.height >= 380 && p.height <= 980) st.height = p.height;
        if (typeof p.fontSize === "number" && p.fontSize >= 13 && p.fontSize <= 28) st.fontSize = p.fontSize;
        if (typeof p.notes === "string" && !st.notes) st.notes = p.notes;
        if (typeof p.tagsText === "string" && !st.tagsText) st.tagsText = p.tagsText;
        if (typeof p.title === "string" && !st.title) st.title = p.title;
        if (typeof p.activeId === "number") st.activeId = p.activeId;
      }
    } catch (_) {}
  }

  function saveUiPrefs() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        width: st.width,
        height: st.height,
        fontSize: st.fontSize,
        title: st.title,
        notes: st.notes,
        tagsText: st.tagsText,
        activeId: st.activeId,
      }));
    } catch (_) {}
  }

  function getTagList(rawStr) {
    const src = rawStr !== undefined ? rawStr : st.tagsText;
    const out = [];
    const seen = new Set();
    for (const m of String(src || "").matchAll(/#([^\s#@,，]+)/g)) {
      const t = m[1].trim();
      if (t && !seen.has(t)) { seen.add(t); out.push(t); }
    }
    if (!out.length && String(src || "").trim()) {
      for (const p of String(src).split(/[\s,，]+/)) {
        const t = p.replace(/^#+/, "").trim();
        if (t && !seen.has(t)) { seen.add(t); out.push(t); }
      }
    }
    return out;
  }

  function scheduleDraftSave(msgEl) {
    saveUiPrefs();
    if (msgEl) msgEl.textContent = "草稿暂存中…";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        await fetch("/api/collect-notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notes: st.notes, tags_text: st.tagsText }),
        });
        const el = document.getElementById("cnSaveStatus");
        if (el) el.textContent = st.activeId ? "已暂存（点保存更新）" : "草稿已暂存";
      } catch (_) {}
    }, 350);
  }

  async function syncFromServer() {
    try {
      const [draftRes, libRes] = await Promise.all([
        fetch("/api/collect-notes").then((x) => x.json()).catch(() => null),
        fetch("/api/collect-notes-lib").then((x) => x.json()).catch(() => null),
      ]);
      if (draftRes && draftRes.ok) {
        if (!st.activeId) {
          if (typeof draftRes.notes === "string") st.notes = draftRes.notes;
          if (typeof draftRes.tags_text === "string") st.tagsText = draftRes.tags_text;
        }
      }
      if (libRes && libRes.ok && Array.isArray(libRes.items)) {
        st.libItems = libRes.items;
        if (st.activeId && !st.libItems.some((x) => x.id === st.activeId)) {
          st.activeId = null;
        }
      }
      saveUiPrefs();
      render();
    } catch (_) {}
  }

  function notify(msg, type = "ok") {
    if (typeof window.toast === "function") window.toast(msg, type);
  }

  async function saveToLibrary() {
    if (!st.notes.trim() && !st.tagsText.trim() && !st.title.trim()) {
      notify("请先写点笔记或加几个标签再保存", "err");
      return;
    }
    try {
      const r = await fetch("/api/collect-notes-lib/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: st.activeId || 0,
          title: st.title.trim(),
          notes: st.notes,
          tags_text: st.tagsText,
        }),
      }).then((x) => x.json());
      if (r && r.ok && r.item) {
        const isNew = !st.activeId;
        st.activeId = r.item.id;
        st.title = r.item.title;
        st.libItems = r.items || st.libItems;
        saveUiPrefs();
        render();
        const el = document.getElementById("cnSaveStatus");
        if (el) el.textContent = "已存进笔记库 ✓";
        notify(isNew ? `✓ 已新建并保存：「${r.item.title}」` : `✓ 已更新保存：「${r.item.title}」`);
      } else {
        notify((r && r.error) || "保存失败", "err");
      }
    } catch (e) {
      notify("保存失败：" + (e.message || e), "err");
    }
  }

  function newNote() {
    st.activeId = null;
    st.title = "";
    st.notes = "";
    st.tagsText = "";
    st.showLib = false;
    saveUiPrefs();
    render();
    scheduleDraftSave(document.getElementById("cnSaveStatus"));
    document.getElementById("cnTitleInput")?.focus();
    notify("已新建空白笔记，写完点「💾 保存」存入笔记库");
  }

  function openLibItem(id) {
    const item = st.libItems.find((x) => x.id === Number(id));
    if (!item) return;
    st.activeId = item.id;
    st.title = item.title || "";
    st.notes = item.notes || "";
    st.tagsText = item.tags_text || "";
    st.showLib = false;
    saveUiPrefs();
    render();
    const el = document.getElementById("cnSaveStatus");
    if (el) el.textContent = "已打开 ✓";
    notify(`已打开：「${item.title}」`);
  }

  async function deleteLibItem(id) {
    const item = st.libItems.find((x) => x.id === Number(id));
    if (!item) return;
    if (!confirm(`确定删除笔记「${item.title}」吗？删除后无法恢复。`)) return;
    try {
      const r = await fetch("/api/collect-notes-lib/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      }).then((x) => x.json());
      if (r && r.ok) {
        st.libItems = r.items || [];
        if (st.activeId === item.id) {
          st.activeId = null;
          st.title = "";
          st.notes = "";
          st.tagsText = "";
        }
        saveUiPrefs();
        render();
        notify(`已删除笔记：「${item.title}」`);
      }
    } catch (e) {
      notify("删除失败：" + (e.message || e), "err");
    }
  }

  async function exportToSelfTopic(src = null) {
    if (typeof window.showOssLockedModal === "function") {
      window.showOssLockedModal("选题（待整理→待拍摄）", "pro");
      return;
    }
    const rawTitle = String((src ? src.title : st.title) || "").trim();
    const rawNotes = String((src ? src.notes : st.notes) || "").trim();
    const rawTags = String((src ? src.tags_text : st.tagsText) || "").trim();
    if (!rawTitle && !rawNotes && !rawTags) {
      notify("请先写点笔记标题或内容再导出", "err");
      return;
    }
    const firstLine = rawNotes.split(/\n+/).map((l) => l.replace(/^[-•*]\s*/, "").trim()).find(Boolean) || "我的笔记自建选题";
    const finalTitle = (rawTitle || firstLine).slice(0, 48);
    const bodyParts = [];
    if (rawNotes) bodyParts.push(rawNotes);
    if (rawTags) bodyParts.push(rawTags);
    const contentText = bodyParts.join("\n\n").trim();
    try {
      const r = await fetch("/api/topics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: finalTitle,
          topic_type: "self",
          status: "pending_sort",
          content_text: contentText,
          summary: "来源：我的笔记",
        }),
      }).then((x) => x.json());
      if (r && r.ok) {
        if (typeof window.refreshSummary === "function") await window.refreshSummary();
        const el = document.getElementById("cnSaveStatus");
        if (el) el.textContent = "已导到自建选题 ✓";
        notify(`✓ 已导出为自建选题（待整理）：「${finalTitle}」`);
      } else {
        notify((r && r.error) || "导出失败", "err");
      }
    } catch (e) {
      notify("导出失败：" + (e.message || e), "err");
    }
  }

  let recState = { recording: false, busy: false, mr: null, stream: null, chunks: [], sec: 0, timer: null, mime: "" };

  function syncRecBtnUi() {
    const btn = document.getElementById("cnBtnRec");
    if (!btn) return;
    if (recState.busy) {
      btn.disabled = true;
      btn.classList.remove("is-recording");
      btn.textContent = "⏳ 识别中…";
    } else if (recState.recording) {
      btn.disabled = false;
      btn.classList.add("is-recording");
      const mm = String(Math.floor(recState.sec / 60)).padStart(2, "0");
      const ss = String(recState.sec % 60).padStart(2, "0");
      btn.textContent = `⏹ ${mm}:${ss} 停止识字`;
    } else {
      btn.disabled = false;
      btn.classList.remove("is-recording");
      btn.textContent = "🎙 录音";
    }
  }

  function stopRecStream() {
    clearInterval(recState.timer);
    recState.timer = null;
    try { recState.stream?.getTracks?.().forEach((t) => t.stop()); } catch (_) {}
    recState.stream = null;
    recState.mr = null;
  }

  async function toggleVoiceRecord() {
    if (recState.busy) return;
    if (recState.recording && recState.mr) {
      recState.recording = false;
      recState.busy = true;
      syncRecBtnUi();
      try { recState.mr.stop(); } catch (_) {
        stopRecStream();
        recState.busy = false;
        syncRecBtnUi();
      }
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      notify("当前浏览器不支持录音，请用 ego lite / Chrome 打开", "err");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const pickMime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => {
        try { return MediaRecorder.isTypeSupported(m); } catch (_) { return false; }
      }) || "";
      const mr = pickMime ? new MediaRecorder(stream, { mimeType: pickMime }) : new MediaRecorder(stream);
      recState = { recording: true, busy: false, mr, stream, chunks: [], sec: 0, timer: null, mime: pickMime || mr.mimeType || "audio/webm" };
      mr.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) recState.chunks.push(ev.data); };
      mr.onstop = async () => {
        const mime = recState.mime || "audio/webm";
        const blob = new Blob(recState.chunks, { type: mime });
        stopRecStream();
        if (blob.size < 512) {
          recState.busy = false;
          syncRecBtnUi();
          notify("录音时间太短，请重录一次", "err");
          return;
        }
        try {
          const b64 = await new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result || ""));
            fr.onerror = () => reject(new Error("读取录音失败"));
            fr.readAsDataURL(blob);
          });
          const statusEl = document.getElementById("cnSaveStatus");
          if (statusEl) statusEl.textContent = "本机离线识字中…";
          const r = await fetch("/api/audio-transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audio_base64: b64, mime }),
          }).then((x) => x.json());
          if (r && r.ok && r.text) {
            const cleanTxt = String(r.text).trim();
            st.notes = st.notes.trim() ? `${st.notes.trim()}\n${cleanTxt}` : cleanTxt;
            render();
            scheduleDraftSave(document.getElementById("cnSaveStatus"));
            notify(`✓ 已识别录音文字（${cleanTxt.length} 字）并填入正文`);
          } else {
            notify((r && r.error) || "未识别到清晰文字", "err");
            if (statusEl) statusEl.textContent = "识别未成功";
          }
        } catch (e) {
          notify("识别出错：" + (e.message || e), "err");
        } finally {
          recState.busy = false;
          syncRecBtnUi();
        }
      };
      mr.start(250);
      recState.timer = setInterval(() => { recState.sec += 1; syncRecBtnUi(); }, 1000);
      syncRecBtnUi();
      notify("🎙 正在录音，说完再点一次按钮停止并自动识字");
    } catch (e) {
      stopRecStream();
      recState.recording = false;
      recState.busy = false;
      syncRecBtnUi();
      notify("未获取到麦克风权限，请在浏览器地址栏允许后再试", "err");
    }
  }

  function addTag(raw) {
    const clean = String(raw || "").replace(/^#+/, "").trim();
    if (!clean) return false;
    if (getTagList().includes(clean)) {
      notify(`「#${clean}」已在我的笔记里`);
      return false;
    }
    st.tagsText = st.tagsText.trim() ? `${st.tagsText.trim()} #${clean}` : `#${clean}`;
    render();
    scheduleDraftSave(document.getElementById("cnSaveStatus"));
    notify(`✓ 已收进我的笔记标签：#${clean}`);
    return true;
  }

  function addTagsBatch(list) {
    let added = 0;
    const cur = new Set(getTagList());
    const parts = [];
    for (const raw of list || []) {
      const clean = String(raw || "").replace(/^#+/, "").trim();
      if (!clean || cur.has(clean)) continue;
      cur.add(clean);
      parts.push(`#${clean}`);
      added += 1;
    }
    if (!added) {
      notify("这些标签都已经收在我的笔记里了");
      return 0;
    }
    st.tagsText = st.tagsText.trim() ? `${st.tagsText.trim()} ${parts.join(" ")}` : parts.join(" ");
    render();
    scheduleDraftSave(document.getElementById("cnSaveStatus"));
    notify(`✓ 已批量收进 ${added} 个标签`);
    return added;
  }

  function removeTag(t) {
    const escRe = String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(^|\\s)#?${escRe}(?=\\s|$)`, "g");
    st.tagsText = st.tagsText.replace(re, " ").replace(/[ \t]{2,}/g, " ").trim();
    render();
    scheduleDraftSave(document.getElementById("cnSaveStatus"));
  }

  function appendNote(line) {
    const txt = String(line || "").trim();
    if (!txt) return;
    st.notes = st.notes.trim() ? `${st.notes.trim()}\n- ${txt}` : `- ${txt}`;
    render();
    scheduleDraftSave(document.getElementById("cnSaveStatus"));
    notify("✓ 已记入「我的笔记」");
  }

  function ensureDom() {
    if (rootEl && rootEl.isConnected) return rootEl;
    rootEl = document.createElement("div");
    rootEl.id = "cnGlobalRoot";
    rootEl.innerHTML = `
      <button class="cn-mini-tab" id="cnMiniTab" title="展开「我的笔记」（全工作台随时可用）">
        <span class="cn-mini-icon">📝</span>
        <span class="cn-mini-label">我的笔记</span>
        <span class="cn-mini-cnt" id="cnMiniCnt">0</span>
      </button>

      <aside class="cn-panel hidden" id="cnPanel">
        <div class="cn-resizer-l" id="cnResizerL" title="按住左右拖动，调整宽度"></div>
        <div class="cn-resizer-b" id="cnResizerB" title="按住上下拖动，调整高度"></div>
        <div class="cn-resizer-bl" id="cnResizerBL" title="按住左下角斜向拖动，同时调整宽高"></div>

        <div class="cn-head">
          <div style="min-width:0;">
            <div class="cn-title">📝 我的笔记</div>
            <span class="cn-shared-badge">全站共用</span>
          </div>
          <div class="cn-head-btns">
            <button class="btn btn-xs" id="cnBtnFontDec" type="button" title="缩小笔记字号">A−</button>
            <button class="btn btn-xs" id="cnBtnFontInc" type="button" title="放大笔记字号">A+</button>
            <button class="btn btn-xs" id="cnBtnWide" title="一键放大到宽屏 / 还原">⤢ 放大</button>
            <button class="btn btn-xs" id="cnBtnMini" title="缩小成侧边竖条">− 缩小</button>
          </div>
        </div>

        <div class="cn-lib-bar">
          <input class="cn-title-input" id="cnTitleInput" placeholder="笔记标题（留空自动命名）…" />
          <button class="btn btn-xs btn-primary" id="cnBtnSave" title="保存到本机「我的笔记」库">💾 保存</button>
          <button class="btn btn-xs" id="cnBtnExportTopic" style="opacity:0.65;border-style:dashed;color:#B7BDC6;" title="完整版功能：导出到选题库（自建选题 · 待整理）">🔒 导自建选题</button>
          <button class="btn btn-xs" id="cnBtnNew" title="清空当前编辑区，新建一份笔记">+ 新建</button>
          <button class="btn btn-xs" id="cnBtnLib" title="打开 / 删除已保存的笔记">📂 笔记库 (<span id="cnLibCnt">0</span>) ▾</button>
        </div>

        <div class="cn-lib-drawer hidden" id="cnLibDrawer"></div>

        <div class="cn-note-wrap">
          <div class="cn-label-row">
            <span>正文内容 <span id="cnActiveTag" class="cn-active-flag"></span></span>
            <div style="display:flex;align-items:center;gap:6px;">
              <button class="btn btn-xs cn-rec-btn" id="cnBtnRec" type="button" title="点击开始录音，再点停止自动走本机 0 元离线识字">🎙 录音</button>
              <span class="cn-save-status" id="cnSaveStatus">草稿自动暂存</span>
            </div>
          </div>
          <textarea class="cn-textarea" id="cnNoteInput" placeholder="逛视频、看爆款时把灵感、金句、要抄的开头都记这里…&#10;也可以直接点右上「🎙 录音」口述，停录后本机 0 元自动转成简体中文。&#10;&#10;写完记得点上方「💾 保存」存进笔记库。"></textarea>
        </div>

        <div class="cn-tags-box">
          <div class="cn-label-row" style="margin-bottom:0;">
            <span>🏷 我收集的标签（<span id="cnTagCount">0</span>）</span>
            <div style="display:flex;gap:5px;">
              <button class="btn btn-xs btn-primary" id="cnBtnCopyTags">复制全部</button>
              <button class="btn btn-xs btn-danger" id="cnBtnClearTags">清空</button>
            </div>
          </div>
          <textarea class="cn-tags-textarea" id="cnTagsInput" placeholder="直接打字或粘贴标签，如：#ai #口播 #效率工具&#10;点「全网找爆款」或「同步抖音收藏」的 #标签 + 也会填进来。"></textarea>
          <div class="cn-pills-row" id="cnPillsRow"></div>
        </div>
      </aside>
    `;
    document.body.appendChild(rootEl);

    document.getElementById("cnMiniTab").addEventListener("click", () => { st.open = true; render(); });
    document.getElementById("cnBtnMini").addEventListener("click", () => { st.open = false; st.wide = false; render(); });
    document.getElementById("cnBtnWide").addEventListener("click", () => { st.wide = !st.wide; render(); });
    document.getElementById("cnBtnFontDec").addEventListener("click", () => {
      st.fontSize = Math.max(13, (Number(st.fontSize) || 16) - 2);
      saveUiPrefs();
      render();
      const s = document.getElementById("cnSaveStatus");
      if (s) s.textContent = `字号 ${st.fontSize}px`;
    });
    document.getElementById("cnBtnFontInc").addEventListener("click", () => {
      st.fontSize = Math.min(28, (Number(st.fontSize) || 16) + 2);
      saveUiPrefs();
      render();
      const s = document.getElementById("cnSaveStatus");
      if (s) s.textContent = `字号 ${st.fontSize}px`;
    });
    document.getElementById("cnBtnSave").addEventListener("click", saveToLibrary);
    document.getElementById("cnBtnExportTopic").addEventListener("click", () => exportToSelfTopic(null));
    document.getElementById("cnBtnRec").addEventListener("click", toggleVoiceRecord);
    document.getElementById("cnBtnNew").addEventListener("click", newNote);
    document.getElementById("cnBtnLib").addEventListener("click", () => {
      st.showLib = !st.showLib;
      renderLibDrawer();
    });
    document.getElementById("cnTitleInput").addEventListener("input", (e) => {
      st.title = e.target.value;
      saveUiPrefs();
    });
    document.getElementById("cnNoteInput").addEventListener("input", (e) => {
      st.notes = e.target.value;
      scheduleDraftSave(document.getElementById("cnSaveStatus"));
    });
    document.getElementById("cnTagsInput").addEventListener("input", (e) => {
      st.tagsText = e.target.value;
      updateTagsOnly();
      scheduleDraftSave(document.getElementById("cnSaveStatus"));
    });
    document.getElementById("cnBtnCopyTags").addEventListener("click", () => {
      const txt = st.tagsText.trim();
      if (!txt) return notify("还没有收集标签");
      if (typeof window.copyText === "function") window.copyText(txt);
      else navigator.clipboard?.writeText(txt);
      notify("已复制全部标签：" + txt);
    });
    document.getElementById("cnBtnClearTags").addEventListener("click", () => {
      st.tagsText = "";
      render();
      scheduleDraftSave(document.getElementById("cnSaveStatus"));
      notify("已清空收集的标签");
    });

    // 左边缘 / 底边缘 / 左下角 三向拖拽缩放
    const panel = document.getElementById("cnPanel");
    const rL = document.getElementById("cnResizerL");
    const rB = document.getElementById("cnResizerB");
    const rBL = document.getElementById("cnResizerBL");
    let dragMode = "";
    let sX = 0, sY = 0, sW = 360, sH = 540;
    const startDrag = (mode, el) => (e) => {
      dragMode = mode;
      sX = e.clientX;
      sY = e.clientY;
      const rect = panel.getBoundingClientRect();
      sW = rect.width;
      sH = rect.height;
      el.classList.add("dragging");
      if (mode === "x" || mode === "xy") st.wide = false;
      e.preventDefault();
    };
    rL.addEventListener("mousedown", startDrag("x", rL));
    rB.addEventListener("mousedown", startDrag("y", rB));
    rBL.addEventListener("mousedown", startDrag("xy", rBL));
    window.addEventListener("mousemove", (e) => {
      if (!dragMode) return;
      if (dragMode === "x" || dragMode === "xy") {
        st.width = Math.max(280, Math.min(760, Math.round(sW + (sX - e.clientX))));
        panel.style.width = `${st.width}px`;
      }
      if (dragMode === "y" || dragMode === "xy") {
        st.height = Math.max(380, Math.min(Math.max(460, window.innerHeight - 86), Math.round(sH + (e.clientY - sY))));
        panel.style.height = `${st.height}px`;
      }
    });
    window.addEventListener("mouseup", () => {
      if (!dragMode) return;
      dragMode = "";
      rL.classList.remove("dragging");
      rB.classList.remove("dragging");
      rBL.classList.remove("dragging");
      saveUiPrefs();
      render();
    });

    return rootEl;
  }

  function renderLibDrawer() {
    const dr = document.getElementById("cnLibDrawer");
    const btnLib = document.getElementById("cnBtnLib");
    if (btnLib) btnLib.innerHTML = `📂 笔记库 (<span id="cnLibCnt">${st.libItems.length}</span>) ${st.showLib ? "▴" : "▾"}`;
    if (!dr) return;
    dr.classList.toggle("hidden", !st.showLib);
    if (!st.showLib) return;
    if (!st.libItems.length) {
      dr.innerHTML = `<div class="cn-empty-hint" style="padding:8px 4px;">笔记库还是空的，写好后点「💾 保存」就会出现在这里。</div>`;
      return;
    }
    dr.innerHTML = st.libItems.map((it) => {
      const tc = getTagList(it.tags_text).length;
      const isCur = st.activeId === it.id;
      return `
        <div class="cn-lib-item ${isCur ? "active" : ""}">
          <div class="cn-lib-meta" data-cnopen="${it.id}" title="点此打开继续编辑">
            <div class="cn-lib-title">${isCur ? "● " : ""}${esc(it.title)}</div>
            <div class="cn-lib-sub">${tc ? `标签 ${tc} 个 · ` : ""}${esc(String(it.updated_at || "").slice(5, 16))}</div>
          </div>
          <div class="cn-lib-actions">
            <button class="btn btn-xs" data-cnexport="${it.id}" style="border-color:rgba(223,186,116,0.5);color:#F7E3B5;" title="直接导出到选题库的「自建选题」">导出</button>
            <button class="btn btn-xs" data-cnopen="${it.id}">打开</button>
            <button class="btn btn-xs btn-danger" data-cndel="${it.id}">删除</button>
          </div>
        </div>
      `;
    }).join("");
    dr.querySelectorAll("[data-cnexport]").forEach((el) =>
      el.addEventListener("click", () => {
        const hit = st.libItems.find((x) => x.id === Number(el.dataset.cnexport));
        if (hit) exportToSelfTopic(hit);
      })
    );
    dr.querySelectorAll("[data-cnopen]").forEach((el) =>
      el.addEventListener("click", () => openLibItem(Number(el.dataset.cnopen)))
    );
    dr.querySelectorAll("[data-cndel]").forEach((el) =>
      el.addEventListener("click", () => deleteLibItem(Number(el.dataset.cndel)))
    );
  }

  function updateTagsOnly() {
    const list = getTagList();
    const miniCnt = document.getElementById("cnMiniCnt");
    const tagCnt = document.getElementById("cnTagCount");
    if (miniCnt) miniCnt.textContent = String(list.length);
    if (tagCnt) tagCnt.textContent = String(list.length);
    const pillsRow = document.getElementById("cnPillsRow");
    if (!pillsRow) return;
    if (!list.length) {
      pillsRow.innerHTML = `<span class="cn-empty-hint">点视频里的 #标签 + 或直接打字都会出现在这里</span>`;
      return;
    }
    pillsRow.innerHTML = list.map((t) => `
      <span class="cn-pill">#${esc(t)}<button data-cnrm="${esc(t)}" title="移除">×</button></span>
    `).join("");
    pillsRow.querySelectorAll("[data-cnrm]").forEach((b) =>
      b.addEventListener("click", () => removeTag(b.dataset.cnrm))
    );
  }

  function render() {
    ensureDom();
    const tab = document.getElementById("cnMiniTab");
    const panel = document.getElementById("cnPanel");
    const btnWide = document.getElementById("cnBtnWide");
    const titleEl = document.getElementById("cnTitleInput");
    const noteEl = document.getElementById("cnNoteInput");
    const tagsEl = document.getElementById("cnTagsInput");
    const activeFlag = document.getElementById("cnActiveTag");

    if (tab) tab.classList.toggle("hidden", st.open);
    if (panel) {
      panel.classList.toggle("hidden", !st.open);
      const w = st.wide ? Math.min(920, Math.round(window.innerWidth * 0.72)) : st.width;
      panel.style.width = `${Math.max(320, w)}px`;
      panel.style.height = st.wide ? `${Math.max(520, window.innerHeight - 92)}px` : `${Math.max(480, Math.min(st.height, window.innerHeight - 92))}px`;
    }
    const fs = Math.max(13, Math.min(28, Number(st.fontSize) || 16));
    if (noteEl) { noteEl.style.fontSize = `${fs}px`; noteEl.style.lineHeight = "1.65"; }
    if (titleEl) { titleEl.style.fontSize = `${Math.max(14, Math.min(20, fs - 1))}px`; }
    if (btnWide) btnWide.textContent = st.wide ? "⤡ 还原" : "⤢ 放大";
    if (titleEl && titleEl.value !== st.title) titleEl.value = st.title;
    if (noteEl && noteEl.value !== st.notes) noteEl.value = st.notes;
    if (tagsEl && tagsEl.value !== st.tagsText) tagsEl.value = st.tagsText;
    if (activeFlag) activeFlag.textContent = st.activeId ? "· 正在编辑已存笔记" : "· 新笔记（未入库）";
    renderLibDrawer();
    updateTagsOnly();
  }

  window.WBCollectNotes = {
    open() { st.open = true; render(); },
    collapse() { st.open = false; st.wide = false; render(); },
    toggle() { st.open = !st.open; render(); },
    addTag,
    addTagsBatch,
    appendNote,
    getTagList,
    saveToLibrary,
    newNote,
    isSaved(t) {
      const clean = String(t || "").replace(/^#+/, "").trim();
      return Boolean(clean && getTagList().includes(clean));
    },
  };

  function boot() {
    loadUiPrefs();
    render();
    syncFromServer();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
