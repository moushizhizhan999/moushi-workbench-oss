/* Creator Workbench — Core State, Router, Shell, Modals & AI Drawer */

window.WB = {
  module: "radar",     // radar | edit | ops | vault
  page: "intelligence", // intelligence | trends | research | creation | creators | archive | editor | vault-home
  platformFilter: "全部平台",
  platformTreeOpen: false,
  openGroups: { radar: true, vault: false, skills: false },
  summary: null,
  settings: null,
  aiOpen: false,
  aiBind: null, // { type: 'material'|'creator'|'topic', id, label }
  aiRefs: [],   // [{ type, id, ref, label }]
  aiSkill: null, // { name, description }
  aiSkillsCache: [],
  aiSending: false,
  aiHistory: [
    {
      role: "assistant",
      meta: "系统提示",
      text: "你好！当前默认走「本地 0 元规则引擎」，不烧 API 费用。\n点击任何素材、对标账号或选题上的「绑定助手」即可带上全文上下文；如需接入真实大模型，点左下角「设置」填写兼容 OpenAI 的接口地址与 Key（含本机 Ollama）。",
    },
  ],
  editorTopicId: null,
  editorMaterialId: null,
  editorMode: "write", // write | transcript
  editorRightTab: "player", // player | breakdown | comments | opening | tags | notes | visual
  radarSubTab: "trends", // trends | research
  researchReportId: null,
  selectedCreatorId: null,
  selectedArchiveId: null,
  logTimer: null,
};

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtDur(sec) {
  const n = Math.max(0, Math.round(Number(sec) || 0));
  if (!n) return "";
  const m = Math.floor(n / 60);
  const s = n % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function fmtLikes(n) {
  if (n === null || n === undefined || n === "") return "";
  const v = Number(n);
  if (Number.isNaN(v)) return "";
  if (v >= 10000) return `${(v / 10000).toFixed(1)}万 赞`;
  return `${v} 赞`;
}

function platColor(plat) {
  const map = {
    "抖音": "#1F1F1F",
    "B站": "#00A1D6",
    "小红书": "#FF2442",
    "YouTube": "#FF0000",
    "公众号": "#07C160",
    "视频号": "#F59E0B",
    "X": "#18181B",
  };
  return map[plat] || "#52525B";
}

function platCode(plat) {
  const map = {
    "抖音": "抖", "B站": "B", "小红书": "书", "YouTube": "Y",
    "公众号": "公", "视频号": "视", "X": "X",
  };
  return map[plat] || (plat || "?")[0];
}

function toast(msg, kind = "") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = msg;
  document.getElementById("toastStack").appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

function openModal({ title, bodyHtml, footHtml = "", wide = false, onMount = null }) {
  const mask = document.getElementById("modalMask");
  const card = document.getElementById("modalCard");
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = bodyHtml;
  document.getElementById("modalFoot").innerHTML = footHtml;
  card.classList.toggle("wide", !!wide);
  card.style.maxWidth = "";
  mask.classList.remove("hidden");
  if (onMount) onMount();
}

function closeModal() {
  document.getElementById("modalMask").classList.add("hidden");
}

function prettyTitle(raw) {
  let s = String(raw || "").trim();
  if (/^copy_[0-9A-Fa-f-]{12,}$/.test(s)) return `本机实拍原片（${s.slice(5, 13)}）`;
  s = s.replace(/_\d{12,22}$/, "");
  s = s.replace(/_[A-Za-z0-9]{2,6}_[A-Za-z0-9_-]{6,}$/, "");
  s = s.replace(/_[A-Za-z0-9]{8,14}$/, "");
  s = s.replace(/^ep(\d+)_part(\d+)$/i, "第 $1 期实拍片段 $2");
  return s || raw;
}

function cleanSummary(raw) {
  return String(raw || "")
    .replace(/Article ID:\s*[A-Za-z0-9_-]+/gi, "")
    .replace(/(实拍时长|视频时长|时长)[:：]\s*[\d.]+\s*秒\s*[｜|]?\s*/g, "")
    .replace(/(日期|状态|来源|字数)[:：][^｜|\s]+\s*[｜|]?\s*/g, "")
    .replace(/[#>*`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function onThumbError(el) {
  const box = el && el.parentElement;
  if (box) box.classList.add("thumb-failed");
  if (el) el.remove();
}

function thumbHtml(m, extraStyle = "") {
  const bgMap = {
    "抖音": "linear-gradient(135deg,#E2E8F0,#CBD5E1)",
    "B站": "linear-gradient(135deg,#E0F2FE,#BAE6FD)",
    "小红书": "linear-gradient(135deg,#FFE4E6,#FECDD3)",
    "YouTube": "linear-gradient(135deg,#FEE2E2,#FECACA)",
    "公众号": "linear-gradient(135deg,#DCFCE7,#BBF7D0)",
    "视频号": "linear-gradient(135deg,#FEF3C7,#FDE68A)",
  };
  const dur = fmtDur(m.duration_sec);
  const bg = bgMap[m.platform] || "linear-gradient(135deg,#F1F5F9,#E2E8F0)";
  const isAudioOnly = /\.(m4a|mp3|wav|aac|ogg|flac)$/i.test(String(m.video_path || ""));
  const coverUrl = String(m.cover_path || "").trim();
  const hasRemoteCover = /^https?:\/\//i.test(coverUrl) || coverUrl.startsWith("/api/");
  const img = hasRemoteCover
    ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(coverUrl)}" alt="" onerror="onThumbError(this)" />`
    : (m.has_video && m.video_path && !isAudioOnly
        ? `<img loading="lazy" src="/api/thumb?path=${encodeURIComponent(m.video_path)}" alt="" onerror="onThumbError(this)" />`
        : "");
  const placeholder = (hasRemoteCover || (m.has_video && !isAudioOnly))
    ? `<span class="thumb-type-ico thumb-fallback" aria-hidden="true" style="opacity:0.25;">▶</span>`
    : `<span class="thumb-type-ico thumb-fallback" aria-hidden="true">${isAudioOnly ? "♪" : "▶"}</span>`;
  return `<div class="feed-thumb" style="background:${bg};${extraStyle}">${placeholder}${img}<span class="plat-tag">${esc(platCode(m.platform))}</span>${dur ? `<span class="dur">${dur}</span>` : ""}</div>`;
}

function renderMarkdown(md) {
  const lines = String(md || "").replace(/\r/g, "").split("\n");
  const out = [];
  let inList = false;
  let listTag = "ul";
  let inCode = false;
  let codeBuf = [];
  let inTable = false;
  const closeList = () => { if (inList) { out.push(`</${listTag}>`); inList = false; } };
  const closeTable = () => { if (inTable) { out.push("</tbody></table></div>"); inTable = false; } };
  const inline = (t) =>
    esc(t)
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
        const safe = /^(https?:|\/|#)/i.test(url);
        return safe ? `<a href="${url}" target="_blank" rel="noopener">${label}</a>` : `<span class="text-sub">${label}</span>`;
      })
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const tr = raw.trim();
    if (tr.startsWith("```")) {
      closeList(); closeTable();
      if (!inCode) { inCode = true; codeBuf = []; }
      else { out.push(`<pre class="md-code"><code>${esc(codeBuf.join("\n"))}</code></pre>`); inCode = false; codeBuf = []; }
      continue;
    }
    if (inCode) { codeBuf.push(raw); continue; }
    if (/Disagreement:\s*\[/.test(tr)) {
      closeList(); closeTable();
      const idx = tr.indexOf("[");
      try {
        const arr = JSON.parse(tr.slice(idx));
        if (Array.isArray(arr)) {
          const summary = arr.map((x) => `${esc(x.dim || "?")}: ${esc(x.a ?? x.score_a ?? "—")} vs ${esc(x.b ?? x.score_b ?? "—")}`).join(" · ");
          out.push(`<div class="info-box-analysis"><b>盲评差异：</b>${summary || "无差异"}</div>`);
          continue;
        }
      } catch (_) {}
    }
    if (tr.startsWith("|") && tr.endsWith("|") && tr.includes("|")) {
      closeList();
      const cells = tr.slice(1, -1).split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      if (!inTable) {
        inTable = true;
        out.push(`<div class="table-scroll"><table class="data-table md-table"><thead><tr>${cells.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>`);
      } else {
        out.push(`<tr>${cells.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`);
      }
      continue;
    }
    closeTable();
    if (!tr) {
      closeList();
      continue;
    }
    if (/^---+$/.test(tr)) {
      closeList();
      out.push("<hr/>");
    } else if (tr.startsWith("### ")) {
      closeList();
      out.push(`<h3>${inline(tr.slice(4))}</h3>`);
    } else if (tr.startsWith("## ")) {
      closeList();
      out.push(`<h2>${inline(tr.slice(3))}</h2>`);
    } else if (tr.startsWith("# ")) {
      closeList();
      out.push(`<h1>${inline(tr.slice(2))}</h1>`);
    } else if (tr.startsWith("> ")) {
      closeList();
      out.push(`<blockquote>${inline(tr.slice(2))}</blockquote>`);
    } else if (/^[-*]\s+/.test(tr)) {
      if (!inList || listTag !== "ul") { closeList(); out.push("<ul>"); inList = true; listTag = "ul"; }
      out.push(`<li>${inline(tr.replace(/^[-*]\s+/, ""))}</li>`);
    } else if (/^\d+\.\s+/.test(tr)) {
      if (!inList || listTag !== "ol") { closeList(); out.push("<ol>"); inList = true; listTag = "ol"; }
      out.push(`<li>${inline(tr.replace(/^\d+\.\s+/, ""))}</li>`);
    } else {
      closeList();
      out.push(`<p>${inline(tr)}</p>`);
    }
  }
  closeList(); closeTable();
  if (inCode) out.push(`<pre class="md-code"><code>${esc(codeBuf.join("\n"))}</code></pre>`);
  return out.join("\n");
}

function bindAI(type, id, label) {
  WB.aiBind = { type, id, label };
  if (!WB.aiOpen) {
    WB.aiOpen = true;
    document.getElementById("aiDrawer").classList.remove("hidden");
  }
  // Auto-collapse secondary sidebar in editor 3-pane mode to avoid crowding on laptop screens
  if (WB.page === "editor") {
    document.getElementById("sidebar").classList.add("collapsed");
  }
  renderAIDrawer();
  document.getElementById("aiInput").focus();
}

function distillCreatorVoice(creatorId, creatorName) {
  WB.aiSkill = {
    name: "huashu-nuwa",
    description: "女娲造人：蒸馏对标博主思维框架与表达口吻",
  };
  bindAI("creator", creatorId, `对标账号 · ${creatorName}`);
  const inp = document.getElementById("aiInput");
  if (inp) {
    inp.value = `请使用 huashu-nuwa（女娲造人）方法，基于【${creatorName}】已收录的全部真实逐字稿，蒸馏出 TA 的人物口吻与讲稿框架：\n1）高频口癖、断句节奏与句式特点\n2）开头 3 秒抓人的钩子套路\n3）中段论证/举例子/情绪推进方式\n4）结尾定调与互动收口\n\n蒸馏完后，直接用 TA 的风格帮我仿写 1 条口播草稿（不要 AI 腔，像本人直拍聊天）。\n我的新选题主题：（在这里填你想写的话题，然后点发送）`;
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
  }
  toast(`已挂载「女娲造人」并绑定 ${creatorName}，填上主题即可发送仿写`, "ok");
}

function syncAiModelSelect() {
  const sel = document.getElementById("aiModelSelect");
  if (!sel) return;
  const prov = WB.settings?.ai_provider || "none";
  const curModel = WB.settings?.ai_model || "";
  const hasKey = Boolean(WB.settings?.ai_api_key_masked);
  const options = [{ val: "none::", label: "本地规则引擎 (0 元离线)" }];
  if (curModel) {
    options.push({ val: `openai_compat::${curModel}`, label: `${curModel}（Agent 6 工具）` });
  }
  if (hasKey && (WB.settings?.ai_base_url || "").includes("googleapis")) {
    for (const preset of ["gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-pro"]) {
      if (preset !== curModel) options.push({ val: `openai_compat::${preset}`, label: `${preset}` });
    }
  }
  options.push({ val: "__config__", label: "⚙ 配置其他模型 / Ollama…" });
  sel.innerHTML = options.map((o) => `<option value="${esc(o.val)}">${esc(o.label)}</option>`).join("");
  sel.value = prov === "none" || !curModel ? "none::" : `openai_compat::${curModel}`;
}

async function loadChatHistory() {
  try {
    const r = await api("/api/chat/messages?session_id=default");
    const msgs = r.messages || [];
    if (msgs.length) {
      WB.aiHistory = msgs.map((m) => ({
        role: m.role,
        meta: m.meta || (m.role === "assistant" ? m.model : ""),
        text: m.text,
        steps: m.steps || [],
        refs: m.refs || [],
        elapsed_ms: m.elapsed_ms || 0,
      }));
    }
  } catch (_) {}
}

function renderAIDrawer() {
  const slot = document.getElementById("aiBindSlot");
  const pills = [];
  if (WB.aiSkill) {
    pills.push(`<div class="ai-bind-pill" style="background:rgba(223,186,116,0.20);border-color:rgba(223,186,116,0.45);color:var(--gold);"><span>⚡ 技能 · ${esc(WB.aiSkill.name)}</span><button onclick="WB.aiSkill=null;renderAIDrawer()" title="卸载技能">×</button></div>`);
  }
  if (WB.aiBind) {
    pills.push(`<div class="ai-bind-pill"><span>已绑定 · ${esc(WB.aiBind.label)}</span><button onclick="WB.aiBind=null;renderAIDrawer()" title="解除绑定">×</button></div>`);
  }
  WB.aiRefs.forEach((rf, i) => {
    pills.push(`<div class="ai-bind-pill" style="background:rgba(47,128,237,0.16);border-color:rgba(47,128,237,0.4);color:#93C5FD;"><span>@ ${esc(rf.label)}</span><button onclick="WB.aiRefs.splice(${i},1);renderAIDrawer()" title="移除引用">×</button></div>`);
  });
  slot.innerHTML = pills.join("");
  const box = document.getElementById("aiMsgs");
  const quickChips = WB.aiHistory.length <= 1 ? `
    <div class="flex gap-2 mt-2" style="flex-wrap:wrap;">
      ${["查一下我库里高赞 AI 素材并总结 3 条钩子", "总结当前选题并跑一次 koubo-lint 质检", "看看最近 7 天 AI 圈最热的 3 件事"]
        .map((q) => `<button class="draft-pill" style="font-size:11.5px;" onclick="document.getElementById('aiInput').value=${JSON.stringify(q)};document.getElementById('btnAiSend').click();">${esc(q)}</button>`)
        .join("")}
    </div>` : "";
  box.innerHTML = WB.aiHistory
    .map(
      (m, idx) => {
        const refTag = (m.refs || []).length
          ? `<div class="text-xs text-muted mb-1">${m.refs.map((r) => `@${esc(r.ref || r.label)}`).join(" ")}</div>`
          : "";
        const stepsArr = m.steps || [];
        const secs = m.elapsed_ms ? `${(m.elapsed_ms / 1000).toFixed(1)}s` : "";
        const stepsHtml = stepsArr.length
          ? `<details class="ai-steps"><summary>处理了 ${secs ? secs + " · " : ""}${stepsArr.length} 个步骤</summary><ol>${stepsArr.map((st) => `<li><b>${esc(st.tool)}</b>：${esc(st.summary)}</li>`).join("")}</ol></details>`
          : "";
        return `
    <div class="ai-bubble ${m.role}">
      ${m.meta ? `<div class="meta">${esc(m.meta)}</div>` : ""}
      ${refTag}
      ${stepsHtml}
      <div style="white-space:pre-wrap;">${esc(m.text)}</div>
      ${m.role === "assistant" && !m.pending && m.meta !== "系统提示" && m.meta !== "已新建对话" ? `<div class="mt-2 flex gap-2" style="flex-wrap:wrap;">
        <button class="btn btn-xs" onclick="window.__wbCopyAi(${idx})">复制</button>
        <button class="btn btn-xs btn-primary" onclick="window.__wbApplyAiToEditor(${idx},'replace')" title="覆盖写入左侧编辑台并自动保存新版本（旧版保留在历史快照）">写回编辑台 (存新版)</button>
        <button class="btn btn-xs" onclick="window.__wbApplyAiToEditor(${idx},'append')" title="追加到当前稿件末尾并自动保存新版本">追加到稿件</button>
      </div>` : ""}
    </div>`;
      }
    )
    .join("") + quickChips;
  box.scrollTop = box.scrollHeight;
  syncAiModelSelect();
}

function copyText(txt) {
  const s = String(txt ?? "");
  const fallback = () => {
    try {
      const ta = document.createElement("textarea");
      ta.value = s;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) toast("✓ 已复制到剪贴板", "ok");
      else toast("复制失败，请手动选中复制", "err");
    } catch (_) {
      toast("复制失败，请手动选中复制", "err");
    }
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(s).then(() => toast("✓ 已复制到剪贴板", "ok"), fallback);
  } else {
    fallback();
  }
}

