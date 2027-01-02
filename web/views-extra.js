/* Creator Workbench — Edit (koubo-cut), Ops (9 Platforms & Maitian), Vault (Mubu) & Settings */

/* ==================== 2C. 内容校准（Cheat on Content 全量只读直连） ==================== */
async function renderCheatCalibration(container) {
  let tab = "overview"; // overview | predictions | plan | candidates | rubric | voice

  const data = await api("/api/cheat-calibration");
  const st = data.state || {};
  const eps = data.episodes || [];
  const preds = data.predictions || [];
  const docs = data.docs || {};
  const pendingCount = (st.pending_retros || []).length;
  const completed = eps.length;
  const total = st.calibration_samples || 10;
  const avgCps = eps.length ? (eps.reduce((a, e) => a + e.cps, 0) / eps.length).toFixed(2) : "—";

  function draw() {
    container.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <div class="flex items-center gap-2">
              <span class="page-title">内容校准（Cheat on Content）</span>
              <span class="badge-pill badge-green">只读直连 · 不改锁死预测</span>
            </div>
            <div class="page-sub">对标：${esc(st.benchmark_name || "—")} · Rubric：${esc(st.rubric_version || "v0")} · 已完成真人实拍 ${completed}/${total} 期</div>
          </div>
          <button class="btn btn-primary btn-sm" id="btnCheatAskAI">✦ 让 Gemini 结合校准进度出下一期</button>
        </div>

        <div class="tab-group mb-3">
          ${[
            ["overview", "总览与进度"],
            ["predictions", `预测与复盘 (${preds.length})`],
            ["plan", "10 期计划"],
            ["candidates", "候选选题池"],
            ["rubric", "标尺与受众"],
            ["voice", "人声语料日志"],
          ].map(([k, l]) => `<button class="tab-btn ${tab === k ? "active" : ""}" data-chtab="${k}">${l}</button>`).join("")}
        </div>

        ${tab === "overview" ? `
          <div class="kpi-grid">
            <div class="kpi-card"><div class="top"><span>真人语料进度</span><span>前 10 期铁律</span></div><div class="val">${completed} / ${total}</div><div class="dim-bar-track mt-2"><div class="dim-bar-fill" style="width:${Math.min(100, Math.round(completed / total * 100))}%"></div></div></div>
            <div class="kpi-card"><div class="top"><span>平均口播语速</span><span>字 / 秒</span></div><div class="val">${avgCps}</div><div class="sub">来自已转写实拍原声</div></div>
            <div class="kpi-card"><div class="top"><span>待复盘预测</span><span>T+3 天对账</span></div><div class="val" style="color:${pendingCount > 0 ? "var(--warn-text)" : "var(--text)"};">${pendingCount}</div><div class="sub">锁死盲预测只读保护</div></div>
            <div class="kpi-card"><div class="top"><span>当前标尺版本</span><span>schema ${esc(st.schema_version || "")}</span></div><div class="val">${esc(st.rubric_version || "v0")}</div><div class="sub">最近发布 ID：${esc((st.last_published_platform_id || "—").slice(-6))}</div></div>
          </div>
          <div class="card" style="padding:0;overflow:hidden;">
            <div style="padding:12px 14px;border-bottom:1px solid var(--border);" class="fw-700 text-sm">已完成实拍逐字稿明细（${eps.length} 期）</div>
            <table class="data-table">
              <thead><tr><th>期数</th><th>标题</th><th>日期</th><th>时长</th><th>字数</th><th>语速</th></tr></thead>
              <tbody>
                ${eps.length ? eps.map((e) => `<tr><td class="fw-600">第 ${e.episode} 期</td><td class="fw-600">${esc(e.title)}</td><td class="text-xs text-muted">${esc(e.date)}</td><td>${e.duration_sec}s</td><td>${e.chars}</td><td>${e.cps} 字/秒</td></tr>`).join("") : `<tr><td colspan="6" class="empty-state">暂无记录</td></tr>`}
              </tbody>
            </table>
          </div>
        ` : ""}

        ${tab === "predictions" ? `
          <div>
            ${preds.length ? preds.map((p) => `
              <div class="card mb-3">
                <div class="flex justify-between items-center mb-2">
                  <span class="fw-700 text-sm">${esc(p.name)}</span>
                  <span class="badge-pill ${p.pending ? "badge-amber" : "badge-green"}">${p.pending ? "待复盘对账" : "已归档"}</span>
                </div>
                <article class="md-reader" style="max-width:none;padding:0;">${renderMarkdown(p.content)}</article>
              </div>`).join("") : `<div class="card empty-state">暂无预测文件。</div>`}
          </div>
        ` : ""}

        ${tab === "plan" ? `<div class="card"><article class="md-reader">${renderMarkdown(docs.plan || "暂无 10 期计划")}</article></div>` : ""}
        ${tab === "candidates" ? `<div class="card"><article class="md-reader">${renderMarkdown(docs.candidates || "暂无候选选题池")}</article></div>` : ""}
        ${tab === "voice" ? `<div class="card"><article class="md-reader">${renderMarkdown(docs.voice || "暂无人声语料日志")}</article></div>` : ""}
        ${tab === "rubric" ? `
          <div class="card mb-3"><article class="md-reader">${renderMarkdown(docs.rubric || "")}</article></div>
          <div class="card mb-3"><article class="md-reader">${renderMarkdown(docs.audience || "")}</article></div>
          <div class="card"><article class="md-reader">${renderMarkdown(docs.benchmark || "")}</article></div>
        ` : ""}
      </div>
    `;

    container.querySelectorAll("[data-chtab]").forEach((b) =>
      b.addEventListener("click", () => { tab = b.dataset.chtab; draw(); })
    );
    document.getElementById("btnCheatAskAI").addEventListener("click", () => {
      WB.aiOpen = true;
      document.getElementById("aiDrawer").classList.remove("hidden");
      renderAIDrawer();
      document.getElementById("aiInput").value = `我当前 Cheat on Content 进度是 ${completed}/${total} 期，平均语速 ${avgCps} 字/秒，还有 ${pendingCount} 篇待复盘预测。按「前 10 期只给强反差狠选题标题 + 1 句核心切入点，不代写全文」的铁律，给我推荐下 1 期最该拍的 1 个选题。`;
      document.getElementById("aiInput").focus();
    });
  }

  draw();
}

/* ==================== 3. 知识沉淀（幕布笔记、核心底座与 Obsidian / 目录导入） ==================== */
async function renderVault(container) {
  let docs = [];
  let sources = [];
  let selPath = "";
  let kw = "";
  const collapsedGroups = new Set();

  async function reload() {
    const data = await api("/api/vault");
    docs = data.docs || [];
    sources = data.sources || [];
    if (!selPath || !docs.some((d) => d.path === selPath)) {
      selPath = docs[0]?.path || "";
    }
  }

  function openImportVaultModal() {
    openModal({
      title: "导入知识库（目录 / Obsidian / 本地文件）",
      wide: true,
      bodyHtml: `
        <div class="text-xs text-muted mb-3">挂载本地目录或 Obsidian 库后，工作台会<b>实时直读原文件</b>（自动跳过 <code>.obsidian</code>、<code>.git</code>、<code>.trash</code> 等目录，单库最多 500 篇）。移除时只解除绑定，<b>绝不会删除电脑原文件</b>。</div>
        <div class="card mb-3" style="padding:14px;">
          <div class="fw-700 mb-2" style="font-size:13.5px;">方式一：挂载本地目录 / Obsidian 仓库</div>
          <label class="text-xs text-muted">目录路径（例如 <code>~/my-notes</code>）</label>
          <input class="input w-full mt-2 mb-2" id="impVaultPath" placeholder="/Users/…/你的Obsidian库或笔记目录" />
          <label class="text-xs text-muted">显示名称（选填，留空自动取文件夹名）</label>
          <input class="input w-full mt-2 mb-2" id="impVaultName" placeholder="例如：我的 Obsidian 主库" />
          <button class="btn btn-primary btn-sm" id="btnMountVault">挂载并扫描目录</button>
        </div>
        <div class="card" style="padding:14px;">
          <div class="fw-700 mb-2" style="font-size:13.5px;">方式二：直接导入 .md / .txt 文件</div>
          <div class="text-xs text-muted mb-2">选中的文件会保存到工作台的 <code>imported-docs/</code> 目录里，支持多选。</div>
          <input class="input w-full" type="file" id="impVaultFiles" multiple accept=".md,.markdown,.txt" style="padding-top:4px;" />
          <div class="text-xs text-muted mt-2" id="impVaultFileHint">未选择文件</div>
          <button class="btn btn-sm mt-2" id="btnUploadVaultFiles" disabled>导入选中文件</button>
        </div>
      `,
      footHtml: `<button class="btn" onclick="closeModal()">关闭</button>`,
      onMount() {
        const fileInp = document.getElementById("impVaultFiles");
        const fileHint = document.getElementById("impVaultFileHint");
        const uploadBtn = document.getElementById("btnUploadVaultFiles");
        let pickedFiles = [];

        document.getElementById("btnMountVault")?.addEventListener("click", async () => {
          const path = document.getElementById("impVaultPath").value.trim();
          const name = document.getElementById("impVaultName").value.trim();
          if (!path) return toast("请填写目录路径", "err");
          const btn = document.getElementById("btnMountVault");
          btn.disabled = true;
          btn.textContent = "扫描中…";
          try {
            const res = await api("/api/vault/add-source", {
              method: "POST",
              body: JSON.stringify({ path, name }),
            });
            toast(`已挂载「${res.source.name}」，扫描到 ${res.source.doc_count} 篇文档`, "ok");
            closeModal();
            await reload();
            draw();
          } catch (e) {
            toast(e.message || "挂载失败", "err");
            btn.disabled = false;
            btn.textContent = "挂载并扫描目录";
          }
        });

        fileInp?.addEventListener("change", () => {
          pickedFiles = Array.from(fileInp.files || []);
          fileHint.textContent = pickedFiles.length ? `已选 ${pickedFiles.length} 个文件：${pickedFiles.map((f) => f.name).join("、")}` : "未选择文件";
          uploadBtn.disabled = pickedFiles.length === 0;
        });

        uploadBtn?.addEventListener("click", async () => {
          if (!pickedFiles.length) return;
          uploadBtn.disabled = true;
          uploadBtn.textContent = "导入中…";
          try {
            const payload = [];
            for (const f of pickedFiles) {
              payload.push({ name: f.name, content: await f.text() });
            }
            const res = await api("/api/vault/upload", {
              method: "POST",
              body: JSON.stringify({ files: payload }),
            });
            toast(`成功导入 ${res.count} 篇文档`, "ok");
            if (res.saved?.[0]?.path) selPath = res.saved[0].path;
            closeModal();
            await reload();
            draw();
          } catch (e) {
            toast(e.message || "导入失败", "err");
            uploadBtn.disabled = false;
            uploadBtn.textContent = "导入选中文件";
          }
        });
      },
    });
  }

  async function draw() {
    const q = kw.toLowerCase();
    const filtered = q
      ? docs.filter((d) => `${d.name} ${d.rel_path || ""} ${d.group || ""}`.toLowerCase().includes(q))
      : docs;

    const groups = new Map();
    for (const d of filtered) {
      const g = d.group || "未分组";
      if (!groups.has(g)) groups.set(g, { name: g, sourceId: d.source_id || "", sourceType: d.source_type || "", items: [] });
      groups.get(g).items.push(d);
    }
    // Also show empty mounted sources so user can see/remove them
    if (!q) {
      for (const s of sources) {
        if (!groups.has(s.name)) {
          groups.set(s.name, { name: s.name, sourceId: s.id, sourceType: s.is_obsidian ? "obsidian" : "mounted", items: [], missing: !s.exists });
        }
      }
    }

    let docContent = "";
    let docName = "";
    let docMeta = "";
    if (selPath) {
      try {
        const res = await api(`/api/vault/doc?path=${encodeURIComponent(selPath)}`);
        docContent = res.doc.content;
        docName = res.doc.name;
        const curDoc = docs.find((d) => d.path === selPath);
        if (curDoc) docMeta = `${curDoc.group} · ${curDoc.rel_path || curDoc.name} · ${curDoc.updated_at}`;
      } catch (e) {
        docContent = "读取失败：" + e.message;
      }
    }

    container.innerHTML = `
      <div class="dual-hub" style="grid-template-columns:320px 1fr;">
        <div class="dual-col">
          <div class="dual-col-head">
            <div class="flex justify-between items-center mb-2 gap-2">
              <div class="fw-700">知识沉淀 · ${filtered.length} 篇</div>
              <button class="btn btn-primary btn-xs" id="btnImportVault">+ 导入知识库</button>
            </div>
            <input class="input w-full" id="vaultSearch" value="${esc(kw)}" placeholder="检索文件名 / 目录 / Obsidian 笔记…" />
          </div>
          <div class="dual-col-scroll" style="padding:8px;">
            ${[...groups.values()].map((g) => {
              const isCol = collapsedGroups.has(g.name);
              const tag = g.sourceType === "obsidian" ? "Obsidian" : g.sourceType === "mounted" ? "目录" : "";
              return `
                <div style="margin-bottom:8px;">
                  <div class="flex justify-between items-center" style="padding:5px 8px;border-radius:6px;cursor:pointer;font-size:11.5px;font-weight:700;color:#D6BA82;" data-vgroup="${esc(g.name)}">
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${isCol ? "▸" : "▾"} ${esc(g.name)} (${g.items.length})${tag ? ` <span class="badge-pill" style="font-size:10px;padding:1px 5px;margin-left:3px;">${tag}</span>` : ""}</span>
                    ${g.sourceId ? `<button class="btn btn-xs btn-danger" style="padding:1px 6px;font-size:10.5px;" data-vrm="${esc(g.sourceId)}" data-vrmname="${esc(g.name)}" onclick="event.stopPropagation()">移除</button>` : ""}
                  </div>
                  ${isCol ? "" : (g.items.length ? g.items.map((d) => `
                    <div class="nav-item ${d.path === selPath ? "active" : ""}" style="flex-direction:column;align-items:flex-start;gap:2px;margin-left:4px;" title="${esc(d.rel_path || d.name)}" data-vpath="${esc(d.path)}">
                      <span style="font-size:12.5px;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(prettyTitle(d.name))}</span>
                      <span class="text-xs text-muted" style="width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(d.rel_path && d.rel_path !== d.name ? d.rel_path : d.group)} · ${esc(d.updated_at)}</span>
                    </div>`).join("") : `<div class="text-xs text-muted" style="padding:4px 12px;">${g.missing ? "目录不存在或已移动" : "目录下暂无 .md / .txt 文件"}</div>`)}
                </div>`;
            }).join("") || `<div class="empty-state">没有匹配的文档。点击右上角「+ 导入知识库」挂载 Obsidian 或上传文件。</div>`}
          </div>
        </div>
        <div class="dual-col">
          <div class="dual-col-head flex justify-between items-center gap-2">
            <div style="min-width:0;">
              <div class="fw-700" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(prettyTitle(docName) || "选择一篇笔记")}</div>
              ${docMeta ? `<div class="text-xs text-muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(docMeta)}</div>` : ""}
            </div>
            <div class="flex gap-2" style="flex-shrink:0;">
              <button class="btn btn-xs" id="btnVaultRefresh">刷新</button>
              <button class="btn btn-xs" onclick="copyText(document.getElementById('vaultRawStore')?.value||'')">复制全文</button>
            </div>
          </div>
          <div class="dual-col-scroll">
            <textarea id="vaultRawStore" class="hidden">${esc(docContent)}</textarea>
            <article class="md-reader">${renderMarkdown(docContent)}</article>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btnImportVault")?.addEventListener("click", openImportVaultModal);
    document.getElementById("btnVaultRefresh")?.addEventListener("click", async () => {
      await reload();
      toast("已刷新知识库列表", "ok");
      draw();
    });

    {
      let vTimer = null;
      document.getElementById("vaultSearch")?.addEventListener("input", (e) => {
        const val = e.target.value;
        const pos = e.target.selectionStart;
        clearTimeout(vTimer);
        vTimer = setTimeout(() => {
          kw = val.trim();
          draw().then(() => {
            const ni = document.getElementById("vaultSearch");
            if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (_) {} }
          });
        }, 180);
      });
    }
    container.querySelectorAll("[data-vgroup]").forEach((el) =>
      el.addEventListener("click", () => {
        const g = el.dataset.vgroup;
        if (collapsedGroups.has(g)) collapsedGroups.delete(g);
        else collapsedGroups.add(g);
        draw();
      })
    );
    container.querySelectorAll("[data-vrm]").forEach((el) =>
      el.addEventListener("click", async () => {
        const id = el.dataset.vrm;
        const nm = el.dataset.vrmname;
        if (!confirm(`确定移除已挂载的知识库「${nm}」吗？（只解除绑定，不会删除你电脑上的原文件）`)) return;
        await api("/api/vault/remove-source", { method: "POST", body: JSON.stringify({ id }) });
        toast(`已移除「${nm}」`, "ok");
        await reload();
        draw();
      })
    );
    container.querySelectorAll("[data-vpath]").forEach((el) =>
      el.addEventListener("click", () => { selPath = el.dataset.vpath; draw(); })
    );
  }

  await reload();
  await draw();
}

/* ==================== 5. 技能中心（扫描本机 + 客户导入 + 一键挂载 AI 使用） ==================== */
async function renderSkillsHub(container) {
  let kw = "";
  let srcFilter = "全部";
  let selName = null;

  async function draw() {
    const data = await api("/api/skills");
    const allSkills = data.skills || [];
    const filtered = allSkills.filter((sk) => {
      if (srcFilter !== "全部" && sk.source !== srcFilter) return false;
      if (kw && !(sk.name + " " + sk.description).toLowerCase().includes(kw.toLowerCase())) return false;
      return true;
    });
    if (!selName && filtered.length) selName = filtered[0].name;
    let sel = filtered.find((x) => x.name === selName) || (filtered[0] || null);
    if (sel) selName = sel.name;

    const counts = {
      all: allSkills.length,
      user: allSkills.filter((x) => x.source === "用户导入").length,
      sync: allSkills.filter((x) => x.source === "工作台同步").length,
    };

    container.innerHTML = `
      <div class="dual-hub" style="grid-template-columns:1.15fr 1.35fr;">
        <div class="dual-col">
          <div class="dual-col-head">
            <div class="flex justify-between items-center mb-2">
              <div class="flex items-center gap-2">
                <span class="page-title" style="font-size:18px;">技能库</span>
                <span class="badge-pill">${counts.all} 个工作台技能</span>
              </div>
              <button class="btn btn-primary btn-sm" id="btnImportSkill">+ 导入新 Skill</button>
            </div>
            <div class="flex gap-2 mb-2" style="flex-wrap:wrap;">
              ${[
                ["全部", `全部 (${counts.all})`],
                ["工作台同步", `工作台同步 (${counts.sync})`],
                ["用户导入", `导入 (${counts.user})`],
              ].map(([k, l]) => `<button class="btn btn-xs ${srcFilter === k ? "btn-primary" : ""}" data-sksrc="${k}">${l}</button>`).join("")}
            </div>
            <input class="input w-full" id="skillSearch" value="${esc(kw)}" placeholder="搜索工作台技能（如 douyin / koubo / 转写）…" />
          </div>
          <div class="dual-col-scroll">
            ${filtered.length ? filtered.map((sk) => `
              <div class="feed-card" style="cursor:pointer;${sel && sk.name === sel.name ? "border-color:#DFBA74;" : ""}" data-sksel="${esc(sk.name)}" tabindex="0" role="button">
                <div class="feed-body">
                  <div class="flex items-center gap-2">
                    <span class="fw-700" style="font-size:13.5px;color:#F5F1E8;">⚡ ${esc(sk.name)}</span>
                    <span class="badge-pill ${sk.source === "用户导入" ? "badge-amber" : sk.source === "本地已装" ? "badge-green" : "badge-blue"}">${esc(sk.source)}</span>
                  </div>
                  <div class="feed-meta" style="margin-top:5px;">${esc((sk.description || "暂无说明").slice(0, 110))}</div>
                </div>
                <div class="feed-actions" style="flex-direction:column;gap:4px;">
                  <button class="btn btn-xs btn-primary" data-skuse="${esc(sk.name)}" onclick="event.stopPropagation()">使用</button>
                  ${sk.removable ? `<button class="btn btn-xs btn-danger" data-skdel="${esc(sk.slug)}" data-name="${esc(sk.name)}" onclick="event.stopPropagation()">删除</button>` : ""}
                </div>
              </div>`).join("") : `<div class="empty-state">没有匹配的技能。点右上角「+ 导入新 Skill」上传或粘贴客户的 SKILL.md 即可立刻使用。</div>`}
          </div>
        </div>

        <div class="dual-col">
          <div class="dual-col-head flex justify-between items-center gap-2" style="flex-wrap:wrap;">
            <span class="fw-700">${sel ? `⚡ ${esc(sel.name)}` : "技能详情"}</span>
            ${sel ? `
              <div class="flex gap-2">
                <button class="btn btn-xs" id="btnSkCopy">复制全文</button>
                <button class="btn btn-xs btn-primary" id="btnSkUseNow">✦ 立即挂载并调用</button>
              </div>` : ""}
          </div>
          <div class="dual-col-scroll">
            ${sel ? `
              <div class="card mb-3 text-xs text-sub">
                <div><b>来源：</b>${esc(sel.source)} · <b>大小：</b>${sel.size} 字节</div>
                <div class="mt-2"><b>路径：</b><code>${esc(sel.path)}</code></div>
              </div>
              <article class="md-reader" style="max-width:none;padding:2px 4px 40px;">${renderMarkdown(sel.content)}</article>
            ` : `<div class="empty-state">在左侧选择一个技能查看完整说明书，或点击「立即使用」挂载进 AI 助手。</div>`}
          </div>
        </div>
      </div>
    `;

    const useSkill = (skObj) => {
      if (!skObj) return;
      WB.aiSkill = { name: skObj.name, description: skObj.description };
      WB.aiOpen = true;
      document.getElementById("aiDrawer").classList.remove("hidden");
      renderAIDrawer();
      toast(`已挂载技能「${skObj.name}」，在右侧直接提问即可按此技能执行！`, "ok");
      document.getElementById("aiInput")?.focus();
    };

    container.querySelectorAll("[data-sksrc]").forEach((b) => b.addEventListener("click", () => { srcFilter = b.dataset.sksrc; selName = null; draw(); }));
    {
      let skTimer = null;
      document.getElementById("skillSearch")?.addEventListener("input", (e) => {
        const val = e.target.value;
        const pos = e.target.selectionStart;
        clearTimeout(skTimer);
        skTimer = setTimeout(() => {
          kw = val.trim();
          draw().then(() => {
            const ni = document.getElementById("skillSearch");
            if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (_) {} }
          });
        }, 180);
      });
    }
    container.querySelectorAll("[data-sksel]").forEach((el) => el.addEventListener("click", () => { selName = el.dataset.sksel; draw(); }));
    container.querySelectorAll("[data-skuse]").forEach((b) => b.addEventListener("click", () => useSkill(allSkills.find((x) => x.name === b.dataset.skuse))));
    document.getElementById("btnSkUseNow")?.addEventListener("click", () => useSkill(sel));
    document.getElementById("btnSkCopy")?.addEventListener("click", () => copyText(sel.content));
    container.querySelectorAll("[data-skdel]").forEach((b) =>
      b.addEventListener("click", async () => {
        if (!confirm(`确定删除用户导入的技能「${b.dataset.name}」吗？`)) return;
        await api("/api/skills/delete", { method: "POST", body: JSON.stringify({ slug: b.dataset.skdel }) });
        if (WB.aiSkill?.name === b.dataset.name) { WB.aiSkill = null; renderAIDrawer(); }
        selName = null;
        toast("已删除该导入技能", "ok");
        draw();
      })
    );
    document.getElementById("btnImportSkill").addEventListener("click", () => {
      openModal({
        title: "导入新 Skill（上传 SKILL.md 或直接粘贴）",
        wide: true,
        bodyHtml: `
          <div class="text-xs text-muted mb-3">客户自己的任何 <code>SKILL.md</code> 或提示词模板都可以直接丢进来，保存进本工作台 <code>data/skills/</code>，点「立即使用」就能挂进右侧 AI 对话干活。</div>
          <div class="grid-2 mb-2">
            <div>
              <label class="text-xs text-muted">技能名称（留空会自动从文件内容读取）</label>
              <input class="input w-full mt-2" id="impSkName" placeholder="例如：小红书爆款标题手" />
            </div>
            <div>
              <label class="text-xs text-muted">或选择本地 .md 文件直接读取</label>
              <input class="input w-full mt-2" type="file" id="impSkFile" accept=".md,.txt" style="padding-top:4px;" />
            </div>
          </div>
          <label class="text-xs text-muted">一句话简介（选填）</label>
          <input class="input w-full mt-2 mb-2" id="impSkDesc" placeholder="例如：输入产品卖点，直接生成 10 个高点击标题与开头钩子" />
          <label class="text-xs text-muted">技能正文（SKILL.md / 流程规则 / 输出格式）</label>
          <textarea class="textarea w-full mt-2" id="impSkContent" style="min-height:220px;" placeholder="# 技能角色与目标&#10;你是…&#10;&#10;## 执行步骤&#10;1. …&#10;2. …"></textarea>
        `,
        footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnDoImpSk">保存并启用</button>`,
        onMount() {
          document.getElementById("impSkFile").addEventListener("change", async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const txt = await f.text();
            document.getElementById("impSkContent").value = txt;
            if (!document.getElementById("impSkName").value.trim()) {
              document.getElementById("impSkName").value = f.name.replace(/\.(md|txt)$/i, "");
            }
          });
          document.getElementById("btnDoImpSk").addEventListener("click", async () => {
            const content = document.getElementById("impSkContent").value.trim();
            if (!content) return toast("请先上传文件或粘贴技能正文", "err");
            try {
              const r = await api("/api/skills/import", {
                method: "POST",
                body: JSON.stringify({
                  name: document.getElementById("impSkName").value.trim(),
                  description: document.getElementById("impSkDesc").value.trim(),
                  content,
                }),
              });
              selName = r.skill.name;
              closeModal();
              toast(`已导入技能「${r.skill.name}」，可立即点击使用！`, "ok");
              draw();
            } catch (err) {
              toast(err.message, "err");
            }
          });
        },
      });
    });
  }

  await draw();
}