window.__wbCopyAi = (idx) => {
  const m = WB.aiHistory[idx];
  if (m?.text) copyText(m.text);
};

window.__wbApplyAiToEditor = async (idx, mode = "replace") => {
  const m = WB.aiHistory[idx];
  if (!m?.text) return;
  try {
    let tid = WB.editorTopicId;
    if (!tid) {
      // Auto-create a topic linked to current material/creator context if user hasn't opened one
      const baseTitle = WB.aiBind?.label
        ? `二创：${WB.aiBind.label.replace(/^[^·]+·\s*/, "").slice(0, 28)}`
        : `AI 初稿：${m.text.replace(/\s+/g, " ").slice(0, 20)}`;
      const created = await api("/api/topics", {
        method: "POST",
        body: JSON.stringify({
          title: baseTitle,
          material_id: WB.editorMaterialId || (WB.aiBind?.type === "material" ? WB.aiBind.id : null),
          content_text: m.text,
        }),
      });
      tid = created.topic_id;
      WB.editorTopicId = tid;
      toast(`已新建选题并写入编辑台`, "ok");
      await refreshSummary();
      navigate("editor", { topicId: tid, materialId: WB.editorMaterialId, editorMode: "write" });
      return;
    }
    const r = await api(`/api/topics/${tid}/apply-ai`, {
      method: "POST",
      body: JSON.stringify({ text: m.text, mode, note: mode === "append" ? "AI 助手追加写入" : "AI 助手一键写回" }),
    });
    toast(`已写回编辑台并自动保存为 v${r.version}（原稿已快照留存）`, "ok");
    await refreshSummary();
    navigate("editor", { topicId: tid, materialId: WB.editorMaterialId, editorMode: "write" });
  } catch (e) {
    toast(e.message, "err");
  }
};

async function refreshSummary() {
  const data = await api("/api/summary");
  WB.summary = data.summary;
  WB.settings = data.settings;
  const hasLLM = WB.settings?.ai_provider !== "none" && WB.settings?.ai_model;
  const modelEl = document.getElementById("topModelLabel");
  const tagEl = document.getElementById("topModelTag");
  modelEl.textContent = hasLLM ? WB.settings.ai_model : "本地规则引擎";
  tagEl.textContent = hasLLM ? "在线联网" : "0 元离线";
  tagEl.title = hasLLM ? "当前已启用外部大模型接口，发送对话/研究时会把当前上下文发送到所配置地址" : "纯本机规则引擎，不联网、不上传任何内容";
  if (WB.aiHistory.length === 1 && WB.aiHistory[0].meta === "系统提示") {
    WB.aiHistory[0].text = hasLLM
      ? `你好！当前已连接在线大模型：${WB.settings.ai_model}（发送指令时会将当前绑定上下文发往你配置的接口地址）。点击任何素材、对标账号或选题上的「绑定助手」即可带上上下文。`
      : "你好！当前为「本地 0 元规则引擎」，纯离线运行、不联网、不产生费用。如需接入真实大模型，点左下角「设置」填写兼容 OpenAI 的接口地址与 Key（含本机 Ollama）。";
  }
  renderSidebar();
}

const _OSS_LOCK_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;

function _ensureOssTooltip() {
  let tt = document.getElementById("ossLockTooltip");
  if (!tt) {
    tt = document.createElement("div");
    tt.id = "ossLockTooltip";
    tt.className = "oss-lock-tooltip";
    tt.innerHTML = `<div class="oss-tt-head" id="ossTtHead"></div><div class="oss-tt-body" id="ossTtBody"></div><div class="oss-tt-cta" id="ossTtCta"></div>`;
    document.body.appendChild(tt);
  }
  return tt;
}

window.showOssLockedModal = function showOssLockedModal(name, kind = "pro") {
  const isWip = kind === "wip";
  const dmMsg = "你好，我刚试了谋世工作台开源版，想了解 299 完整版（含包安装售后）怎么开通？";
  openModal({
    title: isWip ? `🚧 ${name}（开发中）` : `🔒 ${name}（完整版功能）`,
    bodyHtml: isWip
      ? `<div style="font-size:14px;line-height:1.75;color:var(--text-sub);">「<b>${esc(name)}</b>」作者还在打磨中，不拿半成品出来卖，做好后第一时间更新。<br/><br/>已跑通的完整版功能可私信作者「<b style="color:var(--gold);">工作台</b>」了解 299 终身买断版。</div>`
      : `<div style="font-size:14px;line-height:1.75;color:var(--text-sub);">「<b>${esc(name)}</b>」属于 <b>谋世工作台 299 终身买断完整版</b>。<br/><br/>• 含 <b>全套已跑通功能</b>（批量 5/10/15/20 档位、实时新闻、对标账号、选题流转、导 SRT）<br/>• 含 <b>一对一包安装与报错兜底</b><br/><br/>私信作者回复「<b style="color:var(--gold);">工作台</b>」即可获取。</div>`,
    footHtml: `<button class="btn" onclick="closeModal()">知道了</button><button class="btn btn-primary" onclick="copyText('${esc(dmMsg)}');closeModal()">复制私信话术</button>`,
  });
};

function maybeShowOssWelcomeModal() {
  try {
    if (sessionStorage.getItem("moushi_oss_welcome_seen") === "1") return;
    sessionStorage.setItem("moushi_oss_welcome_seen", "1");
  } catch (_) {}
  const mask = document.getElementById("modalMask");
  if (mask && !mask.classList.contains("hidden")) return;
  const dmMsg = "你好，我刚打开谋世工作台开源版，想了解 299 完整版（含包安装售后）怎么开通？";
  openModal({
    title: "👑 购买 299 完整版 · 解锁全部功能",
    bodyHtml: `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="font-size:13.5px;line-height:1.6;color:#F0EAE0;">
          你当前打开的是 <b style="color:#6EE7B7;">谋世工作台 · 开源免费版</b>，点右上角「×」或下方按钮关闭就能直接免费用。
        </div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;">
          <div style="padding:12px 13px;border-radius:11px;background:rgba(92,196,160,0.08);border:1px solid rgba(92,196,160,0.34);">
            <div style="font-size:13px;font-weight:800;color:#6EE7B7;margin-bottom:6px;">✓ 开源免费版（当前已开）</div>
            <div style="font-size:12.2px;line-height:1.78;color:#E7F6F0;">
              • 全网找爆款（限 5 条）<br/>
              • 同步视频收藏（视频/图文）<br/>
              • 下原片 + 离线转逐字稿<br/>
              • 素材大全 + 三栏二次创作
            </div>
          </div>
          <div style="padding:12px 13px;border-radius:11px;background:linear-gradient(145deg,rgba(223,186,116,0.16),rgba(20,24,34,0.92));border:1px solid rgba(223,186,116,0.52);">
            <div style="font-size:13px;font-weight:800;color:#DFBA74;margin-bottom:6px;">★ 299 终身买断 · 完整版</div>
            <div style="font-size:12.2px;line-height:1.78;color:#FFF6E3;">
              • 批量 <b>5/10/15/20</b> 档位<br/>
              • 实时新闻 + 对标账号<br/>
              • 选题（待整理 → 待拍摄）<br/>
              • 拍摄后 · 提稿导 SRT<br/>
              • <b>一对一包安装与报错兜底</b>
            </div>
          </div>
        </div>
        <div style="font-size:12px;line-height:1.55;color:var(--text-muted);padding:8px 11px;border-radius:9px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);">
          注：爆款仿写、蒸馏风格还在打磨中，做好前不拿出来卖。想开通完整版，私信作者回复「<b style="color:var(--gold);">工作台</b>」即可。
        </div>
      </div>
    `,
    footHtml: `<button class="btn" onclick="closeModal()">关闭，先用免费版</button><button class="btn btn-primary" onclick="copyText('${esc(dmMsg)}');closeModal()">复制「私信工作台」话术</button>`,
    onMount() {
      const card = document.getElementById("modalCard");
      if (card) card.style.maxWidth = "640px";
    },
  });
}

function renderOssLockedPage(container, name, kind = "pro", desc = "") {
  const isWip = kind === "wip";
  const dmMsg = "你好，我刚试了谋世工作台开源版，想了解 299 完整版（含包安装售后）怎么开通？";
  container.innerHTML = `
    <div style="padding:36px 32px;max-width:760px;">
      <div class="card" style="padding:26px 28px;border-color:rgba(223,186,116,0.38);background:linear-gradient(145deg,rgba(223,186,116,0.08),rgba(14,18,26,0.95));">
        <div style="font-size:20px;font-weight:800;color:var(--gold);margin-bottom:10px;">${isWip ? "🚧" : "🔒"} ${esc(name)}${isWip ? "（开发中 · 暂不售卖）" : "（完整版功能）"}</div>
        <div style="font-size:14px;line-height:1.8;color:var(--text-sub);margin-bottom:18px;">
          ${esc(desc || (isWip ? "该功能作者还在持续打磨，不拿半成品出来卖。" : "开源免费版已开放「全网找爆款（限 5 条）」「同步视频收藏」「下原片 + 离线转逐字稿」「本地视频素材大全」4 项核心能力。"))}
        </div>
        <div class="flex gap-2" style="flex-wrap:wrap;">
          <button class="btn btn-primary" onclick="copyText('${esc(dmMsg)}')">复制「私信工作台」话术</button>
          <button class="btn" onclick="navigate('viral')">回到免费「全网找爆款」</button>
        </div>
      </div>
    </div>
  `;
}

function renderSidebar() {
  const side = document.getElementById("sidebar");
  const active = WB.page;
  const total = WB.summary?.total ?? 0;
  const lockedList = [
    { ico: "📰", name: "实时更新新闻", kind: "pro", desc: "15 个免费源每小时更新热点，中文翻译 + 一键转口播选题。" },
    { ico: "👥", name: "对标账号", kind: "pro", desc: "集中盯住同行爆款博主，持续跟踪最新爆款更新。" },
    { ico: "🗂", name: "选题（待整理→待拍摄）", kind: "pro", desc: "二创稿一键导出到「待整理」，随时改成「待拍摄 / 已拍摄 / 已发布」。" },
    { ico: "🎬", name: "拍摄后 · 提稿导 SRT", kind: "pro", desc: "实拍原片独立收纳，离线生成带时间轴的简体单行字幕文件。" },
  ];

  side.innerHTML = `
    <a class="tree-brand" href="#home" onclick="event.preventDefault();navigate('home')" title="谋世工作台 · 开源免费版">
      <img src="/icon.png" alt="谋世工作台" />
      <div>
        <div class="tree-brand-title">谋世工作台</div>
        <div class="tree-brand-sub" style="color:#5CC4A0;">开源免费版 · LITE</div>
      </div>
    </a>

    <div class="tree-scroll" style="display:flex;flex-direction:column;gap:5px;padding:8px 8px 4px;">
      <a class="tree-home-link ${active === "home" ? "active" : ""}" href="#home" onclick="event.preventDefault();navigate('home')" style="margin-bottom:2px;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>
        <span>首页</span>
      </a>
      <div class="oss-sec-title">免费开放（无需密码）</div>
      <button class="oss-free-item ${active === "viral" ? "active" : ""}" data-page="viral" type="button">
        <span>🔍</span>
        <span class="oss-label">全网找爆款（限 5 条）</span>
        <span class="oss-pill-free">免费</span>
      </button>
      <button class="oss-free-item ${active === "dy-favorites" ? "active" : ""}" data-page="dy-favorites" type="button">
        <span>🔖</span>
        <span class="oss-label">同步视频收藏</span>
        <span class="oss-pill-free">免费</span>
      </button>
      <button class="oss-free-item ${active === "archive" ? "active" : ""}" data-page="archive" type="button" title="含一键下音画合一原片 + 苹果芯片离线转简体逐字稿">
        <span>📦</span>
        <span class="oss-label">本地视频素材大全</span>
        <span class="badge" style="padding:1px 6px;font-size:10.5px;">${total}</span>
      </button>
      <div style="font-size:10.5px;color:var(--text-muted);padding:0 8px 4px;line-height:1.45;">已含：下原片 + 离线转逐字稿 + 三栏二次创作</div>

      <div class="oss-sec-title" style="margin-top:4px;">完整版功能（灰色锁定）</div>
      ${lockedList.map((it) => `
        <button class="oss-locked-item" type="button" data-osslock="${esc(it.name)}" data-osskind="${it.kind}" data-ossdesc="${esc(it.desc)}">
          <span>${it.ico}</span>
          <span class="oss-label">${esc(it.name)}</span>
          <span class="oss-lock-ico" aria-hidden="true">${_OSS_LOCK_SVG}</span>
        </button>
      `).join("")}

      <div class="oss-sec-title" style="margin-top:4px;">高阶大屏（灰锁展示）</div>
      <button class="oss-locked-card" type="button" data-osslock="爆款仿写" data-osskind="wip" data-ossdesc="逐句拆解爆款钩子、转折与结尾，支持划词导入正文对照写稿。">
        <span style="width:32px;height:32px;border-radius:9px;background:rgba(140,146,156,0.14);display:grid;place-items:center;font-size:15px;flex-shrink:0;">✦</span>
        <span style="flex:1;min-width:0;">
          <span style="display:flex;align-items:center;gap:5px;"><b style="font-size:13px;">爆款仿写</b><span class="oss-pill-wip">打磨中</span></span>
          <span style="display:block;font-size:10.5px;margin-top:2px;">悬停看说明</span>
        </span>
        <span class="oss-lock-ico" aria-hidden="true">${_OSS_LOCK_SVG}</span>
      </button>
      <button class="oss-locked-card" type="button" data-osslock="蒸馏风格" data-osskind="wip" data-ossdesc="导入同行代表视频，提炼口癖、断句和表达节奏，生成专属写作风格。">
        <span style="width:30px;height:30px;border-radius:9px;background:rgba(140,146,156,0.14);display:grid;place-items:center;font-size:15px;flex-shrink:0;">🧬</span>
        <span style="flex:1;min-width:0;">
          <span style="display:flex;align-items:center;gap:5px;"><b style="font-size:13px;">蒸馏风格</b><span class="oss-pill-wip">打磨中</span></span>
          <span style="display:block;font-size:10.5px;margin-top:1px;">悬停看说明</span>
        </span>
        <span class="oss-lock-ico" aria-hidden="true">${_OSS_LOCK_SVG}</span>
      </button>

      <!-- 更多功能（紧跟蒸馏风格下方） -->
      <div class="tree-group" style="margin-top:1px;">
        <button class="tree-group-head ${active === "more" ? "is-current" : ""}" id="btnSideMore" data-page="more" type="button" style="padding:5px 8px;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          <span>更多功能</span>
        </button>
      </div>

      <div class="oss-side-foot">
        想解锁带锁完整功能？<br/>
        私信作者 <b>「工作台」</b> 获取 <b>299 买断版</b>（含包安装售后）。
      </div>
    </div>

    <div class="tree-foot">
      <button class="tree-group-head" id="btnSideSettings" type="button">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="4" x2="6" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/><line x1="18" y1="4" x2="18" y2="20"/><circle cx="6" cy="9" r="2" fill="#080B10"/><circle cx="12" cy="15" r="2" fill="#080B10"/><circle cx="18" cy="10" r="2" fill="#080B10"/></svg>
        <span>设置</span>
      </button>
    </div>
  `;

  side.querySelectorAll("[data-page]").forEach((b) =>
    b.addEventListener("click", () => navigate(b.dataset.page))
  );
  const tt = _ensureOssTooltip();
  let hideTm = null;
  side.querySelectorAll("[data-osslock]").forEach((el) => {
    el.addEventListener("mouseenter", () => {
      clearTimeout(hideTm);
      const rect = el.getBoundingClientRect();
      const name = el.dataset.osslock || "完整版功能";
      const kind = el.dataset.osskind || "pro";
      const desc = el.dataset.ossdesc || "";
      const isWip = kind === "wip";
      tt.style.top = Math.max(58, Math.min(window.innerHeight - 175, rect.top - 4)) + "px";
      document.getElementById("ossTtHead").textContent = isWip ? `🚧 ${name}（开发中）` : `🔒 ${name}（完整版）`;
      document.getElementById("ossTtBody").textContent = isWip
        ? `${desc} 这项还在打磨，暂不拿半成品出来卖，做好后第一时间更新。`
        : desc;
      const cta = document.getElementById("ossTtCta");
      cta.className = "oss-tt-cta" + (isWip ? " is-wip" : "");
      cta.textContent = isWip
        ? "先私信「工作台」了解已跑通的 299 完整版"
        : "私信作者「工作台」购买完整版（299 终身买断）";
      tt.classList.add("show");
    });
    el.addEventListener("mouseleave", () => {
      hideTm = setTimeout(() => tt.classList.remove("show"), 160);
    });
    el.addEventListener("click", () => {
      window.showOssLockedModal(el.dataset.osslock || "完整版功能", el.dataset.osskind || "pro");
    });
  });
  document.getElementById("btnSideSettings")?.addEventListener("click", () => openSettingsModal());
}