/* ==================== 4. 设置弹窗（目录 / 可选 LLM API / Ollama） ==================== */
async function openSettingsModal() {
  const s = (await api("/api/settings")).settings;
  openModal({
    title: "工作台设置（本机私有 · 不上传云端）",
    wide: true,
    bodyHtml: `
      <div class="fw-700 text-sm mb-2">本地目录坐标</div>
      <label class="text-xs text-muted">原稿目录（dl-video & mp4-text 默认扫描）</label>
      <input class="input w-full mb-2" id="setOrigDir" value="${esc(s.orig_dir || "")}" />
      <label class="text-xs text-muted">内容校准 / 幕布目录</label>
      <input class="input w-full mb-2" id="setCalDir" value="${esc(s.calibration_dir || "")}" />
      <label class="text-xs text-muted">麦田多平台分发目录</label>
      <input class="input w-full mb-3" id="setMaitianDir" value="${esc(s.maitian_dir || "")}" />

      <div class="side-divider"></div>
      <div class="fw-700 text-sm mb-2">运营资料（修订快照 · 当前 ${s.ops_revision ? `v${esc(s.ops_revision)}` : "未设置"}${s.ops_updated_at ? ` · ${esc(s.ops_updated_at)}` : ""}）</div>
      <div class="text-xs text-muted mb-2">每次保存修改会自动递增版本号；拆解素材时会锁定当时版本，保证报告贴合你的账号定位且不串味。</div>
      <div class="grid-2 mb-2">
        <div>
          <label class="text-xs text-muted">我是谁</label>
          <input class="input w-full mt-2" id="setOpsWho" value="${esc(s.ops_who || "")}" placeholder="例如：24岁香港仔，中医本科转战AI与香港保险" />
        </div>
        <div>
          <label class="text-xs text-muted">目标受众</label>
          <input class="input w-full mt-2" id="setOpsAudience" value="${esc(s.ops_audience || "")}" placeholder="例如：想搞副业/用AI提效的普通人" />
        </div>
      </div>
      <div class="grid-2 mb-3">
        <div>
          <label class="text-xs text-muted">表达风格</label>
          <input class="input w-full mt-2" id="setOpsStyle" value="${esc(s.ops_style || "")}" placeholder="例如：直球犀利、短句大白话、不端着" />
        </div>
        <div>
          <label class="text-xs text-muted">商业与产品</label>
          <input class="input w-full mt-2" id="setOpsProduct" value="${esc(s.ops_product || "")}" placeholder="例如：香港保险咨询 / AI工具教程" />
        </div>
      </div>

      <div class="side-divider"></div>
      <div class="fw-700 text-sm mb-2">下载 Cookie 来源（抖音等需登录态网站 · 默认关闭）</div>
      <div class="text-xs text-muted mb-2">默认「关闭」，工作台不会擅自读取你的浏览器登录态。只有你显式选择后，才会在本机调用 <code>yt-dlp</code> 时传入对应参数（绝不上传云端）。</div>
      <div class="grid-2 mb-3">
        <div>
          <label class="text-xs text-muted">来源模式</label>
          <select class="select w-full mt-2" id="setDlCookieMode">
            <option value="none" ${(s.dl_cookie_mode || "none") === "none" ? "selected" : ""}>关闭（默认，不读取浏览器）</option>
            <option value="safari" ${s.dl_cookie_mode === "safari" ? "selected" : ""}>Safari</option>
            <option value="chrome" ${s.dl_cookie_mode === "chrome" ? "selected" : ""}>Google Chrome</option>
            <option value="edge" ${s.dl_cookie_mode === "edge" ? "selected" : ""}>Microsoft Edge</option>
            <option value="chromium" ${s.dl_cookie_mode === "chromium" ? "selected" : ""}>Chromium</option>
            <option value="firefox" ${s.dl_cookie_mode === "firefox" ? "selected" : ""}>Firefox</option>
            <option value="brave" ${s.dl_cookie_mode === "brave" ? "selected" : ""}>Brave</option>
            <option value="file" ${s.dl_cookie_mode === "file" ? "selected" : ""}>自定义 cookies.txt 文件</option>
          </select>
        </div>
        <div>
          <label class="text-xs text-muted">cookies.txt 路径（选「自定义文件」时填写）</label>
          <input class="input w-full mt-2" id="setDlCookiesFile" value="${esc(s.dl_cookies_file || "")}" placeholder="/Users/你的名字/Downloads/cookies.txt" />
        </div>
      </div>

      <div class="side-divider"></div>
      <div class="fw-700 text-sm mb-2">AI 模型接口（默认 0 元本地规则引擎）</div>
      <div class="text-xs text-muted mb-2">兼容任何 OpenAI 格式接口（如本机 Ollama <code>http://127.0.0.1:11434/v1</code>、DeepSeek、OpenAI）。留空或选「关闭」则始终走免费本地规则引擎，不产生任何费用。</div>
      <div class="grid-2 mb-2">
        <div>
          <label class="text-xs text-muted">模式</label>
          <select class="select w-full mt-2" id="setProvider">
            <option value="none" ${s.ai_provider === "none" ? "selected" : ""}>关闭（仅用 0 元本地规则引擎）</option>
            <option value="openai_compat" ${s.ai_provider === "openai_compat" ? "selected" : ""}>启用兼容 OpenAI 接口</option>
          </select>
        </div>
        <div>
          <label class="text-xs text-muted">模型名称</label>
          <input class="input w-full mt-2" id="setModel" value="${esc(s.ai_model || "")}" placeholder="例如：qwen2.5:7b / deepseek-chat" />
        </div>
      </div>
      <label class="text-xs text-muted">接口地址（Base URL）</label>
      <input class="input w-full mb-2" id="setBaseUrl" value="${esc(s.ai_base_url || "")}" placeholder="http://127.0.0.1:11434/v1" />
      <div class="flex gap-2 flex-wrap mb-2">
        <span class="text-xs text-muted" style="align-self:center;">一键填充：</span>
        <button class="btn btn-xs" type="button" data-preset="deepseek">DeepSeek（国内直连）</button>
        <button class="btn btn-xs" type="button" data-preset="qwen">通义千问（国内直连）</button>
        <button class="btn btn-xs" type="button" data-preset="glm">智谱 GLM（国内直连）</button>
        <button class="btn btn-xs" type="button" data-preset="google">Google Gemini</button>
      </div>
      <div id="setPresetHint" class="text-xs text-muted mb-2"></div>
      <label class="text-xs text-muted">API Key（本机 Ollama 可留空；当前：${esc(s.ai_api_key_masked || "未填写")}）</label>
      <div class="flex gap-2">
        <input class="input w-full" id="setApiKey" type="password" placeholder="留空表示不修改现有 Key" />
        ${s.ai_api_key_masked ? `<button class="btn btn-xs btn-danger" id="btnClearKey" type="button" style="height:32px;white-space:nowrap;">清空 Key</button>` : ""}
      </div>
      <div id="setTestResult" class="text-xs mt-2"></div>
    `,
    footHtml: `<button class="btn" id="btnTestConn">测试连接</button><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnSaveSettings">保存设置</button>`,
    onMount() {
      let clearKey = false;
      const PRESETS = {
        deepseek: { url: "https://api.deepseek.com/v1", model: "deepseek-chat", hint: "已填 DeepSeek：把 Key 粘贴到下方并点「测试连接」→「保存设置」。仅消耗 token，其余全免费。" },
        qwen: { url: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", hint: "已填通义千问：把 DashScope Key 粘贴到下方并点「测试连接」→「保存设置」。仅消耗 token，其余全免费。" },
        glm: { url: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-flash", hint: "已填智谱 GLM：把 Key 粘贴到下方并点「测试连接」→「保存设置」。仅消耗 token，其余全免费。" },
        google: { url: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.5-flash-lite", hint: "注意：Google 接口会按出口 IP 地区限制，国内网络可能反复报 400 User location is not supported，建议优先用国内直连接口。" },
      };
      document.querySelectorAll("[data-preset]").forEach((btn) => btn.addEventListener("click", () => {
        const p = PRESETS[btn.dataset.preset];
        if (!p) return;
        document.getElementById("setProvider").value = "openai_compat";
        document.getElementById("setBaseUrl").value = p.url;
        document.getElementById("setModel").value = p.model;
        const hint = document.getElementById("setPresetHint");
        if (hint) { hint.textContent = p.hint; hint.style.color = btn.dataset.preset === "google" ? "#B91C1C" : "var(--text-muted)"; }
        document.getElementById("setApiKey").focus();
      }));
      document.getElementById("btnClearKey")?.addEventListener("click", () => {
        clearKey = true;
        const inp = document.getElementById("setApiKey");
        if (inp) { inp.value = ""; inp.placeholder = "已标记清空，点「保存设置」生效"; }
        toast("已标记清空 API Key，请点保存设置", "ok");
      });
      document.getElementById("btnTestConn").addEventListener("click", async () => {
        const out = document.getElementById("setTestResult");
        out.style.color = "var(--text-muted)";
        out.textContent = "正在测试连接…";
        try {
          const payload = {
            ai_provider: "openai_compat",
            ai_model: document.getElementById("setModel").value.trim(),
            ai_base_url: document.getElementById("setBaseUrl").value.trim(),
          };
          const newKey = document.getElementById("setApiKey").value;
          if (newKey) payload.ai_api_key = newKey;
          const r = await api("/api/settings/test", { method: "POST", body: JSON.stringify(payload) });
          if (r.test.ok) {
            out.style.color = "#15803D";
            out.textContent = `✅ 连接成功（${r.test.latency_ms}ms）：${r.test.reply || "OK"}`;
          } else {
            out.style.color = "#B91C1C";
            out.textContent = `❌ ${r.test.error}`;
          }
        } catch (e) {
          out.style.color = "#B91C1C";
          out.textContent = `❌ ${e.message}`;
        }
      });
      document.getElementById("btnSaveSettings").addEventListener("click", async () => {
        const payload = {
          orig_dir: document.getElementById("setOrigDir").value.trim(),
          calibration_dir: document.getElementById("setCalDir").value.trim(),
          maitian_dir: document.getElementById("setMaitianDir").value.trim(),
          ai_provider: document.getElementById("setProvider").value,
          ai_model: document.getElementById("setModel").value.trim(),
          ai_base_url: document.getElementById("setBaseUrl").value.trim(),
          dl_cookie_mode: document.getElementById("setDlCookieMode").value,
          dl_cookies_file: document.getElementById("setDlCookiesFile").value.trim(),
          ops_who: document.getElementById("setOpsWho").value.trim(),
          ops_audience: document.getElementById("setOpsAudience").value.trim(),
          ops_style: document.getElementById("setOpsStyle").value.trim(),
          ops_product: document.getElementById("setOpsProduct").value.trim(),
        };
        const newKey = document.getElementById("setApiKey").value;
        if (clearKey) payload.ai_api_key = "";
        else if (newKey) payload.ai_api_key = newKey;
        await api("/api/settings", { method: "POST", body: JSON.stringify(payload) });
        toast("设置已保存！", "ok");
        closeModal();
        await refreshSummary();
        renderAIDrawer();
      });
    },
  });
}

/* ==================== 数据复盘表 ==================== */
async function renderReviews(container) {
  let plat = "全部平台";
  let cat = "全部标签";
  let rng = "30";
  let showDyWorks = false;
  const plats = ["全部平台", "抖音", "小红书", "视频号", "B站", "X"];
  const cats = ["全部标签", "AI", "香港保险", "拳馆", "个人故事", "情感"];
  const editPlats = ["抖音", "小红书", "视频号", "B站", "X"];
  const editCats = ["AI", "香港保险", "拳馆", "个人故事", "情感"];

  function openReviewModal(rec = null) {
    const today = new Date().toISOString().slice(0, 10);
    const r = rec || {
      published_at: today, platform: "抖音", title: "", category: "AI",
      views: 0, likes: 0, collects: 0, comments: 0, new_followers: 0, dms: 0, deals: 0, notes: "",
    };
    openModal({
      title: rec ? `编辑复盘记录 · ${rec.title}` : "记录一条发布复盘",
      wide: true,
      bodyHtml: `
        <div class="grid-2 mb-2">
          <div>
            <label class="text-xs text-muted">发布日期</label>
            <input class="input w-full mt-1" id="rvDate" type="date" value="${esc(r.published_at || today)}" />
          </div>
          <div>
            <label class="text-xs text-muted">发布平台</label>
            <select class="select w-full mt-1" id="rvPlat">${editPlats.map((p) => `<option ${p === r.platform ? "selected" : ""}>${p}</option>`).join("")}</select>
          </div>
        </div>
        <div class="grid-2 mb-2">
          <div>
            <label class="text-xs text-muted">作品标题</label>
            <input class="input w-full mt-1" id="rvTitle" value="${esc(r.title || "")}" placeholder="填写已发布的作品标题" />
          </div>
          <div>
            <label class="text-xs text-muted">内容标签</label>
            <select class="select w-full mt-1" id="rvCat">${editCats.map((c) => `<option ${c === r.category ? "selected" : ""}>${c}</option>`).join("")}</select>
          </div>
        </div>
        <div class="grid-4 mb-2" style="grid-template-columns:repeat(4,1fr);gap:8px;">
          <div><label class="text-xs text-muted">播放量</label><input class="input w-full mt-1" id="rvViews" type="number" min="0" value="${Number(r.views || 0)}" /></div>
          <div><label class="text-xs text-muted">点赞</label><input class="input w-full mt-1" id="rvLikes" type="number" min="0" value="${Number(r.likes || 0)}" /></div>
          <div><label class="text-xs text-muted">收藏</label><input class="input w-full mt-1" id="rvCollects" type="number" min="0" value="${Number(r.collects || 0)}" /></div>
          <div><label class="text-xs text-muted">评论</label><input class="input w-full mt-1" id="rvComments" type="number" min="0" value="${Number(r.comments || 0)}" /></div>
        </div>
        <div class="grid-4 mb-2" style="grid-template-columns:repeat(3,1fr);gap:8px;">
          <div><label class="text-xs text-muted">涨粉</label><input class="input w-full mt-1" id="rvFol" type="number" min="0" value="${Number(r.new_followers || 0)}" /></div>
          <div><label class="text-xs text-muted">私信 / 咨询</label><input class="input w-full mt-1" id="rvDms" type="number" min="0" value="${Number(r.dms || 0)}" /></div>
          <div><label class="text-xs text-muted">成交单数</label><input class="input w-full mt-1" id="rvDeals" type="number" min="0" value="${Number(r.deals || 0)}" /></div>
        </div>
        <div>
          <label class="text-xs text-muted">复盘备注（为什么有效 / 下次怎么改）</label>
          <textarea class="textarea w-full mt-1" id="rvNotes" rows="3" placeholder="例如：前 3 秒痛点句抓人，评论区很多人问价格…">${esc(r.notes || "")}</textarea>
        </div>
      `,
      footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnSaveReview">保存复盘</button>`,
      onMount() {
        document.getElementById("btnSaveReview").addEventListener("click", async () => {
          const title = document.getElementById("rvTitle").value.trim();
          if (!title) return toast("请填写作品标题", "err");
          const payload = {
            id: rec ? rec.id : undefined,
            published_at: document.getElementById("rvDate").value || today,
            platform: document.getElementById("rvPlat").value,
            title,
            category: document.getElementById("rvCat").value,
            views: Number(document.getElementById("rvViews").value || 0),
            likes: Number(document.getElementById("rvLikes").value || 0),
            collects: Number(document.getElementById("rvCollects").value || 0),
            comments: Number(document.getElementById("rvComments").value || 0),
            new_followers: Number(document.getElementById("rvFol").value || 0),
            dms: Number(document.getElementById("rvDms").value || 0),
            deals: Number(document.getElementById("rvDeals").value || 0),
            notes: document.getElementById("rvNotes").value.trim(),
          };
          await api("/api/reviews", { method: "POST", body: JSON.stringify(payload) });
          closeModal();
          toast(rec ? "复盘记录已更新" : "已添加复盘记录", "ok");
          draw();
        });
      },
    });
  }

  async function draw() {
    const q = new URLSearchParams({ platform: plat, category: cat, range: rng });
    const [res, dyRes] = await Promise.all([
      api(`/api/reviews?${q.toString()}`),
      api("/api/douyin-analytics").catch(() => ({ available: false })),
    ]);
    const dy = dyRes && dyRes.available && dyRes.data ? (dyRes.data.douyin || null) : null;
    const dySum = dy ? (dy.summary || {}) : null;
    const dyWorks = dy ? (dy.works || []) : [];
    const dyPanelHtml = dy && dySum ? `
      <div class="card mb-3" style="padding:14px 16px;">
        <div class="flex justify-between items-center mb-2" style="flex-wrap:wrap;gap:8px;">
          <div class="flex items-center gap-2" style="flex-wrap:wrap;">
            <span class="fw-700 text-sm">📊 我的抖音后台真实数据（douyin-account-data）</span>
            ${dyRes.is_demo ? `<span class="badge-pill badge-amber">演示数据</span>` : `<span class="badge-pill badge-green">真实导出</span>`}
            <span class="text-xs text-muted">更新于 ${esc((dy.updatedAt || "").slice(0, 16).replace("T", " "))} · 共 ${dySum.workCount || dyWorks.length} 条作品</span>
          </div>
          <button class="btn btn-xs" id="btnToggleDyWorks">${showDyWorks ? "收起明细" : `展开全部 ${dyWorks.length} 条作品`}</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;">
          <div class="card" style="padding:8px 10px;"><div class="text-xs text-muted">总播放</div><div class="fw-700" style="font-size:17px;">${Number(dySum.totalViews || 0).toLocaleString()}</div></div>
          <div class="card" style="padding:8px 10px;"><div class="text-xs text-muted">净涨粉</div><div class="fw-700" style="font-size:17px;color:#58B89D;">+${Number(dySum.totalFollowerGain || 0)}</div></div>
          <div class="card" style="padding:8px 10px;"><div class="text-xs text-muted">主页访问</div><div class="fw-700" style="font-size:17px;">${Number(dySum.totalProfileVisits || 0)}</div></div>
          <div class="card" style="padding:8px 10px;"><div class="text-xs text-muted">互动总数</div><div class="fw-700" style="font-size:17px;">${Number(dySum.totalEngagements || 0)}</div></div>
          <div class="card" style="padding:8px 10px;"><div class="text-xs text-muted">完播率</div><div class="fw-700" style="font-size:17px;">${Number(dySum.weightedCompletionRatePct || 0).toFixed(2)}%</div></div>
          <div class="card" style="padding:8px 10px;"><div class="text-xs text-muted">5秒完播</div><div class="fw-700" style="font-size:17px;">${Number(dySum.weightedFiveSecondCompletionRatePct || 0).toFixed(1)}%</div></div>
          <div class="card" style="padding:8px 10px;"><div class="text-xs text-muted">2秒跳出</div><div class="fw-700" style="font-size:17px;">${Number(dySum.weightedTwoSecondBounceRatePct || 0).toFixed(1)}%</div></div>
        </div>
        ${showDyWorks ? `
          <div class="table-scroll mt-3">
            <table class="data-table">
              <thead><tr><th>发布日期</th><th>标题</th><th>播放</th><th>完播</th><th>2s跳出</th><th>赞/藏/评/转</th><th>涨粉</th></tr></thead>
              <tbody>
                ${dyWorks.map((w) => `
                  <tr>
                    <td style="white-space:nowrap;">${esc((w.publishedAt || "").slice(0, 10))}</td>
                    <td class="fw-600" style="min-width:180px;">${esc((w.title || "").slice(0, 42))}</td>
                    <td>${Number(w.views || 0).toLocaleString()}</td>
                    <td>${w.completionRatePct != null ? Number(w.completionRatePct).toFixed(1) + "%" : "—"}</td>
                    <td>${w.twoSecondBounceRatePct != null ? Number(w.twoSecondBounceRatePct).toFixed(1) + "%" : "—"}</td>
                    <td class="text-xs text-sub" style="white-space:nowrap;">${w.likes || 0} / ${w.saves || 0} / ${w.comments || 0} / ${w.shares || 0}</td>
                    <td>${w.followerGain || 0}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>` : ""}
      </div>` : "";
    const items = res.items || [];
    const sm = res.summary || { count: 0, views: 0, likes: 0, collects: 0, comments: 0, new_followers: 0, dms: 0, deals: 0, engagement_rate: 0, by_category: [] };
    const catRankHtml = (sm.by_category || []).length
      ? sm.by_category.map((g, idx) => `
          <span class="badge-pill ${idx === 0 && (g.deals > 0 || g.dms > 0) ? "badge-green" : ""}" style="padding:4px 10px;">
            ${idx === 0 ? "★ " : ""}${esc(g.category)}：${g.count}条 · 播放${g.views} · 私信${g.dms} · 成交${g.deals}
          </span>`).join("")
      : `<span class="text-xs text-muted">录入数据后自动按「成交 / 私信 / 涨粉」排出最有效内容类别</span>`;

    container.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <div class="page-title">数据复盘表</div>
            <div class="page-sub">不止看播放量，重点盯哪类内容带来涨粉、私信、咨询与成交（初始为空表，零假数据）。</div>
          </div>
          <div class="flex gap-2" style="flex-wrap:wrap;">
            <button class="btn btn-sm" id="btnOneClickDyReview" title="调用 douyin-account-data 通过 Ego Lite 同步你的抖音创作者中心数据">🔄 一键复盘（同步抖音）</button>
            <button class="btn btn-primary btn-sm" id="btnAddReview">+ 记录一条复盘</button>
          </div>
        </div>

        ${dyPanelHtml}

        <section class="kpi-grid mb-3">
          <div class="kpi-card">
            <div class="top"><span>总播放</span><span>共 ${sm.count} 条</span></div>
            <div class="val">${sm.views}</div>
          </div>
          <div class="kpi-card">
            <div class="top"><span>总涨粉</span><span>互动率 ${sm.engagement_rate}%</span></div>
            <div class="val">${sm.new_followers}</div>
          </div>
          <div class="kpi-card">
            <div class="top"><span>私信 / 咨询</span><span>转化线索</span></div>
            <div class="val" style="color:${sm.dms > 0 ? "#DFBA74" : "var(--text)"};">${sm.dms}</div>
          </div>
          <div class="kpi-card">
            <div class="top"><span>成交单数</span><span>真实变现</span></div>
            <div class="val" style="color:${sm.deals > 0 ? "#58B89D" : "var(--text)"};">${sm.deals}</div>
          </div>
        </section>

        <div class="card mb-3" style="padding:10px 14px;">
          <div class="text-xs text-muted mb-2">哪类内容最有效（按成交 → 私信 → 涨粉自动排）：</div>
          <div class="flex gap-2" style="flex-wrap:wrap;">${catRankHtml}</div>
        </div>

        <div class="filter-bar">
          <div class="tab-group">
            ${[["7", "近7天"], ["30", "近30天"], ["all", "全部"]].map(([k, l]) => `<button class="tab-btn ${rng === k ? "active" : ""}" data-rvrng="${k}">${l}</button>`).join("")}
          </div>
          <div class="flex gap-2" style="flex-wrap:wrap;">
            <select class="select" id="rvFilterPlat">${plats.map((p) => `<option ${p === plat ? "selected" : ""}>${p}</option>`).join("")}</select>
            <select class="select" id="rvFilterCat">${cats.map((c) => `<option ${c === cat ? "selected" : ""}>${c}</option>`).join("")}</select>
          </div>
        </div>

        <div class="card table-scroll" style="padding:0;">
          <table class="data-table">
            <thead>
              <tr>
                <th>日期</th><th>平台</th><th>标题</th><th>标签</th>
                <th>播放</th><th>赞/藏/评</th><th>涨粉</th><th>私信</th><th>成交</th><th>复盘备注</th><th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${items.length ? items.map((x) => {
                const isWinner = (Number(x.deals) > 0 || Number(x.dms) > 0);
                return `
                <tr style="${isWinner ? "background:rgba(88,184,157,0.08);" : ""}">
                  <td style="white-space:nowrap;">${esc((x.published_at || "").slice(0, 10))}</td>
                  <td><span class="plat-code" style="display:inline-grid;background:${platColor(x.platform)};">${esc(platCode(x.platform))}</span></td>
                  <td class="fw-600" style="min-width:160px;">${esc(x.title)}${isWinner ? ` <span class="badge-pill badge-green" style="margin-left:4px;">有效转化</span>` : ""}</td>
                  <td><span class="badge-pill">${esc(x.category)}</span></td>
                  <td>${x.views}</td>
                  <td class="text-xs text-sub">${x.likes} / ${x.collects} / ${x.comments}</td>
                  <td>${x.new_followers}</td>
                  <td class="fw-600" style="${x.dms > 0 ? "color:#DFBA74;" : ""}">${x.dms}</td>
                  <td class="fw-700" style="${x.deals > 0 ? "color:#58B89D;" : ""}">${x.deals}</td>
                  <td class="text-xs text-muted" style="max-width:180px;">${esc(x.notes || "—")}</td>
                  <td style="white-space:nowrap;">
                    <button class="btn btn-xs" data-rvedit="${x.id}">编辑</button>
                    <button class="btn btn-xs btn-danger" data-rvdel="${x.id}" data-rvtitle="${esc(x.title)}">删除</button>
                  </td>
                </tr>`;
              }).join("") : `<tr><td colspan="11"><div class="empty-state">还没有复盘记录。点右上角「+ 记录一条复盘」，填上播放、涨粉、私信和成交就能每周对比哪类内容最有效。</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("btnToggleDyWorks")?.addEventListener("click", () => { showDyWorks = !showDyWorks; draw(); });
    document.getElementById("btnOneClickDyReview")?.addEventListener("click", async () => {
      const btn = document.getElementById("btnOneClickDyReview");
      btn.disabled = true;
      btn.textContent = "同步抖音数据中…";
      try {
        const r = await api("/api/douyin-analytics/sync", { method: "POST", body: "{}" });
        if (!r.ok) {
          toast(r.error || "同步失败，请确认 Ego Lite 已登录抖音创作者中心", "err");
        } else {
          toast(r.message || "抖音后台数据已同步更新", "ok");
          showDyWorks = true;
          await draw();
          return;
        }
      } catch (e) {
        toast(e.message || "同步请求失败", "err");
      }
      btn.disabled = false;
      btn.textContent = "🔄 一键复盘（同步抖音）";
    });
    document.getElementById("btnAddReview")?.addEventListener("click", () => openReviewModal(null));
    container.querySelectorAll("[data-rvrng]").forEach((b) => b.addEventListener("click", () => { rng = b.dataset.rvrng; draw(); }));
    document.getElementById("rvFilterPlat")?.addEventListener("change", (e) => { plat = e.target.value; draw(); });
    document.getElementById("rvFilterCat")?.addEventListener("change", (e) => { cat = e.target.value; draw(); });
    container.querySelectorAll("[data-rvedit]").forEach((b) => b.addEventListener("click", () => {
      const rec = items.find((it) => it.id === Number(b.dataset.rvedit));
      if (rec) openReviewModal(rec);
    }));
    container.querySelectorAll("[data-rvdel]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm(`确定删除复盘记录「${b.dataset.rvtitle}」吗？`)) return;
      await api(`/api/reviews/${b.dataset.rvdel}/delete`, { method: "POST", body: "{}" });
      toast("已删除复盘记录", "ok");
      draw();
    }));
  }

  await draw();
}

/* ==================== 我的笔记（独立汇总页） ==================== */
async function renderNotesPage(container) {
  let kw = "";
  let ntype = "all";
  const typeLabel = { highlight: "划线摘录", thought: "我的想法", comment: "评论摘录" };

  async function draw() {
    const q = new URLSearchParams();
    if (kw) q.set("q", kw);
    if (ntype !== "all") q.set("type", ntype);
    const res = await api(`/api/notes?${q.toString()}`);
    const notes = res.notes || [];

    container.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <div class="page-title">我的笔记</div>
            <div class="page-sub">集中汇总你在所有视频/逐字稿/评论区记下来的想法和摘录，随时搜索、复制或跳回原视频。</div>
          </div>
          <span class="badge-pill">共 ${notes.length} 条</span>
        </div>

        <div class="filter-bar">
          <div class="tab-group">
            ${[["all", "全部"], ["highlight", "划线摘录"], ["thought", "我的想法"], ["comment", "评论摘录"]].map(([k, l]) => `<button class="tab-btn ${ntype === k ? "active" : ""}" data-ntype="${k}">${l}</button>`).join("")}
          </div>
          <input class="input" id="notesSearch" value="${esc(kw)}" placeholder="搜索摘录内容、想法或来源标题…" style="width:260px;" />
        </div>

        <div class="flex" style="flex-direction:column;gap:10px;">
          ${notes.length ? notes.map((n) => {
            const copyTxt = (n.quote_text ? n.quote_text + "\n" : "") + (n.comment_text || "");
            return `
            <div class="card" style="padding:14px;">
              <div class="flex justify-between items-center mb-2" style="gap:8px;flex-wrap:wrap;">
                <div class="flex items-center gap-2" style="flex-wrap:wrap;">
                  <span class="badge-pill">${esc(typeLabel[n.type] || n.type)}</span>
                  ${n.timestamp_label ? `<span class="badge-pill badge-blue">${esc(n.timestamp_label)}</span>` : ""}
                  <button class="btn btn-xs" onclick="WB.editorRightTab='notes';navigate('editor',{materialId:${n.material_id},editorMode:'transcript'})">
                    来源：${esc((n.material_title || "素材 #" + n.material_id).slice(0, 32))} ↗
                  </button>
                </div>
                <span class="text-xs text-muted">${esc((n.updated_at || "").slice(0, 16))}</span>
              </div>
              ${n.quote_text ? `<div class="text-sm mb-2" style="line-height:1.65;">${esc(n.quote_text)}</div>` : ""}
              ${n.comment_text ? `<div class="text-xs text-sub mb-2" style="border-left:2px solid #DFBA74;padding-left:8px;white-space:pre-wrap;line-height:1.6;">${esc(n.comment_text)}</div>` : ""}
              <div class="flex gap-2" style="flex-wrap:wrap;">
                <button class="btn btn-xs btn-primary" data-ncopy="${esc(copyTxt)}">复制笔记</button>
                <button class="btn btn-xs" data-np-edit="${n.id}">编辑批注</button>
                <button class="btn btn-xs btn-danger" data-np-del="${n.id}">删除</button>
              </div>
            </div>`;
          }).join("") : `<div class="empty-state">还没有笔记。去「创作中心」看逐字稿或评论时点「摘录笔记 / 记入笔记」，这里会自动汇总显示。</div>`}
        </div>
      </div>
    `;

    container.querySelectorAll("[data-ntype]").forEach((b) => b.addEventListener("click", () => { ntype = b.dataset.ntype; draw(); }));
    {
      let t = null;
      document.getElementById("notesSearch")?.addEventListener("input", (e) => {
        const val = e.target.value;
        const pos = e.target.selectionStart;
        clearTimeout(t);
        t = setTimeout(() => {
          kw = val.trim();
          draw().then(() => {
            const ni = document.getElementById("notesSearch");
            if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (_) {} }
          });
        }, 200);
      });
    }
    container.querySelectorAll("[data-ncopy]").forEach((b) => b.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.ncopy || "");
        toast("已复制到剪贴板", "ok");
      } catch {
        toast("复制失败，请手动选中", "err");
      }
    }));
    container.querySelectorAll("[data-np-edit]").forEach((b) => b.addEventListener("click", () => {
      const note = notes.find((x) => x.id === Number(b.dataset.npEdit));
      if (!note) return;
      openModal({
        title: "编辑笔记批注",
        bodyHtml: `<textarea class="textarea w-full" id="editNpComment" rows="5">${esc(note.comment_text || "")}</textarea>`,
        footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnSaveNpEdit">保存</button>`,
        onMount() {
          document.getElementById("btnSaveNpEdit").addEventListener("click", async () => {
            await api(`/api/notes/${note.id}/update`, {
              method: "POST",
              body: JSON.stringify({ comment_text: document.getElementById("editNpComment").value }),
            });
            closeModal();
            toast("已更新笔记", "ok");
            draw();
          });
        },
      });
    }));
    container.querySelectorAll("[data-np-del]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("确定删除这条笔记吗？")) return;
      await api(`/api/notes/${b.dataset.npDel}/delete`, { method: "POST", body: "{}" });
      toast("已删除笔记", "ok");
      draw();
    }));
  }

  await draw();
}