function navItem(page, label, iconSvg, active) {
  return `<button class="nav-item ${active === page ? "active" : ""}" data-page="${page}">${iconSvg}<span>${esc(label)}</span></button>`;
}

function switchModule(mod) {
  WB.module = mod;
  document.querySelectorAll(".rail-btn[data-module]").forEach((b) => b.classList.toggle("active", b.dataset.module === mod));
  if (mod === "radar") navigate("intelligence");
  else if (mod === "skills") navigate("skills-home");
  else if (mod === "vault") navigate("vault-home");
}

function syncUrlHash(page) {
  const params = new URLSearchParams();
  if (WB.editorTopicId && page === "editor") params.set("topicId", String(WB.editorTopicId));
  if (WB.editorMaterialId && page === "editor") params.set("materialId", String(WB.editorMaterialId));
  if (page === "editor" && WB.editorMode) params.set("mode", WB.editorMode);
  if (page === "research" && WB.researchReportId) params.set("reportId", String(WB.researchReportId));
  if (page === "archive" && WB.platformFilter && WB.platformFilter !== "全部平台") params.set("platform", WB.platformFilter);
  const qs = params.toString();
  const next = `#${page}${qs ? "?" + qs : ""}`;
  if (location.hash !== next) history.replaceState(null, "", next);
}

function parseUrlHash() {
  const raw = location.hash.replace(/^#/, "");
  if (!raw) return null;
  const [page, qs] = raw.split("?");
  const validPages = new Set(["home", "more", "imitate", "style-dna", "intelligence", "trends", "creators", "archive", "shot-repo", "cut", "creation", "viral", "live-news", "dy-favorites", "schedule", "reviews", "notes", "editor", "vault-home", "skills-home"]);
  if (!validPages.has(page)) return null;
  const params = new URLSearchParams(qs || "");
  return {
    page,
    opts: {
      topicId: params.get("topicId") ? Number(params.get("topicId")) : undefined,
      materialId: params.get("materialId") ? Number(params.get("materialId")) : undefined,
      editorMode: params.get("mode") || undefined,
      researchReportId: params.get("reportId") ? Number(params.get("reportId")) : undefined,
      platform: params.get("platform") || undefined,
    },
  };
}

function navigate(page, opts = {}) {
  if (page !== "home" && WB._intelClockTimer) {
    clearInterval(WB._intelClockTimer);
    WB._intelClockTimer = null;
  }
  WB.page = page;
  if (opts.topicId !== undefined) WB.editorTopicId = opts.topicId;
  if (opts.materialId !== undefined) WB.editorMaterialId = opts.materialId;
  if (opts.editorMode !== undefined) WB.editorMode = opts.editorMode;
  if (opts.researchReportId !== undefined) WB.researchReportId = opts.researchReportId;
  if (opts.creatorId !== undefined) WB.selectedCreatorId = opts.creatorId;
  if (opts.platform !== undefined) WB.platformFilter = opts.platform;

  const modMap = { "home": "home", "more": "more", "imitate": "imitate", "style-dna": "style-dna", "archive": "materials", "creation": "materials", "editor": "materials", "shot-repo": "materials", "cut": "materials", "vault-home": "vault", "notes": "vault", "skills-home": "skills", "schedule": "reviews", "reviews": "reviews" };
  WB.module = modMap[page] || "radar";
  if (WB.openGroups && WB.module !== "home" && WB.module !== "more" && WB.module !== "imitate" && WB.module !== "style-dna") WB.openGroups[WB.module] = true;
  document.querySelectorAll(".rail-btn[data-module]").forEach((b) => b.classList.toggle("active", b.dataset.module === WB.module));

  const crumbEl = document.getElementById("topCrumbs");
  if (crumbEl) {
    const pageNames = {
      home: "首页",
      viral: "全网找爆款（限 5 条）",
      "dy-favorites": "同步视频收藏",
      archive: "本地视频素材大全",
      more: "更多功能",
    };
    crumbEl.innerHTML = `<span class="crumb-mod">谋世开源版</span><span class="crumb-sep">/</span><span class="crumb-page">${esc(pageNames[page] || "完整版功能")}</span>`;
  }

  syncUrlHash(page);
  renderSidebar();
  const main = document.getElementById("mainPane");
  main.scrollTop = 0;

  if (page === "home") return renderHome(main);
  if (page === "viral") return renderViralSearch(main);
  if (page === "dy-favorites") return renderDyFavorites(main);
  if (page === "archive") return renderArchive(main);
  if (page === "more") return renderMoreFeatures(main);
  if (page === "imitate") return renderOssLockedPage(main, "爆款仿写", "wip");
  if (page === "style-dna") return renderOssLockedPage(main, "蒸馏风格", "wip");
  return renderOssLockedPage(main, "完整版功能", "pro");
}

function renderMoreFeatures(container) {
  const accounts = [
    { plat: "抖音", slot: "抖音账号", desc: "香港保险 & 搏击", color: "#FFFFFF", url: "https://www.douyin.com/user/MS4wLjABAAAA_EFD8pwhmaOuxDnb007NzDkLEjdBRVZJmlIJXiy6tbc", cover: "/covers/dy1.webp" },
    { plat: "B站", slot: "B站账号", desc: "薄肌 & 中医", color: "#7DD3FC", url: "https://space.bilibili.com/271946669", cover: "/covers/bili1.webp?v=3" },
    { plat: "小红书", slot: "小红书账号", desc: "护肤 & 情感", color: "#FCA5A5", url: "https://xhslink.com/o/8OV1Da7vHfm", cover: "/covers/xhs1.webp?v=2" },
    { plat: "视频号", slot: "视频号账号", desc: "认知 & AI", color: "#FCD34D", url: "", cover: "/covers/sph1.webp", qr: "/covers/sph_qr.jpg", handle: "靓仔坤八块腹肌版" },
  ];
  const validUrls = accounts.map((a) => a.url).filter(Boolean);
  const openSphQrModal = () => {
    openModal({
      title: "微信扫码关注 · 视频号「靓仔坤八块腹肌版」",
      bodyHtml: `
        <div style="text-align:center;padding:8px 4px;">
          <img src="/covers/sph_qr.jpg" alt="靓仔坤八块腹肌版 视频号二维码" style="width:100%;max-width:320px;border-radius:14px;background:#fff;padding:8px;box-shadow:0 12px 32px rgba(0,0,0,0.45);" />
          <div style="font-size:13px;color:var(--text-sub);margin-top:12px;line-height:1.6;">
            微信扫码即可直达关注 <b>靓仔坤八块腹肌版</b><br />
            也可点下方按钮复制名称，在微信搜一搜直接找到我
          </div>
        </div>
      `,
      footHtml: `<button class="btn" onclick="closeModal()">关闭</button><button class="btn btn-primary" onclick="copyText('靓仔坤八块腹肌版')">复制视频号名称</button>`,
    });
  };
  container.innerHTML = `
    <div class="page-wrap" style="max-width:none;width:100%;display:flex;flex-direction:column;gap:20px;padding:20px 24px 30px;">
      <!-- 主角区：铺满全宽，4 张竖版海报 + 右侧圆形「一键关注」按钮 -->
      <div class="card" style="padding:26px 28px;border-radius:20px;border-color:rgba(223,186,116,0.38);background:linear-gradient(160deg,rgba(22,25,35,0.95),rgba(11,14,21,0.92));">
        <div style="margin-bottom:20px;">
          <div style="font-size:22px;font-weight:800;color:var(--gold);letter-spacing:0.5px;">📣 关注博主 · 四大平台账号矩阵</div>
          <div style="font-size:13.5px;color:var(--text-sub);margin-top:5px;">抖音 / B站 / 小红书 / 视频号 四张竖版海报铺满全宽，右侧配独立圆形「一键关注」按钮。</div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) 136px;gap:16px;align-items:center;">
          ${accounts.map((a) => `
            <div style="background:rgba(255,255,255,0.035);border:1px solid rgba(255,255,255,0.09);border-radius:15px;overflow:hidden;display:flex;flex-direction:column;">
              <div style="width:100%;aspect-ratio:3/4;background:#10141D;display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative;border-bottom:1px solid rgba(255,255,255,0.06);">
                <img src="${esc(a.cover)}" alt="${esc(a.slot)}" style="width:100%;height:100%;object-fit:cover;object-position:top center;" />
                <span style="position:absolute;top:10px;left:10px;padding:3px 10px;border-radius:999px;font-size:11.5px;font-weight:700;color:${a.color};background:rgba(0,0,0,0.68);border:1px solid rgba(255,255,255,0.24);backdrop-filter:blur(6px);">${a.plat}</span>
              </div>
              <div style="padding:13px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <div style="min-width:0;">
                  <div style="font-size:15px;font-weight:700;color:#FFF6E3;">${a.slot}</div>
                  <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">${a.desc}</div>
                </div>
                ${a.url
                  ? `<a class="btn btn-xs btn-primary" href="${esc(a.url)}" target="_blank" rel="noopener">直达 ↗</a>`
                  : `<button class="btn btn-xs btn-primary" id="btnOpenSphQr">扫码 ↗</button>`}
              </div>
            </div>
          `).join("")}

          <!-- 右侧独立圆形「一键关注」按钮 -->
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;">
            <button id="btnFollowAllPlats" type="button" style="width:114px;height:114px;border-radius:50%;background:radial-gradient(circle at 32% 28%,#F6DCA0 0%,#DFBA74 42%,#9B7432 100%);border:2px solid rgba(255,244,210,0.78);color:#14110B;font-weight:800;font-size:15px;line-height:1.3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer;box-shadow:0 10px 34px rgba(223,186,116,0.42),inset 0 2px 6px rgba(255,255,255,0.45);">
              <span>一键关注</span>
              <small style="font-size:11px;font-weight:700;opacity:0.85;">4 大平台 ↗</small>
            </button>
            <div style="font-size:11.5px;color:var(--text-sub);text-align:center;line-height:1.45;">打开全部主页<br />+ 弹出视频号码</div>
          </div>
        </div>
      </div>

      <!-- 两个画面框：左「博主简介（大字短句分行）」 + 右「八大赛道彩色视觉卡片」 -->
      <div style="display:grid;grid-template-columns:1.18fr 1fr;gap:16px;align-items:stretch;">
        <div class="card" style="padding:24px 28px;border-radius:18px;border-color:rgba(223,186,116,0.34);background:linear-gradient(160deg,rgba(20,24,34,0.95),rgba(12,15,22,0.92));display:flex;flex-direction:column;gap:12px;">
          <div style="font-size:21px;font-weight:800;color:var(--gold);letter-spacing:0.4px;">👤 谋世之战｜靓仔坤 · 博主简介</div>
          <div style="font-size:15.5px;line-height:1.85;color:#F0EAE0;display:flex;flex-direction:column;gap:8px;">
            <div>🎓 广州中医药大学中医学本科毕业，后考取健身教练证做全职教练。</div>
            <div>🌍 雅思 <b style="color:var(--gold);">7 分</b>；大学开始研究护肤，喜欢去美容院打水光、做毛囊清洁。</div>
            <div>🥊 曾想过做中医或公务员，觉得一眼望到头太枯燥，果断放弃；去泰拳职业俱乐部训练半年，现已毕业。</div>
            <div>💼 通过香港保险考试，目前正职做 <b style="color:var(--gold);">香港保险</b>，同时全职研发 <b style="color:var(--gold);">AI 智能体</b>。</div>
          </div>
          <div style="margin-top:4px;padding:13px 16px;border-radius:11px;background:rgba(255,255,255,0.04);border-left:3px solid var(--gold);font-size:14.5px;line-height:1.75;color:#F5EFE3;">
            这是我第一次正式搓出一个智能体，如有报错请多包涵。<br />
            遇到报错，点顶栏「<b style="color:#F6A096;">⚠ 报错 / 反馈</b>」，把问题填进「客服」里就行，我会第一时间跟进。
          </div>
          <div style="padding:13px 16px;border-radius:11px;background:rgba(92,196,160,0.09);border-left:3px solid #5CC4A0;font-size:14.5px;line-height:1.75;color:#E7F6F0;">
            <b style="color:#6EE7B7;">🔥 薄肌俱乐部（筹备中）</b><br />
            准备建一个高认知、自律、想改变目前生活的交流群，有兴趣直接联系我。
          </div>
        </div>

        <div class="card" style="padding:22px 24px;border-radius:18px;border-color:rgba(92,196,160,0.3);background:linear-gradient(160deg,rgba(14,22,26,0.95),rgba(11,14,21,0.92));display:flex;flex-direction:column;">
          <div style="font-size:19px;font-weight:800;color:#8AE0C2;margin-bottom:14px;">🔥 我的八大赛道</div>
          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;flex:1;">
            ${[
              { ico: "🛡️", name: "香港保险", sub: "主业保障 · 高净值", c: "223,186,116" },
              { ico: "🌿", name: "中医", sub: "广中医科班底子", c: "92,196,160" },
              { ico: "💪", name: "薄肌", sub: "160 斤逆袭八块腹肌", c: "245,158,11" },
              { ico: "🧠", name: "认知", sub: "打破规训 · 狠观点", c: "121,184,255" },
              { ico: "❤️", name: "情感", sub: "直球破局 · 亲密关系", c: "244,114,182" },
              { ico: "🥊", name: "搏击", sub: "泰拳职业俱乐部半年", c: "239,68,68" },
              { ico: "🤖", name: "AI", sub: "全职研发 AI 智能体", c: "56,189,248" },
              { ico: "✨", name: "护肤", sub: "2 年经验 · 美容院 + 居家", c: "192,132,252" },
            ].map((t) => `
              <div style="padding:13px 14px;border-radius:12px;background:linear-gradient(135deg,rgba(${t.c},0.16),rgba(255,255,255,0.02));border:1px solid rgba(${t.c},0.34);display:flex;align-items:center;gap:12px;">
                <span style="font-size:26px;">${t.ico}</span>
                <div><div style="font-size:15.5px;font-weight:800;color:#FFF6E3;">${t.name}</div><div style="font-size:12px;color:#CFC8BA;">${t.sub}</div></div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>

      <!-- 底部两栏：剧透后续开发 + 早鸟版升级与薄肌俱乐部元老资格 -->
      <div style="display:grid;grid-template-columns:1.55fr 1fr;gap:16px;">
        <div class="card" style="padding:20px 24px;border-radius:16px;display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <div style="font-size:17px;font-weight:700;color:#FFF6E3;">🚧 等待后续开发（抢先剧透）</div>
            <span class="badge-pill" style="color:var(--gold);border-color:rgba(223,186,116,0.38);">持续更新</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;">
            <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);">
              <div style="font-size:13.5px;font-weight:700;color:var(--gold);">① 账号定位</div>
              <div style="font-size:12px;color:var(--text-sub);margin-top:4px;line-height:1.5;">输入定位就懂你是谁，围绕你的人设自动生成内容</div>
            </div>
            <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);">
              <div style="font-size:13.5px;font-weight:700;color:var(--gold);">② AI 素材评分</div>
              <div style="font-size:12px;color:var(--text-sub);margin-top:4px;line-height:1.5;">整理好素材后自动打分，判断值不值得拍</div>
            </div>
            <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);">
              <div style="font-size:13.5px;font-weight:700;color:var(--gold);">③ 视频监测分析</div>
              <div style="font-size:12px;color:var(--text-sub);margin-top:4px;line-height:1.5;">追踪哪期爆了、为什么爆，也拆解不火的原因</div>
            </div>
          </div>
          <div style="font-size:12px;color:var(--text-muted);text-align:right;">还有更多实用功能正在研发中，敬请期待…</div>
        </div>
        <div class="card" style="padding:20px 24px;border-radius:16px;border-color:rgba(223,186,116,0.4);background:linear-gradient(145deg,rgba(223,186,116,0.12),rgba(16,20,28,0.92));display:flex;align-items:center;">
          <div>
            <div style="font-size:17px;font-weight:700;color:#FFF6E3;">👑 购买「早鸟版」工作台 · 领取后续优惠价</div>
            <div style="font-size:14px;color:#F0EAE0;margin-top:8px;line-height:1.75;">
              购买早鸟版工作台后，未来可以以<b>更低价格升级到全能版工作台</b>。<br />
              并且拥有<b style="color:#6EE7B7;">抢先加入薄肌俱乐部的资格（元老席位）</b>。
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
  document.getElementById("btnOpenSphQr")?.addEventListener("click", openSphQrModal);
  document.getElementById("btnFollowAllPlats")?.addEventListener("click", () => {
    let opened = 0;
    validUrls.forEach((u) => {
      const w = window.open(u, "_blank", "noopener");
      if (w) opened++;
    });
    openSphQrModal();
    if (opened < validUrls.length) {
      toast(`已打开 ${opened}/${validUrls.length} 个主页并弹出视频号码（若被拦截请允许弹窗）`, "ok");
    } else {
      toast(`✓ 已打开抖音/B站/小红书主页，并弹出视频号二维码`, "ok");
    }
  });
}

async function triggerTranscribe(materialId) {
  try {
    await api(`/api/materials/${materialId}/transcribe`, { method: "POST", body: "{}" });
    toast("已启动本机离线转写", "ok");
    openLogsModal("transcribe");
  } catch (e) {
    toast(e.message, "err");
  }
}

/* ---- Collect Material Modal ---- */
function openCollectModal(prefill = "") {
  let mode = prefill.includes("http") || prefill.length > 0 ? "link" : "link";
  openModal({
    title: "收集创作素材",
    bodyHtml: `
      <div class="tab-group mb-3" id="collectTabs">
        <button class="tab-btn active" data-cmode="link">链接 / 分享口令</button>
        <button class="tab-btn" data-cmode="text">粘贴原文</button>
      </div>
      <div id="collectLinkPane">
        <label class="text-sm fw-600">作品链接或分享口令（支持 B站 / YouTube / 视频直链）</label>
        <textarea class="textarea w-full mt-2" id="collectUrlInput" rows="3" placeholder="粘贴包含 https:// 的视频链接或口令…">${esc(prefill)}</textarea>
        <div class="text-xs text-muted mt-2">会自动调用本机 <b>~/.local/bin/dl-video</b> 下载，并接 <b>mp4-text</b> 离线生成带时间轴逐字稿。<br>说明：抖音短链若提示需要 Fresh cookies，本工具不导 Cookie、不绕过校验，请在浏览器取直链或手动下载后点顶栏「扫描本地」入库。</div>
        <label class="text-sm fw-600 mt-3" style="display:block;">素材标题（可留空自动补全）</label>
        <input class="input w-full mt-2" id="collectLinkTitle" placeholder="可选：自定义标题" />
      </div>
      <div id="collectTextPane" class="hidden">
        <div class="grid-2">
          <div>
            <label class="text-sm fw-600">标题</label>
            <input class="input w-full mt-2" id="collectTextTitle" placeholder="必填：素材标题" />
          </div>
          <div>
            <label class="text-sm fw-600">来源平台</label>
            <select class="select w-full mt-2" id="collectTextPlat">
              <option>公众号</option><option>抖音</option><option>B站</option><option>小红书</option><option>YouTube</option><option>视频号</option>
            </select>
          </div>
        </div>
        <label class="text-sm fw-600 mt-3" style="display:block;">作者名</label>
        <input class="input w-full mt-2" id="collectTextAuthor" placeholder="例如：柱子哥TzFilm" />
        <label class="text-sm fw-600 mt-3" style="display:block;">原文 / 逐字稿内容</label>
        <textarea class="textarea w-full mt-2" id="collectTextBody" rows="6" placeholder="粘贴文章正文或逐字稿…"></textarea>
      </div>
    `,
    footHtml: `
      <button class="btn" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" id="btnCollectSave">保存素材</button>
    `,
    onMount() {
      document.querySelectorAll("#collectTabs [data-cmode]").forEach((b) => {
        b.addEventListener("click", () => {
          mode = b.dataset.cmode;
          document.querySelectorAll("#collectTabs [data-cmode]").forEach((x) => x.classList.toggle("active", x === b));
          document.getElementById("collectLinkPane").classList.toggle("hidden", mode !== "link");
          document.getElementById("collectTextPane").classList.toggle("hidden", mode !== "text");
        });
      });
      document.getElementById("btnCollectSave").addEventListener("click", async () => {
        try {
          if (mode === "link") {
            const url_text = document.getElementById("collectUrlInput").value.trim();
            const title = document.getElementById("collectLinkTitle").value.trim();
            const r = await api("/api/materials/collect", {
              method: "POST",
              body: JSON.stringify({ mode: "link", url_text, title }),
            });
            toast("已启动后台下载与离线转写任务，右下角可看日志", "ok");
            closeModal();
            openLogsModal(r.task_id);
          } else {
            const title = document.getElementById("collectTextTitle").value.trim();
            const platform = document.getElementById("collectTextPlat").value;
            const creator_name = document.getElementById("collectTextAuthor").value.trim();
            const text = document.getElementById("collectTextBody").value.trim();
            await api("/api/materials/collect", {
              method: "POST",
              body: JSON.stringify({ mode: "text", title, platform, creator_name, text }),
            });
            toast("已入库！", "ok");
            closeModal();
            await refreshSummary();
            navigate(WB.page);
          }
        } catch (e) {
          toast(e.message, "err");
        }
      });
    },
  });
}