/* ==================== 全网找爆款（抖音 / B站 高赞检索 · 支持后台跨页不中断） ==================== */
const VIRAL_STATE = {
  kw: "",
  plat: "douyin",
  sort: "likes",
  limit: 5,
  cmtLimit: 10,
  cmtSort: "hot", // hot | latest
  items: [],
  pool: [],
  disliked: [],
  dislikedLoaded: false,
  showDisliked: false,
  lastRefilledUrl: "",
  lastRefilledLabel: "新补进",
  activeTag: "",
  durFilter: "le60", // le60 (default) | all | 60_180 | 180_600 | gt600
  refilling: false,
  loading: false,
  lastErr: "",
  lastSearchUrl: "",
  tab: "result",
  history: [],
  activeHistId: null,
  cmtCache: new Map(),
  cmtInflight: new Set(),
  playCache: new Map(),
  seenUrls: new Set(),
};
(function _restoreViralSeenUrls() {
  try {
    const raw = localStorage.getItem("moushi_viral_seen_v1");
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      for (const u of arr) if (u) VIRAL_STATE.seenUrls.add(String(u));
    }
  } catch (_) {}
})();
function _saveViralSeenUrls() {
  try {
    const arr = [...VIRAL_STATE.seenUrls];
    localStorage.setItem("moushi_viral_seen_v1", JSON.stringify(arr.slice(-500)));
  } catch (_) {}
}
function _viralSeenKey(url) {
  return String(url || "").trim().split("?")[0];
}
const _VS_COUNT_CHOICES = [5, 10, 15, 20];
function _vsSnapCmtLimit(v) {
  return Number(v) >= 15 ? 20 : 10;
}
function _vsSnapCount(v, fallback = 5) {
  const n = Number(v || fallback);
  if (_VS_COUNT_CHOICES.includes(n)) return n;
  if (n > 20) return 20;
  if (n <= 5) return 5;
  return _VS_COUNT_CHOICES.reduce((best, cur) => (Math.abs(cur - n) < Math.abs(best - n) ? cur : best), fallback);
}
function _viralFmtNow() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function _viralPlatLabel(plat) {
  const p = String(plat || "").toLowerCase();
  if (p === "bilibili" || p === "b站" || p === "b") return "B站";
  if (p === "douyin_article" || p === "dy_article" || p === "抖音图文") return "抖音图文";
  if (p === "xiaohongshu_video" || p === "xhs_video" || p === "小红书视频") return "小红书视频";
  if (p === "xiaohongshu_article" || p === "xhs_article" || p === "小红书文章" || p === "小红书图文") return "小红书图文";
  if (p === "xiaohongshu" || p === "小红书" || p === "xhs") return "小红书";
  return "抖音";
}
function _viralSortLabel(sort, plat) {
  if (String(sort || "likes") === "default") return "综合排序";
  if (String(sort || "likes") === "latest") return "最新时间";
  return (String(plat || "") === "bilibili" || String(plat || "") === "B站") ? "最多播放" : "最多点赞";
}
function _friendlyCmtErr(raw) {
  const s = String(raw || "").trim();
  if (!s) return "暂未读到热评";
  if (/timed out|timeout|超时/i.test(s)) return "评论读取超时，可稍后重试";
  if (/验证码|滑块|安全验证|人机验证/.test(s)) return "遇到验证，请先在 Ego Lite 手动处理";
  if (/^HTTP \d+/.test(s)) return `评论接口暂不可用（${s}）`;
  if (/SyntaxError|TypeError|page\.goto|page\.fetch/i.test(s)) return "评论读取失败，可稍后重试";
  return s.slice(0, 60);
}
function _vsMetricText(it) {
  const val = it?.likes_text || it?.likes || "—";
  return (it?.platform === "B站" || /bilibili\.com/i.test(String(it?.url || ""))) ? `▶ ${val} 播放` : `👍 ${val}`;
}
function saveViralHistory() {
  try {
    localStorage.setItem("moushi_viral_history_v1", JSON.stringify(VIRAL_STATE.history.slice(0, 30)));
  } catch (_) {}
}
function pushViralHistory(entry) {
  if (!entry || !Array.isArray(entry.items) || !entry.items.length) return;
  const id = "vh_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  const rec = {
    id,
    kw: String(entry.kw || "未命名关键词"),
    plat: String(entry.plat || "douyin"),
    sort: String(entry.sort || "likes"),
    limit: Number(entry.limit || entry.items.length),
    search_url: String(entry.search_url || ""),
    time: entry.time || _viralFmtNow(),
    items: entry.items,
  };
  VIRAL_STATE.history = [rec, ...VIRAL_STATE.history].slice(0, 30);
  VIRAL_STATE.activeHistId = id;
  saveViralHistory();
}
(function restoreViralState() {
  try {
    const raw = localStorage.getItem("moushi_viral_state_v1");
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === "object") {
        if (typeof saved.kw === "string") VIRAL_STATE.kw = saved.kw;
        if (saved.plat) VIRAL_STATE.plat = (saved.plat === "xiaohongshu_article" || saved.plat === "douyin_article") ? "douyin" : (saved.plat === "xiaohongshu" ? "xiaohongshu_video" : saved.plat);
        if (saved.sort) VIRAL_STATE.sort = saved.sort;
        if (saved.limit) VIRAL_STATE.limit = _vsSnapCount(saved.limit, 5);
        if (saved.cmtLimit) VIRAL_STATE.cmtLimit = _vsSnapCmtLimit(saved.cmtLimit);
        if (Array.isArray(saved.items)) VIRAL_STATE.items = saved.items;
        if (Array.isArray(saved.pool)) VIRAL_STATE.pool = saved.pool;
        if (typeof saved.lastSearchUrl === "string") VIRAL_STATE.lastSearchUrl = saved.lastSearchUrl;
      }
    }
  } catch (_) {}
  try {
    const hRaw = localStorage.getItem("moushi_viral_history_v1");
    if (hRaw) {
      const h = JSON.parse(hRaw);
      if (Array.isArray(h)) VIRAL_STATE.history = h;
    }
  } catch (_) {}
  if (!VIRAL_STATE.history.length && VIRAL_STATE.items.length) {
    pushViralHistory({
      kw: VIRAL_STATE.kw || "上次搜索",
      plat: VIRAL_STATE.plat,
      sort: VIRAL_STATE.sort,
      limit: VIRAL_STATE.limit,
      search_url: VIRAL_STATE.lastSearchUrl,
      items: VIRAL_STATE.items,
    });
  }
  if (!VIRAL_STATE.activeHistId && VIRAL_STATE.history.length) {
    VIRAL_STATE.activeHistId = VIRAL_STATE.history[0].id;
  }
})();
function saveViralCmtCache() {
  try {
    const out = {};
    const now = Date.now();
    let cnt = 0;
    for (const [k, v] of VIRAL_STATE.cmtCache.entries()) {
      if (!v || v.loading || v.error) continue;
      if ((v.items || []).length === 0 && !v.skipped) continue;
      if (v.ts && now - v.ts > 24 * 3600 * 1000) continue;
      out[k] = {
        items: v.items || [],
        items_hot: Array.isArray(v.items_hot) ? v.items_hot : undefined,
        items_latest: Array.isArray(v.items_latest) ? v.items_latest : undefined,
        hot_topics: Array.isArray(v.hot_topics) ? v.hot_topics : [],
        sampled_count: Number(v.sampled_count || 0),
        exhausted: !!v.exhausted,
        total_comments: Number(v.total_comments || 0),
        native_latest: !!v.native_latest,
        article_desc: String(v.article_desc || ""),
        article_date: String(v.article_date || ""),
        cached: true,
        skipped: !!v.skipped,
        note: v.note || "",
        ts: v.ts || now,
      };
      if (++cnt >= 120) break;
    }
    localStorage.setItem("moushi_viral_cmt_cache_v1", JSON.stringify(out));
  } catch (_) {}
}
(function restoreViralCmtCache() {
  try {
    const raw = localStorage.getItem("moushi_viral_cmt_cache_v1");
    if (!raw) return;
    const obj = JSON.parse(raw);
    const now = Date.now();
    if (obj && typeof obj === "object") {
      for (const [k, v] of Object.entries(obj)) {
        if (!v || typeof v !== "object") continue;
        if (v.ts && now - v.ts > 24 * 3600 * 1000) continue;
        // 清理旧版本误标为 skipped 的小红书缓存，确保点开就能抓真实评论与正文
        if (v.skipped && /xiaohongshu\.com/i.test(k)) continue;
        VIRAL_STATE.cmtCache.set(k, {
          items: Array.isArray(v.items) ? v.items : [],
          items_hot: Array.isArray(v.items_hot) ? v.items_hot : undefined,
          items_latest: Array.isArray(v.items_latest) ? v.items_latest : undefined,
          hot_topics: Array.isArray(v.hot_topics) ? v.hot_topics : [],
          sampled_count: Number(v.sampled_count || 0),
          exhausted: !!v.exhausted,
          total_comments: Number(v.total_comments || 0),
          native_latest: !!v.native_latest,
          article_desc: String(v.article_desc || ""),
          article_date: String(v.article_date || ""),
          cached: true,
          skipped: !!v.skipped,
          note: v.note || "",
          ts: v.ts || now,
        });
      }
    }
  } catch (_) {}
})();

/* ==================== 评论排序 / 高频词 / 时间展示共用工具 ==================== */
function _wbPickCmtRows(st, sortMode) {
  if (!st) return [];
  const mode = sortMode === "latest" ? "latest" : "hot";
  if (mode === "latest" && Array.isArray(st.items_latest) && st.items_latest.length) {
    return st.items_latest;
  }
  if (mode === "hot" && Array.isArray(st.items_hot) && st.items_hot.length) {
    return st.items_hot;
  }
  const base = Array.isArray(st.items) ? [...st.items] : [];
  if (mode === "latest") {
    base.sort((a, b) => (Number(b.create_time || 0) - Number(a.create_time || 0)) || (Number(b.likes || 0) - Number(a.likes || 0)));
  } else {
    base.sort((a, b) => ((Number(b.likes || 0) + Number(b.replies || 0) * 5) - (Number(a.likes || 0) + Number(a.replies || 0) * 5)) || (Number(b.likes || 0) - Number(a.likes || 0)));
  }
  return base;
}
function _wbCmtTopicsHtml(st) {
  const topics = Array.isArray(st?.hot_topics) ? st.hot_topics : [];
  if (!topics.length) return "";
  return `<div class="vs-cmt-topics"><span class="vs-cmt-topics-lbl">重复提及</span>` +
    topics.slice(0, 5).map((t) => `<span class="vs-cmt-topic-pill">#${esc(t.term)} <b>×${t.count}</b></span>`).join("") +
    `</div>`;
}
function _wbCmtMetaRight(c) {
  const rp = Number(c?.replies || 0);
  const ts = String(c?.time_text || "").trim();
  const rpHtml = rp > 0 ? `<span class="vs-cmt-replies" title="回复数（讨论度）">💬 ${esc(c.replies_text || rp)}</span>` : "";
  const tsHtml = ts ? `<span class="vs-cmt-time" title="评论发布时间">${esc(ts)}</span>` : "";
  return `<span class="vs-cmt-meta-r"><span class="vs-cmt-likes">👍 ${esc(c.likes_text || c.likes || 0)}</span>${rpHtml}${tsHtml}</span>`;
}
function _wbCmtHeadHtml(st, sortMode, shownLen, scopeAttr = "") {
  const mode = sortMode === "latest" ? "latest" : "hot";
  const sampled = Number(st?.sampled_count || 0);
  const total = Number(st?.total_comments || 0);
  const scopeNote = (sampled > 0 && total > sampled)
    ? `采样 ${sampled}/${total} 条`
    : (st?.native_latest && mode === "latest" ? "官方最新" : (st?.cached ? "已缓存" : "实时"));
  const title = mode === "latest" ? `🕒 最新 TOP ${shownLen}` : `🔥 热评 TOP ${shownLen}`;
  const sw = scopeAttr
    ? `<span class="vs-cmt-sort-row" ${scopeAttr}><button type="button" class="vs-cmt-sort-btn${mode === "hot" ? " is-active" : ""}" data-cmt-sort="hot" title="按赞数 + 回复讨论度排，并统计重复提及词">热评</button><button type="button" class="vs-cmt-sort-btn${mode === "latest" ? " is-active" : ""}" data-cmt-sort="latest" title="按发布时间从最新往回倒排">最新</button></span>`
    : "";
  return `<div class="vs-cmt-head"><span class="vs-cmt-head-l"><span>${title}</span><span class="vs-cmt-scope">${esc(scopeNote)}</span></span>${sw}</div>`;
}
function _wbMergeCmtRes(res, prevSt = null) {
  return {
    items: Array.isArray(res?.items) ? res.items : [],
    items_hot: Array.isArray(res?.items_hot) ? res.items_hot : (Array.isArray(prevSt?.items_hot) ? prevSt.items_hot : undefined),
    items_latest: Array.isArray(res?.items_latest) ? res.items_latest : (Array.isArray(prevSt?.items_latest) ? prevSt.items_latest : undefined),
    hot_topics: Array.isArray(res?.hot_topics) ? res.hot_topics : (Array.isArray(prevSt?.hot_topics) ? prevSt.hot_topics : []),
    sampled_count: Number(res?.sampled_count || prevSt?.sampled_count || 0),
    exhausted: !!res?.exhausted,
    total_comments: Number(res?.total_comments || prevSt?.total_comments || 0),
    native_latest: !!res?.native_latest,
    article_desc: String(res?.article_desc || prevSt?.article_desc || ""),
    article_date: String(res?.article_date || prevSt?.article_date || ""),
    cached: !!res?.cached,
    skipped: !!res?.skipped,
    note: res?.note || "",
    ts: Date.now(),
  };
}
function saveViralState() {
  try {
    localStorage.setItem("moushi_viral_state_v1", JSON.stringify({
      kw: VIRAL_STATE.kw,
      plat: VIRAL_STATE.plat,
      sort: VIRAL_STATE.sort,
      limit: VIRAL_STATE.limit,
      cmtLimit: VIRAL_STATE.cmtLimit,
      cmtSort: VIRAL_STATE.cmtSort,
      items: VIRAL_STATE.items,
      pool: VIRAL_STATE.pool,
      lastSearchUrl: VIRAL_STATE.lastSearchUrl,
    }));
  } catch (_) {}
}

async function renderViralSearch(container) {
  const S = VIRAL_STATE;
  const { cmtCache, cmtInflight, playCache } = S;

  function renderCmtPopHtml(url) {
    if (!url) return `<div class="vs-cmt-hint">缺少视频链接，无法预览热评</div>`;
    const st = cmtCache.get(url);
    if (!st) return `<div class="vs-cmt-hint">点开卡片，在右侧看原片与最多点赞评论</div>`;
    if (st.loading) return `<div class="vs-cmt-hint">正在读取最多点赞评论…</div>`;
    if (st.error) return `<div class="vs-cmt-hint" style="color:#FCA5A5;">${esc(_friendlyCmtErr(st.error))}</div>`;
    if (st.skipped) return `<div class="vs-cmt-hint">该平台暂不支持自动热评，可点右侧观看原片</div>`;
    const rows = _wbPickCmtRows(st, S.cmtSort).slice(0, S.cmtLimit);
    if (!rows.length) return `<div class="vs-cmt-hint">暂未读到可见评论</div>`;
    return _wbCmtHeadHtml(st, S.cmtSort, rows.length) +
      (S.cmtSort === "hot" ? _wbCmtTopicsHtml(st) : "") +
      rows.map((c) => `
        <div class="vs-cmt-item">
          <div class="vs-cmt-meta">
            <span>${esc(c.author || "网友")}</span>
            ${_wbCmtMetaRight(c)}
          </div>
          <div>${esc(c.content)}</div>
        </div>`).join("");
  }

  async function ensureHoverComments(url, popEl, opts = {}) {
    if (!url) return;
    const isDyVid = /douyin\.com\/video\/\d+/i.test(url);
    const wantPlay = Boolean(opts.includePlay && isDyVid);
    const prevPlay = playCache.get(url);
    const needPlay = wantPlay && !(prevPlay && (prevPlay.mode === "local" || prevPlay.mode === "proxy") && prevPlay.src);
    const prev = cmtCache.get(url);
    const needCmt = !prev || (!prev.loading && !prev.skipped && (
      (prev.items || []).length === 0 ||
      ((prev.items || []).length < S.cmtLimit && !prev.exhausted)
    ));
    if (!needCmt && !needPlay) {
      if (popEl) popEl.innerHTML = renderCmtPopHtml(url);
      if (S.hoverUrl === url) {
        const hit = S.items.find((x) => x.url === url);
        if (hit) _renderHoverStage(hit, { stageCmtOnly: true });
      }
      return;
    }
    if (cmtInflight.has(url)) return;
    cmtInflight.add(url);
    if (needCmt) cmtCache.set(url, { loading: true });
    if (needPlay) playCache.set(url, { loading: true });
    if (popEl && needCmt) popEl.innerHTML = renderCmtPopHtml(url);
    if (S.hoverUrl === url) {
      const hit = S.items.find((x) => x.url === url);
      if (hit) _renderHoverStage(hit, { stageCmtOnly: !needPlay });
    }
    try {
      const res = await api("/api/viral-comments", {
        method: "POST",
        body: JSON.stringify({ url, limit: S.cmtLimit, include_play: needPlay, sort: S.cmtSort || "hot" }),
      });
      if (needCmt) {
        if (!res.ok) {
          cmtCache.set(url, { error: res.error || "读取失败", items: [] });
        } else {
          cmtCache.set(url, _wbMergeCmtRes(res, prev));
          saveViralCmtCache();
        }
      }
      if (needPlay) {
        playCache.set(url, (res && res.play) ? res.play : { ok: false, mode: "external", error: (res && res.error) || "未拿到视频直链" });
      }
    } catch (e) {
      if (needCmt) cmtCache.set(url, { error: e.message || "读取失败", items: [] });
      if (needPlay) playCache.set(url, { ok: false, mode: "external", error: e.message || "直链读取失败" });
    } finally {
      cmtInflight.delete(url);
      if (WB.page === "viral") {
        _applyCardReadyDom(url);
        if (S.hoverUrl === url) {
          const hit = S.items.find((x) => x.url === url);
          const isXhs = Boolean(hit && (/xiaohongshu\.com/i.test(url) || hit.platform === "小红书文章"));
          if (hit) _renderHoverStage(hit, { stageCmtOnly: !(needPlay || isXhs) });
        }
      }
    }
  }

  function openExternalUrls(word) {
    const q = encodeURIComponent(word || "AI工具");
    return {
      dy: `https://www.douyin.com/search/${q}?type=video`,
      bili: `https://search.bilibili.com/video?keyword=${q}&order=click`,
      xhs: `https://www.xiaohongshu.com/search_result?keyword=${q}`,
    };
  }

  function _parseViralTags(it) {
    const out = [];
    const seen = new Set();
    const pushOne = (raw) => {
      const t = String(raw || "").replace(/^#+/, "").trim();
      const key = t.toLowerCase();
      if (t && !seen.has(key)) {
        seen.add(key);
        out.push(t);
      }
    };
    if (Array.isArray(it?.tags)) {
      for (const x of it.tags) pushOne(x);
    } else if (typeof it?.tags === "string" && it.tags.trim()) {
      for (const x of it.tags.split(/[\s,，]+/)) pushOne(x);
    }
    for (const m of String(it?.title || "").matchAll(/#([^\s#@]+)/g)) {
      pushOne(m[1]);
    }
    return out;
  }

  function _vsEmbedUrl(rawUrl) {
    const u = String(rawUrl || "");
    const dy = u.match(/douyin\.com\/(?:video|note)\/(\d+)/i);
    if (dy) return `https://open.douyin.com/player/video?vid=${dy[1]}&autoplay=1`;
    const bv = u.match(/bilibili\.com\/video\/(BV[0-9A-Za-z]+)/i);
    if (bv) return `https://player.bilibili.com/player.html?bvid=${bv[1]}&autoplay=1&high_quality=1`;
    return "";
  }

  function _vsIsReady(url) {
    if (!url) return true;
    const st = cmtCache.get(url);
    return !(st && st.loading);
  }

  function _vsCardBadgeInfo(url) {
    if (url && S.seenUrls.has(_viralSeenKey(url))) {
      return { cls: "vs-is-seen", txt: "✓ 已看过" };
    }
    const st = url ? cmtCache.get(url) : null;
    if (st && st.loading) return { cls: "vs-is-loading", txt: "⏳ 加载中" };
    if (st && (st.items || []).length > 0) return { cls: "vs-is-ready", txt: "✓ 已就绪 · 点开看" };
    if (st) return { cls: "vs-cmt-warn", txt: "暂无热评 · 点开看原片" };
    return { cls: "", txt: "点开看原片 · 读热评" };
  }
  function _markViralSeen(url) {
    const key = _viralSeenKey(url);
    if (!key) return;
    if (!S.seenUrls.has(key)) {
      S.seenUrls.add(key);
      _saveViralSeenUrls();
    }
    container.querySelectorAll("[data-vscard]").forEach((card) => {
      if (_viralSeenKey(card.dataset.vsurl) !== key) return;
      card.classList.remove("vs-is-loading", "vs-is-ready", "vs-cmt-warn");
      card.classList.add("vs-is-seen");
      const bd = card.querySelector(".vs-ready-badge");
      if (bd) bd.textContent = "✓ 已看过";
    });
  }

  function _applyCardReadyDom(url) {
    if (WB.page !== "viral" || !url) return;
    const bi = _vsCardBadgeInfo(url);
    container.querySelectorAll("[data-vscard]").forEach((card) => {
      if (card.dataset.vsurl !== url) return;
      card.classList.toggle("vs-is-ready", bi.cls === "vs-is-ready");
      card.classList.toggle("vs-cmt-warn", bi.cls === "vs-cmt-warn");
      card.classList.toggle("vs-is-loading", bi.cls === "vs-is-loading");
      card.classList.toggle("vs-is-seen", bi.cls === "vs-is-seen");
      const bd = card.querySelector(".vs-ready-badge");
      if (bd) bd.textContent = bi.txt;
      const pop = card.querySelector(".vs-cmt-pop");
      if (pop) {
        const stNow = cmtCache.get(url);
        const hasPop = Boolean(stNow && (stNow.loading || (stNow.items || []).length > 0));
        pop.classList.toggle("is-empty-pop", !hasPop);
        pop.innerHTML = renderCmtPopHtml(url);
      }
    });
    if (S.hoverUrl === url) {
      const hit = S.items.find((x) => x.url === url);
      if (hit) _renderHoverStage(hit, { stageCmtOnly: true });
    }
  }

  function _renderHoverStage(it, opts = {}) {
    const stage = document.getElementById("vsHoverStage");
    if (!stage || !it) return;
    S.hoverUrl = it.url || "";
    if (!opts.stageCmtOnly && it.url) {
      _markViralSeen(it.url);
    }
    container.querySelectorAll("[data-vscard]").forEach((c) => c.classList.toggle("vs-is-hovered", !!S.hoverUrl && c.dataset.vsurl === S.hoverUrl));
    const titleEl = document.getElementById("vsHsTitle");
    const metaEl = document.getElementById("vsHsMeta");
    const badgeEl = document.getElementById("vsHsBadge");
    const cmtEl = document.getElementById("vsHsCmts");
    const vidEl = document.getElementById("vsHsVid");
    const swapBtn = document.getElementById("btnVsHsSwap");
    const stageAside = document.getElementById("vsHoverStage");
    const isXhsVid = Boolean(it && (it.platform === "小红书视频" || (/xiaohongshu\.com\//i.test(String(it.url || "")) && it.content_type === "视频")));
    const isNoteMode = Boolean(!isXhsVid && it && (it.platform === "小红书文章" || it.platform === "小红书图文" || it.platform === "抖音图文" || it.content_type === "图文" || /xiaohongshu\.com\/|douyin\.com\/note\//i.test(String(it.url || ""))));
    if (stageAside) stageAside.classList.toggle("is-note-mode", isNoteMode);
    const st = it.url ? cmtCache.get(it.url) : null;
    const loading = Boolean(st && st.loading);
    const hasComments = Boolean(!loading && st && (st.items || []).length > 0);
    if (titleEl) titleEl.textContent = it.title || "爆款内容";
    if (metaEl) metaEl.textContent = `${it.platform || "抖音"} · ${it.author || "博主"} · ${_vsMetricText(it)}（0 下载 · 免额度）`;
    if (badgeEl) badgeEl.textContent = loading ? "读热评中…" : (hasComments ? "已就绪" : (st ? "暂无热评" : "待读取"));
    if (swapBtn) swapBtn.classList.remove("hidden");
    if (cmtEl) {
      if (loading) {
        cmtEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:8px;padding:24px 8px;color:var(--muted);font-size:12px;text-align:center;"><div class="vs-spin"></div><span>正在读取最多点赞评论…</span></div>`;
      } else if (st?.error) {
        cmtEl.innerHTML = `<div class="text-xs" style="color:#FCA5A5;">${esc(_friendlyCmtErr(st.error))}</div>`;
      } else if (st?.skipped) {
        cmtEl.innerHTML = `<div class="text-xs text-muted">${esc(st.note || "该平台暂不支持自动批量热评，可点右上角去原平台查看。")}</div>`;
      } else if (!st) {
        cmtEl.innerHTML = `<div class="text-xs text-muted">点左侧卡片即可读取最多点赞评论。</div>`;
      } else if (!(st?.items || []).length) {
        cmtEl.innerHTML = `<div class="text-xs text-muted">暂未读到可见热评</div>`;
      } else {
        const shownRows = _wbPickCmtRows(st, S.cmtSort).slice(0, S.cmtLimit);
        cmtEl.innerHTML = _wbCmtHeadHtml(st, S.cmtSort, shownRows.length, `data-vs-cmtsort-scope="stage"`) +
          (S.cmtSort === "hot" ? _wbCmtTopicsHtml(st) : "") +
          shownRows.map((c) => `<div class="vs-cmt-item"><div class="vs-cmt-meta"><span>${esc(c.author || "网友")}</span>${_wbCmtMetaRight(c)}</div><div>${esc(c.content)}</div></div>`).join("");
        cmtEl.querySelectorAll("[data-cmt-sort]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const nextSort = btn.dataset.cmtSort === "latest" ? "latest" : "hot";
            S.cmtSort = nextSort;
            saveViralState();
            const selEl = document.getElementById("vsCmtSort");
            if (selEl) selEl.value = nextSort;
            const isBili = /bilibili\.com/i.test(it.url || "");
            if (isBili && nextSort === "latest" && !st.native_latest) {
              cmtCache.delete(it.url);
              ensureHoverComments(it.url, null, { includePlay: false });
            } else {
              _renderHoverStage(it, { stageCmtOnly: true });
            }
            container.querySelectorAll("[data-vscard]").forEach((c) => {
              const u2 = c.dataset.vsurl;
              const pop = c.querySelector(".vs-cmt-pop");
              if (pop && u2) pop.innerHTML = renderCmtPopHtml(u2);
            });
          });
        });
      }
    }
    if (typeof _syncVsTransBox === "function") {
      if (isNoteMode) {
        const tb = document.getElementById("vsHsTransBox");
        if (tb) tb.classList.add("hidden");
      } else if (it && it.url) {
        _syncVsTransBox(it.url);
      }
    }
    if (vidEl && !opts.stageCmtOnly) {
      const u = String(it.url || "");
      const dyVid = u.match(/douyin\.com\/video\/(\d+)/i);
      const dyNote = u.match(/douyin\.com\/note\/(\d+)/i);
      const bv = u.match(/bilibili\.com\/video\/(BV[0-9A-Za-z]+)/i);
      if (bv) {
        const em = `https://player.bilibili.com/player.html?bvid=${bv[1]}&autoplay=1&high_quality=1`;
        if (vidEl.dataset.curSrc !== em) {
          vidEl.dataset.curSrc = em;
          vidEl.innerHTML = `<div style="position:relative;width:100%;height:100%;background:#0b0d12;">${it.cover ? `<img src="${esc(it.cover)}" alt="" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0.35;pointer-events:none;" />` : ""}<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:#E5E7EB;font-size:12px;text-align:center;padding:12px;pointer-events:none;"><div class="vs-spin"></div><div>B站播放器加载中…<br/><span class="text-xs text-muted">收录进本地仓库后可开启 1x / 1.5x / 2x 倍速播放</span></div></div><a class="btn btn-xs" href="${esc(u)}" target="_blank" rel="noopener" style="position:absolute;top:8px;right:8px;z-index:4;background:rgba(12,15,22,0.82);border-color:rgba(223,186,116,0.5);color:#F7E3B5;">原站 ↗</a><iframe src="${esc(em)}" loading="eager" referrerpolicy="no-referrer" allowfullscreen allow="autoplay; fullscreen; encrypted-media" style="position:relative;z-index:2;width:100%;height:100%;border:none;background:transparent;"></iframe></div>`;
        }
      } else if (dyNote) {
        const ocrSt = u ? _dyFavBg.ocrCache.get(u) : null;
        const ocrSig = ocrSt ? (ocrSt.loading ? "L" : ("D:" + String(ocrSt.ocr_text || "").length + ":" + String(ocrSt.caption || "").length + ":" + String(ocrSt.tags || "").length)) : "N";
        const descDy = String(ocrSt?.caption || it.article_desc || st?.article_desc || "").trim();
        const sig = "note:" + dyNote[1] + ":" + ocrSig + ":" + descDy.length;
        if (vidEl.dataset.curSrc !== sig) {
          vidEl.dataset.curSrc = sig;
          vidEl.innerHTML = _wbBuildNoteQuadPreviewHtml(it, ocrSt, u, "抖音图文", st?.article_desc || "");
          _wbBindNoteQuadCopy(vidEl, container.querySelector(".vs-cards-col"));
          vidEl.querySelector("[data-note-rescan]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            _dyFavBg.ocrCache.delete(u);
            _wbEnsureNoteOcr(it, st?.article_desc || "", _parseViralTags(it), true, () => {
              if (WB.page === "viral" && S.hoverUrl === u) _renderHoverStage(it);
            });
            _renderHoverStage(it);
          });
        }
        if (u && !ocrSt) {
          _wbEnsureNoteOcr(it, st?.article_desc || "", _parseViralTags(it), false, () => {
            if (WB.page === "viral" && S.hoverUrl === u) _renderHoverStage(it);
          });
        }
      } else if (dyVid) {
        const p = playCache.get(u);
        if (p && (p.mode === "local" || p.mode === "proxy") && p.src) {
          const sig = "vid:" + p.src;
          if (vidEl.dataset.curSrc !== sig) {
            vidEl.dataset.curSrc = sig;
            vidEl.innerHTML = `<div style="position:relative;width:100%;height:100%;background:#000;"><video class="vs-native-vid" src="${esc(p.src)}" autoplay muted playsinline controls style="width:100%;height:100%;background:#000;object-fit:contain;display:block;"></video><button type="button" class="vs-mute-toggle" style="position:absolute;top:8px;left:8px;z-index:5;cursor:pointer;padding:4px 10px;border-radius:999px;background:rgba(12,15,22,0.78);border:1px solid rgba(223,186,116,0.55);color:#F7E3B5;font-size:11.5px;font-weight:700;backdrop-filter:blur(6px);">🔇 点此开声</button>${renderSpeedBarHtml("is-overlay")}</div>`;
            const vEl = vidEl.querySelector("video");
            const mBtn = vidEl.querySelector(".vs-mute-toggle");
            bindVideoSpeedControls(vEl, vidEl.querySelector(".ms-speed-bar"));
            const syncMute = () => {
              if (!mBtn || !vEl) return;
              const isMuted = vEl.muted || vEl.volume === 0;
              mBtn.textContent = isMuted ? "🔇 点此开声" : "🔊 已开声";
              mBtn.style.borderColor = isMuted ? "rgba(223,186,116,0.55)" : "rgba(52,211,153,0.65)";
              mBtn.style.color = isMuted ? "#F7E3B5" : "#A7F3D0";
            };
            mBtn?.addEventListener("click", (e) => {
              e.stopPropagation();
              if (!vEl) return;
              vEl.muted = !vEl.muted;
              if (!vEl.muted && vEl.volume === 0) vEl.volume = 0.8;
              if (vEl.paused) vEl.play?.().catch(() => {});
              syncMute();
            });
            vEl?.addEventListener("volumechange", syncMute);
            vEl?.addEventListener("error", () => {
              playCache.set(u, { ok: false, mode: "external", error: "直链已失效" });
              const emFb = `https://open.douyin.com/player/video?vid=${dyVid[1]}`;
              vidEl.dataset.curSrc = "fb:" + emFb;
              vidEl.innerHTML = `<div style="position:relative;width:100%;height:100%;"><iframe src="${esc(emFb)}" referrerpolicy="no-referrer" allowfullscreen allow="autoplay; fullscreen; encrypted-media" style="width:100%;height:100%;border:none;"></iframe><div style="position:absolute;top:6px;left:6px;right:6px;padding:3px 7px;border-radius:6px;background:rgba(0,0,0,0.75);color:#fde68a;font-size:10.5px;pointer-events:none;">直链失效，已切回外嵌框（需手动点播放）</div></div>`;
            }, { once: true });
            vEl?.play?.().catch(() => {});
          }
        } else if (p && !p.loading) {
          const emFb = `https://open.douyin.com/player/video?vid=${dyVid[1]}`;
          const sig = "fb:" + emFb + ":" + (p.error || "");
          if (vidEl.dataset.curSrc !== sig) {
            vidEl.dataset.curSrc = sig;
            vidEl.innerHTML = `<div style="position:relative;width:100%;height:100%;"><iframe src="${esc(emFb)}" referrerpolicy="no-referrer" allowfullscreen allow="autoplay; fullscreen; encrypted-media" style="width:100%;height:100%;border:none;"></iframe><div style="position:absolute;top:6px;left:6px;right:6px;padding:3px 7px;border-radius:6px;background:rgba(0,0,0,0.75);color:#fde68a;font-size:10.5px;pointer-events:none;">${esc(_friendlyCmtErr(p.error || "直链暂不可用"))}，已切回外嵌框（需手动点播放）</div></div>`;
          }
        } else {
          vidEl.dataset.curSrc = "loading:" + dyVid[1];
          vidEl.innerHTML = `<div class="vs-hs-grey" style="gap:10px;"><div class="vs-spin"></div><div>正在读取抖音原片直链…<br/><span class="text-xs text-muted">（拿完自动静音起播，同时取回热评）</span></div></div>`;
        }
      } else if (it.platform === "小红书视频" || (/xiaohongshu\.com\//i.test(u) && it.content_type === "视频")) {
        const xvidSig = "xhsvid:" + _viralSeenKey(u);
        if (vidEl.dataset.curSrc !== xvidSig) {
          vidEl.dataset.curSrc = xvidSig;
          vidEl.innerHTML = `<div class="vs-hs-grey" style="gap:10px;padding:16px;text-align:center;">${it.cover ? `<img src="${esc(it.cover)}" alt="" referrerpolicy="no-referrer" style="max-height:60%;max-width:92%;border-radius:8px;object-fit:contain;border:1px solid rgba(255,255,255,0.12);" />` : ""}<div style="font-size:12.5px;color:#FDE68A;font-weight:700;">🎬 小红书视频</div><div class="text-xs text-muted">受平台防盗链限制，暂不支持直接内嵌起播；点右侧按钮去原站观看，或点左卡「+ 收录进本地仓库」下载后开 1x/1.5x/2x 倍速</div><a class="btn btn-xs btn-primary" href="${esc(u)}" target="_blank" rel="noopener">原视频 ↗</a></div>`;
        }
      } else if (it.platform === "小红书文章" || it.platform === "小红书图文" || it.content_type === "图文" || /xiaohongshu\.com\//i.test(u)) {
        const ocrSt = u ? _dyFavBg.ocrCache.get(u) : null;
        const ocrSig = ocrSt ? (ocrSt.loading ? "L" : ("D:" + String(ocrSt.ocr_text || "").length + ":" + String(ocrSt.caption || "").length + ":" + String(ocrSt.tags || "").length)) : "N";
        const descNow = String(ocrSt?.caption || st?.article_desc || it.article_desc || "").trim();
        const artSig = "xhs:" + _viralSeenKey(u) + ":" + ocrSig + ":" + descNow.length;
        if (vidEl.dataset.curSrc !== artSig) {
          vidEl.dataset.curSrc = artSig;
          vidEl.innerHTML = _wbBuildNoteQuadPreviewHtml(it, ocrSt, u, "小红书图文", st?.article_desc || "");
          _wbBindNoteQuadCopy(vidEl, container.querySelector(".vs-cards-col"));
          vidEl.querySelector("[data-note-rescan]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            _dyFavBg.ocrCache.delete(u);
            _wbEnsureNoteOcr(it, st?.article_desc || "", _parseViralTags(it), true, () => {
              if (WB.page === "viral" && S.hoverUrl === u) _renderHoverStage(it);
            });
            _renderHoverStage(it);
          });
        }
        if (u && !ocrSt) {
          _wbEnsureNoteOcr(it, st?.article_desc || "", _parseViralTags(it), false, () => {
            if (WB.page === "viral" && S.hoverUrl === u) _renderHoverStage(it);
          });
        }
      } else {
        vidEl.dataset.curSrc = "";
        vidEl.innerHTML = `<div class="vs-hs-grey">该平台暂不支持内嵌播放器<br/><a class="btn btn-xs btn-primary" href="${esc(it.url || "#")}" target="_blank" rel="noopener">新窗口观看 ↗</a></div>`;
      }
    }
  }

  async function _runBatchCmtQueue(queue) {
    if (!queue.length) return;
    queue.forEach((u) => {
      cmtInflight.add(u);
      cmtCache.set(u, { loading: true });
      _applyCardReadyDom(u);
    });
    try {
      const r = await api("/api/viral-comments-batch", {
        method: "POST",
        body: JSON.stringify({ urls: queue, limit: S.cmtLimit }),
      });
      const map = (r && r.results) || {};
      queue.forEach((u) => {
        const info = map[u];
        if (info && info.ok) {
          cmtCache.set(u, _wbMergeCmtRes(info, cmtCache.get(u)));
        } else {
          cmtCache.set(u, { items: [], error: _friendlyCmtErr((info && info.error) || "暂未读到热评") });
        }
        cmtInflight.delete(u);
        _applyCardReadyDom(u);
      });
      saveViralCmtCache();
    } catch (e) {
      queue.forEach((u) => {
        cmtCache.set(u, { items: [], error: _friendlyCmtErr(e.message || "预读失败") });
        cmtInflight.delete(u);
        _applyCardReadyDom(u);
      });
    }
  }

  async function prefetchBatchComments(list, opts = {}) {
    const force = Boolean(opts.force);
    const dyQueue = [];
    const biliQueue = [];
    const xhsQueue = [];
    for (const x of (list || [])) {
      const u = String(x?.url || "").trim();
      if (!u || cmtInflight.has(u)) continue;
      if (!force) {
        const prev = cmtCache.get(u);
        if (prev && (prev.skipped || (prev.items || []).length >= S.cmtLimit || prev.exhausted)) continue;
      }
      if (/douyin\.com\/(?:video|note)\/\d+/i.test(u)) {
        if (dyQueue.length < 20) dyQueue.push(u);
      } else if (/bilibili\.com\/video\/BV[0-9A-Za-z]{8,14}/i.test(u)) {
        if (biliQueue.length < 20) biliQueue.push(u);
      } else if (/xiaohongshu\.com\//i.test(u)) {
        // 小红书文章不标 skipped！点哪条就在右侧读正文 + 评论；点「刷新热评」时按顺序抓前 4 条
        if (force && dyQueue.length + biliQueue.length < 20 && xhsQueue.length < 4) xhsQueue.push(u);
      } else {
        cmtCache.set(u, { items: [], skipped: true, note: "该平台暂不支持自动批量热评，可点「看原视频 ↗」观看", ts: Date.now() });
        _applyCardReadyDom(u);
      }
    }
    const runXhs = async () => {
      for (const u of xhsQueue) {
        await ensureHoverComments(u, null, { includePlay: false });
      }
    };
    await Promise.all([
      biliQueue.length ? _runBatchCmtQueue(biliQueue) : Promise.resolve(),
      dyQueue.length ? _runBatchCmtQueue(dyQueue) : Promise.resolve(),
      xhsQueue.length ? runXhs() : Promise.resolve(),
    ]);
  }

  function renderViralCardHtml(it, idx, scope) {
    const isRefilled = scope === "result" && S.lastRefilledUrl && (it.url || it.title) === S.lastRefilledUrl;
    const isArticle = it.platform === "小红书文章" || it.platform === "抖音图文" || it.content_type === "图文";
    const tagArr = _parseViralTags(it);
    const bi = _vsCardBadgeInfo(it.url);
    const stateCls = bi.cls;
    const badgeTxt = bi.txt;
    return `
      <div class="card vs-card ${stateCls} ${S.hoverUrl && it.url === S.hoverUrl ? "vs-is-hovered" : ""}" data-vscard="${idx}" data-vsscope="${scope}" data-vsurl="${esc(it.url || "")}" style="padding:12px;display:flex;flex-direction:column;gap:8px;cursor:pointer;${isRefilled ? "border-color:rgba(92,196,160,0.75);box-shadow:0 0 0 2px rgba(92,196,160,0.16);" : ""}">
        <div class="vs-media" data-vsplay="${idx}" data-vsscope="${scope}" title="${isArticle ? "点击在右侧看文章与热评" : "点击在右侧播原片 + 读最多点赞评论"}" style="position:relative;cursor:pointer;">
          <span style="position:absolute;top:6px;left:6px;z-index:4;display:inline-flex;gap:4px;align-items:center;">
            <span style="padding:2px 7px;border-radius:6px;font-size:10.5px;font-weight:700;background:rgba(8,10,15,0.82);color:#DFBA74;border:1px solid rgba(223,186,116,0.4);">#${idx + 1}</span>
            ${isArticle ? `<span class="vs-type-badge is-article">📄 文章</span>` : ""}
          </span>
          <span class="vs-ready-badge">${badgeTxt}</span>
          ${scope === "result" ? `<button type="button" class="vs-card-swap-btn" data-vsswap="${idx}" data-vsscope="${scope}" title="0 秒从候补池原地换成下一条（不永久屏蔽）">↻ 换一条</button>` : ""}
          ${isRefilled ? `<span style="position:absolute;bottom:44px;right:6px;z-index:4;padding:2px 7px;border-radius:6px;font-size:10.5px;font-weight:700;background:rgba(22,163,74,0.92);color:#fff;">${esc(S.lastRefilledLabel || "新补进")}</span>` : ""}
          ${it.cover
            ? `<img src="${esc(it.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" />`
            : `<div class="vs-media-fallback">滑到右侧预览原片</div>`}
          <div class="vs-load-mask"><div class="vs-spin"></div><span>预读原片与热评中…</span></div>
          <div class="vs-cmt-pop ${(() => { const s0 = it.url ? cmtCache.get(it.url) : null; return (s0 && (s0.loading || (s0.items || []).length > 0)) ? "" : "is-empty-pop"; })()}" data-vspop="${esc(it.url || "")}">
            ${renderCmtPopHtml(it.url || "")}
          </div>
        </div>
        <div class="fw-600 text-sm vs-title-txt" style="line-height:1.45;min-height:40px;">${esc(it.title)}</div>
        <div class="flex justify-between items-center text-xs text-muted" style="gap:6px;flex-wrap:wrap;">
          <span>${esc(it.platform)} · ${esc(it.author || "博主")}${it.followers_text ? ` (${esc(it.followers_text)}粉)` : ""}</span>
          ${it.duration ? `<span class="badge-pill">${esc(it.duration)}</span>` : ""}
          ${it.published_at ? `<span class="badge-pill" title="发布时间">🕒 ${esc(String(it.published_at).slice(5, 16))}</span>` : ""}
        </div>
        <div class="flex gap-2" style="flex-wrap:wrap;font-size:11.5px;">
          <span class="badge-pill badge-amber">${esc(_vsMetricText(it))}</span>
          ${it.collects_text !== undefined ? `<span class="badge-pill">⭐ ${esc(it.collects_text)}</span>` : ""}
          ${it.comments_text !== undefined ? `<span class="badge-pill">💬 ${esc(it.comments_text)}</span>` : ""}
          ${it.shares_text !== undefined ? `<span class="badge-pill">↗ ${esc(it.shares_text)}</span>` : ""}
        </div>
        ${tagArr.length ? `
          <div style="padding:7px 8px;border-radius:8px;background:rgba(223,186,116,0.05);border:1px solid rgba(223,186,116,0.18);display:flex;flex-direction:column;gap:5px;">
            <div class="flex justify-between items-center text-xs text-muted" style="gap:4px;">
              <span>爆款标签（${tagArr.length} 个）</span>
              <div class="flex gap-1">
                <button class="btn btn-xs" data-vsaddtags="${idx}" data-vsscope="${scope}" style="height:20px;padding:0 6px;font-size:10.5px;" title="只把这张卡片的标签存进右侧笔记">+ 存标签</button>
                <button class="btn btn-xs" data-vscopytags="${idx}" data-vsscope="${scope}" style="height:20px;padding:0 6px;font-size:10.5px;">复制</button>
              </div>
            </div>
            <div class="flex gap-1" style="flex-wrap:wrap;">
              ${tagArr.map((t) => `<span class="badge-pill badge-amber" data-vsfiltertag="${esc(t)}" style="cursor:pointer;font-size:10.5px;padding:1px 7px;display:inline-flex;align-items:center;gap:4px;${scope === "result" && S.activeTag === t ? "background:rgba(223,186,116,0.28);border-color:rgba(223,186,116,0.75);" : ""}">#${esc(t)}<b data-vsadd1tag="${esc(t)}" title="收进右侧「我的笔记」" style="color:#5CC4A0;padding-left:2px;">+</b></span>`).join("")}
            </div>
          </div>
        ` : ""}
        <div class="flex gap-2 mt-1" style="flex-wrap:wrap;">
          <a class="btn btn-xs" href="${esc(it.url)}" target="_blank" rel="noopener">${isArticle ? "看原图文 ↗" : "看原视频 ↗"}</a>
          <button class="btn btn-xs" data-vsaddnote="${idx}" data-vsscope="${scope}" title="把这条标题记进右侧「我的笔记」">+ 记笔记</button>
          ${scope === "result" ? `<button class="btn btn-xs btn-danger" data-vsdislike="${idx}" title="永久屏蔽此内容并立即补进下一条">👎 不喜欢</button>` : ""}
          <button class="btn btn-xs" data-vscopybody="${idx}" data-vsscope="${scope}" title="直接复制这条的正文内容（图文连带已识别的图片原文）">复制正文</button>
          <button class="btn btn-xs btn-primary" data-vscollect="${idx}" data-vsscope="${scope}">${isArticle ? "+ 收录进图文大全" : "+ 收录进本地仓库"}</button>
        </div>
      </div>`;
  }

  async function ensureDislikedLoaded() {
    if (S.dislikedLoaded) return;
    try {
      const r = await api("/api/viral-disliked");
      if (r.ok && Array.isArray(r.items)) {
        S.disliked = r.items;
        S.dislikedLoaded = true;
      }
    } catch (_) {}
  }

  function _ensureViralPlayerDom() {
    let mask = document.getElementById("vpModalMask");
    if (mask) return mask;
    mask = document.createElement("div");
    mask.id = "vpModalMask";
    mask.className = "vp-mask hidden";
    mask.innerHTML = `
      <div class="vp-modal">
        <div class="vp-head">
          <div class="vp-title" id="vpTitle"></div>
          <button class="vp-close" id="vpCloseBtn" title="关闭">×</button>
        </div>
        <div class="vp-body">
          <div class="vp-left">
            <div class="vp-sec-head" style="gap:6px;flex-wrap:wrap;">
              <span id="vpCmtTitle">🔥 热评 TOP ${S.cmtLimit || 10}</span>
              <span class="flex gap-1 items-center">
                <span class="vs-cmt-sort-row" id="vpCmtSortRow">
                  <button type="button" class="vs-cmt-sort-btn is-active" data-vp-sort="hot">热评</button>
                  <button type="button" class="vs-cmt-sort-btn" data-vp-sort="latest">最新</button>
                </span>
              </span>
            </div>
            <div class="vp-cmt-list" id="vpCmtWrap"></div>
          </div>
          <div class="vp-right">
            <div class="vp-sec-head">
              <span>▶ 正在播放原视频</span>
              <a class="btn btn-xs" id="vpOrigLink" href="#" target="_blank" rel="noopener">原平台打开 ↗</a>
            </div>
            <div class="vp-stage" id="vpStage"></div>
            <div class="vp-foot">
              <span id="vpMeta"></span>
              <button class="btn btn-xs btn-primary" id="vpCloseFoot">关闭播放器</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(mask);
    const closeVp = () => {
      mask.classList.add("hidden");
      const stage = document.getElementById("vpStage");
      if (stage) stage.innerHTML = "";
    };
    document.getElementById("vpCloseBtn").addEventListener("click", closeVp);
    document.getElementById("vpCloseFoot").addEventListener("click", closeVp);
    mask.addEventListener("click", (e) => { if (e.target === mask) closeVp(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !mask.classList.contains("hidden")) closeVp();
    });
    return mask;
  }

  async function openViralPlayerModal(it) {
    if (!it) return;
    if (it.url) _markViralSeen(it.url);
    const mask = _ensureViralPlayerDom();
    document.getElementById("vpTitle").textContent = it.title || "爆款内容";
    document.getElementById("vpMeta").textContent = `${it.platform || "抖音"} · ${it.author || "博主"} · ${_vsMetricText(it)}`;
    const orig = document.getElementById("vpOrigLink");
    if (it.url) { orig.href = it.url; orig.style.display = "inline-flex"; }
    else { orig.style.display = "none"; }

    const cmtWrap = document.getElementById("vpCmtWrap");
    const stage = document.getElementById("vpStage");
    mask.classList.remove("hidden");

    let vpSort = S.cmtSort || "hot";
    let vpLastPayload = null;
    const vpTitleEl = document.getElementById("vpCmtTitle");
    const vpSortBtns = [...mask.querySelectorAll("[data-vp-sort]")];
    const renderVpRows = () => {
      vpSortBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.vpSort === vpSort));
      if (!vpLastPayload) return;
      const vpLimit = _vsSnapCmtLimit(S.cmtLimit);
      const rows = _wbPickCmtRows(vpLastPayload, vpSort).slice(0, vpLimit);
      const sampled = Number(vpLastPayload.sampled_count || 0);
      const total = Number(vpLastPayload.total_comments || 0);
      const tail = (sampled > 0 && total > sampled) ? `（采样 ${sampled}/${total}）` : "";
      if (vpTitleEl) vpTitleEl.textContent = (vpSort === "latest" ? `🕒 最新 TOP ${rows.length}` : `🔥 热评 TOP ${rows.length}`) + tail;
      if (!rows.length) {
        cmtWrap.innerHTML = `<div class="vp-empty">暂未读到可见评论（可能无评论或需在 Ego Lite 登录）。</div>`;
        return;
      }
      cmtWrap.innerHTML = (vpSort === "hot" ? _wbCmtTopicsHtml(vpLastPayload) : "") + rows.map((c, i) => `
          <div class="vp-cmt-item">
            <div class="vp-cmt-meta">
              <span><span class="vp-cmt-rank">#${i + 1}</span>${esc(c.author || "网友")}</span>
              ${_wbCmtMetaRight(c)}
            </div>
            <div>${esc(c.content)}</div>
          </div>
        `).join("");
    };
    const loadComments = async (force = false) => {
      if (!it.url) {
        cmtWrap.innerHTML = `<div class="vp-empty">缺少原视频链接，无法拉取热评。</div>`;
        return;
      }
      const vpLimit = _vsSnapCmtLimit(S.cmtLimit);
      cmtWrap.innerHTML = `<div class="vp-empty">正在拉取${vpSort === "latest" ? "最新时间倒序" : "热评（赞+回复）"} TOP ${vpLimit}…</div>`;
      try {
        const res = await api("/api/viral-comments", {
          method: "POST",
          body: JSON.stringify({ url: it.url, limit: vpLimit, force, sort: vpSort }),
        });
        if (!res.ok) {
          cmtWrap.innerHTML = `<div class="vp-empty" style="color:#FCA5A5;">${esc(res.error || "读取热评失败")}</div>`;
          return;
        }
        vpLastPayload = _wbMergeCmtRes(res, vpLastPayload);
        renderVpRows();
      } catch (e) {
        cmtWrap.innerHTML = `<div class="vp-empty" style="color:#FCA5A5;">读取出错：${esc(e.message || e)}</div>`;
      }
    };
    vpSortBtns.forEach((btn) => {
      btn.onclick = () => {
        const next = btn.dataset.vpSort === "latest" ? "latest" : "hot";
        vpSort = next;
        const isBili = /bilibili\.com/i.test(it.url || "");
        if (isBili && next === "latest" && !(vpLastPayload && vpLastPayload.native_latest)) {
          loadComments(false);
        } else if (vpLastPayload) {
          renderVpRows();
        }
      };
    });

    const loadVideo = async () => {
      if (!it.url) {
        stage.innerHTML = `<div class="vp-empty">暂无可播放的视频链接</div>`;
        return;
      }
      const rawUrl = String(it.url || "");
      const isXhsVidModal = Boolean(it.platform === "小红书视频" || (/xiaohongshu\.com\//i.test(rawUrl) && it.content_type === "视频"));
      const isNoteItem = Boolean(!isXhsVidModal && (it.platform === "小红书文章" || it.platform === "小红书图文" || it.platform === "抖音图文" || it.content_type === "图文" || /xiaohongshu\.com\/|douyin\.com\/note\//i.test(rawUrl)));
      if (isNoteItem) {
        const platLabel = /xiaohongshu\.com|小红书/i.test(rawUrl + " " + (it.platform || "")) ? "小红书图文" : "抖音图文";
        const renderModalNote = () => {
          const ocrSt = _dyFavBg.ocrCache.get(rawUrl) || null;
          stage.innerHTML = _wbBuildNoteQuadPreviewHtml(it, ocrSt, rawUrl, platLabel, it.article_desc || "", { large: true });
          _wbBindNoteQuadCopy(stage);
          stage.querySelector("[data-note-rescan]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            _dyFavBg.ocrCache.delete(rawUrl);
            _wbEnsureNoteOcr(it, it.article_desc || "", _parseViralTags(it), true, () => {
              if (!mask.classList.contains("hidden")) renderModalNote();
            });
            renderModalNote();
          });
        };
        renderModalNote();
        if (rawUrl && !_dyFavBg.ocrCache.has(rawUrl)) {
          _wbEnsureNoteOcr(it, it.article_desc || "", _parseViralTags(it), false, () => {
            if (!mask.classList.contains("hidden")) renderModalNote();
          });
        }
        return;
      }
      // 优先直连抖音 / B站官方免下载播放器（0 下载 / 0 额度 / 秒开）
      const dyMatch = rawUrl.match(/douyin\.com\/(?:video|note)\/(\d+)/i);
      if (dyMatch) {
        stage.innerHTML = `<iframe src="https://open.douyin.com/player/video?vid=${dyMatch[1]}&autoplay=1" referrerpolicy="no-referrer" allowfullscreen allow="autoplay; fullscreen; encrypted-media" style="width:100%;height:100%;border:none;background:#000;"></iframe>`;
        return;
      }
      const bvMatch = rawUrl.match(/bilibili\.com\/video\/(BV[0-9A-Za-z]+)/i);
      if (bvMatch) {
        stage.innerHTML = `<div style="position:relative;width:100%;height:100%;background:#0b0d12;">${it.cover ? `<img src="${esc(it.cover)}" alt="" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0.35;pointer-events:none;" />` : ""}<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:#E5E7EB;font-size:12.5px;pointer-events:none;"><div class="vs-spin"></div><span>B站播放器加载中（收录到本地可开 1x / 1.5x / 2x 倍速）</span></div><iframe src="https://player.bilibili.com/player.html?bvid=${bvMatch[1]}&autoplay=1&high_quality=1" loading="eager" referrerpolicy="no-referrer" allowfullscreen allow="autoplay; fullscreen" style="position:relative;z-index:2;width:100%;height:100%;border:none;background:transparent;"></iframe></div>`;
        return;
      }
      stage.innerHTML = `<div class="vp-empty">正在加载原视频…</div>`;
      try {
        const res = await api("/api/viral-play-info", {
          method: "POST",
          body: JSON.stringify({ url: it.url }),
        });
        if (res && res.ok && (res.mode === "local" || res.mode === "proxy") && res.src) {
          stage.innerHTML = `<div style="position:relative;width:100%;height:100%;background:#000;"><video controls autoplay playsinline src="${esc(res.src)}" style="width:100%;height:100%;object-fit:contain;background:#000;display:block;"></video>${renderSpeedBarHtml("is-overlay")}</div>`;
          bindVideoSpeedControls(stage.querySelector("video"), stage.querySelector(".ms-speed-bar"));
        } else if (res && res.ok && res.mode === "iframe" && res.src) {
          stage.innerHTML = `<iframe src="${esc(res.src)}" allowfullscreen allow="autoplay; fullscreen"></iframe>`;
        } else {
          stage.innerHTML = `
            <div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:20px;text-align:center;">
              ${it.cover ? `<img src="${esc(it.cover)}" referrerpolicy="no-referrer" style="max-height:260px;max-width:100%;border-radius:10px;border:1px solid rgba(255,255,255,0.12);" onerror="this.remove()" />` : ""}
              <div class="text-xs text-muted">${esc((res && res.error) || "暂不支持弹窗内直接播放")}</div>
              <a class="btn btn-sm btn-primary" href="${esc(it.url)}" target="_blank" rel="noopener">↗ 去原平台播放</a>
            </div>
          `;
        }
      } catch (e) {
        stage.innerHTML = `<div class="vp-empty" style="color:#FCA5A5;">视频加载失败：${esc(e.message || e)}</div>`;
      }
    };

    loadComments(false);
    loadVideo();
  }

  function _collectExcludeUrls() {
    const out = new Set();
    for (const x of S.items) if (x?.url) out.add(String(x.url).trim());
    for (const x of S.pool) if (x?.url) out.add(String(x.url).trim());
    for (const x of S.disliked) if (x?.url) out.add(String(x.url).trim());
    return [...out];
  }

  async function refillPoolInBackground(targetAdd = 10) {
    if (S.refilling || !S.kw.trim()) return 0;
    S.refilling = true;
    try {
      const excludes = _collectExcludeUrls();
      const res = await api("/api/viral-search", {
        method: "POST",
        body: JSON.stringify({
          keyword: S.kw.trim(),
          platform: S.plat,
          sort: S.sort,
          dur_filter: (S.plat === "xiaohongshu_article" || S.plat === "douyin_article") ? "all" : (S.durFilter || "all"),
          limit: targetAdd,
          exclude_urls: excludes,
        }),
      });
      if (res.ok && Array.isArray(res.items) && res.items.length) {
        const seen = new Set(_collectExcludeUrls());
        let added = 0;
        for (const it of res.items) {
          const u = String(it?.url || "").trim();
          if (u && seen.has(u)) continue;
          if (u) seen.add(u);
          S.pool.push(it);
          added += 1;
        }
        saveViralState();
        if (WB.page === "viral") draw();
        return added;
      }
    } catch (_) {}
    finally {
      S.refilling = false;
    }
    return 0;
  }

  function _popNextFromPool() {
    const shownUrls = new Set(S.items.map((x) => String(x?.url || "").trim()).filter(Boolean));
    const disUrls = new Set(S.disliked.map((x) => String(x?.url || "").trim()).filter(Boolean));
    while (S.pool.length) {
      const cand = S.pool.shift();
      const u = String(cand?.url || "").trim();
      if (u && (shownUrls.has(u) || disUrls.has(u))) continue;
      return cand;
    }
    return null;
  }

  function draw() {
    if (WB.page !== "viral") return;
    const links = openExternalUrls(S.kw.trim());
    const activeHist = S.history.find((h) => h.id === S.activeHistId) || S.history[0] || null;
    if (activeHist && S.activeHistId !== activeHist.id) S.activeHistId = activeHist.id;
    const isHist = S.tab === "history";
    container.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <div class="page-title">全网找爆款</div>
            <div class="page-sub">每次搜到的结果都会自动存进「搜索记录」，不小心点去搜别的也能一秒找回（切到别的页面也会在后台继续搜）。</div>
          </div>
          <div class="flex gap-2" style="flex-wrap:wrap;">
            <a class="btn btn-xs" id="vsExtDy" href="${links.dy}" target="_blank" rel="noopener">抖音搜索页 ↗</a>
            <a class="btn btn-xs" id="vsExtBili" href="${links.bili}" target="_blank" rel="noopener">B站高播放 ↗</a>
            <a class="btn btn-xs" id="vsExtXhs" href="${links.xhs}" target="_blank" rel="noopener">小红书搜索 ↗</a>
          </div>
        </div>

        <div class="card mb-3" style="padding:14px 16px;">
          <div class="flex gap-2" style="flex-wrap:wrap;align-items:center;">
            <input class="input" id="vsKw" value="${esc(S.kw)}" placeholder="输入关键词，例如：AI工具 / 口播脚本 / 效率工具 / 短视频运营" style="flex:1;min-width:220px;" />
            <select class="select" id="vsPlat" title="开源免费版开放抖音/B站/小红书视频搜索；图文搜索属于完整版">
              <option value="douyin" ${S.plat === "douyin" ? "selected" : ""}>抖音视频</option>
              <option value="bilibili" ${S.plat === "bilibili" ? "selected" : ""}>B站视频</option>
              <option value="xiaohongshu_video" ${S.plat === "xiaohongshu_video" ? "selected" : ""}>小红书视频</option>
              <option value="douyin_article" disabled>🔒 抖音图文（完整版）</option>
              <option value="xiaohongshu_article" disabled>🔒 小红书图文（完整版）</option>
            </select>
            <select class="select" id="vsSort">
              <option value="likes" ${S.sort === "likes" ? "selected" : ""}>${S.plat === "bilibili" ? "最多播放（默认）" : "最多点赞（默认）"}</option>
              <option value="latest" ${S.sort === "latest" ? "selected" : ""}>最新时间</option>
              <option value="default" ${S.sort === "default" ? "selected" : ""}>综合排序</option>
            </select>
            <select class="select" id="vsDur" title="按视频时长筛选（图文不受影响），默认 ≤ 1 分钟" style="${(S.plat === "xiaohongshu_article" || S.plat === "douyin_article") ? "display:none;" : ""}">
              <option value="le60" ${S.durFilter === "le60" ? "selected" : ""}>≤ 1 分钟</option>
              <option value="all" ${S.durFilter === "all" ? "selected" : ""}>不限时长</option>
              <option value="60_180" ${S.durFilter === "60_180" ? "selected" : ""}>1–3 分钟</option>
              <option value="180_600" ${S.durFilter === "180_600" ? "selected" : ""}>3–10 分钟</option>
              <option value="gt600" ${S.durFilter === "gt600" ? "selected" : ""}>&gt; 10 分钟</option>
            </select>
            <select class="select" id="vsLimit" title="开源免费版每次最多抓 5 条；完整版支持 5/10/15/20 档位">
              <option value="5" selected>抓 5 条（开源版）</option>
              <option value="10" disabled>抓 10 条（完整版）</option>
              <option value="15" disabled>抓 15 条（完整版）</option>
              <option value="20" disabled>抓 20 条（完整版）</option>
            </select>
            <button class="btn btn-primary" id="btnVsRun" style="height:34px;padding:0 16px;font-weight:700;" ${S.loading ? "disabled" : ""}>${S.loading ? "后台搜索中…" : "🔍 开始找爆款"}</button>
          </div>
          <div class="text-xs text-muted mt-2">提示：点击搜索后可放心切去「同步抖音收藏」或其他页面，搜完自动存入「搜索记录」并保留全部结果。</div>
        </div>

        <div class="flex gap-2 mb-3" style="align-items:center;">
          <button class="btn btn-sm ${!isHist ? "btn-primary" : ""}" id="btnVsTabResult">搜索结果 ${S.items.length ? `<span class="badge-pill" style="margin-left:4px;${!isHist ? "background:rgba(20,17,11,0.18);color:#14110B;border-color:rgba(20,17,11,0.28);" : ""}">${S.items.length}</span>` : ""}</button>
          <button class="btn btn-sm ${isHist ? "btn-primary" : ""}" id="btnVsTabHistory">🕒 搜索记录 <span class="badge-pill" style="margin-left:4px;${isHist ? "background:rgba(20,17,11,0.18);color:#14110B;border-color:rgba(20,17,11,0.28);" : ""}">${S.history.length}</span></button>
        </div>

        ${S.lastErr ? `<div class="card mb-3" style="padding:12px 14px;border-color:rgba(239,68,68,0.5);color:#FCA5A5;font-size:13px;">${esc(S.lastErr)}</div>` : ""}

        ${!isHist ? `
          <div class="flex justify-between items-center mb-2" style="flex-wrap:wrap;gap:8px;">
            <div class="flex items-center gap-2" style="flex-wrap:wrap;">
              <span class="fw-700 text-sm">${S.items.length ? `找到 ${S.items.length} 条爆款内容` : "搜索结果"}</span>
              ${S.items.length ? `<span class="badge-pill badge-amber" title="点不喜欢或刷新时优先从候补池 0 秒补位">候补池 ${S.pool.length} 条${S.refilling ? "（补抓中…）" : ""}</span>` : ""}
            </div>
            <div class="flex gap-2" style="flex-wrap:wrap;align-items:center;">
              <button class="btn btn-xs btn-danger" id="btnVsToggleDis" title="查看或恢复永久屏蔽的视频">已屏蔽 ${S.disliked.length} 条 ${S.showDisliked ? "▴" : "▾"}</button>
              <select class="select" id="vsCmtSort" style="height:26px;font-size:11.5px;padding:0 6px;" title="热评=赞数+回复讨论度；最新=按发布时间从现在往回倒序">
                <option value="hot" ${(S.cmtSort || "hot") === "hot" ? "selected" : ""}>评论：热评(赞+回复)</option>
                <option value="latest" ${S.cmtSort === "latest" ? "selected" : ""}>评论：最新时间倒序</option>
              </select>
              <select class="select" id="vsCmtLimit" style="height:26px;font-size:11.5px;padding:0 6px;" title="每条视频展示多少条评论">
                <option value="10" ${_vsSnapCmtLimit(S.cmtLimit) === 10 ? "selected" : ""}>热评 10 条</option>
                <option value="20" ${_vsSnapCmtLimit(S.cmtLimit) === 20 ? "selected" : ""}>热评 20 条</option>
              </select>
              ${S.lastSearchUrl ? `<a class="btn btn-xs" href="${esc(S.lastSearchUrl)}" target="_blank" rel="noopener">在原平台打开完整结果 ↗</a>` : ""}
            </div>
          </div>

          ${S.showDisliked ? `
            <div class="card mb-3" style="padding:10px 12px;border:1px dashed rgba(240,128,112,0.42);background:rgba(240,128,112,0.06);">
              <div class="text-xs fw-600 mb-2" style="color:#F9ACA0;">已永久屏蔽（${S.disliked.length} 条，下次搜任何词都会自动跳过）</div>
              ${S.disliked.length ? S.disliked.map((d, di) => `
                <div class="flex justify-between items-center gap-2" style="padding:5px 0;border-top:1px solid rgba(255,255,255,0.06);">
                  <span class="text-xs" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(d.title || d.url)}</span>
                  <button class="btn btn-xs" data-vsrestore="${di}">恢复</button>
                </div>
              `).join("") : `<div class="text-xs text-muted">还没有点过「不喜欢」的视频。</div>`}
            </div>
          ` : ""}

          ${S.loading ? `<div class="empty-state">正在通过 ego lite 后台加载 ${_viralPlatLabel(S.plat)} ${S.plat === "xiaohongshu_article" ? "图文文章" : (S.plat === "bilibili" ? "高播放视频" : "高赞内容")}（目标 ${S.limit} 条）… 你现在切去其他页面也不会中断。</div>` : ""}

          ${!S.loading && S.items.length ? (() => {
            const _parseDurSec = (d) => {
              const s = String(d || "").trim();
              if (!s) return null;
              const parts = s.split(":").map((x) => Number(x));
              if (parts.some((n) => !Number.isFinite(n))) return null;
              if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
              if (parts.length === 2) return parts[0] * 60 + parts[1];
              return parts[0];
            };
            const _matchDur = (it) => {
              if (!S.durFilter || S.durFilter === "all") return true;
              if (it?.content_type === "图文" || it?.platform === "抖音图文" || it?.platform === "小红书文章") return true;
              const sec = _parseDurSec(it.duration);
              if (sec === null) return false;
              if (S.durFilter === "le60") return sec <= 60;
              if (S.durFilter === "60_180") return sec > 60 && sec <= 180;
              if (S.durFilter === "180_600") return sec > 180 && sec <= 600;
              if (S.durFilter === "gt600") return sec > 600;
              return true;
            };
            const freq = new Map();
            const labelByKey = new Map();
            for (const x of S.items) {
              for (const t of _parseViralTags(x)) {
                const k = t.toLowerCase();
                if (!labelByKey.has(k)) labelByKey.set(k, t);
                freq.set(k, (freq.get(k) || 0) + 1);
              }
            }
            const hotTags = [...freq.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([k, c]) => [labelByKey.get(k) || k, c]);
            const activeTagKey = String(S.activeTag || "").toLowerCase();
            const shownPairs = S.items
              .map((it, idx) => ({ it, idx }))
              .filter(({ it }) => (!activeTagKey || _parseViralTags(it).some((t) => t.toLowerCase() === activeTagKey)) && _matchDur(it));
            S._lastShownItems = shownPairs.map((p) => p.it);
            return `
              ${hotTags.length ? `
                <div class="card mb-3" style="padding:10px 12px;background:rgba(223,186,116,0.06);border:1px solid rgba(223,186,116,0.24);">
                  <div class="flex justify-between items-center mb-2" style="flex-wrap:wrap;gap:6px;">
                    <span class="fw-700 text-xs" style="color:#F5E6C8;">🔥 本次高频爆款标签（点标签筛出对应视频）</span>
                    <div class="flex gap-2">
                      ${S.activeTag ? `<button class="btn btn-xs" id="btnVsClearTag">显示全部</button>` : ""}
                      <button class="btn btn-xs btn-primary" id="btnVsCopyTop5Tags">复制 Top 5 标签</button>
                    </div>
                  </div>
                  <div class="flex gap-1" style="flex-wrap:wrap;">
                    ${hotTags.slice(0, 16).map(([t, c]) => `
                      <button class="btn btn-xs" data-vsfiltertag="${esc(t)}" style="border-radius:999px;${S.activeTag === t ? "background:rgba(223,186,116,0.26);border-color:rgba(223,186,116,0.75);color:#FFF5DE;" : ""}">
                        #${esc(t)} <span style="color:var(--gold);font-size:10px;">×${c}</span>
                      </button>
                    `).join("")}
                  </div>
                </div>
              ` : ""}
              <div class="vs-split-layout">
                <div class="vs-cards-col">
                  ${(S.durFilter !== "all" && S.plat !== "xiaohongshu_article" && S.plat !== "douyin_article") ? `<div class="text-xs text-muted mb-2">时长筛选已开启：匹配 <b>${shownPairs.length}</b> / ${S.items.length} 条</div>` : ""}
                  <div class="vs-cards-grid">
                    ${shownPairs.length ? shownPairs.map(({ it, idx }) => renderViralCardHtml(it, idx, "result")).join("") : `<div class="empty-state">当前页这批结果里没有符合该时长的内容<br/><button type="button" class="btn btn-primary btn-sm mt-2" id="btnVsRerunDur">↻ 按当前时长重新搜</button></div>`}
                  </div>
                  ${(() => {
                    const hideCmts = localStorage.getItem("moushi_viral_hide_cmts_v1") === "1";
                    return `
                    <div class="card vs-left-cmts-card ${hideCmts ? "hidden" : ""}" id="vsLeftCmtsCard">
                      <div class="vs-left-cmts-hd">
                        <span class="fw-700 text-xs" style="color:var(--gold);">💬 热评 / 最新（当前选中卡片）</span>
                        <button type="button" class="btn btn-xs" id="btnVsHideCmts" title="收起热评框">✕ 收起</button>
                      </div>
                      <div class="vs-hs-cmts vs-left-cmts-body" id="vsHsCmts"><div class="text-xs text-muted" style="line-height:1.7;">点开上方任意卡片，这里会显示该条的最多点赞评论（支持热评 / 最新切换）。</div></div>
                    </div>`;
                  })()}
                </div>
                <aside class="vs-hover-stage" id="vsHoverStage">
                  <div class="vs-hs-head">
                    <div style="min-width:0;flex:1;">
                      <div id="vsHsTitle" style="font-size:13px;font-weight:800;color:var(--gold);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">点开左侧任意视频</div>
                      <div id="vsHsMeta" class="text-xs text-muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">刷新不会自动预读原片；点哪条才播哪条并读最多点赞评论</div>
                    </div>
                    <div class="flex items-center gap-1" style="flex-shrink:0;">
                      <button class="btn btn-xs" id="btnVsToggleCmts" type="button" title="显示或收起左下方的热评框">${localStorage.getItem("moushi_viral_hide_cmts_v1") === "1" ? "💬 显示热评" : "💬 收起热评"}</button>
                      <button class="btn btn-xs btn-primary hidden" id="btnVsHsSwap" type="button" title="从候补池 0 秒原地换成下一条并立即播放（不永久屏蔽当前这条）">↻ 换一条</button>
                      <span class="badge-pill badge-green" id="vsHsBadge">待点开</span>
                    </div>
                  </div>
                  <div class="vs-hs-body is-full-stage">
                    <div class="vs-hs-vid" id="vsHsVid" data-cur-src=""><div class="vs-hs-grey"><div style="font-size:26px;opacity:0.5;">▶</div><div>点开左侧卡片即在此播放<br/><span class="text-xs text-muted">（0 下载 · 0 额度 · 不自动偷跑）</span></div></div></div>
                  </div>
                  <div class="vs-trans-box is-empty hidden" id="vsHsTransBox">
                    <div class="vs-trans-hd" id="vsHsTransHd">
                      <div class="flex items-center gap-2" style="min-width:0;">
                        <span class="vs-trans-dot"></span>
                        <span class="fw-700 text-xs" style="color:#F5E6C8;white-space:nowrap;">逐字稿</span>
                        <span class="vs-trans-pill" id="vsHsTransPill">待收录</span>
                      </div>
                      <button type="button" class="btn btn-xs hidden" id="btnVsTransCopy">复制全文</button>
                    </div>
                    <div class="vs-trans-body-wrap" id="vsHsTransWrap">
                      <div class="vs-trans-preview" id="vsHsTransText"></div>
                      <div class="vs-trans-fade" id="vsHsTransFade"></div>
                    </div>
                    <div class="vs-trans-foot" id="vsHsTransFoot">
                      <span class="text-xs text-muted" id="vsHsTransHint">收录后自动生成，在此预览前 5 行</span>
                      <button type="button" class="vs-trans-link" id="btnVsTransMore">去本地视频大全 →</button>
                    </div>
                  </div>
                </aside>
              </div>
            `;
          })() : (!S.loading && !S.lastErr ? `<div class="empty-state">输入关键词点「开始找爆款」，直接看到抖音 / B站 / 小红书博主有多少赞、视频长什么样、带了哪些爆款标签，看中一键收录进「本地视频素材大全」。</div>` : "")}
        ` : `
          ${!S.history.length ? `<div class="empty-state">还没有历史搜索记录，先回「搜索结果」搜一次吧。</div>` : `
            <div style="display:grid;grid-template-columns:300px 1fr;gap:14px;align-items:start;">
              <div class="card" style="padding:12px;">
                <div class="flex justify-between items-center mb-2">
                  <span class="fw-700 text-sm">历史搜索（${S.history.length}/30）</span>
                  <button class="btn btn-xs btn-danger" id="btnVsClearHist">清空记录</button>
                </div>
                <div style="display:flex;flex-direction:column;gap:8px;max-height:68vh;overflow-y:auto;">
                  ${S.history.map((h) => {
                    const active = activeHist && h.id === activeHist.id;
                    return `
                      <div class="card" data-vshist="${esc(h.id)}" style="padding:10px 11px;cursor:pointer;${active ? "border-color:rgba(217,164,65,0.85);background:rgba(217,164,65,0.1);" : ""}">
                        <div class="flex justify-between items-center gap-2">
                          <span class="fw-700 text-sm" style="word-break:break-all;">${esc(h.kw)}</span>
                          <button class="btn btn-xs btn-danger" data-vsdelhist="${esc(h.id)}" style="padding:2px 6px;flex-shrink:0;">删</button>
                        </div>
                        <div class="flex gap-2 mt-1 text-xs text-muted" style="flex-wrap:wrap;align-items:center;">
                          <span style="color:#34d399;font-weight:600;">🕒 ${esc(h.time || "")}</span>
                          <span>${esc(_viralPlatLabel(h.plat))}</span>
                          <span>${esc(_viralSortLabel(h.sort, h.plat))}</span>
                          <span>${(h.items || []).length} 条</span>
                        </div>
                      </div>`;
                  }).join("")}
                </div>
              </div>

              <div class="card" style="padding:12px;">
                ${activeHist ? `
                  <div class="flex justify-between items-center mb-3" style="flex-wrap:wrap;gap:8px;">
                    <div>
                      <span class="fw-700">${esc(activeHist.kw)}</span>
                      <span class="text-xs text-muted" style="margin-left:8px;">${esc(_viralPlatLabel(activeHist.plat))} · ${esc(_viralSortLabel(activeHist.sort, activeHist.plat))} · ${esc(activeHist.time || "")} · 共 ${(activeHist.items || []).length} 条</span>
                    </div>
                    <div class="flex gap-2" style="flex-wrap:wrap;">
                      <button class="btn btn-xs" id="btnVsRestoreHist">放回搜索结果</button>
                      <button class="btn btn-xs btn-primary" id="btnVsRerunHist">重新搜一次</button>
                    </div>
                  </div>
                  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;">
                    ${(activeHist.items || []).map((it, idx) => renderViralCardHtml(it, idx, "hist")).join("")}
                  </div>
                ` : `<div class="empty-state">点左边任意一条历史记录查看当时的视频。</div>`}
              </div>
            </div>
          `}
        `}
      </div>
    `;

    const kwEl = document.getElementById("vsKw");
    const runSearch = async () => {
      S.kw = (kwEl?.value || "").trim();
      S.plat = document.getElementById("vsPlat")?.value || "douyin";
      S.sort = document.getElementById("vsSort")?.value || "likes";
      S.limit = _vsSnapCount(document.getElementById("vsLimit")?.value || 5, 5);
      saveViralState();
      if (!S.kw) return toast("请输入搜索关键词", "err");
      if (S.loading) return;
      const runKw = S.kw;
      const runPlat = S.plat;
      const runSort = S.sort;
      const runLimit = S.limit;
      S.loading = true;
      S.tab = "result";
      S.lastErr = "";
      draw();
      try {
        const fetchLimit = Math.min(80, runLimit + 10);
        const res = await api("/api/viral-search", {
          method: "POST",
          body: JSON.stringify({
            keyword: runKw,
            platform: runPlat,
            sort: runSort,
            dur_filter: (runPlat === "xiaohongshu_article" || runPlat === "douyin_article") ? "all" : (S.durFilter || "all"),
            limit: fetchLimit,
            exclude_urls: S.disliked.map((x) => x.url).filter(Boolean),
          }),
        });
        if (!res.ok) {
          S.lastErr = res.error || "未能获取到搜索结果（已保留上次结果）";
        } else if (Array.isArray(res.items) && res.items.length) {
          S.items = res.items.slice(0, runLimit);
          S.pool = res.items.slice(runLimit);
          S.lastRefilledUrl = "";
          S.activeTag = "";
          S.lastSearchUrl = res.search_url || "";
          S.hoverUrl = "";
          S._allowPrefetchOnce = true;
          saveViralState();
          pushViralHistory({
            kw: runKw,
            plat: runPlat,
            sort: runSort,
            limit: runLimit,
            search_url: res.search_url || "",
            items: S.items,
          });
          if (WB.page !== "viral") {
            toast(`全网找爆款已完成：「${runKw}」找到 ${S.items.length} 条（候补 ${S.pool.length} 条），已存进搜索记录`, "ok");
          }
        } else {
          S.lastErr = "暂未抓到新视频卡片（已保留上次结果），可直接点右上角搜索页按钮打开查看。";
        }
      } catch (e) {
        S.lastErr = (e.message || "搜索出错") + "（已保留上次结果）";
      } finally {
        S.loading = false;
        if (WB.page === "viral") draw();
      }
    };

    document.getElementById("btnVsRun")?.addEventListener("click", runSearch);
    document.getElementById("btnVsRerunDur")?.addEventListener("click", runSearch);
    document.getElementById("btnVsTabResult")?.addEventListener("click", () => { S.tab = "result"; draw(); });
    document.getElementById("btnVsTabHistory")?.addEventListener("click", () => { S.tab = "history"; draw(); });
    document.getElementById("btnVsClearTag")?.addEventListener("click", () => { S.activeTag = ""; draw(); });
    document.getElementById("btnVsCopyTop5Tags")?.addEventListener("click", () => {
      const freq = new Map();
      for (const x of S.items) for (const t of _parseViralTags(x)) freq.set(t, (freq.get(t) || 0) + 1);
      const top5 = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => "#" + t).join(" ");
      if (!top5) return toast("当前结果里没有标签", "err");
      if (typeof copyText === "function") copyText(top5);
      else navigator.clipboard?.writeText(top5);
      toast("已复制 Top 5 标签：" + top5, "ok");
    });
    container.querySelectorAll("[data-vsfiltertag]").forEach((el) =>
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const tg = el.dataset.vsfiltertag || "";
        if (!tg) return;
        S.activeTag = S.activeTag === tg ? "" : tg;
        S.tab = "result";
        draw();
      })
    );
    container.querySelectorAll("[data-vscopytags]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const list = getScopedList(btn.dataset.vsscope);
        const it = list[Number(btn.dataset.vscopytags)];
        const txt = _parseViralTags(it).map((t) => "#" + t).join(" ");
        if (!txt) return toast("这条视频暂无标签", "err");
        if (typeof copyText === "function") copyText(txt);
        else navigator.clipboard?.writeText(txt);
        toast("已复制标签：" + txt, "ok");
      })
    );
    container.querySelectorAll("[data-vsadd1tag]").forEach((el) =>
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        window.WBCollectNotes?.addTag(el.dataset.vsadd1tag);
      })
    );
    container.querySelectorAll("[data-vsaddtags]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const list = getScopedList(btn.dataset.vsscope);
        const it = list[Number(btn.dataset.vsaddtags)];
        window.WBCollectNotes?.addTagsBatch(_parseViralTags(it));
      })
    );
    container.querySelectorAll("[data-vsaddnote]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const list = getScopedList(btn.dataset.vsscope);
        const it = list[Number(btn.dataset.vsaddnote)];
        if (it) window.WBCollectNotes?.appendNote(String(it.title || "").slice(0, 48));
      })
    );
    document.getElementById("btnVsToggleDis")?.addEventListener("click", () => { S.showDisliked = !S.showDisliked; draw(); });
    container.querySelectorAll("[data-vsrestore]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const d = S.disliked[Number(btn.dataset.vsrestore)];
        if (!d || !d.url) return;
        const r = await api("/api/viral-disliked", {
          method: "POST",
          body: JSON.stringify({ url: d.url, disliked: false }),
        });
        if (r.ok) {
          S.disliked = r.items || [];
          const restoredItem = (d.payload && typeof d.payload === "object" && d.payload.url)
            ? { ...d.payload }
            : {
                url: d.url,
                title: d.title || "已恢复视频",
                author: d.author || "博主",
                platform: d.platform || "抖音",
                likes_text: "—",
              };
          const normUrl = String(restoredItem.url || "").trim();
          S.pool = S.pool.filter((x) => String(x?.url || "").trim() !== normUrl);
          const alreadyIdx = S.items.findIndex((x) => String(x?.url || "").trim() === normUrl);
          if (alreadyIdx >= 0) {
            const [existing] = S.items.splice(alreadyIdx, 1);
            S.items.unshift(existing);
          } else {
            S.items.unshift(restoredItem);
            if (S.items.length > S.limit) {
              const bumped = S.items.pop();
              if (bumped) S.pool.unshift(bumped);
            }
          }
          S.lastRefilledUrl = normUrl || restoredItem.title || "";
          S.lastRefilledLabel = "已恢复";
          S.tab = "result";
          saveViralState();
          toast(`✓ 已立刻恢复到第 1 位：${String(restoredItem.title || "").slice(0, 16)}`, "ok");
          draw();
        }
      })
    );
    const handleDislikeAndFill = async (idx, reasonText) => {
      const removed = S.items[idx];
      if (!removed) return;
      if (removed.url) {
        try {
          const r = await api("/api/viral-disliked", {
            method: "POST",
            body: JSON.stringify({
              url: removed.url,
              title: removed.title || "",
              author: removed.author || "",
              platform: removed.platform || "",
              payload: removed,
              disliked: true,
            }),
          });
          if (r.ok && Array.isArray(r.items)) S.disliked = r.items;
        } catch (_) {}
      }
      let nextIt = _popNextFromPool();
      if (!nextIt && S.kw.trim()) {
        toast("候补池已空，正在后台抓下一条补位…", "ok");
        const added = await refillPoolInBackground(10);
        if (added > 0) nextIt = _popNextFromPool();
      }
      if (nextIt) {
        S.items.splice(idx, 1, nextIt);
        S.lastRefilledUrl = nextIt.url || nextIt.title || "";
        S.lastRefilledLabel = "新补进";
        toast(`${reasonText}，已补进新视频：${String(nextIt.title || "").slice(0, 16)}`, "ok");
      } else {
        S.items.splice(idx, 1);
        S.lastRefilledUrl = "";
        toast(`${reasonText}（暂无更多新视频可补）`, "ok");
      }
      saveViralState();
      if (WB.page === "viral") draw();
      if (S.pool.length <= 2 && S.kw.trim()) refillPoolInBackground(10);
    };
    container.querySelectorAll("[data-vsdislike]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        handleDislikeAndFill(Number(btn.dataset.vsdislike), "已永久屏蔽");
      })
    );
    document.getElementById("btnVsClearHist")?.addEventListener("click", () => {
      if (!confirm("确定清空全部历史搜索记录？（不会影响已入库的视频素材）")) return;
      S.history = [];
      S.activeHistId = null;
      saveViralHistory();
      toast("已清空历史搜索记录", "ok");
      draw();
    });
    const restoreHistoryEntry = (h, autoRerun = false) => {
      if (!h) return;
      S.activeHistId = h.id;
      S.kw = h.kw || "";
      S.plat = h.plat || "douyin";
      S.sort = h.sort || "likes";
      S.limit = _vsSnapCount(h.limit || 5, 5);
      S.activeTag = "";
      S.durFilter = "all";
      S.lastErr = "";
      S.hoverUrl = "";
      S.tab = "result";
      if (autoRerun) {
        if (kwEl) kwEl.value = S.kw;
        const pEl = document.getElementById("vsPlat"); if (pEl) pEl.value = S.plat;
        const sEl = document.getElementById("vsSort");
        if (sEl) {
          sEl.value = S.sort;
          if (sEl.options && sEl.options[0]) sEl.options[0].textContent = S.plat === "bilibili" ? "最多播放（默认）" : "最多点赞（默认）";
        }
        const dEl = document.getElementById("vsDur"); if (dEl) dEl.value = "all";
        const lEl = document.getElementById("vsLimit"); if (lEl) lEl.value = String(S.limit);
        saveViralState();
        runSearch();
        return;
      }
      S.items = Array.isArray(h.items) ? h.items : [];
      S.lastSearchUrl = h.search_url || "";
      S.lastRefilledUrl = "";
      saveViralState();
      toast(`已切回「${S.kw}」（${_viralPlatLabel(S.plat)}）共 ${S.items.length} 条结果`, "ok");
      draw();
    };
    document.getElementById("btnVsRestoreHist")?.addEventListener("click", () => {
      const h = S.history.find((x) => x.id === S.activeHistId) || S.history[0];
      restoreHistoryEntry(h, false);
    });
    document.getElementById("btnVsRerunHist")?.addEventListener("click", () => {
      const h = S.history.find((x) => x.id === S.activeHistId) || S.history[0];
      restoreHistoryEntry(h, true);
    });
    container.querySelectorAll("[data-vshist]").forEach((el) =>
      el.addEventListener("click", () => {
        const h = S.history.find((x) => x.id === el.dataset.vshist);
        restoreHistoryEntry(h, false);
      })
    );
    container.querySelectorAll("[data-vsdelhist]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const delId = btn.dataset.vsdelhist;
        S.history = S.history.filter((h) => h.id !== delId);
        if (S.activeHistId === delId) S.activeHistId = S.history[0]?.id || null;
        saveViralHistory();
        toast("已删除该条搜索记录", "ok");
        draw();
      })
    );
    kwEl?.addEventListener("keydown", (e) => { if (e.key === "Enter") runSearch(); });
    kwEl?.addEventListener("input", (e) => {
      S.kw = e.target.value;
      const lk = openExternalUrls(S.kw.trim());
      const edy = document.getElementById("vsExtDy"); if (edy) edy.href = lk.dy;
      const eb = document.getElementById("vsExtBili"); if (eb) eb.href = lk.bili;
      const ex = document.getElementById("vsExtXhs"); if (ex) ex.href = lk.xhs;
    });
    document.getElementById("vsPlat")?.addEventListener("change", (e) => {
      S.plat = e.target.value;
      const sortSel = document.getElementById("vsSort");
      if (sortSel && sortSel.options && sortSel.options[0]) {
        sortSel.options[0].textContent = S.plat === "bilibili" ? "最多播放（默认）" : "最多点赞（默认）";
      }
      const durEl = document.getElementById("vsDur");
      if (durEl) durEl.style.display = (S.plat === "xiaohongshu_article" || S.plat === "douyin_article") ? "none" : "";
    });
    document.getElementById("vsSort")?.addEventListener("change", (e) => { S.sort = e.target.value; });
    document.getElementById("vsDur")?.addEventListener("change", (e) => { S.durFilter = e.target.value; draw(); });
    document.getElementById("vsLimit")?.addEventListener("change", (e) => {
      S.limit = _vsSnapCount(e.target.value, 5);
      saveViralState();
    });
    document.getElementById("vsCmtSort")?.addEventListener("change", (e) => {
      S.cmtSort = e.target.value === "latest" ? "latest" : "hot";
      saveViralState();
      container.querySelectorAll("[data-vscard]").forEach((c) => {
        const u = c.dataset.vsurl;
        const pop = c.querySelector(".vs-cmt-pop");
        if (pop && u) pop.innerHTML = renderCmtPopHtml(u);
      });
      if (S.hoverUrl) {
        const hit = S.items.find((x) => x.url === S.hoverUrl);
        if (hit) _renderHoverStage(hit, { stageCmtOnly: true });
      }
      toast(S.cmtSort === "latest" ? "已切换为「最新时间倒序」（抖音瞬切，B站新点开自动抓官方最新）" : "已切换为「热评（赞+回复讨论度 + 重复提及）」", "ok");
    });
    document.getElementById("vsCmtLimit")?.addEventListener("change", (e) => {
      S.cmtLimit = _vsSnapCmtLimit(e.target.value);
      saveViralState();
      container.querySelectorAll("[data-vscard]").forEach((c) => {
        const u = c.dataset.vsurl;
        const pop = c.querySelector(".vs-cmt-pop");
        if (pop && u) pop.innerHTML = renderCmtPopHtml(u);
      });
      if (S.hoverUrl) {
        const hit = S.items.find((x) => x.url === S.hoverUrl);
        if (hit) {
          const cached = cmtCache.get(S.hoverUrl);
          if (cached && (cached.items || []).length < S.cmtLimit && !cached.exhausted && !cached.loading) {
            cmtCache.delete(S.hoverUrl);
            ensureHoverComments(S.hoverUrl, null, { includePlay: false });
          } else {
            _renderHoverStage(hit, { stageCmtOnly: true });
          }
        }
      }
      toast(`已切换为每条展示 ${S.cmtLimit} 条热评`, "ok");
    });
    const getScopedList = (scope) => {
      if (scope === "hist") {
        const h = S.history.find((x) => x.id === S.activeHistId);
        return (h && Array.isArray(h.items)) ? h.items : [];
      }
      return S.items;
    };
    const _vsPlatCn = (val) => {
      const m = { douyin: "抖音视频", bilibili: "B站视频", xiaohongshu_video: "小红书视频", douyin_article: "抖音图文", xiaohongshu_article: "小红书图文" };
      return m[val] || val || "全部平台";
    };
    const _vsItemBodyText = (it) => {
      const u = String(it?.url || "").trim();
      const isXhsVid = Boolean(it?.platform === "小红书视频" || (/xiaohongshu\.com\//i.test(u) && it?.content_type === "视频"));
      const isArt = Boolean(!isXhsVid && (it?.platform === "小红书文章" || it?.platform === "小红书图文" || it?.platform === "抖音图文" || it?.content_type === "图文" || /douyin\.com\/note\//i.test(u)));
      const ocrSt = u ? _dyFavBg.ocrCache.get(u) : null;
      const cmtSt = u ? cmtCache.get(u) : null;
      const tags = _parseViralTags(it).map((t) => "#" + t).join(" ") || (ocrSt && ocrSt.tags ? String(ocrSt.tags).trim() : "");
      const bodyTxt = String((ocrSt && ocrSt.caption) || it?.article_desc || (cmtSt && cmtSt.article_desc) || "").trim();
      const ocrTxt = isArt && ocrSt && ocrSt.ocr_text ? String(ocrSt.ocr_text).trim() : "";
      return { u, isArt, tags, bodyTxt, ocrTxt };
    };
    container.querySelectorAll("[data-vscopybody]").forEach((btn) =>
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const list = getScopedList(btn.dataset.vsscope || "result");
        const it = list[Number(btn.dataset.vscopybody)];
        if (!it) return;
        const { u, isArt, tags, bodyTxt, ocrTxt } = _vsItemBodyText(it);
        const lines = [];
        if (it.title) lines.push(it.title);
        if (ocrTxt) lines.push(`【图片原文】\n${ocrTxt}`);
        if (bodyTxt && bodyTxt !== it.title) lines.push(`【正文】\n${bodyTxt}`);
        if (tags) lines.push(tags);
        if (u) lines.push(u);
        const outTxt = lines.join("\n\n").trim();
        if (!outTxt) return toast("这条暂时没有可复制的正文", "warn");
        try {
          if (typeof copyText === "function") copyText(outTxt);
          else await navigator.clipboard.writeText(outTxt);
        } catch (_) {}
        const old = btn.textContent;
        btn.textContent = "✓ 已复制";
        setTimeout(() => { btn.textContent = old; }, 1200);
        toast(isArt && !ocrTxt ? "✓ 已复制当前正文（点开右侧识图后重拷会连带图片原文）" : "✓ 已复制这条正文", "ok");
      })
    );
    const _setVsCmtsHidden = (hidden, scrollToShow = false) => {
      try { localStorage.setItem("moushi_viral_hide_cmts_v1", hidden ? "1" : "0"); } catch (_) {}
      const card = document.getElementById("vsLeftCmtsCard");
      const tog = document.getElementById("btnVsToggleCmts");
      if (card) card.classList.toggle("hidden", hidden);
      if (tog) tog.textContent = hidden ? "💬 显示热评" : "💬 收起热评";
      if (!hidden && scrollToShow && card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
    document.getElementById("btnVsHideCmts")?.addEventListener("click", () => _setVsCmtsHidden(true));
    document.getElementById("btnVsToggleCmts")?.addEventListener("click", () => {
      const card = document.getElementById("vsLeftCmtsCard");
      const nextHidden = Boolean(card && !card.classList.contains("hidden"));
      _setVsCmtsHidden(nextHidden, !nextHidden);
    });
    const _swapIndexInPlace = async (curIdx, triggerBtn = null) => {
      if (curIdx < 0 || curIdx >= S.items.length) return;
      const wasActive = Boolean(S.hoverUrl && S.items[curIdx]?.url === S.hoverUrl);
      if (triggerBtn) { triggerBtn.disabled = true; triggerBtn.textContent = "切换中…"; }
      const _pickBuffered = () => {
        if (!S.pool.length) return null;
        if (S.durFilter && S.durFilter !== "all" && S.plat !== "xiaohongshu_article" && S.plat !== "douyin_article") {
          const toSec = (d) => {
            const s = String(d || "").trim();
            if (!s) return null;
            const ps = s.split(":").map(Number);
            if (ps.some((n) => !Number.isFinite(n))) return null;
            return ps.length === 3 ? ps[0] * 3600 + ps[1] * 60 + ps[2] : (ps.length === 2 ? ps[0] * 60 + ps[1] : ps[0]);
          };
          const okIdx = S.pool.findIndex((cand) => {
            if (cand?.content_type === "图文" || cand?.platform === "抖音图文" || cand?.platform === "小红书文章") return true;
            const sec = toSec(cand?.duration);
            if (sec === null) return false;
            if (S.durFilter === "le60") return sec <= 60;
            if (S.durFilter === "60_180") return sec > 60 && sec <= 180;
            if (S.durFilter === "180_600") return sec > 180 && sec <= 600;
            if (S.durFilter === "gt600") return sec > 600;
            return true;
          });
          if (okIdx >= 0) {
            const [picked] = S.pool.splice(okIdx, 1);
            return picked;
          }
        }
        return _popNextFromPool();
      };
      let nextIt = _pickBuffered();
      if (!nextIt && S.kw.trim()) {
        toast("候补池已空，正在补抓下一条…", "ok");
        const added = await refillPoolInBackground(10);
        if (added > 0) nextIt = _pickBuffered();
      }
      if (!nextIt) {
        if (triggerBtn) { triggerBtn.disabled = false; triggerBtn.textContent = "↻ 换一条"; }
        toast("暂无更多缓冲内容可换（可换个关键词或放宽时长筛选）", "err");
        return;
      }
      S.items[curIdx] = nextIt;
      S.lastRefilledUrl = nextIt.url || nextIt.title || "";
      S.lastRefilledLabel = "刚换入";
      if (wasActive) S.hoverUrl = nextIt.url || "";
      saveViralState();
      if (WB.page === "viral") {
        draw();
        if (wasActive && nextIt.url) {
          ensureHoverComments(nextIt.url, null, { includePlay: true });
        }
      }
      toast(`已立即换成下一条：${String(nextIt.title || "").slice(0, 18)}`, "ok");
      if (S.pool.length <= 2 && S.kw.trim()) refillPoolInBackground(10);
    };
    document.getElementById("btnVsHsSwap")?.addEventListener("click", () => {
      if (!S.items.length || !S.hoverUrl) return;
      const curIdx = S.items.findIndex((x) => x.url === S.hoverUrl);
      _swapIndexInPlace(curIdx, document.getElementById("btnVsHsSwap"));
    });
    container.querySelectorAll("[data-vsswap]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        _swapIndexInPlace(Number(btn.dataset.vsswap), btn);
      })
    );
    container.querySelectorAll("[data-vsplay]").forEach((el) =>
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const list = getScopedList(el.dataset.vsscope);
        const it = list[Number(el.dataset.vsplay)];
        if (!it) return;
        if (el.dataset.vsscope === "hist") {
          openViralPlayerModal(it);
          return;
        }
        _renderHoverStage(it);
        document.getElementById("vsHoverStage")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
        if (it.url) {
          ensureHoverComments(it.url, el.querySelector(".vs-cmt-pop"), { includePlay: true });
        }
      })
    );
    container.querySelectorAll("[data-vscard]").forEach((card) => {
      const list = getScopedList(card.dataset.vsscope);
      const it = list[Number(card.dataset.vscard)];
      if (!it || !it.url || card.dataset.vsscope === "hist") return;
      card.addEventListener("click", (e) => {
        if (e.target.closest("button, a, [data-vsfiltertag], [data-vsadd1tag]")) return;
        _renderHoverStage(it);
        document.getElementById("vsHoverStage")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
        ensureHoverComments(it.url, card.querySelector(".vs-cmt-pop"), { includePlay: true });
      });
    });
    if (!isHist && S.items.length) {
      const visibleItems = Array.isArray(S._lastShownItems) ? S._lastShownItems : S.items;
      if (visibleItems.length) {
        // 仅当用户刚刚发起新搜索时才自动批量预读；刷新页面/切历史/筛选一律不自动重新预读或自动播 iframe！
        if (S._allowPrefetchOnce) {
          S._allowPrefetchOnce = false;
          prefetchBatchComments(visibleItems);
        }
        if (S.hoverUrl && visibleItems.some((x) => x.url === S.hoverUrl)) {
          _renderHoverStage(visibleItems.find((x) => x.url === S.hoverUrl));
        } else if (S.hoverUrl) {
          S.hoverUrl = "";
        }
      } else {
        S.hoverUrl = "";
        const titleEl = document.getElementById("vsHsTitle");
        const metaEl = document.getElementById("vsHsMeta");
        const badgeEl = document.getElementById("vsHsBadge");
        const vidEl = document.getElementById("vsHsVid");
        const swapBtn = document.getElementById("btnVsHsSwap");
        if (titleEl) titleEl.textContent = "当前筛选无匹配视频";
        if (metaEl) metaEl.textContent = "请放宽时长范围或清空标签筛选";
        if (badgeEl) badgeEl.textContent = "无结果";
        if (swapBtn) swapBtn.classList.add("hidden");
        if (vidEl) { vidEl.dataset.curSrc = ""; vidEl.innerHTML = `<div class="vs-hs-grey">暂无可预览视频</div>`; }
      }
    }
    container.querySelectorAll("[data-vscollect]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const list = getScopedList(btn.dataset.vsscope);
        const it = list[Number(btn.dataset.vscollect)];
        if (!it || !it.url) return;
        const isArticle = it.platform === "小红书文章" || it.platform === "抖音图文" || it.content_type === "图文";
        btn.disabled = true;
        btn.textContent = "提交中…";
        try {
          if (isArticle) {
            const normPlat = /xiaohongshu\.com|小红书/i.test(String(it.platform || "") + " " + String(it.url || "")) ? "小红书" : "抖音";
            let bodyText = String(it.article_desc || cmtCache.get(it.url)?.article_desc || "").trim();
            if (!bodyText && /xiaohongshu\.com/i.test(it.url)) {
              btn.textContent = "拉取正文…";
              try {
                const cr = await api("/api/viral-comments", {
                  method: "POST",
                  body: JSON.stringify({ url: it.url, limit: 5, sort: "hot" }),
                });
                if (cr && cr.ok) {
                  cmtCache.set(it.url, _wbMergeCmtRes(cr, cmtCache.get(it.url)));
                  bodyText = String(cr.article_desc || "").trim();
                }
              } catch (_) {}
            }
            if (!bodyText) bodyText = String(it.title || "图文笔记").trim();
            const ocrCached = _dyFavBg.ocrCache.get(it.url);
            const ocrReady = Boolean(ocrCached && !ocrCached.loading && ocrCached.ok);
            const capVal = String((ocrReady ? ocrCached.caption : "") || it.article_desc || cmtCache.get(it.url)?.article_desc || "").trim();
            const coversList = (ocrReady && Array.isArray(ocrCached.image_urls) && ocrCached.image_urls.length)
              ? ocrCached.image_urls
              : (Array.isArray(it.images) && it.images.length ? it.images : (it.cover ? [it.cover] : []));
            const respArt = await api("/api/materials/collect", {
              method: "POST",
              body: JSON.stringify({
                mode: "text",
                content_type: "图文",
                title: (ocrReady && ocrCached.title) || it.title,
                platform: normPlat,
                creator_name: it.author || it.creator_name || "",
                source_url: it.url,
                text: (ocrReady && ocrCached.text) || bodyText,
                caption: capVal,
                ocr_text: ocrReady ? (ocrCached.ocr_text || "") : "",
                ocr_slides: ocrReady && Array.isArray(ocrCached.ocr_slides) ? ocrCached.ocr_slides : [],
                ocr_done: ocrReady,
                covers: coversList,
                auto_ocr: !ocrReady,
                likes: it.likes ?? null,
                comments_count: it.comments_count ?? it.comments ?? null,
                collects: it.collects ?? null,
                shares: it.shares ?? null,
                views: it.views ?? null,
                tags: (ocrReady && ocrCached.tags) || _parseViralTags(it).map((t) => "#" + t).join(" "),
              }),
            });
            if (!respArt || !respArt.ok) throw new Error((respArt && respArt.error) || "收录失败");
            if (WB.openGroups) WB.openGroups.materials = true;
            if (typeof refreshSummary === "function") await refreshSummary();
            btn.textContent = "✓ 已收进图文大全";
            btn.style.background = "#15803D";
            btn.style.borderColor = "#22C55E";
            btn.style.color = "#FFFFFF";
            toast(`✓ 已收录进「图文大全」（${normPlat}）：${it.title.slice(0, 18)}`, "ok");
            return;
          }
          const resp = await api("/api/materials/collect", {
            method: "POST",
            body: JSON.stringify({
              url_text: it.url,
              title: it.title,
              platform: it.platform,
              creator_name: it.author || it.creator_name || "",
              likes: it.likes ?? null,
              comments_count: it.comments_count ?? it.comments ?? null,
              collects: it.collects ?? null,
              shares: it.shares ?? null,
              views: it.views ?? null,
              tags: _parseViralTags(it).map((t) => "#" + t).join(" "),
            }),
          });
          if (WB.openGroups) WB.openGroups.materials = true;
          if (typeof refreshSummary === "function") await refreshSummary();
          const taskId = resp && resp.task_id;
          btn.textContent = "⏳ 下载中…";
          btn.style.background = "#1E3A5F";
          btn.style.borderColor = "#60A5FA";
          btn.style.color = "#DBEAFE";
          toast(`已加入「本地视频素材大全」，正在后台下载：${it.title.slice(0, 18)}`, "ok");
          if (taskId) {
            let tries = 0;
            const poll = setInterval(async () => {
              tries++;
              try {
                const tr = await api("/api/tasks");
                const t = (tr.tasks || []).find((x) => x.id === taskId);
                if (!t || t.status === "done") {
                  clearInterval(poll);
                  if (t && t.status === "done") {
                    btn.textContent = "✓ 已收进本地视频素材大全";
                    btn.style.background = "#15803D";
                    btn.style.borderColor = "#22C55E";
                    btn.style.color = "#FFFFFF";
                    toast(`✓ 下载完成，已存入「本地视频素材大全」：${it.title.slice(0, 18)}`, "ok");
                  }
                  if (typeof refreshSummary === "function") refreshSummary();
                } else if (t.status === "failed" || t.status === "cancelled") {
                  clearInterval(poll);
                  btn.disabled = false;
                  btn.textContent = "✕ 下载失败，点此重试";
                  btn.style.background = "rgba(239,68,68,0.18)";
                  btn.style.borderColor = "rgba(239,68,68,0.55)";
                  btn.style.color = "#FCA5A5";
                  toast(`下载失败：${t.progress || "请查看右上角日志"}`, "err");
                }
              } catch (_) {}
              if (tries >= 90) clearInterval(poll);
            }, 3000);
          }
        } catch (e) {
          toast(e.message, "err");
          btn.disabled = false;
          btn.textContent = "+ 收录进本地仓库";
        }
      })
    );
  }

  await ensureDislikedLoaded();
  draw();
}

/* ==================== 发布排期表（国内四大平台） ==================== */
async function renderSchedulePage(container) {
  const BIG4 = ["B站", "抖音", "视频号", "小红书"];
  const STATUS_MAP = {
    draft: { label: "待拍", cls: "badge-amber" },
    ready: { label: "待发", cls: "badge-blue" },
    published: { label: "已发", cls: "badge-green" },
  };
  let platFilter = "全部";
  let statusFilter = "all";

  function fmtScheduled(val) {
    if (!val) return "未定";
    return String(val).replace("T", " ").slice(0, 16);
  }
  function toDateTimeInput(val) {
    const s = String(val || "").trim();
    if (!s) return `${new Date().toISOString().slice(0, 10)}T19:30`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T19:30`;
    return s.replace(" ", "T").slice(0, 16);
  }

  function openPlanModal(existing = null) {
    const isEdit = !!existing;
    const initDt = toDateTimeInput(existing?.scheduled_at);
    const initPlats = isEdit ? (existing.platforms || []) : BIG4;
    const initSt = existing?.status || "draft";
    openModal({
      title: isEdit ? "编辑发布排期" : "新增发布排期（国内四大平台）",
      wide: true,
      bodyHtml: `
        <div class="grid-2 mb-2">
          <div>
            <label class="text-xs text-muted">计划发布日期与时间</label>
            <input class="input w-full mt-1" id="spDate" type="datetime-local" value="${esc(initDt)}" />
          </div>
          <div>
            <label class="text-xs text-muted">当前状态</label>
            <select class="select w-full mt-1" id="spStatus">
              <option value="draft" ${initSt === "draft" ? "selected" : ""}>待拍</option>
              <option value="ready" ${initSt === "ready" ? "selected" : ""}>待发</option>
              <option value="published" ${initSt === "published" ? "selected" : ""}>已发</option>
            </select>
          </div>
        </div>
        <div class="mb-2">
          <label class="text-xs text-muted">作品标题</label>
          <input class="input w-full mt-1" id="spTitle" value="${esc(existing?.title || "")}" placeholder="例如：普通人用AI提效的3个真实坑" />
        </div>
        <div class="mb-2">
          <div class="flex justify-between items-center mb-1">
            <label class="text-xs text-muted">发布平台（四大平台）</label>
            <button type="button" class="btn btn-xs" id="btnSpAll4">一键全选四大平台</button>
          </div>
          <div class="flex gap-3" style="flex-wrap:wrap;padding:8px 10px;border:1px solid var(--border);border-radius:8px;">
            ${BIG4.map((p) => `<label class="flex items-center gap-2 text-sm" style="cursor:pointer;"><input type="checkbox" class="sp-plat-chk" value="${p}" ${initPlats.includes(p) ? "checked" : ""} /> ${p}</label>`).join("")}
          </div>
        </div>
        <div>
          <label class="text-xs text-muted">封面字 / 话题 / 备注（选填）</label>
          <textarea class="textarea w-full mt-1" id="spNotes" rows="3" placeholder="例如：封面主字：别再花钱学AI；抖音 5 个百万话题…">${esc(existing?.notes || "")}</textarea>
        </div>
      `,
      footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnSpSave">${isEdit ? "保存修改" : "保存排期"}</button>`,
      onMount() {
        document.getElementById("btnSpAll4")?.addEventListener("click", () => {
          document.querySelectorAll(".sp-plat-chk").forEach((c) => { c.checked = true; });
        });
        document.getElementById("btnSpSave")?.addEventListener("click", async () => {
          const title = document.getElementById("spTitle").value.trim();
          const platforms = [...document.querySelectorAll(".sp-plat-chk:checked")].map((c) => c.value);
          if (!title) return toast("请填写作品标题", "err");
          if (!platforms.length) return toast("请至少勾选 1 个平台", "err");
          const payload = {
            title,
            platforms,
            scheduled_at: document.getElementById("spDate").value || initDt,
            status: document.getElementById("spStatus").value || "draft",
            notes: document.getElementById("spNotes").value.trim(),
          };
          const url = isEdit ? `/api/ops/plans/${existing.id}/update` : "/api/ops/plans";
          await api(url, { method: "POST", body: JSON.stringify(payload) });
          closeModal();
          toast(isEdit ? "排期已更新" : "已加入发布排期表", "ok");
          draw();
        });
      },
    });
  }

  async function draw() {
    const res = await api("/api/ops");
    const allPlans = res.plans || [];
    const plans = allPlans.filter((p) => {
      if (statusFilter !== "all" && (p.status || "draft") !== statusFilter) return false;
      if (platFilter !== "全部" && !(p.platforms || []).includes(platFilter)) return false;
      return true;
    }).sort((a, b) => String(a.scheduled_at || "9999").localeCompare(String(b.scheduled_at || "9999")));

    const countByPlat = (name) => allPlans.filter((p) => (p.platforms || []).includes(name)).length;

    container.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <div class="page-title">发布排期表</div>
            <div class="page-sub">聚焦国内四大平台：B站 / 抖音 / 视频号 / 小红书。排好日期与具体时间、标题、封面字与状态，点标题或「编辑」随时改。</div>
          </div>
          <div class="flex gap-2">
            <button class="btn btn-sm" onclick="navigate('reviews')">去数据复盘表 →</button>
            <button class="btn btn-primary btn-sm" id="btnAddPlan">+ 新增排期</button>
          </div>
        </div>

        <section class="kpi-grid mb-3">
          ${BIG4.map((p) => `
            <div class="kpi-card" style="cursor:pointer;${platFilter === p ? "border-color:#DFBA74;" : ""}" data-spplatcard="${p}">
              <div class="top"><span>${p}</span><span>${platFilter === p ? "已筛选" : "点击筛选"}</span></div>
              <div class="val">${countByPlat(p)}</div>
            </div>`).join("")}
        </section>

        <div class="filter-bar">
          <div class="tab-group">
            ${[["all", "全部"], ["draft", "待拍"], ["ready", "待发"], ["published", "已发"]].map(([k, l]) => `<button class="tab-btn ${statusFilter === k ? "active" : ""}" data-spst="${k}">${l}</button>`).join("")}
          </div>
          <div class="tab-group">
            ${["全部", ...BIG4].map((p) => `<button class="tab-btn ${platFilter === p ? "active" : ""}" data-sppf="${p}">${p}</button>`).join("")}
          </div>
        </div>

        <div class="card table-scroll" style="padding:0;">
          <table class="data-table">
            <thead>
              <tr><th>计划发布时间</th><th>标题（点可改）</th><th>四大平台</th><th>状态</th><th>封面字 / 话题备注</th><th>操作</th></tr>
            </thead>
            <tbody>
              ${plans.length ? plans.map((p) => {
                const st = p.status || "draft";
                const platsHtml = (p.platforms || []).map((pl) => `<span class="badge-pill" style="margin-right:4px;">${esc(pl)}</span>`).join("") || "—";
                return `
                <tr>
                  <td style="white-space:nowrap;">${esc(fmtScheduled(p.scheduled_at))}</td>
                  <td class="fw-600" style="min-width:180px;cursor:pointer;" data-spedit="${p.id}" title="点击编辑标题与时间">${esc(p.title)}</td>
                  <td style="white-space:nowrap;">${platsHtml}</td>
                  <td>
                    <select class="select" data-spchg="${p.id}" style="height:26px;font-size:12px;">
                      <option value="draft" ${st === "draft" ? "selected" : ""}>待拍</option>
                      <option value="ready" ${st === "ready" ? "selected" : ""}>待发</option>
                      <option value="published" ${st === "published" ? "selected" : ""}>已发</option>
                    </select>
                  </td>
                  <td class="text-xs text-muted" style="max-width:260px;white-space:pre-wrap;">${esc(p.notes || "—")}</td>
                  <td style="white-space:nowrap;">
                    <button class="btn btn-xs" data-spedit="${p.id}">编辑</button>
                    <button class="btn btn-xs btn-danger" data-spdel="${p.id}" data-sptitle="${esc(p.title)}">删除</button>
                  </td>
                </tr>`;
              }).join("") : `<tr><td colspan="6"><div class="empty-state">还没有排期记录。点右上角「+ 新增排期」，一键勾选 B站 / 抖音 / 视频号 / 小红书 安排下周内容。</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("btnAddPlan")?.addEventListener("click", () => openPlanModal(null));
    container.querySelectorAll("[data-spedit]").forEach((el) => el.addEventListener("click", () => {
      const rec = allPlans.find((x) => x.id === Number(el.dataset.spedit));
      if (rec) openPlanModal(rec);
    }));
    container.querySelectorAll("[data-spplatcard]").forEach((el) => el.addEventListener("click", () => {
      const p = el.dataset.spplatcard;
      platFilter = (platFilter === p) ? "全部" : p;
      draw();
    }));
    container.querySelectorAll("[data-spst]").forEach((b) => b.addEventListener("click", () => { statusFilter = b.dataset.spst; draw(); }));
    container.querySelectorAll("[data-sppf]").forEach((b) => b.addEventListener("click", () => { platFilter = b.dataset.sppf; draw(); }));
    container.querySelectorAll("[data-spchg]").forEach((sel) => sel.addEventListener("change", async () => {
      await api(`/api/ops/plans/${sel.dataset.spchg}/status`, {
        method: "POST",
        body: JSON.stringify({ status: sel.value }),
      });
      toast("排期状态已更新", "ok");
      draw();
    }));
    container.querySelectorAll("[data-spdel]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm(`确定删除排期「${b.dataset.sptitle}」吗？`)) return;
      await api(`/api/ops/plans/${b.dataset.spdel}/delete`, { method: "POST", body: "{}" });
      toast("已删除排期", "ok");
      draw();
    }));
  }

  await draw();
}

/* ==================== 实时更新新闻（左右双栏 × 划词收藏 × AI 三选一改写） ==================== */
let _liveNewsTimer = null;
const _lnBg = {
  refreshing: false,
  refreshPromise: null,
  translating: false,
  translatePromise: null,
  onDone: null,
};
async function renderLiveNews(container) {
  if (_liveNewsTimer) { clearInterval(_liveNewsTimer); _liveNewsTimer = null; }
  let ind = "全部";
  let kw = "";
  let refreshing = _lnBg.refreshing;
  let translating = _lnBg.translating;
  let searching = false;
  let searchMode = false;
  let searchItems = [];
  let searchMeta = "";
  let activeNewsIdx = 0;
  let selectedText = "";
  let favs = []; // { id, text, sourceTitle, sourceItem, tag }
  let noteDraft = "";
  let myBodyOpen = false;
  let rwTargetSentence = "";
  let rwSourceItem = null;
  let rwLoading = false;
  let rwVersions = []; // [{ style, text }]
  let rwMode = "";

  const safeRedraw = () => {
    refreshing = _lnBg.refreshing;
    translating = _lnBg.translating;
    if (WB.page === "live-news") draw();
  };
  _lnBg.onDone = safeRedraw;

  async function doTranslate(silent = false) {
    if (_lnBg.translating) return;
    _lnBg.translating = true;
    translating = true;
    const btn = document.getElementById("btnLiveNewsTranslate");
    if (btn) { btn.disabled = true; btn.textContent = "翻译中…"; }
    const targetInd = ind === "全部" ? "" : ind;
    const ids = searchMode
      ? searchItems.filter((x) => typeof x.id === "number").map((x) => x.id)
      : [];
    _lnBg.translatePromise = (async () => {
      try {
        const r = await api("/api/trends/translate", {
          method: "POST",
          body: JSON.stringify({ industry: targetInd, item_ids: ids.length ? ids : undefined }),
        });
        const tr = r.result || r;
        const cnt = Number(tr.translated || 0);
        if (tr.error && !cnt) {
          if (!silent) toast("翻译未完成：" + tr.error, "err");
        } else {
          if (!silent) toast(cnt > 0 ? `已完成 ${cnt} 条中文翻译并缓存` : (tr.message || "当前新闻已是中文或已缓存"), "ok");
        }
      } catch (e) {
        if (!silent) toast("翻译失败：" + (e.message || e), "err");
      } finally {
        _lnBg.translating = false;
        _lnBg.translatePromise = null;
        if (typeof _lnBg.onDone === "function") _lnBg.onDone();
      }
    })();
    return _lnBg.translatePromise;
  }

  async function doTopicSearch(word) {
    const target = (word !== undefined ? word : (document.getElementById("lnSearch")?.value || kw)).trim();
    if (!target) {
      searchMode = false;
      searchItems = [];
      searchMeta = "";
      kw = "";
      activeNewsIdx = 0;
      return draw();
    }
    kw = target;
    searching = true;
    searchMode = true;
    activeNewsIdx = 0;
    draw();
    try {
      const r = await api("/api/live-news/search", {
        method: "POST",
        body: JSON.stringify({ keyword: target }),
      });
      searchItems = r.items || [];
      searchMeta = `主题「${target}」：本地 ${r.local_count || 0} 条 + 实时 ${r.live_count || 0} 条`;
    } catch (e) {
      toast("主题搜索失败：" + (e.message || e), "err");
      searchItems = [];
      searchMeta = "";
    } finally {
      searching = false;
      if (WB.page === "live-news") draw();
    }
  }

  async function doRefresh() {
    if (_lnBg.refreshing) return;
    _lnBg.refreshing = true;
    refreshing = true;
    const btn = document.getElementById("btnLiveNewsRefresh");
    if (btn) { btn.disabled = true; btn.textContent = "↻ 正在后台刷新…"; }
    const targetInd = ind === "全部" ? "AI 与大模型" : ind;
    toast(`已在后台开始刷新「${targetInd}」，切换其他页面也会继续运行`, "ok");
    _lnBg.refreshPromise = (async () => {
      try {
        const r = await api("/api/trends/fetch", {
          method: "POST",
          body: JSON.stringify({ industry: targetInd }),
        });
        const added = Number(r.added_items || r.result?.added_items || 0);
        const autoTr = Number(r.auto_translated || r.result?.auto_translated || 0);
        toast(`后台刷新完成（${targetInd}）：新增 ${added} 条${autoTr > 0 ? `，自动翻译 ${autoTr} 条` : ""}`, "ok");
      } catch (e) {
        toast("刷新失败：" + (e.message || e), "err");
      } finally {
        _lnBg.refreshing = false;
        _lnBg.refreshPromise = null;
        if (typeof _lnBg.onDone === "function") _lnBg.onDone();
      }
    })();
    return _lnBg.refreshPromise;
  }

  async function draw() {
    let items = [];
    let allTopics = [];
    let lastTs = "—";
    let online = 0;
    try {
      const tRes = await api("/api/topics");
      allTopics = tRes.topics || [];
    } catch (_) {}
    if (searchMode) {
      items = searchItems;
      const metaRes = await api("/api/live-news").catch(() => ({}));
      lastTs = metaRes.last_fetched_at ? metaRes.last_fetched_at.slice(5, 16) : "—";
      online = metaRes.online_sources || 0;
    } else {
      const q = new URLSearchParams();
      if (ind !== "全部") q.set("industry", ind);
      const res = await api(`/api/live-news?${q.toString()}`);
      items = res.items || [];
      lastTs = res.last_fetched_at ? res.last_fetched_at.slice(5, 16) : "尚未抓取";
      online = res.online_sources || 0;
    }

    if (activeNewsIdx >= items.length) activeNewsIdx = 0;
    const curItem = () => items[activeNewsIdx] || items[0] || null;

    const buildNewsText = (it, customDraft = "") => {
      const title = (it?.title_zh || "").trim() || it?.title || "实时新闻素材";
      const summary = (it?.summary_rich || it?.summary_zh || it?.summary || "").trim();
      const tags = Array.isArray(it?.tags) ? it.tags : [];
      const parts = [`【实时新闻素材】${title}`];
      if (it?.source_name || it?.published_at) {
        parts.push(`来源：${it.source_name || "未知来源"}${it.published_at ? " · " + it.published_at.slice(0, 16) : ""}`);
      }
      if (tags.length) parts.push(`标签：${tags.join(" / ")}`);
      if (customDraft && customDraft.trim()) {
        parts.push(`\n【我的笔记 / 二次创作】\n${customDraft.trim()}`);
      } else if (summary) {
        parts.push(`\n【新闻文案】\n${summary}`);
      }
      if (it?.url) parts.push(`\n原文：${it.url}`);
      return parts.join("\n");
    };

    const saveNewsAsMaterial = async (it, customDraft = "") => {
      const title = ((it?.title_zh || "").trim() || it?.title || "实时新闻素材").slice(0, 60);
      const txt = buildNewsText(it, customDraft);
      const res = await api("/api/materials/collect", {
        method: "POST",
        body: JSON.stringify({
          mode: "text",
          title,
          platform: "实时新闻",
          content_type: "新闻定稿",
          creator_name: it?.source_name || "实时新闻",
          source_url: it?.url || "",
          text: txt,
        }),
      });
      if (!res.ok || !res.material_id) throw new Error(res.error || "写入新闻定稿失败");
      return { materialId: res.material_id, text: txt, title };
    };

    const tLabel = (tt) => tt === "news" ? "新闻选题" : (tt === "video" ? "视频选题" : "自建选题");
    const topicOpts = allTopics.map((t) =>
      `<option value="${t.id}">[${tLabel(t.topic_type)}] ${esc(prettyTitle(t.title || "").slice(0, 26))}</option>`
    ).join("");

    const appendToNote = (txt) => {
      const ta = document.getElementById("lnNoteEditor");
      const cur = (ta ? ta.value : noteDraft).trim();
      const next = cur ? `${cur}\n\n${txt}` : txt;
      noteDraft = next;
      myBodyOpen = true;
      if (ta) ta.value = next;
      const card = document.getElementById("lnMyBodyCard");
      const bar = document.getElementById("lnMyBodyCollapsed");
      if (card) card.classList.remove("hidden");
      if (bar) bar.classList.add("hidden");
      const cnt = document.getElementById("lnCollapsedCharCount");
      if (cnt) cnt.textContent = `${next.trim().length} 字`;
    };

    // 页内「画框 4 · 句子 AI 改写（三选一）」：不跳页、不弹窗、不直接覆写我的笔记，只改写单个句子
    const runSentenceRewrite = async (sentence, itemRef) => {
      const s = (sentence || "").trim();
      if (!s) return toast("请先选中或收藏一个要改写的句子", "err");
      rwTargetSentence = s;
      rwSourceItem = itemRef || curItem();
      rwLoading = true;
      rwVersions = [];
      rwMode = "";
      draw();
      try {
        const r = await api("/api/live-news/rewrite", {
          method: "POST",
          body: JSON.stringify({ sentence: s }),
        });
        if (r.ok && Array.isArray(r.versions) && r.versions.length) {
          rwVersions = r.versions;
          rwMode = r.mode || "";
        } else {
          toast("改写失败：" + (r.error || "未返回结果"), "err");
        }
      } catch (e) {
        toast("改写失败：" + (e.message || e), "err");
      }
      rwLoading = false;
      draw();
    };

    const active = curItem();
    const activeTitle = active ? ((active.title_zh || "").trim() || active.title) : "";
    const activeSum = active ? (active.summary_rich || active.summary_zh || active.summary || "").trim() : "";
    const activeTags = active && Array.isArray(active.tags) ? active.tags.slice(0, 5) : [];

    container.innerHTML = `
      <div class="page-wrap" style="max-width:none;width:100%;padding:14px 18px 20px;display:flex;flex-direction:column;height:calc(100vh - 64px);min-height:660px;">
        <div class="page-header" style="margin-bottom:10px;flex-shrink:0;">
          <div>
            <div class="flex items-center gap-2" style="flex-wrap:wrap;">
              <span class="page-title">实时更新新闻</span>
              <span class="badge-pill badge-green">每 1 小时自动刷新</span>
              <span class="badge-pill">${online} 个在线源 · 上次更新 ${esc(lastTs)}</span>
            </div>
            <div class="page-sub">左选新闻 → 右中划词收藏（如 70~85 字）→ 弹窗「✦ AI 改写三选一」→ 导出新选题或挂入旧选题「关联素材」。</div>
          </div>
          <div class="flex gap-2" style="flex-wrap:wrap;">
            <button class="btn btn-sm" id="btnLiveNewsTranslate" ${translating ? "disabled" : ""}>${translating ? "翻译中…" : "译 中文翻译"}</button>
            <button class="btn btn-primary btn-sm" id="btnLiveNewsRefresh" ${refreshing ? "disabled" : ""}>${refreshing ? "↻ 正在刷新…" : "↻ 立即刷新"}</button>
          </div>
        </div>

        <!-- 紧凑搜索与分类条 -->
        <div class="card mb-2" style="padding:9px 12px;flex-shrink:0;">
          <div class="flex gap-2 items-center" style="flex-wrap:wrap;">
            <input class="input" id="lnSearch" value="${esc(kw)}" placeholder="输入主题词搜标题/内容，例如：Codex / Claude / Gemini / Agent…" style="flex:1;min-width:200px;height:30px;" />
            <button class="btn btn-primary btn-xs" id="btnLnSearch" ${searching ? "disabled" : ""}>${searching ? "搜索中…" : "🔍 搜索主题"}</button>
            ${searchMode ? `<button class="btn btn-xs" id="btnLnClear">清空</button>` : ""}
            <span class="text-xs text-muted" style="margin-left:4px;">快捷：</span>
            ${["Codex", "Claude", "Gemini", "Agent", "OpenAI"].map((w) => `<button class="btn btn-xs" data-lnquick="${w}">${w}</button>`).join("")}
            ${!searchMode ? `
              <div class="tab-group" style="margin-left:auto;">
                ${["全部", "AI 与大模型", "AI 编程", "全网热榜"].map((x) => `<button class="tab-btn ${ind === x ? "active" : ""}" data-lnind="${x}" style="padding:3px 9px;font-size:11.5px;">${x}</button>`).join("")}
              </div>
            ` : (searchMeta ? `<span class="badge-pill badge-blue" style="margin-left:auto;">${esc(searchMeta)}</span>` : "")}
          </div>
        </div>

        <!-- 左右双栏主体：左实时新闻列表 + 右三画框 -->
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:minmax(320px,0.92fr) minmax(440px,1.18fr);gap:12px;">
          <!-- 左栏：实时新闻列表 -->
          <div class="card" style="display:flex;flex-direction:column;min-height:0;padding:0;overflow:hidden;">
            <div class="flex justify-between items-center" style="padding:9px 12px;border-bottom:1px solid rgba(255,255,255,0.06);flex-shrink:0;">
              <span class="fw-700 text-xs">📰 实时更新新闻列表（点击切换右侧画框）</span>
              <span class="badge-pill">共 ${items.length} 条</span>
            </div>
            <div style="flex:1;overflow-y:auto;padding:9px 10px;">
              ${searching ? `<div class="empty-state">正在搜索本地新闻库与全网「${esc(kw)}」最新资讯…</div>` : (
                items.length ? items.map((it, idx) => {
                  const title = (it.title_zh || "").trim() || it.title;
                  const summary = (it.summary_rich || it.summary_zh || it.summary || "").trim();
                  const tags = (Array.isArray(it.tags) ? it.tags : []).slice(0, 5);
                  const isAct = idx === activeNewsIdx;
                  return `
                  <div data-lnselect="${idx}" style="cursor:pointer;padding:12px 14px;border-radius:11px;margin-bottom:10px;border:1px solid ${isAct ? "rgba(223,186,116,0.58)" : "rgba(255,255,255,0.06)"};background:${isAct ? "rgba(223,186,116,0.11)" : "rgba(255,255,255,0.025)"};transition:all .14s;">
                    <div class="fw-600" style="font-size:15px;line-height:1.45;color:${isAct ? "#FFF6E3" : "var(--text)"};">${esc(title)}</div>
                    <div class="text-muted mt-1" style="font-size:13px;line-height:1.58;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(summary)}</div>
                    <div class="flex items-center gap-1 mt-2" style="flex-wrap:wrap;">
                      <span class="badge-pill" style="font-size:11.5px;">${esc(it.source_name || "来源")}</span>
                      ${it.heat_score ? `<span class="badge-pill badge-amber" style="font-size:11.5px;">热度 ${it.heat_score}</span>` : ""}
                      ${tags.map((tg) => `<span class="badge-pill" style="font-size:11.5px;background:rgba(223,186,116,0.1);border-color:rgba(223,186,116,0.28);color:#EBD19A;">${esc(tg)}</span>`).join("")}
                    </div>
                  </div>`;
                }).join("") : `<div class="empty-state">没找到相关新闻，换个关键词或点「↻ 立即刷新」试试。</div>`
              )}
            </div>
          </div>

          <!-- 右栏：「我的正文」默认隐藏 + 新闻原文划词 + 我的收藏 + 页内单句 AI 改写三选一 -->
          <div style="display:flex;flex-direction:column;gap:9px;min-height:0;overflow-y:auto;padding-right:2px;">
            <!-- 默认隐藏态：「我的正文」极简栏（不占高度，可直接导出或展开） -->
            <div id="lnMyBodyCollapsed" class="${myBodyOpen ? "hidden" : ""}" style="padding:8px 11px;border-radius:10px;background:rgba(223,186,116,0.06);border:1px dashed rgba(223,186,116,0.32);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;flex-shrink:0;">
              <div class="flex items-center gap-2" style="flex-wrap:wrap;">
                <span class="fw-700 text-xs" style="color:var(--gold);">📝 我的正文（已隐藏）</span>
                <span class="badge-pill" id="lnCollapsedCharCount">${noteDraft.trim().length} 字</span>
                <button class="btn btn-xs" id="btnLnShowMyBody">展开「我的正文」▾</button>
              </div>
              <div class="flex gap-1 items-center" style="flex-wrap:wrap;">
                <select class="select" id="lnQuickOldTopicSel" style="height:24px;font-size:11.5px;max-width:155px;padding:0 6px;">
                  <option value="">选择旧选题（${allTopics.length} 条）…</option>
                  ${topicOpts}
                </select>
                <button class="btn btn-xs" id="btnLnQuickLinkOld">🔗 导出为旧选题关联</button>
                <button class="btn btn-xs btn-primary" id="btnLnQuickExportNew">📰 存入新闻选题</button>
              </div>
            </div>

            <!-- 展开态：⭐ 我的正文（同一页内展开，绝不跳去别的页面） -->
            <div class="card ${myBodyOpen ? "" : "hidden"}" id="lnMyBodyCard" style="min-height:155px;display:flex;flex-direction:column;padding:10px 12px;border-color:rgba(223,186,116,0.34);background:rgba(223,186,116,0.03);flex-shrink:0;">
              <div class="flex justify-between items-center mb-2" style="flex-wrap:wrap;gap:6px;">
                <span class="fw-700" style="font-size:13.5px;color:var(--gold);">⭐ 我的正文（汇总 + 导出选题）</span>
                <div class="flex gap-1 items-center" style="flex-wrap:wrap;">
                  <select class="select" id="lnOldTopicSel" style="height:26px;font-size:12px;max-width:165px;padding:0 6px;">
                    <option value="">选择旧选题（${allTopics.length} 条）…</option>
                    ${topicOpts}
                  </select>
                  <button class="btn btn-xs" id="btnLnLinkOld">🔗 导出为旧选题关联</button>
                  <button class="btn btn-xs btn-primary" id="btnLnExportNew">📰 存入新闻选题</button>
                  <button class="btn btn-xs" id="btnLnHideMyBody">隐藏 ▴</button>
                </div>
              </div>
              <textarea class="textarea w-full" id="lnNoteEditor" style="min-height:105px;line-height:1.8;font-size:15px;resize:vertical;" placeholder="点下方「以选中的文字写进正文」或「写入正文 ↑」会在同一页写入这里；整理完导出新选题或挂入旧选题「关联素材」…">${esc(noteDraft)}</textarea>
            </div>

            <!-- 实时新闻原文（支持划词：以选中的文字写进正文 / 改写这句 / 收藏选中句子） -->
            <div class="card" style="display:flex;flex-direction:column;padding:12px 14px;flex-shrink:0;">
              <div class="flex justify-between items-center mb-2" style="flex-wrap:wrap;gap:6px;">
                <span class="fw-700" style="font-size:13.5px;" id="lnMidHead">📰 实时新闻原文（${activeSum.length} 字）</span>
                <div class="flex gap-2 items-center">
                  ${active?.url ? `<a class="btn btn-xs" href="${esc(active.url)}" target="_blank" rel="noopener">看原文 ↗</a>` : ""}
                </div>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;margin-bottom:8px;border-radius:8px;background:rgba(223,186,116,0.08);border:1px dashed rgba(223,186,116,0.34);font-size:12.5px;color:#EED59F;flex-wrap:wrap;">
                <span id="lnSelHint">${selectedText ? `已选中 ${selectedText.length} 字：「${esc(selectedText.slice(0, 24))}${selectedText.length > 24 ? "…" : ""}」` : "💡 用鼠标在下方正文中拖选喜欢的文字（如 70~85 字）"}</span>
                <div class="flex gap-1" style="flex-wrap:wrap;">
                  <button class="btn btn-xs" id="btnLnWriteSel" ${selectedText ? "" : "disabled"}>以选中的文字写进正文</button>
                  <button class="btn btn-xs" id="btnLnRewriteSel" ${selectedText ? "" : "disabled"}>✦ 改写这句</button>
                  <button class="btn btn-xs btn-primary" id="btnLnFavSel" ${selectedText ? "" : "disabled"}>⭐ 收藏选中句子</button>
                </div>
              </div>
              ${active ? `
                <div class="flex items-center gap-1 mb-2" style="flex-wrap:wrap;">
                  <span class="badge-pill" style="font-size:11.5px;">${esc(active.source_name || "来源")}</span>
                  <span class="badge-pill" style="font-size:11.5px;">${esc(active.industry || "")}</span>
                  ${active.heat_score ? `<span class="badge-pill badge-amber" style="font-size:11.5px;">热度 ${active.heat_score}</span>` : ""}
                  ${activeTags.map((tg) => `<span class="badge-pill" style="font-size:11.5px;background:rgba(223,186,116,0.1);border-color:rgba(223,186,116,0.28);color:#EBD19A;">${esc(tg)}</span>`).join("")}
                </div>
                <div id="lnMidBody" style="max-height:240px;overflow-y:auto;font-size:15.5px;line-height:1.88;color:#EFE9DD;user-select:text;cursor:text;padding:12px 14px;border-radius:9px;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.06);">
                  <div style="font-size:16.5px;font-weight:700;color:#FFF6E3;margin-bottom:8px;line-height:1.5;">${esc(activeTitle)}</div>
                  <div>${esc(activeSum)}</div>
                </div>
              ` : `<div class="text-sm text-muted">请先在左侧选择一条实时新闻。</div>`}
            </div>

            <!-- ⭐ 我的收藏（已去掉“全部写入正文”按钮） -->
            <div class="card" style="display:flex;flex-direction:column;padding:12px 14px;flex-shrink:0;">
              <div class="flex justify-between items-center mb-2" style="flex-wrap:wrap;gap:6px;">
                <span class="fw-700" style="font-size:13.5px;color:var(--gold);">⭐ 我的收藏（${favs.length} 条）</span>
              </div>
              <div style="max-height:190px;overflow-y:auto;padding-right:4px;" id="lnFavList">
                ${favs.length ? favs.map((f, fi) => `
                  <div style="padding:9px 11px;border-radius:8px;background:rgba(255,255,255,0.035);border:1px solid rgba(255,255,255,0.07);border-left:2.5px solid var(--gold);margin-bottom:7px;">
                    <div style="font-size:14.5px;line-height:1.72;color:#F2ECE0;">${esc(f.text)}</div>
                    <div class="flex items-center gap-2 mt-1" style="flex-wrap:wrap;">
                      <span class="badge-pill" style="color:var(--gold);">${f.text.length} 字</span>
                      ${f.tag ? `<span class="badge-pill badge-green">${esc(f.tag)}</span>` : ""}
                      <span class="text-xs text-muted">${esc((f.sourceTitle || "").slice(0, 14))}</span>
                      <button class="btn btn-xs" data-lnfpush="${fi}" style="margin-left:auto;">写入正文 ↑</button>
                      <button class="btn btn-xs btn-primary" data-lnfai="${fi}">✦ AI 改写这句</button>
                      <button class="btn btn-xs btn-danger" data-lnfdel="${fi}">删</button>
                    </div>
                  </div>
                `).join("") : `<div class="text-xs text-muted">在上方划选喜欢的句子点「⭐ 收藏选中句子」，或在下方把 AI 改写好的句子点「⭐ 加入我的收藏」。</div>`}
              </div>
            </div>

            <!-- ✦ 单句 AI 改写（三选一，页内画框） -->
            <div class="card" id="lnRewriteFrame" style="display:flex;flex-direction:column;padding:10px 12px;border-color:rgba(92,196,160,0.34);background:rgba(92,196,160,0.03);flex-shrink:0;">
              <div class="flex justify-between items-center mb-2" style="flex-wrap:wrap;gap:6px;">
                <span class="fw-700 text-xs" style="color:#8AE0C2;">✦ 单句 AI 改写（三选一 · 只改写选中的这 1 句话）</span>
                <div class="flex gap-1">
                  ${rwTargetSentence && !rwLoading ? `<button class="btn btn-xs" id="btnLnRetryRw">↻ 再换 3 句</button>` : ""}
                  ${(rwTargetSentence || rwVersions.length) && !rwLoading ? `<button class="btn btn-xs" id="btnLnClearRw">清空</button>` : ""}
                </div>
              </div>
              ${rwLoading ? `
                <div style="padding:14px 8px;text-align:center;font-size:12.5px;color:var(--gold);">
                  ✦ 正在针对你选中的这句话（${rwTargetSentence.length} 字）生成 3 种口语改写，绝不扩写成整篇文章…
                </div>
              ` : (rwVersions.length ? `
                <div class="text-xs text-muted mb-2" style="padding:5px 8px;border-radius:6px;background:rgba(255,255,255,0.03);">
                  <b>原句（${rwTargetSentence.length} 字）：</b>${esc(rwTargetSentence)}
                </div>
                <div style="display:flex;flex-direction:column;gap:7px;">
                  ${rwVersions.map((v, vi) => `
                    <div style="padding:8px 10px;border-radius:9px;background:rgba(12,16,24,0.75);border:1px solid rgba(223,186,116,0.24);">
                      <div class="flex justify-between items-center mb-1" style="gap:6px;flex-wrap:wrap;">
                        <div class="flex items-center gap-2">
                          <span class="badge-pill" style="background:rgba(223,186,116,0.18);color:var(--gold);font-weight:700;">方案 ${vi + 1} · ${esc(v.style)}</span>
                          <span class="text-xs text-muted">${(v.text || "").length} 字</span>
                        </div>
                        <div class="flex gap-1">
                          <button class="btn btn-xs btn-primary" data-lnrwfav="${vi}">⭐ 加入我的收藏</button>
                          <button class="btn btn-xs" data-lnrwnote="${vi}">写入正文 ↑</button>
                        </div>
                      </div>
                      <div style="font-size:12.5px;line-height:1.68;color:#F3EDE2;">${esc(v.text)}</div>
                    </div>
                  `).join("")}
                </div>
              ` : `
                <div class="text-xs text-muted">点上方划选后的 <b>✦ 改写这句</b>，或点「我的收藏」任意句子的 <b>✦ AI 改写这句</b>，这里会原地给出 3 个单句改写版本供你挑中收藏或写入同一页的「我的正文」。</div>
              `)}
            </div>
          </div>
        </div>
      </div>
    `;

    // 顶部与搜索绑定
    document.getElementById("btnLiveNewsRefresh")?.addEventListener("click", doRefresh);
    document.getElementById("btnLiveNewsTranslate")?.addEventListener("click", () => doTranslate(false));
    document.getElementById("btnLnSearch")?.addEventListener("click", () => doTopicSearch());
    document.getElementById("btnLnClear")?.addEventListener("click", () => doTopicSearch(""));
    document.getElementById("lnSearch")?.addEventListener("keydown", (e) => { if (e.key === "Enter") doTopicSearch(); });
    document.getElementById("lnSearch")?.addEventListener("input", (e) => { kw = e.target.value; });
    container.querySelectorAll("[data-lnquick]").forEach((b) => b.addEventListener("click", () => doTopicSearch(b.dataset.lnquick)));
    container.querySelectorAll("[data-lnind]").forEach((b) => b.addEventListener("click", () => { ind = b.dataset.lnind; activeNewsIdx = 0; draw(); }));

    // 左侧点击切换当前新闻
    container.querySelectorAll("[data-lnselect]").forEach((el) =>
      el.addEventListener("click", () => {
        activeNewsIdx = Number(el.dataset.lnselect);
        selectedText = "";
        draw();
      })
    );

    // 「我的正文」展开/隐藏切换 + 实时字数
    document.getElementById("btnLnShowMyBody")?.addEventListener("click", () => {
      myBodyOpen = true;
      document.getElementById("lnMyBodyCard")?.classList.remove("hidden");
      document.getElementById("lnMyBodyCollapsed")?.classList.add("hidden");
    });
    document.getElementById("btnLnHideMyBody")?.addEventListener("click", () => {
      myBodyOpen = false;
      document.getElementById("lnMyBodyCard")?.classList.add("hidden");
      document.getElementById("lnMyBodyCollapsed")?.classList.remove("hidden");
    });
    document.getElementById("lnNoteEditor")?.addEventListener("input", (e) => {
      noteDraft = e.target.value;
      const cnt = document.getElementById("lnCollapsedCharCount");
      if (cnt) cnt.textContent = `${noteDraft.trim().length} 字`;
    });

    // 原文划词监听
    document.getElementById("lnMidBody")?.addEventListener("mouseup", () => {
      const sel = (window.getSelection()?.toString() || "").trim();
      if (sel.length >= 4) {
        selectedText = sel;
        const hint = document.getElementById("lnSelHint");
        const btnFav = document.getElementById("btnLnFavSel");
        const btnRw = document.getElementById("btnLnRewriteSel");
        const btnWr = document.getElementById("btnLnWriteSel");
        if (hint) hint.textContent = `已选中 ${sel.length} 字：「${sel.slice(0, 24)}${sel.length > 24 ? "…" : ""}」`;
        if (btnFav) btnFav.disabled = false;
        if (btnRw) btnRw.disabled = false;
        if (btnWr) btnWr.disabled = false;
      }
    });

    // 以选中的文字写进正文（同一页内展开并写入）
    document.getElementById("btnLnWriteSel")?.addEventListener("click", () => {
      if (!selectedText) return;
      const s = selectedText;
      selectedText = "";
      window.getSelection()?.removeAllRanges();
      appendToNote(s);
      toast("✓ 已将选中文字写进本页「我的正文」", "ok");
      const hint = document.getElementById("lnSelHint");
      if (hint) hint.textContent = "💡 用鼠标在下方正文中拖选喜欢的文字（如 70~85 字）";
      ["btnLnWriteSel", "btnLnRewriteSel", "btnLnFavSel"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.disabled = true;
      });
    });

    // 直接单句改写
    document.getElementById("btnLnRewriteSel")?.addEventListener("click", () => {
      if (!selectedText) return;
      const s = selectedText;
      selectedText = "";
      window.getSelection()?.removeAllRanges();
      runSentenceRewrite(s, active);
    });

    // 收藏选中句子
    document.getElementById("btnLnFavSel")?.addEventListener("click", () => {
      if (!selectedText) return;
      const it = curItem();
      favs.unshift({
        id: Date.now(),
        text: selectedText,
        sourceTitle: (it?.title_zh || "").trim() || it?.title || "实时新闻",
        sourceItem: it,
        tag: "",
      });
      selectedText = "";
      window.getSelection()?.removeAllRanges();
      toast("✓ 已收藏到「我的收藏」", "ok");
      draw();
    });

    // 收藏区操作（已移除“全部写入正文”）
    container.querySelectorAll("[data-lnfpush]").forEach((b) =>
      b.addEventListener("click", () => {
        const f = favs[Number(b.dataset.lnfpush)];
        if (f) { appendToNote(f.text); toast("✓ 已写入本页「我的正文」", "ok"); }
      })
    );
    container.querySelectorAll("[data-lnfdel]").forEach((b) =>
      b.addEventListener("click", () => { favs.splice(Number(b.dataset.lnfdel), 1); draw(); })
    );
    container.querySelectorAll("[data-lnfai]").forEach((b) =>
      b.addEventListener("click", () => {
        const f = favs[Number(b.dataset.lnfai)];
        if (f) runSentenceRewrite(f.text, f.sourceItem || active);
      })
    );

    // 页内单句三选一：加入我的收藏 / 写入同一页「我的正文」 / 重试 / 清空
    document.getElementById("btnLnRetryRw")?.addEventListener("click", () => {
      if (rwTargetSentence) runSentenceRewrite(rwTargetSentence, rwSourceItem || active);
    });
    document.getElementById("btnLnClearRw")?.addEventListener("click", () => {
      rwTargetSentence = "";
      rwVersions = [];
      rwMode = "";
      draw();
    });
    container.querySelectorAll("[data-lnrwfav]").forEach((b) =>
      b.addEventListener("click", () => {
        const v = rwVersions[Number(b.dataset.lnrwfav)];
        if (!v) return;
        const src = rwSourceItem || active;
        favs.unshift({
          id: Date.now(),
          text: v.text,
          sourceTitle: (src?.title_zh || "").trim() || src?.title || "AI 改写句",
          sourceItem: src,
          tag: `AI·${v.style}`,
        });
        toast(`✓ 已把「${v.style}」加入「我的收藏」`, "ok");
        draw();
      })
    );
    container.querySelectorAll("[data-lnrwnote]").forEach((b) =>
      b.addEventListener("click", () => {
        const v = rwVersions[Number(b.dataset.lnrwnote)];
        if (!v) return;
        appendToNote(v.text);
        toast(`✓ 已把「${v.style}」写进本页「我的正文」`, "ok");
      })
    );

    const doLinkOldFrom = async (selId, btn) => {
      const tid = Number(document.getElementById(selId)?.value || 0);
      if (!tid) return toast("先在左侧下拉框挑一个旧选题", "err");
      const it = curItem();
      const draft = (document.getElementById("lnNoteEditor")?.value || noteDraft || "").trim();
      if (!it && !draft) return toast("没有可关联的新闻或正文内容", "err");
      btn.disabled = true;
      btn.textContent = "关联中…";
      try {
        const txt = buildNewsText(it, draft);
        await api(`/api/topics/${tid}/apply-ai`, {
          method: "POST",
          body: JSON.stringify({ text: txt, mode: "append" }),
        });
        const tp = allTopics.find((x) => x.id === tid);
        toast(`✓ 已直接存入旧选题「${prettyTitle(tp?.title || "").slice(0, 18)}」（未写入本地视频素材大全或对标账号）`, "ok");
        if (typeof refreshSummary === "function") await refreshSummary();
      } catch (e) {
        toast(e.message || "关联失败", "err");
      }
      btn.disabled = false;
      btn.textContent = "🔗 导出为旧选题关联";
    };

    const doExportNewFrom = async (btn) => {
      const it = curItem();
      const draft = (document.getElementById("lnNoteEditor")?.value || noteDraft || "").trim();
      if (!it && !draft) return toast("没有可保存的新闻或正文内容", "err");
      btn.disabled = true;
      btn.textContent = "保存中…";
      try {
        const title = ((it?.title_zh || "").trim() || it?.title || draft.split("\n")[0] || "实时新闻选题").slice(0, 42);
        const contentText = draft || buildNewsText(it, "");
        const r = await api("/api/topics", {
          method: "POST",
          body: JSON.stringify({
            title,
            status: "to_shoot",
            topic_type: "news",
            content_text: contentText,
            material_ids: [],
          }),
        });
        if (r.ok) {
          toast("✓ 已存入「选题 → 新闻选题」（未混入本地视频素材大全）", "ok");
          if (typeof refreshSummary === "function") await refreshSummary();
          draw();
          return;
        }
        toast(r.error || "保存失败", "err");
      } catch (e) {
        toast(e.message || "保存失败", "err");
      }
      btn.disabled = false;
      btn.textContent = "📰 存入新闻选题";
    };

    document.getElementById("btnLnLinkOld")?.addEventListener("click", (e) => doLinkOldFrom("lnOldTopicSel", e.currentTarget));
    document.getElementById("btnLnQuickLinkOld")?.addEventListener("click", (e) => doLinkOldFrom("lnQuickOldTopicSel", e.currentTarget));
    document.getElementById("btnLnExportNew")?.addEventListener("click", (e) => doExportNewFrom(e.currentTarget));
    document.getElementById("btnLnQuickExportNew")?.addEventListener("click", (e) => doExportNewFrom(e.currentTarget));
  }

  await draw();
  // 默认每 1 小时自动刷新一次
  _liveNewsTimer = setInterval(() => {
    if (WB.page === "live-news" && !searchMode) doRefresh();
    else if (WB.page !== "live-news") { clearInterval(_liveNewsTimer); _liveNewsTimer = null; }
  }, 3600 * 1000);
}

/* ==================== 新闻定稿（待二次创作） ==================== */
async function renderNewsDrafts(container) {
  let kw = "";
  async function draw() {
    const q = new URLSearchParams({ platform: "实时新闻", q: kw, page_size: "60" });
    const data = await api(`/api/materials?${q.toString()}`);
    const items = data.items || [];
    container.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <div class="page-title">新闻定稿（待二次创作）</div>
            <div class="page-sub">独立存放从「实时更新新闻」保存的新闻定稿，不混入「本地视频素材大全」、也不会自动塞进「选题」。</div>
          </div>
          <div class="flex gap-2">
            <input class="input" id="ndSearch" value="${esc(kw)}" placeholder="搜索新闻标题或来源…" style="width:220px;" />
            <button class="btn btn-sm" onclick="navigate('live-news')">去实时更新新闻 →</button>
          </div>
        </div>
        ${items.length ? items.map((m) => `
          <div class="card mb-2" style="padding:12px 14px;">
            <div class="flex justify-between items-start gap-3">
              <div style="min-width:0;flex:1;">
                <div class="fw-600" style="font-size:14px;">${esc(prettyTitle(m.title))}</div>
                <div class="text-xs text-muted mt-1">${esc(m.creator_name || "实时新闻")} · ${esc((m.created_at || "").slice(0, 16))}</div>
                ${m.snippet ? `<div class="text-xs text-sub mt-2" style="white-space:pre-line;">${esc(m.snippet)}</div>` : ""}
              </div>
              <div class="flex gap-2" style="flex-shrink:0;flex-wrap:wrap;">
                ${m.source_url ? `<a class="btn btn-xs" href="${esc(m.source_url)}" target="_blank" rel="noopener">原文 ↗</a>` : ""}
                <button class="btn btn-xs btn-primary" onclick="navigate('editor',{materialId:${m.id},topicId:null,editorMode:'transcript'})">去二次创作</button>
                <button class="btn btn-xs btn-danger" data-nddel="${m.id}">删除</button>
              </div>
            </div>
          </div>
        `).join("") : `<div class="empty-state card">还没有保存任何新闻定稿。去左侧「实时更新新闻」点保存，就会出现在这里。</div>`}
      </div>
    `;
    document.getElementById("ndSearch")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { kw = e.target.value.trim(); draw(); }
    });
    container.querySelectorAll("[data-nddel]").forEach((b) =>
      b.addEventListener("click", async () => {
        await api(`/api/materials/${b.dataset.nddel}/delete`, { method: "POST", body: "{}" });
        toast("已移出新闻定稿", "ok");
        await refreshSummary();
        draw();
      })
    );
  }
  await draw();
}