/* ---- Adopt Material to Topic Modal ---- */
async function openAdoptModal(materialId, materialTitle) {
  const data = await api("/api/topics");
  const topics = data.topics || [];
  openModal({
    title: "采纳到选题",
    bodyHtml: `
      <div class="card mb-3" style="background:#FAFAFB; padding:10px 12px;">
        <div class="text-xs text-muted">目标素材</div>
        <div class="fw-600 mt-2">${esc(materialTitle)}</div>
      </div>
      <label class="text-sm fw-600">加入选题</label>
      <select class="select w-full mt-2" id="adoptTopicSel">
        <option value="__new__">+ 新建选题</option>
        ${topics.map((t) => `<option value="${t.id}">${esc(t.title)}（已关联 ${t.material_count} 篇）</option>`).join("")}
      </select>
      <div id="adoptNewTitleWrap" class="mt-3">
        <label class="text-sm fw-600">新选题标题</label>
        <input class="input w-full mt-2" id="adoptNewTitle" value="${esc(materialTitle.slice(0, 48))}" />
      </div>
    `,
    footHtml: `
      <button class="btn" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" id="btnConfirmAdopt">采纳</button>
    `,
    onMount() {
      const sel = document.getElementById("adoptTopicSel");
      sel.addEventListener("change", () => {
        document.getElementById("adoptNewTitleWrap").classList.toggle("hidden", sel.value !== "__new__");
      });
      document.getElementById("btnConfirmAdopt").addEventListener("click", async () => {
        try {
          if (sel.value === "__new__") {
            const title = document.getElementById("adoptNewTitle").value.trim() || materialTitle.slice(0, 48);
            await api("/api/topics", { method: "POST", body: JSON.stringify({ title, material_id: materialId }) });
          } else {
            await api(`/api/topics/${sel.value}/adopt`, { method: "POST", body: JSON.stringify({ material_id: materialId }) });
          }
          toast("已采纳到选题！", "ok");
          closeModal();
          await refreshSummary();
          if (WB.page === "creation") renderCreationHub(document.getElementById("mainPane"));
          else if ((WB.page === "intelligence" || WB.page === "home") && typeof WB.refreshIntelligence === "function") {
            await WB.refreshIntelligence();
            if (WB.page === "home" && typeof WB.refreshHomeAdvisor === "function") await WB.refreshHomeAdvisor();
          }
        } catch (e) {
          toast(e.message, "err");
        }
      });
    },
  });
}

/* ---- Task Logs Modal ---- */
async function openLogsModal(filterType = "") {
  let activeFilter = typeof filterType === "string" ? filterType : "";
  async function load() {
    const qs = activeFilter ? `?task_type=${encodeURIComponent(activeFilter)}` : "";
    const data = await api(`/api/tasks${qs}`);
    const tasks = data.tasks || [];
    const dot = document.getElementById("footerDot");
    const running = tasks.filter((t) => t.status === "running").length;
    const failedCount = tasks.filter((t) => t.status === "failed" || t.status === "cancelled").length;
    if (!activeFilter) {
      dot.classList.toggle("running", running > 0);
      document.getElementById("footerStatus").textContent = running > 0 ? `正在执行 ${running} 个后台任务… / 背水一战` : "准备就绪 / 背水一战";
    }
    const filterBar = `
      <div class="flex justify-between items-center gap-2 mb-3" style="flex-wrap:wrap;">
        <div class="tab-group">
          ${[["", "全部"], ["creator", "对标与抓取"], ["search", "平台搜索"], ["llm", "AI 接口"], ["cut", "AI 剪辑"], ["transcribe", "离线转写"], ["download", "链接抓取"]]
            .map(([k, l]) => `<button class="btn btn-xs ${activeFilter === k ? "btn-primary" : ""}" data-logf="${k}">${l}</button>`)
            .join("")}
        </div>
        <div class="flex gap-2" style="flex-wrap:wrap;">
          ${failedCount > 0 ? `<button class="btn btn-xs" id="btnLogsJumpErr" style="border-color:rgba(239,68,68,0.65);background:rgba(239,68,68,0.16);color:#FCA5A5;font-weight:700;">⚠ 定位报错任务 (${failedCount})</button>` : ""}
          ${running > 0 ? `<button class="btn btn-xs btn-danger" id="btnLogsStopAll">■ 停止当前任务 (${running})</button>` : ""}
          <button class="btn btn-xs" id="btnLogsClearFailed">清理失败/取消</button>
          <button class="btn btn-xs btn-danger" id="btnLogsClearDone">一键清空已完成/旧任务</button>
          <button class="btn btn-xs btn-primary" id="btnLogsRetryAll">↻ 全部恢复重试</button>
        </div>
      </div>`;
    const body = document.getElementById("modalBody");
    const copyMap = {};
    const listHtml = !tasks.length
      ? `<div class="empty-state">该筛选下暂无后台任务记录。</div>`
      : tasks
          .map(
            (t) => {
              const isDouyinCookieErr = t.status === "failed" && /Fresh cookies|HTTP Error 403/i.test(t.log_text || "");
              const statusLabel = t.status === "done" ? "已完成" : t.status === "failed" ? "失败" : t.status === "cancelled" ? "已取消" : "运行中";
              const dyIdMatch = (t.title || "").match(/抖音视频\s*(\d{15,22})/);
              const allUrls = ((t.title || "") + " " + (t.log_text || "")).match(/https?:\/\/[^\s)"']+/g) || [];
              const videoUrl = allUrls.find((u) => /douyin\.com\/video\/\d{15,22}|v\.douyin\.com\/[A-Za-z0-9]+|bilibili\.com\/video\/BV|b23\.tv\/|xiaohongshu\.com\/explore\/|youtube\.com\/watch|youtu\.be\//i.test(u))
                || allUrls.find((u) => { try { return new URL(u).pathname.replace(/\/+$/, "").length > 0; } catch (_) { return false; } })
                || "";
              const targetUrl = videoUrl || (dyIdMatch ? `https://www.douyin.com/video/${dyIdMatch[1]}` : "");
              const canRetry = (t.status === "failed" || t.status === "cancelled") && t.task_type === "download" && !!targetUrl;
              const rawCopy = `[${t.task_type}] ${t.title} (${statusLabel} · ${t.progress})\n时间：${t.created_at}\n${t.log_text || ""}`.trim();
              const buildAiFixSentence = () => {
                const logStr = String(t.log_text || "").trim();
                const lastErr = logStr.split("\n").filter((ln) => /error|fail|异常|失败|中断|exception|traceback|not defined|403|404|timeout/i.test(ln)).slice(-2).join(" | ") || logStr.slice(-180) || "无详细日志";
                if ((t.progress || "").includes("服务重启中断")) {
                  return `后台任务「${t.title}」(${t.task_type}) 失败了，原因：服务重启中断。请帮我检查 creator-workbench 里这个任务为什么会被重启打断，优化断点/恢复机制，并确认该任务日志（${lastErr}）。`;
                }
                if (isDouyinCookieErr) {
                  return `后台抓取任务「${t.title}」失败了，原因：抖音返回 403 / 需要登录态 Cookie。链接：${targetUrl || "无"}。请帮我用本机已登录 ego-browser 直链方式排查（不导 Cookie、不绕过风控）。`;
                }
                return `后台任务「${t.title}」(${t.task_type}) 失败了，进度：${t.progress}。关键报错：${lastErr}。请帮我定位原因并修复这个问题。`;
              };
              const aiFixMsg = (t.status === "failed" || t.status === "cancelled") ? buildAiFixSentence() : "";
              const fixKey = `fix-${t.id}`;
              const rawKey = `raw-${t.id}`;
              if (aiFixMsg) copyMap[fixKey] = aiFixMsg;
              copyMap[rawKey] = rawCopy;
              return `
          <div class="card mb-2" ${(t.status === "failed" || t.status === "cancelled") ? 'data-err-card="1"' : ""} style="padding:12px 14px;transition:box-shadow .25s,border-color .25s;">
            <div class="flex justify-between items-center gap-2" style="flex-wrap:wrap;">
              <div class="fw-600" style="font-size:13.5px;">${esc(t.title)}</div>
              <div class="flex items-center gap-2" style="flex-wrap:wrap;">
                ${aiFixMsg ? `<button class="btn btn-xs" data-copy-key="${esc(fixKey)}" style="border-color:rgba(223,186,116,0.55);background:rgba(223,186,116,0.14);color:var(--gold);font-weight:700;">📋 复制给 AI 改错</button>` : ""}
                <button class="btn btn-xs" data-copy-key="${esc(rawKey)}">复制日志</button>
                ${canRetry ? `<button class="btn btn-xs btn-primary" data-retry-url="${esc(targetUrl)}" data-retry-title="${esc(t.title)}">↻ 重新抓取</button>` : ""}
                <span class="badge-pill ${t.status === "done" ? "badge-green" : t.status === "failed" || t.status === "cancelled" ? "badge-red" : "badge-blue"}">${esc(statusLabel)} · ${esc(t.progress)}</span>
              </div>
            </div>
            <div class="text-xs text-muted mt-2">${esc(t.task_type)} · ${esc(t.created_at)}</div>
            ${aiFixMsg ? `<div class="mt-2" style="padding:8px 10px;border-radius:8px;background:rgba(223,186,116,0.08);border:1px solid rgba(223,186,116,0.28);font-size:12px;line-height:1.5;color:#F3E2BA;"><b>AI 改错提示句：</b>${esc(aiFixMsg)}</div>` : ""}
            ${t.log_text ? `<pre class="task-log-pre">${esc(t.log_text)}</pre>` : ""}
            ${isDouyinCookieErr ? `
              <div class="info-box-analysis mt-2" style="padding:10px 12px;border-radius:8px;font-size:12px;">
                <div class="fw-600 mb-2">抖音要求登录态 Cookie。点下方「去设置配置」选择你已登录抖音的浏览器或 cookies.txt 文件，保存后再点抓取即可：</div>
                <div class="flex gap-2" style="flex-wrap:wrap;">
                  <button class="btn btn-xs btn-primary" onclick="closeModal();openSettingsModal()">去设置配置 Cookie 来源</button>
                </div>
                <div class="text-xs text-muted mt-2">下载到该文件夹后，点顶栏「扫描本地」即可自动入库并转逐字稿。</div>
              </div>` : ""}
          </div>`;
            }
          )
          .join("");
    body.innerHTML = filterBar + listHtml;
    body.querySelectorAll("[data-copy-key]").forEach((b) =>
      b.addEventListener("click", () => {
        const val = copyMap[b.dataset.copyKey] || "";
        if (val) copyText(val);
      })
    );
    body.querySelectorAll("[data-logf]").forEach((b) =>
      b.addEventListener("click", () => { activeFilter = b.dataset.logf; load(); })
    );
    {
      let errIdx = 0;
      document.getElementById("btnLogsJumpErr")?.addEventListener("click", () => {
        const cards = [...body.querySelectorAll('[data-err-card="1"]')];
        if (!cards.length) return;
        const target = cards[errIdx % cards.length];
        errIdx = (errIdx + 1) % cards.length;
        cards.forEach((c) => { c.style.boxShadow = ""; c.style.borderColor = ""; });
        target.style.borderColor = "#EF4444";
        target.style.boxShadow = "0 0 0 2px rgba(239,68,68,0.55), 0 0 22px rgba(239,68,68,0.28)";
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        const curNum = errIdx === 0 ? cards.length : errIdx;
        toast(`已定位到第 ${curNum} / ${cards.length} 条报错任务`, "ok");
      });
    }
    document.getElementById("btnLogsStopAll")?.addEventListener("click", async () => {
      try {
        const r = await api("/api/tasks/stop", { method: "POST", body: "{}" });
        toast(`已停止 ${r.stopped ?? 0} 个运行中任务（可点「↻ 重新抓取」恢复）`, "ok");
        load();
      } catch (e) { toast(e.message, "err"); }
    });
    document.getElementById("btnLogsClearFailed")?.addEventListener("click", async () => {
      try {
        const r = await api("/api/tasks/clear-failed", { method: "POST", body: "{}" });
        toast(`已清理 ${r.deleted ?? 0} 条失败/取消任务`, "ok");
        load();
      } catch (e) { toast(e.message, "err"); }
    });
    document.getElementById("btnLogsClearDone")?.addEventListener("click", async () => {
      try {
        const r = await api("/api/tasks/clear-done", { method: "POST", body: "{}" });
        toast(`已清空 ${r.deleted ?? 0} 条已完成/旧任务（运行中任务保留）`, "ok");
        load();
      } catch (e) { toast(e.message, "err"); }
    });
    document.getElementById("btnLogsRetryAll")?.addEventListener("click", async () => {
      const retryBtns = [...body.querySelectorAll("[data-retry-url]")];
      if (!retryBtns.length) return toast("当前没有可恢复重试的下载任务", "ok");
      let okCnt = 0;
      for (const rb of retryBtns) {
        try {
          await api("/api/materials/collect", {
            method: "POST",
            body: JSON.stringify({ url_text: rb.dataset.retryUrl, title: rb.dataset.retryTitle || "", platform: "抖音" }),
          });
          okCnt++;
        } catch (_) {}
      }
      toast(`已重新提交 ${okCnt} 条任务到后台队列`, "ok");
      load();
    });
    body.querySelectorAll("[data-retry-url]").forEach((b) =>
      b.addEventListener("click", async () => {
        b.disabled = true;
        b.textContent = "提交中…";
        try {
          await api("/api/materials/collect", {
            method: "POST",
            body: JSON.stringify({ url_text: b.dataset.retryUrl, title: (b.dataset.retryTitle || "").replace(/^抓取素材：/, "") }),
          });
          toast("✓ 已重新提交后台抓取任务", "ok");
          load();
        } catch (e) {
          toast(e.message || "重试失败", "err");
          b.disabled = false;
          b.textContent = "↻ 重新抓取";
        }
      })
    );
  }
  openModal({
    title: "后台任务与运行日志",
    wide: true,
    bodyHtml: `<div class="empty-state">加载中…</div>`,
    footHtml: `<button class="btn" id="btnClearFailedLogs">清空失败记录</button><button class="btn btn-danger" onclick="stopAllTasks()">停止当前/清理僵死任务</button><button class="btn btn-primary" onclick="closeModal()">关闭</button>`,
    onMount() {
      document.getElementById("btnClearFailedLogs")?.addEventListener("click", async () => {
        const r = await api("/api/tasks/clear-failed", { method: "POST", body: "{}" });
        toast(`✓ 已清空 ${r.deleted || 0} 条失败/取消记录`, "ok");
        load();
      });
      load();
      clearInterval(WB.logTimer);
      WB.logTimer = setInterval(() => {
        if (document.getElementById("modalMask").classList.contains("hidden")) {
          clearInterval(WB.logTimer);
          return;
        }
        load();
      }, 2000);
    },
  });
}

async function stopAllTasks() {
  const r = await api("/api/tasks/stop", { method: "POST", body: "{}" });
  toast(`已停止 ${r.stopped} 个运行中任务`, "ok");
}

/* ---- Background Status Polling ---- */
async function pollFooterStatus() {
  try {
    const data = await api("/api/tasks");
    const running = (data.tasks || []).filter((t) => t.status === "running").length;
    document.getElementById("footerDot")?.classList.toggle("running", running > 0);
    document.getElementById("floatingLogsDot")?.classList.toggle("running", running > 0);
    const fs = document.getElementById("footerStatus");
    if (fs) fs.textContent = running > 0 ? `运行 ${running} 项` : "待命";
    const stopBtn = document.getElementById("btnStopTasks");
    if (stopBtn) stopBtn.classList.toggle("active", running > 0);
  } catch {}
}

/* ---- Global Command Palette (⌘K) ---- */
const PALETTE_ACTIONS = [
  { group: "免费", label: "全网找爆款（限 5 条）", desc: "抖音 / B站高赞检索 + 静音自动播放 + 真实热评", run: () => navigate("viral") },
  { group: "免费", label: "同步视频收藏", desc: "拉取已登录收藏夹，视频/图文分类预览", run: () => navigate("dy-favorites") },
  { group: "免费", label: "本地视频素材大全", desc: "浏览已下载原片与离线逐字稿", run: () => navigate("archive") },
  { group: "快捷", label: "模型与系统设置", desc: "配置目录与本地工具路径", run: () => openSettingsModal() },
  { group: "快捷", label: "查看运行日志", desc: "检查后台任务记录", run: () => openLogsModal("") },
];

function openCmdPalette(prefill = "") {
  const mask = document.getElementById("cmdPaletteMask");
  const inp = document.getElementById("cmdPaletteInput");
  if (!mask || !inp) return openCollectModal(prefill);
  mask.classList.remove("hidden");
  inp.value = prefill;
  inp.focus();
  renderCmdPalette();
}

function closeCmdPalette() {
  document.getElementById("cmdPaletteMask")?.classList.add("hidden");
}

function renderCmdPalette() {
  const inp = document.getElementById("cmdPaletteInput");
  const list = document.getElementById("cmdPaletteList");
  if (!inp || !list) return;
  const raw = inp.value.trim();
  const q = raw.toLowerCase();
  const isUrlLike = /https?:\/\/|v\.douyin\.com|b23\.tv|xhslink\.com|bilibili\.com/i.test(raw);
  const hits = q
    ? PALETTE_ACTIONS.filter((a) => `${a.label} ${a.desc} ${a.group}`.toLowerCase().includes(q))
    : PALETTE_ACTIONS;
  let html = "";
  if (raw) {
    html += `<div class="palette-item palette-item--primary" data-pal-collect="1">
      <div class="pal-main"><b>＋ 入卷：</b>${esc(raw.slice(0, 64))}</div>
      <span class="pal-tag">${isUrlLike ? "识别为链接 · 回车收录" : "提交收录弹窗"}</span>
    </div>`;
  }
  html += hits.map((a, i) => `
    <div class="palette-item" data-pal-idx="${PALETTE_ACTIONS.indexOf(a)}" ${i === 0 && !raw ? 'data-first="1"' : ""}>
      <div class="pal-main"><b>${esc(a.label)}</b><span class="pal-desc">${esc(a.desc)}</span></div>
      <span class="pal-tag">${esc(a.group)}</span>
    </div>`).join("");
  if (!html) html = `<div class="text-xs text-muted" style="padding:18px;text-align:center;">未匹配到指令</div>`;
  list.innerHTML = html;

  list.querySelector("[data-pal-collect]")?.addEventListener("click", () => {
    closeCmdPalette();
    openCollectModal(raw);
  });
  list.querySelectorAll("[data-pal-idx]").forEach((el) =>
    el.addEventListener("click", () => {
      const act = PALETTE_ACTIONS[Number(el.dataset.palIdx)];
      closeCmdPalette();
      act?.run();
    })
  );
}

/* ---- Wire Global Controls ---- */
document.addEventListener("DOMContentLoaded", async () => {
  document.getElementById("btnToggleSidebar")?.addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("collapsed");
  });
  document.getElementById("btnOpenPalette")?.addEventListener("click", () => openCmdPalette(""));
  document.getElementById("btnTopFeedback")?.addEventListener("click", () => {
    const curHash = location.hash || "#home";
    openModal({
      title: "🛠 联系客服 · 提交报错 / 问题",
      bodyHtml: `
        <div id="kefuBox" class="text-xs mb-2" style="padding:10px 12px;border-radius:10px;background:rgba(223,186,116,0.10);border:1px solid rgba(223,186,116,0.32);line-height:1.8;color:#F3E3BC;">正在读取客服信息…</div>
        <div class="text-xs text-muted mb-2">当前页面：<code>${esc(curHash)}</code></div>
        <input class="input w-full mb-2" id="feedbackContact" placeholder="你的联系方式（选填：微信 / 飞书 / 手机号）" />
        <textarea class="textarea w-full" id="feedbackInput" style="min-height:105px;line-height:1.7;" placeholder="遇到什么报错、点了哪个按钮没反应，简单写几句就行（不用拍屏幕）…"></textarea>
        <div class="text-xs text-muted mt-2" style="line-height:1.6;">ℹ️ 提交时会自动附带：当前页面、系统/Python 版本、工具安装状态、最近失败任务和服务日志（已自动抹掉电脑用户名和密钥）。</div>
      `,
      footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnSendFeedback">一键提交诊断报告 →</button>`,
      onMount() {
        api("/api/kefu").then((r) => {
          const k = (r && r.kefu) || {};
          const box = document.getElementById("kefuBox");
          if (!box) return;
          box.innerHTML = `<b>${esc(k.name || "客服")}</b>：${k.wechat ? `微信 ${esc(k.wechat)}` : ""}${k.feishu ? ` · 飞书 ${esc(k.feishu)}` : ""}<br>${esc(k.hours || "")}<br>${esc(k.note || "")}`;
        }).catch(() => {});
        document.getElementById("btnSendFeedback")?.addEventListener("click", async () => {
          const msg = (document.getElementById("feedbackInput")?.value || "").trim();
          const contact = (document.getElementById("feedbackContact")?.value || "").trim();
          if (!msg) return toast("请先填写问题描述", "err");
          const btn = document.getElementById("btnSendFeedback");
          btn.disabled = true;
          btn.textContent = "正在整理诊断报告…";
          try {
            const r = await api("/api/feedback", {
              method: "POST",
              body: JSON.stringify({ message: msg, contact, page: curHash }),
            });
            closeModal();
            const fullReport = r.report || (`【谋世工作台 报错】\n页面：${curHash}\n联系：${contact}\n内容：${msg}`);
            try { await navigator.clipboard.writeText(fullReport); } catch (_) {}
            toast(r.feishu_sent ? "✓ 诊断报告已发给客服（也已复制备份）" : "✓ 已生成完整诊断报告并复制！直接粘贴发给客服即可（不用拍照）", "ok");
          } catch (e) {
            toast(e.message || "发送失败", "err");
            btn.disabled = false;
            btn.textContent = "一键提交诊断报告 →";
          }
        });
      },
    });
  });
  document.getElementById("cmdPaletteMask")?.addEventListener("click", (e) => {
    if (e.target.id === "cmdPaletteMask") closeCmdPalette();
  });
  document.getElementById("cmdPaletteInput")?.addEventListener("input", renderCmdPalette);
  document.getElementById("cmdPaletteInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") return closeCmdPalette();
    if (e.key === "Enter") {
      e.preventDefault();
      const raw = e.target.value.trim();
      const collectEl = document.querySelector("#cmdPaletteList [data-pal-collect]");
      const firstEl = document.querySelector("#cmdPaletteList [data-pal-idx]");
      if (raw && /https?:\/\/|v\.douyin\.com|b23\.tv|xhslink\.com|bilibili\.com/i.test(raw) && collectEl) {
        collectEl.click();
      } else if (firstEl && !/https?:\/\//i.test(raw)) {
        firstEl.click();
      } else if (collectEl) {
        collectEl.click();
      }
    }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      const mask = document.getElementById("cmdPaletteMask");
      if (mask?.classList.contains("hidden")) openCmdPalette("");
      else closeCmdPalette();
    } else if (e.key === "Escape") {
      closeCmdPalette();
    }
  });
  document.getElementById("btnOmniAdd")?.addEventListener("click", () => {
    const v = document.getElementById("omniInput")?.value.trim() || "";
    openCollectModal(v);
    if (document.getElementById("omniInput")) document.getElementById("omniInput").value = "";
  });
  document.getElementById("omniInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      document.getElementById("btnOmniAdd")?.click();
    }
  });
  document.getElementById("btnTopSync").addEventListener("click", async () => {
    try {
      const r = await api("/api/sync-local", { method: "POST", body: "{}" });
      toast(`扫描完成：新增素材 ${r.stats.materials}、博主 ${r.stats.creators}、草稿 ${r.stats.topics}`, "ok");
      await refreshSummary();
      navigate(WB.page);
    } catch (e) {
      toast(e.message, "err");
    }
  });
  document.getElementById("btnTopModel")?.addEventListener("click", () => openSettingsModal());
  document.getElementById("btnOpenSettings")?.addEventListener("click", () => openSettingsModal());
  document.getElementById("btnTopVault").addEventListener("click", () => switchModule("vault"));
  document.getElementById("btnToggleAI").addEventListener("click", () => {
    WB.aiOpen = !WB.aiOpen;
    document.getElementById("aiDrawer").classList.toggle("hidden", !WB.aiOpen);
    if (WB.aiOpen && WB.page === "editor") {
      document.getElementById("sidebar").classList.add("collapsed");
    }
    renderAIDrawer();
  });
  document.getElementById("btnAiClose").addEventListener("click", () => {
    WB.aiOpen = false;
    document.getElementById("aiDrawer").classList.add("hidden");
  });
  document.getElementById("btnAiClear").addEventListener("click", async () => {
    try { await api("/api/chat/clear", { method: "POST", body: JSON.stringify({ session_id: "default" }) }); } catch (_) {}
    WB.aiRefs = [];
    WB.aiHistory = [{ role: "assistant", meta: "已新建对话", text: "已清空并开启新对话（对话历史已同步清除）。" }];
    renderAIDrawer();
  });
  document.getElementById("aiModelSelect")?.addEventListener("change", async (e) => {
    const val = e.target.value;
    if (val === "__config__") {
      syncAiModelSelect();
      return openSettingsModal();
    }
    const [prov, model] = val.split("::");
    try {
      const r = await api("/api/settings/model", { method: "POST", body: JSON.stringify({ ai_provider: prov, ai_model: model }) });
      WB.settings = r.settings;
      await refreshSummary();
      renderAIDrawer();
      toast(prov === "none" ? "已切回本地 0 元规则引擎" : `已切换模型：${model}（已开启 6 工具 Agent）`, "ok");
    } catch (err) {
      toast(err.message, "err");
      syncAiModelSelect();
    }
  });

  // Inline @ citation & / skill autocomplete menu
  const suggestEl = document.getElementById("aiSuggestMenu");
  let suggestTimer = null;
  const hideSuggest = () => suggestEl?.classList.add("hidden");
  document.getElementById("aiInput").addEventListener("input", (e) => {
    const ta = e.target;
    const before = ta.value.slice(0, ta.selectionStart || 0);
    const mAt = before.match(/@([^\s@]*)$/);
    const mSl = before.match(/(?:^|\s)\/([^\s/]*)$/);
    clearTimeout(suggestTimer);
    if (mAt) {
      const q = mAt[1];
      suggestTimer = setTimeout(async () => {
        try {
          const r = await api(`/api/chat/refs?q=${encodeURIComponent(q)}`);
          const items = r.items || [];
          if (!items.length) return hideSuggest();
          suggestEl.innerHTML = items.map((it) => `<div class="ai-suggest-item" data-sref='${esc(JSON.stringify(it))}'><span>${esc(it.label)}</span><span class="text-xs text-muted">${esc(it.sub || it.ref)}</span></div>`).join("");
          suggestEl.classList.remove("hidden");
          suggestEl.querySelectorAll("[data-sref]").forEach((row) =>
            row.addEventListener("click", () => {
              const obj = JSON.parse(row.dataset.sref);
              if (!WB.aiRefs.some((x) => x.ref === obj.ref)) WB.aiRefs.push(obj);
              ta.value = ta.value.slice(0, ta.selectionStart - mAt[0].length) + ta.value.slice(ta.selectionStart);
              hideSuggest();
              renderAIDrawer();
              ta.focus();
            })
          );
        } catch (_) { hideSuggest(); }
      }, 150);
    } else if (mSl) {
      const q = mSl[1].toLowerCase();
      suggestTimer = setTimeout(async () => {
        try {
          if (!WB.aiSkillsCache.length) WB.aiSkillsCache = (await api("/api/skills")).skills || [];
          const items = WB.aiSkillsCache.filter((sk) => !q || (sk.name + " " + sk.description).toLowerCase().includes(q)).slice(0, 8);
          if (!items.length) return hideSuggest();
          suggestEl.innerHTML = items.map((sk) => `<div class="ai-suggest-item" data-sskill="${esc(sk.name)}"><span>⚡ ${esc(sk.name)}</span><span class="text-xs text-muted">${esc((sk.description || "").slice(0, 26))}</span></div>`).join("");
          suggestEl.classList.remove("hidden");
          suggestEl.querySelectorAll("[data-sskill]").forEach((row) =>
            row.addEventListener("click", () => {
              const sk = WB.aiSkillsCache.find((x) => x.name === row.dataset.sskill);
              if (sk) WB.aiSkill = { name: sk.name, description: sk.description };
              const leadLen = mSl[0].startsWith("/") ? mSl[0].length : mSl[0].length - 1;
              ta.value = ta.value.slice(0, ta.selectionStart - leadLen) + ta.value.slice(ta.selectionStart);
              hideSuggest();
              renderAIDrawer();
              ta.focus();
            })
          );
        } catch (_) { hideSuggest(); }
      }, 80);
    } else {
      hideSuggest();
    }
  });

  document.getElementById("btnAiSend").addEventListener("click", async () => {
    if (WB.aiSending) return;
    const inp = document.getElementById("aiInput");
    const prompt = inp.value.trim();
    if (!prompt) return;
    hideSuggest();
    inp.value = "";
    const sentRefs = [...WB.aiRefs];
    WB.aiSending = true;
    WB.aiHistory.push({ role: "user", text: prompt, refs: sentRefs });
    const pendingIdx = WB.aiHistory.push({ role: "assistant", meta: "Agent 执行中…", text: "正在思考并调用本地工具…", pending: true }) - 1;
    renderAIDrawer();
    try {
      const r = await api("/api/chat", {
        method: "POST",
        body: JSON.stringify({
          prompt,
          bind_type: WB.aiBind?.type || "",
          bind_id: WB.aiBind?.id || null,
          skill_name: WB.aiSkill?.name || "",
          refs: sentRefs,
          session_id: "default",
        }),
      });
      const res = r.result;
      WB.aiHistory[pendingIdx] = {
        role: "assistant",
        meta: `${res.model}${res.bind_label ? " · " + res.bind_label : ""}`,
        text: res.reply,
        steps: res.steps || [],
        elapsed_ms: res.elapsed_ms || 0,
      };
      renderAIDrawer();
      if (res.updated_topic_id) {
        toast(`AI Agent 已直接写入编辑台并升至 v${res.updated_version}`, "ok");
        await refreshSummary();
        navigate("editor", { topicId: res.updated_topic_id, materialId: WB.editorMaterialId, editorMode: "write" });
      }
    } catch (e) {
      WB.aiHistory[pendingIdx] = { role: "assistant", meta: "出错", text: e.message };
      renderAIDrawer();
    } finally {
      WB.aiSending = false;
    }
  });
  document.getElementById("aiInput").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { hideSuggest(); return; }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      document.getElementById("btnAiSend").click();
    }
  });

  document.querySelectorAll(".rail-btn[data-module]").forEach((btn) => {
    btn.addEventListener("click", () => switchModule(btn.dataset.module));
  });
  document.getElementById("modalClose").addEventListener("click", closeModal);
  document.getElementById("modalMask").addEventListener("click", (e) => {
    if (e.target.id === "modalMask") closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const mask = document.getElementById("modalMask");
      if (mask && !mask.classList.contains("hidden")) {
        closeModal();
        return;
      }
      if (WB.aiOpen) {
        WB.aiOpen = false;
        document.getElementById("aiDrawer")?.classList.add("hidden");
      }
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && document.activeElement) {
      const el = document.activeElement;
      if (!["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(el.tagName) && el.getAttribute("contenteditable") !== "true") {
        if (el.matches("[data-rseg],[data-asel],[data-csel],[data-plat],[role='button']")) {
          e.preventDefault();
          el.click();
        }
      }
    }
  });
  window.addEventListener("hashchange", () => {
    const parsed = parseUrlHash();
    if (parsed && parsed.page !== WB.page) navigate(parsed.page, parsed.opts);
  });
  document.getElementById("btnOpenLogs").addEventListener("click", () => openLogsModal(""));
  document.getElementById("btnStopTasks").addEventListener("click", stopAllTasks);

  await refreshSummary();
  await loadChatHistory();
  renderAIDrawer();
  const initial = parseUrlHash();
  if (initial && ["home", "viral", "dy-favorites", "archive", "more"].includes(initial.page)) navigate(initial.page, initial.opts);
  else navigate("home");
  setTimeout(maybeShowOssWelcomeModal, 260);
  setInterval(pollFooterStatus, 4000);
});