/* ==================== 同步视频收藏（联动本地视频素材大全） ==================== */
const _dyFavBg = {
  syncing: false,
  onDone: null,
  cmtCache: new Map(),
  cmtInflight: new Set(),
  hoverUrl: "",
  typeFilter: "all",
  allowPrefetchOnce: false,
};
function _saveFavCmtCache() {
  try {
    const out = {};
    const now = Date.now();
    let cnt = 0;
    for (const [k, v] of _dyFavBg.cmtCache.entries()) {
      if (!v || v.loading || v.error) continue;
      if ((v.items || []).length === 0 && !v.skipped) continue;
      if (v.ts && now - v.ts > 24 * 3600 * 1000) continue;
      out[k] = { items: v.items || [], cached: true, skipped: !!v.skipped, note: v.note || "", ts: v.ts || now };
      if (++cnt >= 120) break;
    }
    localStorage.setItem("moushi_fav_cmt_cache_v1", JSON.stringify(out));
  } catch (_) {}
}
(function _restoreFavCmtCache() {
  try {
    const raw = localStorage.getItem("moushi_fav_cmt_cache_v1");
    if (!raw) return;
    const obj = JSON.parse(raw);
    const now = Date.now();
    if (obj && typeof obj === "object") {
      for (const [k, v] of Object.entries(obj)) {
        if (!v || typeof v !== "object") continue;
        if (v.ts && now - v.ts > 24 * 3600 * 1000) continue;
        _dyFavBg.cmtCache.set(k, { items: Array.isArray(v.items) ? v.items : [], cached: true, skipped: !!v.skipped, note: v.note || "", ts: v.ts || now });
      }
    }
  } catch (_) {}
})();
async function renderDyFavorites(container) {
  let syncing = _dyFavBg.syncing;
  let lastErr = "";
  let activeTag = "";
  let curItems = [];
  const { cmtCache, cmtInflight } = _dyFavBg;
  _dyFavBg.onDone = () => {
    syncing = _dyFavBg.syncing;
    if (WB.page === "dy-favorites") draw();
  };

  function _favKind(it) {
    if (it?.content_type === "图文" || it?.content_type === "视频") return it.content_type;
    const u = String(it?.url || "").toLowerCase();
    return (u.includes("/note/") || !String(it?.duration || "").trim()) ? "图文" : "视频";
  }
  function _favEmbedUrl(raw) {
    const m = String(raw || "").match(/douyin\.com\/video\/(\d+)/i);
    return m ? `https://open.douyin.com/player/video?vid=${m[1]}&autoplay=1` : "";
  }
  function _favCardBadgeInfo(url) {
    const st = url ? cmtCache.get(url) : null;
    if (st && st.loading) return { cls: "vs-is-loading", txt: "⏳ 加载中" };
    if (st && (st.items || []).length > 0) return { cls: "vs-is-ready", txt: "✓ 已就绪 · 点开看" };
    if (st) return { cls: "vs-cmt-warn", txt: "暂无热评 · 点开看" };
    return { cls: "", txt: "点开看 · 读热评" };
  }
  function _favCmtPopHtml(url) {
    if (!url) return `<div class="vs-cmt-hint">缺少链接，无法预览热评</div>`;
    const st = cmtCache.get(url);
    if (!st) return `<div class="vs-cmt-hint">点开卡片，在右侧看原片/图文与最多点赞评论</div>`;
    if (st.loading) return `<div class="vs-cmt-hint">正在读取最多点赞评论…</div>`;
    if (st.error) return `<div class="vs-cmt-hint" style="color:#FCA5A5;">${esc(_friendlyCmtErr(st.error))}</div>`;
    const rows = st.items || [];
    if (!rows.length) return `<div class="vs-cmt-hint">暂未读到可见评论</div>`;
    return `<div class="vs-cmt-head"><span>🔥 最火评论 TOP ${rows.length}</span><span>${st.cached ? "已缓存" : "实时"}</span></div>` +
      rows.map((c) => `<div class="vs-cmt-item"><div class="vs-cmt-meta"><span>${esc(c.author || "网友")}</span><span class="vs-cmt-likes">👍 ${esc(c.likes_text || c.likes || 0)}</span></div><div>${esc(c.content)}</div></div>`).join("");
  }
  function _renderFavStage(it, opts = {}) {
    const stage = document.getElementById("favHoverStage");
    if (!stage || !it) return;
    _dyFavBg.hoverUrl = it.url || "";
    container.querySelectorAll("[data-favcard]").forEach((c) => c.classList.toggle("vs-is-hovered", !!_dyFavBg.hoverUrl && c.dataset.favurl === _dyFavBg.hoverUrl));
    const kind = _favKind(it);
    const st = it.url ? cmtCache.get(it.url) : null;
    const loading = Boolean(st && st.loading);
    const hasCmt = Boolean(!loading && st && (st.items || []).length > 0);
    const titleEl = document.getElementById("favHsTitle");
    const metaEl = document.getElementById("favHsMeta");
    const badgeEl = document.getElementById("favHsBadge");
    const cmtEl = document.getElementById("favHsCmts");
    const vidEl = document.getElementById("favHsVid");
    if (titleEl) titleEl.textContent = it.title || (kind === "图文" ? "收藏图文" : "收藏视频");
    if (metaEl) metaEl.textContent = `抖音 · ${kind} · @${it.author || "博主"} · 👍 ${it.likes_text || 0}（0 下载 · 免额度）`;
    if (badgeEl) badgeEl.textContent = loading ? "读热评中…" : (hasCmt ? "已就绪" : (st ? "暂无热评" : "待读取"));
    if (cmtEl) {
      if (loading) {
        cmtEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:8px;padding:24px 8px;color:var(--muted);font-size:12px;text-align:center;"><div class="vs-spin"></div><span>正在读取最多点赞评论…</span></div>`;
      } else if (st?.error) {
        cmtEl.innerHTML = `<div class="text-xs" style="color:#FCA5A5;">${esc(_friendlyCmtErr(st.error))}</div>`;
      } else if (!st) {
        cmtEl.innerHTML = `<div class="text-xs text-muted">点左侧卡片即可读取最多点赞评论。</div>`;
      } else if (!(st?.items || []).length) {
        cmtEl.innerHTML = `<div class="text-xs text-muted">暂未读到可见热评</div>`;
      } else {
        cmtEl.innerHTML = `<div class="vs-cmt-head"><span>🔥 最火评论 TOP ${st.items.length}</span><span>${st.cached ? "已缓存" : "实时"}</span></div>` +
          st.items.map((c) => `<div class="vs-cmt-item"><div class="vs-cmt-meta"><span>${esc(c.author || "网友")}</span><span class="vs-cmt-likes">👍 ${esc(c.likes_text || c.likes || 0)}</span></div><div>${esc(c.content)}</div></div>`).join("");
      }
    }
    if (vidEl && !opts.stageCmtOnly) {
      if (kind === "图文") {
        vidEl.dataset.curSrc = "";
        vidEl.innerHTML = it.cover
          ? `<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:10px;background:#0b0d12;"><img src="${esc(it.cover)}" referrerpolicy="no-referrer" style="max-width:100%;max-height:82%;object-fit:contain;border-radius:8px;" /><a class="btn btn-xs btn-primary" href="${esc(it.url || "#")}" target="_blank" rel="noopener">打开原图文翻看多图 ↗</a></div>`
          : `<div class="vs-hs-grey">图文作品（无视频流）<br/><a class="btn btn-xs btn-primary" href="${esc(it.url || "#")}" target="_blank" rel="noopener">打开原图文 ↗</a></div>`;
      } else {
        const em = _favEmbedUrl(it.url);
        if (em) {
          if (vidEl.dataset.curSrc !== em) {
            vidEl.dataset.curSrc = em;
            vidEl.innerHTML = `<iframe src="${esc(em)}" referrerpolicy="no-referrer" allowfullscreen allow="autoplay; fullscreen; encrypted-media"></iframe>`;
          }
        } else {
          vidEl.dataset.curSrc = "";
          vidEl.innerHTML = `<div class="vs-hs-grey">暂不支持内嵌播放器<br/><a class="btn btn-xs btn-primary" href="${esc(it.url || "#")}" target="_blank" rel="noopener">新窗口观看 ↗</a></div>`;
        }
      }
    }
  }
  function _applyFavCardReady(url) {
    if (WB.page !== "dy-favorites" || !url) return;
    const bi = _favCardBadgeInfo(url);
    container.querySelectorAll("[data-favcard]").forEach((card) => {
      if (card.dataset.favurl !== url) return;
      card.classList.toggle("vs-is-ready", bi.cls === "vs-is-ready");
      card.classList.toggle("vs-cmt-warn", bi.cls === "vs-cmt-warn");
      card.classList.toggle("vs-is-loading", bi.cls === "vs-is-loading");
      const bd = card.querySelector(".vs-ready-badge");
      if (bd) bd.textContent = bi.txt;
      const pop = card.querySelector(".vs-cmt-pop");
      if (pop) {
        const stNow = cmtCache.get(url);
        const hasPop = Boolean(stNow && (stNow.loading || (stNow.items || []).length > 0));
        pop.classList.toggle("is-empty-pop", !hasPop);
        pop.innerHTML = _favCmtPopHtml(url);
      }
    });
    if (_dyFavBg.hoverUrl === url) {
      const hit = curItems.find((x) => x.url === url);
      if (hit) _renderFavStage(hit, { stageCmtOnly: true });
    }
  }
  async function prefetchFavComments(list, opts = {}) {
    const force = Boolean(opts.force);
    const dyQueue = [];
    for (const x of (list || [])) {
      const u = String(x?.url || "").trim();
      if (!u || cmtInflight.has(u) || (!force && cmtCache.has(u))) continue;
      if (/douyin\.com\/(?:video|note)\/\d+/i.test(u) && dyQueue.length < 12) dyQueue.push(u);
    }
    if (!dyQueue.length) return;
    dyQueue.forEach((u) => {
      cmtInflight.add(u);
      cmtCache.set(u, { loading: true });
      _applyFavCardReady(u);
    });
    try {
      const r = await api("/api/viral-comments-batch", {
        method: "POST",
        body: JSON.stringify({ urls: dyQueue, limit: 5 }),
      });
      const map = (r && r.results) || {};
      dyQueue.forEach((u) => {
        const info = map[u];
        if (info && info.ok) cmtCache.set(u, { items: info.items || [], cached: !!info.cached, ts: Date.now() });
        else cmtCache.set(u, { items: [], error: _friendlyCmtErr((info && info.error) || "暂未读到热评") });
        cmtInflight.delete(u);
        _applyFavCardReady(u);
      });
      _saveFavCmtCache();
    } catch (e) {
      dyQueue.forEach((u) => {
        cmtCache.set(u, { items: [], error: _friendlyCmtErr(e.message || "预读失败") });
        cmtInflight.delete(u);
        _applyFavCardReady(u);
      });
    }
  }
  async function ensureFavHoverCmt(url) {
    const prev = url ? cmtCache.get(url) : null;
    if (!url || cmtInflight.has(url) || (prev && !prev.loading && (prev.items || []).length > 0)) return;
    cmtInflight.add(url);
    cmtCache.set(url, { loading: true });
    _applyFavCardReady(url);
    try {
      const r = await api("/api/viral-comments", { method: "POST", body: JSON.stringify({ url, limit: 5 }) });
      if (r && r.ok) {
        cmtCache.set(url, { items: r.items || [], cached: !!r.cached, ts: Date.now() });
        _saveFavCmtCache();
      } else {
        cmtCache.set(url, { items: [], error: _friendlyCmtErr((r && r.error) || "暂未读到热评") });
      }
    } catch (e) {
      cmtCache.set(url, { items: [], error: _friendlyCmtErr(e.message || "读取失败") });
    } finally {
      cmtInflight.delete(url);
      _applyFavCardReady(url);
    }
  }

  function favTags(it) {
    const out = [];
    const seen = new Set();
    const pushOne = (raw) => {
      const t = String(raw || "").replace(/^#+/, "").trim();
      if (t && !seen.has(t)) {
        seen.add(t);
        out.push(t);
      }
    };
    if (Array.isArray(it?.tags)) {
      for (const x of it.tags) pushOne(x);
    } else if (typeof it?.tags === "string" && it.tags.trim()) {
      for (const x of it.tags.split(/[\s,，]+/)) pushOne(x);
    }
    for (const m of String(it?.title || "").matchAll(/#([^\s#@]+)/g)) {
      pushOne(m[1]);
    }
    return out;
  }

  async function doSync() {
    if (_dyFavBg.syncing) return;
    _dyFavBg.syncing = true;
    syncing = true;
    lastErr = "";
    const btn = document.getElementById("btnSyncDyFav");
    if (btn) { btn.disabled = true; btn.textContent = "↻ 正在后台同步收藏…"; }
    toast("已在后台开始同步视频收藏，切换页面也会继续运行", "ok");
    try {
      const r = await api("/api/douyin/favorites/sync", {
        method: "POST",
        body: JSON.stringify({ limit: 30 }),
      });
      if (!r.ok) {
        lastErr = r.error || "同步失败";
        toast(lastErr, "err");
      } else {
        _dyFavBg.allowPrefetchOnce = true;
        toast(`后台同步成功：拉回最新 ${(r.items || []).length} 条收藏`, "ok");
      }
    } catch (e) {
      lastErr = e.message || "同步出错";
      toast(lastErr, "err");
    } finally {
      _dyFavBg.syncing = false;
      if (typeof _dyFavBg.onDone === "function") _dyFavBg.onDone();
    }
  }

  async function draw() {
    const res = await api("/api/douyin/favorites");
    const rawItems = res.items || [];
    const items = rawItems.filter((x) => _favKind(x) === "视频");
    curItems = items;
    const lockedImageCnt = Number(res.locked_image_count || 0) + (rawItems.length - items.length);
    const syncedAt = res.synced_at ? res.synced_at.slice(5, 16) : "尚未同步";
    const freq = new Map();
    for (const it of items) {
      for (const t of favTags(it)) freq.set(t, (freq.get(t) || 0) + 1);
    }
    const hotTags = [...freq.entries()].sort((a, b) => b[1] - a[1]);
    if (activeTag && !freq.has(activeTag)) activeTag = "";
    const videoCnt = items.length;
    const tf = (_dyFavBg.typeFilter === "image") ? "all" : (_dyFavBg.typeFilter || "all");
    const shownPairs = items
      .map((it, idx) => ({ it, idx }))
      .filter(({ it }) => {
        if (tf === "video" && _favKind(it) !== "视频") return false;
        if (activeTag && !favTags(it).includes(activeTag)) return false;
        return true;
      });

    container.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <div class="flex items-center gap-2" style="flex-wrap:wrap;">
              <span class="page-title">同步视频收藏</span>
              <span class="badge-pill">${items.length} 条收藏 · 上次同步 ${esc(syncedAt)}</span>
            </div>
            <div class="page-sub">直连你本机已登录的 ego lite 抖音账号，看到你最新收藏的视频与爆款标签，一键下载无水印原片并转逐字稿进「本地全部视频」。</div>
          </div>
          <div class="flex gap-2" style="flex-wrap:wrap;">
            <button class="btn btn-sm" onclick="navigate('archive')">去本地全部视频 →</button>
            <button class="btn btn-primary btn-sm" id="btnSyncDyFav" ${syncing ? "disabled" : ""}>${syncing ? "↻ 正在同步收藏…" : "↻ 同步最新收藏"}</button>
          </div>
        </div>

        ${(items.length || lockedImageCnt) ? `
          <div class="flex gap-2 mb-3" style="flex-wrap:wrap;align-items:center;">
            <button class="btn btn-sm ${tf === "all" ? "btn-primary" : ""}" data-favtype="all">全部（视频） <span class="badge-pill" style="margin-left:4px;${tf === "all" ? "background:rgba(20,17,11,0.18);color:#14110B;border-color:rgba(20,17,11,0.28);" : ""}">${videoCnt}</span></button>
            <button class="btn btn-sm ${tf === "video" ? "btn-primary" : ""}" data-favtype="video">🎬 视频 <span class="badge-pill" style="margin-left:4px;${tf === "video" ? "background:rgba(20,17,11,0.18);color:#14110B;border-color:rgba(20,17,11,0.28);" : ""}">${videoCnt}</span></button>
            <button class="btn btn-sm" id="btnFavLockImage" type="button" style="opacity:0.62;border-style:dashed;color:#B7BDC6;" title="抖音 / 小红书图文属于完整版功能">🔒 图文（完整版）${lockedImageCnt ? ` <span class="badge-pill" style="margin-left:4px;">${lockedImageCnt}</span>` : ""}</button>
          </div>
        ` : ""}

        ${lastErr ? `<div class="card mb-3" style="padding:12px 14px;border-color:rgba(239,68,68,0.5);color:#FCA5A5;font-size:13px;">${esc(lastErr)}</div>` : ""}

        ${items.length ? `
          ${hotTags.length ? `
            <div class="card mb-3" style="padding:10px 12px;background:rgba(223,186,116,0.06);border:1px solid rgba(223,186,116,0.24);">
              <div class="flex justify-between items-center mb-2" style="flex-wrap:wrap;gap:6px;">
                <span class="fw-700 text-xs" style="color:#F5E6C8;">🔥 收藏里的高频爆款标签（点标签筛选对应视频）</span>
                <div class="flex gap-2">
                  ${activeTag ? `<button class="btn btn-xs" id="btnFavClearTag">显示全部</button>` : ""}
                  <button class="btn btn-xs btn-primary" id="btnFavCopyTop5">复制 Top 5 标签</button>
                </div>
              </div>
              <div class="flex gap-1" style="flex-wrap:wrap;">
                ${hotTags.slice(0, 16).map(([t, c]) => `
                  <button class="btn btn-xs" data-favfiltertag="${esc(t)}" style="border-radius:999px;${activeTag === t ? "background:rgba(223,186,116,0.26);border-color:rgba(223,186,116,0.75);color:#FFF5DE;" : ""}">
                    #${esc(t)} <span style="color:var(--gold);font-size:10px;">×${c}</span>
                  </button>
                `).join("")}
              </div>
            </div>
          ` : ""}
          <div class="vs-split-layout">
            <div class="vs-cards-col">
              <div class="vs-cards-grid">
                ${shownPairs.length ? shownPairs.map(({ it, idx }) => {
                  const tList = favTags(it);
                  const kind = _favKind(it);
                  const bi = _favCardBadgeInfo(it.url);
                  const stateCls = bi.cls;
                  const badgeTxt = bi.txt;
                  return `
                  <div class="card vs-card ${stateCls} ${_dyFavBg.hoverUrl && it.url === _dyFavBg.hoverUrl ? "vs-is-hovered" : ""}" data-favcard="${idx}" data-favurl="${esc(it.url || "")}" style="padding:12px;display:flex;flex-direction:column;gap:8px;cursor:pointer;">
                    <div class="vs-media" style="position:relative;cursor:pointer;" title="点击在右侧查看${kind === "图文" ? "图文" : "原片"} + 最多点赞评论">
                      <span style="position:absolute;top:6px;left:6px;z-index:4;display:inline-flex;gap:4px;align-items:center;">
                        <span style="padding:2px 7px;border-radius:6px;font-size:10.5px;font-weight:700;background:rgba(8,10,15,0.82);color:#DFBA74;border:1px solid rgba(223,186,116,0.4);">#${idx + 1}</span>
                        <span style="padding:2px 6px;border-radius:6px;font-size:10px;font-weight:700;background:${kind === "图文" ? "rgba(109,40,217,0.86)" : "rgba(3,105,161,0.86)"};color:#fff;">${kind === "图文" ? "🖼 图文" : "🎬 视频"}</span>
                      </span>
                      <span class="vs-ready-badge">${badgeTxt}</span>
                      ${it.cover ? `<img src="${esc(it.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" />` : `<div class="vs-media-fallback">${kind === "图文" ? "点击查看图文" : "点击预览原片"}</div>`}
                      <div class="vs-load-mask"><div class="vs-spin"></div><span>预读原片与热评中…</span></div>
                      <div class="vs-cmt-pop ${(() => { const s0 = it.url ? cmtCache.get(it.url) : null; return (s0 && (s0.loading || (s0.items || []).length > 0)) ? "" : "is-empty-pop"; })()}">${_favCmtPopHtml(it.url || "")}</div>
                    </div>
                    <div class="fw-600 text-sm vs-title-txt" style="line-height:1.45;min-height:42px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;" title="${esc(it.title)}">${esc(it.title)}</div>
                    <div class="flex justify-between items-center text-xs text-muted" style="gap:6px;">
                      <a href="${esc(it.author_url || `https://www.douyin.com/search/${encodeURIComponent(it.author || "")}?type=user`)}" target="_blank" rel="noopener" style="color:var(--gold);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="打开该博主主页">@${esc(it.author || "抖音博主")} ↗</a>
                      ${it.duration ? `<span class="badge-pill">${esc(it.duration)}</span>` : `<span class="badge-pill" style="color:#DDD6FE;border-color:rgba(167,139,250,0.45);">图文</span>`}
                    </div>
                    <div class="flex gap-2" style="flex-wrap:wrap;font-size:11.5px;">
                      <span class="badge-pill badge-amber">👍 ${esc(it.likes_text || "0")}</span>
                      <span class="badge-pill">⭐ ${esc(it.collects_text || "0")}</span>
                      <span class="badge-pill">💬 ${esc(it.comments_text || "0")}</span>
                      <span class="badge-pill">↗ ${esc(it.shares_text || "0")}</span>
                    </div>
                    ${tList.length ? `
                      <div style="padding:7px 8px;border-radius:8px;background:rgba(223,186,116,0.05);border:1px solid rgba(223,186,116,0.18);display:flex;flex-direction:column;gap:5px;">
                        <div class="flex justify-between items-center text-xs text-muted" style="gap:4px;">
                          <span>爆款标签（${tList.length} 个）</span>
                          <div class="flex gap-1">
                            <button class="btn btn-xs" data-favaddtags="${idx}" style="height:20px;padding:0 6px;font-size:10.5px;" title="只把这张卡片的标签存进右侧笔记">+ 存标签</button>
                            <button class="btn btn-xs" data-favcopytags="${idx}" style="height:20px;padding:0 6px;font-size:10.5px;">复制</button>
                          </div>
                        </div>
                        <div class="flex gap-1" style="flex-wrap:wrap;">
                          ${tList.map((t) => `<span class="badge-pill badge-amber" data-favfiltertag="${esc(t)}" style="cursor:pointer;font-size:10.5px;padding:1px 7px;display:inline-flex;align-items:center;gap:4px;${activeTag === t ? "background:rgba(223,186,116,0.28);border-color:rgba(223,186,116,0.75);" : ""}">#${esc(t)}<b data-favadd1tag="${esc(t)}" title="收进右侧「我的笔记」" style="color:#5CC4A0;padding-left:2px;">+</b></span>`).join("")}
                        </div>
                      </div>
                    ` : ""}
                    <div class="flex justify-between items-center gap-2 mt-1" style="flex-wrap:wrap;margin-top:auto;">
                      <div class="flex gap-1" style="flex-wrap:wrap;">
                        <button class="btn btn-xs" data-favaddnote="${idx}" title="把这条视频标题记进右侧「我的笔记」">+ 记笔记</button>
                        <button class="btn btn-xs" data-favbench="${idx}" title="将该博主连带主页链接抓进「对标账号」并开启监测">+ 设为对标</button>
                        <a class="btn btn-xs" href="${esc(it.url)}" target="_blank" rel="noopener">${kind === "图文" ? "原图文 ↗" : "原视频 ↗"}</a>
                      </div>
                      <button class="btn btn-xs btn-primary" data-favdl="${idx}">+ 下载入库</button>
                    </div>
                  </div>`;
                }).join("") : `<div class="empty-state">当前分类下暂无收藏。</div>`}
              </div>
            </div>
            <aside class="vs-hover-stage" id="favHoverStage">
              <div class="vs-hs-head">
                <div style="min-width:0;">
                  <div id="favHsTitle" style="font-size:13px;font-weight:800;color:var(--gold);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:410px;">点开左侧任意收藏</div>
                  <div id="favHsMeta" class="text-xs text-muted">刷新不会自动预读原片；点哪条才播哪条并读最多点赞评论</div>
                </div>
                <span class="badge-pill badge-green" id="favHsBadge">待点开</span>
              </div>
              <div class="vs-hs-body">
                <div class="vs-hs-cmts" id="favHsCmts"><div class="text-xs text-muted" style="line-height:1.7;">刷新页面不会重新预读原片与热评。<br/><br/>• <b>点开左侧任意卡片</b> → 右侧看原片/图文 + 读该条最多点赞评论<br/>• <b>点「↻ 同步最新收藏」</b> → 同步后自动预读</div></div>
                <div class="vs-hs-vid" id="favHsVid" data-cur-src=""><div class="vs-hs-grey"><div style="font-size:26px;opacity:0.5;">▶</div><div>点开左侧收藏卡片即在此预览<br/><span class="text-xs text-muted">（0 下载 · 0 额度 · 不自动偷跑）</span></div></div></div>
              </div>
            </aside>
          </div>
        ` : `<div class="empty-state">还没有同步过视频收藏。点右上角「↻ 同步最新收藏」，直接拉出你抖音里最新收藏的视频。</div>`}
      </div>
    `;

    document.getElementById("btnSyncDyFav")?.addEventListener("click", doSync);
    document.getElementById("btnFavLockImage")?.addEventListener("click", () => {
      if (typeof window.showOssLockedModal === "function") window.showOssLockedModal("抖音 / 小红书图文", "pro");
    });
    container.querySelectorAll("[data-favtype]").forEach((btn) =>
      btn.addEventListener("click", () => {
        _dyFavBg.typeFilter = btn.dataset.favtype || "all";
        _dyFavBg.hoverUrl = "";
        draw();
      })
    );
    container.querySelectorAll("[data-favcard]").forEach((card) => {
      const it = items[Number(card.dataset.favcard)];
      if (!it || !it.url) return;
      card.addEventListener("click", (e) => {
        if (e.target.closest("button, a, [data-favfiltertag], [data-favadd1tag]")) return;
        _renderFavStage(it);
        if (!cmtCache.has(it.url) || (!cmtCache.get(it.url).loading && !(cmtCache.get(it.url).items || []).length)) {
          ensureFavHoverCmt(it.url);
        }
      });
    });
    const visibleFavs = shownPairs.map((p) => p.it);
    if (visibleFavs.length) {
      // 仅在刚点完「同步最新收藏」时才自动批量预读；刷新页面/切分类一律不自动重新预读或自动播原片！
      if (_dyFavBg.allowPrefetchOnce) {
        _dyFavBg.allowPrefetchOnce = false;
        prefetchFavComments(visibleFavs);
      }
      if (_dyFavBg.hoverUrl && visibleFavs.some((x) => x.url === _dyFavBg.hoverUrl)) {
        _renderFavStage(visibleFavs.find((x) => x.url === _dyFavBg.hoverUrl));
      } else if (_dyFavBg.hoverUrl) {
        _dyFavBg.hoverUrl = "";
      }
    }
    document.getElementById("btnFavClearTag")?.addEventListener("click", () => { activeTag = ""; draw(); });
    document.getElementById("btnFavCopyTop5")?.addEventListener("click", () => {
      const top5 = hotTags.slice(0, 5).map(([t]) => "#" + t).join(" ");
      if (!top5) return toast("当前收藏里没有标签", "err");
      if (typeof copyText === "function") copyText(top5);
      else navigator.clipboard?.writeText(top5);
      toast("已复制 Top 5 标签：" + top5, "ok");
    });
    container.querySelectorAll("[data-favfiltertag]").forEach((el) =>
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const tg = el.dataset.favfiltertag || "";
        if (!tg) return;
        activeTag = activeTag === tg ? "" : tg;
        draw();
      })
    );
    container.querySelectorAll("[data-favcopytags]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const it = items[Number(btn.dataset.favcopytags)];
        const txt = favTags(it).map((t) => "#" + t).join(" ");
        if (!txt) return toast("这条收藏暂无标签", "err");
        if (typeof copyText === "function") copyText(txt);
        else navigator.clipboard?.writeText(txt);
        toast("已复制标签：" + txt, "ok");
      })
    );
    container.querySelectorAll("[data-favadd1tag]").forEach((el) =>
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        window.WBCollectNotes?.addTag(el.dataset.favadd1tag);
      })
    );
    container.querySelectorAll("[data-favaddtags]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const it = items[Number(btn.dataset.favaddtags)];
        window.WBCollectNotes?.addTagsBatch(favTags(it));
      })
    );
    container.querySelectorAll("[data-favaddnote]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const it = items[Number(btn.dataset.favaddnote)];
        if (it) window.WBCollectNotes?.appendNote(String(it.title || "").slice(0, 48));
      })
    );
    container.querySelectorAll("[data-favbench]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const it = items[Number(btn.dataset.favbench)];
        if (!it || !it.author) return;
        btn.disabled = true;
        btn.textContent = "加入中…";
        try {
          const r = await api("/api/creators", {
            method: "POST",
            body: JSON.stringify({
              name: it.author,
              platform: "抖音",
              url: it.author_url || "",
              video_url: it.url || "",
              followers: it.author_followers || null,
              fetch_limit: 10,
              notes: "从同步视频收藏加入对标",
            }),
          });
          if (r.ok) {
            const hasUrl = Boolean(r.url);
            btn.textContent = hasUrl ? "✓ 已绑链接 · 抓视频中" : "✓ 已是对标";
            btn.style.background = "#15803D";
            btn.style.borderColor = "#22C55E";
            btn.style.color = "#FFFFFF";
            toast(`✓ 已将「${it.author}」加入对标账号${hasUrl ? "，已自动拷入主页链接并开始抓视频" : "（暂未读到主页链接，可在对标页点编辑补填）"}`, "ok");
            if (hasUrl && r.creator_id) {
              api(`/api/creators/${r.creator_id}/sync`, { method: "POST", body: "{}" })
                .then((sr) => {
                  if (sr.ok) {
                    btn.textContent = `✓ 已抓 ${sr.seen_works || 0} 条`;
                    toast(`✓ 「${it.author}」视频已抓回：共 ${sr.seen_works || 0} 条（新增 ${sr.added_works || 0} 条），去对标账号查看数据明细`, "ok");
                    if (typeof refreshSummary === "function") refreshSummary();
                  }
                })
                .catch(() => {});
            }
          } else {
            toast(r.error || "加入失败", "err");
            btn.disabled = false;
            btn.textContent = "+ 设为对标";
          }
        } catch (e) {
          toast(e.message || "加入失败", "err");
          btn.disabled = false;
          btn.textContent = "+ 设为对标";
        }
      })
    );
    container.querySelectorAll("[data-favdl]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const it = items[Number(btn.dataset.favdl)];
        if (!it || !it.url) return;
        btn.disabled = true;
        btn.textContent = "已提交后台…";
        try {
          await api("/api/materials/collect", {
            method: "POST",
            body: JSON.stringify({
              url_text: it.url,
              title: it.title,
              platform: "抖音",
              creator_name: it.author || it.creator_name || "",
              likes: it.likes ?? null,
              comments_count: it.comments_count ?? it.comments ?? null,
              collects: it.collects ?? null,
              shares: it.shares ?? null,
              views: it.views ?? null,
              tags: favTags(it).map((t) => "#" + t).join(" "),
            }),
          });
          toast("已提交下载与转逐字稿，约 10～20 秒后点「去本地全部视频」查看", "ok");
          btn.textContent = "下载中 / 已提交 ✓";
        } catch (e) {
          toast(e.message, "err");
          btn.disabled = false;
          btn.textContent = "+ 下载进本地仓库";
        }
      })
    );
  }

  await draw();
}