/* ==================== 全局视频播放倍速控制（1x / 1.5x / 2x） ==================== */
const MS_VIDEO_SPEED_KEY = "moushi_video_speed_v1";
const MS_VIDEO_SPEED_OPTIONS = [1, 1.5, 2];
function getPreferredVideoSpeed() {
  try {
    const v = Number(localStorage.getItem(MS_VIDEO_SPEED_KEY));
    return MS_VIDEO_SPEED_OPTIONS.includes(v) ? v : 1;
  } catch (_) {
    return 1;
  }
}
function setPreferredVideoSpeed(rate) {
  const n = Number(rate);
  const r = MS_VIDEO_SPEED_OPTIONS.includes(n) ? n : 1;
  try {
    localStorage.setItem(MS_VIDEO_SPEED_KEY, String(r));
  } catch (_) {}
  return r;
}
function renderSpeedBarHtml(extraCls = "") {
  const cur = getPreferredVideoSpeed();
  return `<div class="ms-speed-bar ${extraCls}" role="group" aria-label="播放倍速">` +
    MS_VIDEO_SPEED_OPTIONS.map((r) => `<button type="button" class="ms-speed-btn${r === cur ? " is-active" : ""}" data-ms-speed="${r}">${r}x</button>`).join("") +
    `</div>`;
}
function bindVideoSpeedControls(videoEl, barEl) {
  if (!videoEl || !barEl) return;
  const syncBtns = (rate) => {
    barEl.querySelectorAll("[data-ms-speed]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.msSpeed) === rate);
    });
  };
  const applyRate = (rate) => {
    const r = MS_VIDEO_SPEED_OPTIONS.includes(Number(rate)) ? Number(rate) : 1;
    try { videoEl.playbackRate = r; } catch (_) {}
    syncBtns(r);
  };
  applyRate(getPreferredVideoSpeed());
  videoEl.addEventListener("loadedmetadata", () => applyRate(getPreferredVideoSpeed()));
  videoEl.addEventListener("play", () => applyRate(getPreferredVideoSpeed()));
  barEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ms-speed]");
    if (!btn) return;
    e.stopPropagation();
    const r = setPreferredVideoSpeed(btn.dataset.msSpeed);
    applyRate(r);
    document.querySelectorAll(".ms-speed-bar [data-ms-speed]").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.msSpeed) === r);
    });
    document.querySelectorAll("video").forEach((v) => {
      if (v !== videoEl) {
        try { v.playbackRate = r; } catch (_) {}
      }
    });
  });
}
