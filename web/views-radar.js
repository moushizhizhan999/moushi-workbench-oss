/* Creator Workbench — Home, Intelligence, Trends, Research, Creators & Archive Views */

/* ==================== 0. 谋世首页（山水主视觉 + Bento 参谋看板） ==================== */
async function renderHome(container) {
  if (WB._intelClockTimer) { clearInterval(WB._intelClockTimer); WB._intelClockTimer = null; }
  let advisorData = null;
  let poemIdx = 0;

  function clockInfo() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const days = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    const h = now.getHours();
    const greet = h < 6 ? "夜安" : h < 11 ? "早安" : h < 14 ? "午安" : h < 19 ? "下午好" : "晚安";
    const dateStr = `${days[now.getDay()]} · ${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
    return { hh, mm, greet, dateStr };
  }

  function getWorkStartMs() {
    const KEY = "wb_work_start_ms";
    let ms = Number(sessionStorage.getItem(KEY) || 0);
    if (!ms || Number.isNaN(ms)) {
      ms = Date.now();
      sessionStorage.setItem(KEY, String(ms));
    }
    return ms;
  }

  function fmtWorkElapsed(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    const p = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${p(h)}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
  }

  function tickClock() {
    const t = document.getElementById("liveHeroTime");
    if (!t) {
      if (WB._intelClockTimer) { clearInterval(WB._intelClockTimer); WB._intelClockTimer = null; }
      return;
    }
    const c = clockInfo();
    t.textContent = `${c.hh}:${c.mm}`;
    const d = document.getElementById("liveHeroDate");
    if (d) d.textContent = c.dateStr;
    const wt = document.getElementById("liveWorkTimer");
    if (wt) {
      const elapsedSec = (Date.now() - getWorkStartMs()) / 1000;
      wt.textContent = fmtWorkElapsed(elapsedSec);
    }
  }

  function renderPoem(idx) {
    const poems = advisorData?.poems || [];
    if (!poems.length) return;
    poemIdx = ((idx % poems.length) + poems.length) % poems.length;
    const p = poems[poemIdx];
    const lineEl = document.getElementById("homePoemLine");
    const srcEl = document.getElementById("homePoemSrc");
    const tipEl = document.getElementById("homePoemTip");
    if (lineEl) lineEl.textContent = p.line;
    if (srcEl) srcEl.textContent = `—— ${p.source}`;
    if (tipEl) tipEl.textContent = p.tip;
  }

  function openScoredItemModal(item) {
    const d = item.dims || {};
    const dimLabels = [
      ["ER", "情绪共鸣"], ["HP", "前3秒钩子"], ["QL", "金句密度"],
      ["NA", "叙事就绪"], ["AB", "受众广度"], ["SR", "社会共振"], ["SAT", "观点张力"],
    ];
    const bulletsHtml = (item.bullets || []).length
      ? `<div style="margin-top:10px;"><div class="text-xs text-muted mb-1">幕布核心弹药：</div><ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.65;">${item.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul></div>`
      : "";
    openModal({
      title: `第 ${item.rank} 优先拍 · ${item.score} / 10 分`,
      bodyHtml: `
        <div style="font-size:15px;font-weight:700;color:var(--gold);margin-bottom:6px;">${esc(item.title)}</div>
        <div class="text-xs text-muted mb-2">${esc(item.badge)} · ${esc(item.reason)}</div>
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:10px 0;">
          ${dimLabels.map(([k, lbl]) => `<div style="padding:6px 8px;border-radius:8px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.06);font-size:11.5px;"><div class="text-muted">${lbl}</div><div style="font-weight:700;color:var(--gold);font-size:13px;">${d[k] ?? "-"}/5</div></div>`).join("")}
        </div>
        ${item.note ? `<div style="font-size:12.5px;line-height:1.6;color:var(--text-sub);background:rgba(223,186,116,0.06);border-left:2px solid var(--gold);padding:8px 10px;border-radius:6px;">${esc(item.note)}</div>` : ""}
        ${bulletsHtml}
      `,
      footHtml: `
        <button class="btn" onclick="closeModal()">关闭</button>
        ${item.topic_id
          ? `<button class="btn btn-primary" onclick="closeModal();navigate('editor',{topicId:${item.topic_id}})">打开提词卡开拍 →</button>`
          : `<button class="btn btn-primary" onclick="closeModal();navigate('creation')">去创作中心建稿 →</button>`}
      `,
    });
  }

  function openAllScoredModal() {
    const list = advisorData?.all_scored || [];
    if (!list.length) {
      toast("暂无未拍选题可打分", "ok");
      return;
    }
    openModal({
      title: `全部未拍选题打分榜（共 ${list.length} 条 · Rubric 7 维 10 分制）`,
      bodyHtml: `
        <div style="max-height:60vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">
          ${list.map((it) => `
            <div class="moushi-modal-rank" data-rank-idx="${it.rank - 1}" style="cursor:pointer;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.035);border:1px solid rgba(255,255,255,0.07);display:flex;align-items:center;gap:10px;">
              <span style="min-width:26px;height:26px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;background:${it.rank <= 3 ? "rgba(223,186,116,0.22)" : "rgba(255,255,255,0.06)"};color:${it.rank <= 3 ? "var(--gold)" : "var(--text-sub)"};">#${it.rank}</span>
              <div style="flex:1;min-width:0;">
                <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.title)}</div>
                <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">${esc(it.badge)} · ${esc(it.reason)}</div>
              </div>
              <span class="moushi-score-chip">${it.score} 分</span>
            </div>
          `).join("")}
        </div>
      `,
      footHtml: `<button class="btn" onclick="closeModal()">关闭</button>`,
      onMount() {
        document.querySelectorAll(".moushi-modal-rank").forEach((el) => {
          el.addEventListener("click", () => {
            const it = list[Number(el.dataset.rankIdx)];
            if (!it) return;
            closeModal();
            if (it.topic_id) navigate("editor", { topicId: it.topic_id });
            else openScoredItemModal(it);
          });
        });
      },
    });
  }

  await refreshSummary();
  const s = WB.summary || {};
  const c = clockInfo();

  container.innerHTML = `
    <div class="page-wrap">
      <!-- 谋世无框通透山水主视觉：完整清晰展现背剑人物，不遮挡 -->
      <section class="moushi-hero">
        <div class="moushi-hero-bg"></div>
        <div class="moushi-hero-left">
          <div class="moushi-vdate">丙午年 · 谋世</div>
          <div>
            <div style="font-family:var(--font-serif);font-size:28px;letter-spacing:4px;color:var(--gold);font-weight:700;margin-bottom:8px;line-height:1.2;text-shadow:0 2px 14px rgba(223,186,116,0.22);">谋世自媒体工作台 · 开源版</div>
            <div class="moushi-greet">${c.greet}，掌局者。</div>
            <div class="moushi-sub">
              山高路远，谋定而后动。<br />
              已入库 <b id="heroTotal">${s.total ?? 0}</b> 条本地素材、<b id="heroTopics">${s.topics ?? 0}</b> 个选题，正文就绪率 <b id="heroReadyRate">${s.ready_rate ?? 0}%</b>。
            </div>
            <div class="flex gap-2 mt-3" style="flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" onclick="navigate('viral')">开始找爆款 →</button>
              <button class="btn btn-sm" onclick="navigate('dy-favorites')">同步视频收藏</button>
              <button class="btn btn-sm" id="btnOssFactoryReset" type="button" style="border-color:rgba(239,68,68,0.45);background:rgba(239,68,68,0.10);color:#FCA5A5;" title="清空后台任务、本地视频记录、收藏缓存与搜索记录">↺ 重设出厂版</button>
            </div>
          </div>
        </div>
        <div class="moushi-hero-right">
          <div class="moushi-clock-date" id="liveHeroDate">${c.dateStr}</div>
          <div class="moushi-clock-time" id="liveHeroTime">${c.hh}:${c.mm}</div>
          <div style="display:inline-flex;align-items:center;gap:6px;margin-top:6px;padding:3px 10px;border-radius:999px;background:rgba(223,186,116,0.14);border:1px solid rgba(223,186,116,0.42);font-size:12px;color:#F3E2BA;font-variant-numeric:tabular-nums;">
            <span style="width:6px;height:6px;border-radius:50%;background:#34D399;display:inline-block;"></span>
            <span>本次工作</span>
            <b id="liveWorkTimer" style="color:var(--gold);letter-spacing:0.5px;">${fmtWorkElapsed((Date.now() - getWorkStartMs()) / 1000)}</b>
          </div>
          <div class="moushi-motto">谋世者，<br />观大势而行远</div>
        </div>
      </section>

      <!-- 人物横幅正下方：清爽黑金 Bento 参谋看板 -->
      <section class="moushi-bento">
        <!-- 新增列：我的拍摄目标（自动联动选题「已发布」） -->
        <div class="moushi-bento-card" style="border-color:rgba(223,186,116,0.34);background:linear-gradient(180deg,rgba(223,186,116,0.06) 0%,rgba(13,16,23,0.92) 48%);">
          <div class="moushi-bento-head">
            <div>
              <div class="moushi-bento-title">我的拍摄目标</div>
              <div class="moushi-bento-sub">选题改为「已发布」后自动计入</div>
            </div>
            <span class="moushi-adv-pill" id="homeGoalBadge">进行中</span>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px;border-radius:11px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);">
            <div>
              <div id="homeGoalNum" style="font-size:32px;font-weight:800;line-height:1;color:var(--gold);font-variant-numeric:tabular-nums;">0<small style="font-size:13px;color:var(--text-muted);font-weight:500;margin-left:4px;">/ 2 期</small></div>
              <div class="text-xs text-muted" id="homeGoalSub" style="margin-top:5px;">今天还差 2 期达标</div>
            </div>
            <div style="text-align:right;">
              <div class="text-xs text-muted" style="margin-bottom:4px;">今天定几期</div>
              <div style="display:inline-flex;align-items:center;gap:5px;padding:3px 5px;border-radius:99px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.10);">
                <button type="button" id="btnGoalMinus" style="width:22px;height:22px;border-radius:50%;border:1px solid rgba(255,255,255,0.16);background:rgba(255,255,255,0.08);color:#fff;cursor:pointer;font-weight:700;line-height:1;">−</button>
                <b id="homeGoalTarget" style="min-width:18px;text-align:center;font-size:13px;">2</b>
                <button type="button" id="btnGoalPlus" style="width:22px;height:22px;border-radius:50%;border:1px solid rgba(255,255,255,0.16);background:rgba(255,255,255,0.08);color:#fff;cursor:pointer;font-weight:700;line-height:1;">+</button>
              </div>
            </div>
          </div>
          <div style="margin-top:12px;">
            <div class="flex justify-between text-xs text-muted" style="margin-bottom:5px;">
              <span>今日完成率</span>
              <b id="homeGoalPct" style="color:var(--gold);">0%</b>
            </div>
            <div class="moushi-proj-bar"><div class="moushi-proj-fill" id="homeGoalBar" style="width:0%"></div></div>
          </div>
          <div class="text-xs fw-600" style="margin:12px 0 6px;color:var(--text);">今日已发布选题（实时同步）</div>
          <div id="homeGoalPubList" style="display:flex;flex-direction:column;gap:6px;flex:1;overflow:auto;">
            <div class="text-xs text-muted">正在读取今日已发布选题…</div>
          </div>
        </div>

        <!-- 中列：创作进度总览（圆形占比表 + 智能今日提醒） -->
        <div class="moushi-bento-card">
          <div class="moushi-bento-head">
            <div>
              <div class="moushi-bento-title">创作进度总览</div>
              <div class="moushi-bento-sub">待整理 · 待拍摄 · 待发布 · 已发布</div>
            </div>
            <button class="moushi-mini-btn" onclick="navigate('creation')">去选题 →</button>
          </div>
          <div style="display:grid;grid-template-columns:138px 1fr;gap:14px;align-items:center;margin:4px 0 12px;">
            <div id="homeDonutChart" style="width:134px;height:134px;border-radius:50%;position:relative;display:flex;align-items:center;justify-content:center;background:conic-gradient(#FCD34D 0% 25%, #DFBA74 25% 50%, #79B8FF 50% 75%, #6EE7B7 75% 100%);box-shadow:0 8px 24px rgba(0,0,0,0.42);margin:0 auto;">
              <div style="width:86px;height:86px;border-radius:50%;background:#0F131C;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,0.06);">
                <div id="homeDonutTotal" style="font-size:24px;font-weight:800;color:#FFF6E3;line-height:1.1;font-variant-numeric:tabular-nums;">--</div>
                <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">总期数</div>
              </div>
            </div>
            <div id="homeDonutLegend" style="display:flex;flex-direction:column;gap:6px;"></div>
          </div>
          <div id="homeSmartRemind" style="padding:10px 12px;border-radius:10px;background:rgba(223,186,116,0.09);border-left:3px solid var(--gold);font-size:12.5px;line-height:1.6;color:#EFE6D3;margin-bottom:10px;">
            正在统计各阶段数量并生成今日提醒…
          </div>
          <div class="moushi-quick-links">
            <button class="btn btn-xs" onclick="navigate('viral')">找爆款</button>
            <button class="btn btn-xs" onclick="navigate('dy-favorites')">视频收藏</button>
            <button class="btn btn-xs" onclick="navigate('archive')">视频素材</button>
            <button class="btn btn-xs" onclick="window.showOssLockedModal && window.showOssLockedModal('选题（待整理→待拍摄）','pro')">🔒 选题</button>
          </div>
        </div>

        <!-- 右列：上「谋世 AI · 参谋建议」 + 下「心境与灵感（水墨松树诗签）」 -->
        <div class="moushi-bento-right">
          <div class="moushi-ai-card">
            <div class="moushi-ai-head">
              <span class="moushi-ai-badge">✦ 谋世 AI · 参谋建议</span>
              <span class="moushi-adv-pill" id="homeProgressPill">评估加载中</span>
            </div>
            <div class="moushi-ai-quote" id="homeAiMsg">正在为你诊断今天最值得先拍的选题…</div>
            <div class="moushi-ai-tags">
              <span class="moushi-ai-tag">优先开拍</span>
              <span class="moushi-ai-tag">Rubric 7 维打分</span>
            </div>
            <div class="moushi-ai-foot">
              <span class="text-xs text-muted" id="homeAdvTime">实时参谋</span>
              <button class="moushi-mini-btn" id="btnRefreshAdvisor" style="margin-left:auto;">刷新评估 ↻</button>
            </div>
          </div>

          <div class="moushi-quote-card">
            <div class="moushi-quote-bg"></div>
            <div class="moushi-quote-inner">
              <div class="moushi-quote-top">
                <span class="moushi-quote-label">心境与灵感</span>
                <button class="moushi-mini-btn" id="btnHomeNextPoem">换一句 ↻</button>
              </div>
              <div class="moushi-quote-line" id="homePoemLine">山重水复疑无路，柳暗花明又一村。</div>
              <div class="moushi-quote-src" id="homePoemSrc">—— 陆游《游山西村》</div>
              <div class="moushi-quote-tip" id="homePoemTip"></div>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;

  WB._intelClockTimer = setInterval(tickClock, 1000);

  async function loadAdvisor() {
    try {
      const data = await api("/api/home-advisor");
      advisorData = data;
      renderPoem(data.poem_index || 0);
      const p = data.progress || {};
      const ready = p.ready_scripts ?? 0;
      const totalUnshot = p.total_unshot ?? 0;
      const sched = p.scheduled_count ?? 0;
      const done = p.done_episodes ?? 0;

      const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
      set("homeProgressPill", `待拍 ${totalUnshot} 条 · 就绪 ${ready} 条`);
      set("homeAiMsg", data.advice || "");
      set("homeRankSub", `共 ${totalUnshot} 条待拍 · 点任意一条直接开拍`);
      set("btnHomeAllScored", `全部 (${totalUnshot}) →`);

      set("projReadyVal", `${ready} 条就绪`);
      set("projReadyMeta", `另有 ${Math.max(0, totalUnshot - ready)} 条候选与草稿待深化`);
      const rb = document.getElementById("projReadyBar");
      if (rb) rb.style.width = `${Math.min(100, Math.round((ready / Math.max(1, Math.min(5, totalUnshot))) * 100))}%`;

      // 更新「创作进度总览」圆形占比表 + 智能今日提醒（根据最多项动态生成）
      const counts = {
        todo: Number(WB.summary?.pending ?? 0),
        shoot: Math.max(0, totalUnshot),
        pub: Math.max(0, sched),
        done: Math.max(0, done),
      };
      const STAGE_META = [
        { key: "todo", label: "待整理", color: "#FCD34D", tip: (n) => `<b>⏰ 今日提醒：</b>还有 <b>${n} 条待整理素材</b> 堆积最多，先把没梳理的素材整理完再往后推。` },
        { key: "shoot", label: "待拍摄", color: "#DFBA74", tip: (n) => `<b>⏰ 今日提醒：</b><b>待拍摄（${n} 期）</b> 已经攒得挺多了，今天是时候架起手机开拍了！` },
        { key: "pub", label: "待发布", color: "#79B8FF", tip: (n) => `<b>⏰ 今日提醒：</b>有 <b>${n} 期视频待发布</b>，记得先检查抖音 / B站 / 小红书 / 视频号不同平台的封面格式准备好了吗！` },
        { key: "done", label: "已发布", color: "#6EE7B7", tip: (n) => `<b>⏰ 今日提醒：</b>已经发布 <b>${n} 期</b> 了，记得定期去检测播放、点赞和完播数据，及时复盘。` },
      ];
      const rawTotal = STAGE_META.reduce((acc, m) => acc + counts[m.key], 0);
      const safeTotal = Math.max(1, rawTotal);
      let accPct = 0;
      const stops = STAGE_META.map((m) => {
        const st = (accPct / safeTotal) * 100;
        accPct += counts[m.key];
        const en = (accPct / safeTotal) * 100;
        return `${m.color} ${st.toFixed(1)}% ${en.toFixed(1)}%`;
      });
      const donutEl = document.getElementById("homeDonutChart");
      if (donutEl) donutEl.style.background = rawTotal > 0 ? `conic-gradient(${stops.join(", ")})` : "rgba(255,255,255,0.08)";
      set("homeDonutTotal", rawTotal);
      const lgEl = document.getElementById("homeDonutLegend");
      if (lgEl) {
        lgEl.innerHTML = STAGE_META.map((m) => `
          <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 9px;border-radius:8px;background:rgba(255,255,255,0.035);border:1px solid rgba(255,255,255,0.06);font-size:12px;">
            <span style="display:flex;align-items:center;gap:6px;"><span style="width:8px;height:8px;border-radius:50%;background:${m.color};display:inline-block;"></span>${m.label}</span>
            <b style="color:${m.color};font-variant-numeric:tabular-nums;">${counts[m.key]} 期</b>
          </div>`).join("");
      }
      const remindEl = document.getElementById("homeSmartRemind");
      if (remindEl) {
        const topStage = [...STAGE_META].sort((a, b) => counts[b.key] - counts[a.key])[0];
        remindEl.innerHTML = rawTotal > 0
          ? topStage.tip(counts[topStage.key])
          : `<b>⏰ 今日提醒：</b>当前队列很干净，去「选题」挑一条新题开录吧。`;
      }

      const listEl = document.getElementById("homeRankList");
      const topList = (data.all_scored || []).slice(0, 5);
      if (listEl) {
        if (!topList.length) {
          listEl.innerHTML = `<div class="text-xs text-muted" style="padding:12px 0;">暂无未拍选题</div>`;
        } else {
          listEl.innerHTML = topList.map((it, idx) => `
            <div class="moushi-adv-item" data-home-idx="${idx}" title="点击${it.topic_id ? "打开提词卡开拍" : "查看选题打分与弹药"}">
              <span class="moushi-rank-badge r${Math.min(3, idx + 1)}">P${idx + 1}</span>
              <div class="moushi-adv-item-main">
                <div class="moushi-adv-item-title">${esc(it.title)}</div>
                <div class="moushi-adv-item-sub">${esc(it.badge)} · ${esc(it.reason)}</div>
              </div>
              <span class="moushi-score-chip">${it.score} 分</span>
            </div>
          `).join("");
          listEl.querySelectorAll(".moushi-adv-item").forEach((el) => {
            el.addEventListener("click", () => {
              const it = topList[Number(el.dataset.homeIdx)];
              if (!it) return;
              if (it.topic_id) navigate("editor", { topicId: it.topic_id });
              else openScoredItemModal(it);
            });
          });
        }
      }
    } catch (e) {
      const msg = document.getElementById("homeAiMsg");
      if (msg) msg.textContent = "参谋建议加载失败：" + e.message;
    }
  }

  document.getElementById("btnHomeNextPoem")?.addEventListener("click", () => renderPoem(poemIdx + 1));
  document.getElementById("btnHomeAllScored")?.addEventListener("click", openAllScoredModal);
  let advPickIdx = 0;
  document.getElementById("btnRefreshAdvisor")?.addEventListener("click", async () => {
    const btn = document.getElementById("btnRefreshAdvisor");
    const msg = document.getElementById("homeAiMsg");
    const tm = document.getElementById("homeAdvTime");
    if (btn) { btn.disabled = true; btn.textContent = "评估中…"; }
    if (msg) msg.style.opacity = "0.6";
    try {
      const data = await api(`/api/home-advisor?t=${Date.now()}`);
      advisorData = data;
      const list = data.top3 || [];
      const p = data.progress || {};
      if (list.length) {
        advPickIdx = (advPickIdx + 1) % list.length;
        const pick = list[advPickIdx];
        const title = pick.title || "未命名选题";
        const sc = pick.score != null ? `（${pick.score} 分）` : "";
        const reason = pick.reason || pick.summary || "反差感与讨论度高，适合立刻开拍。";
        if (msg) msg.textContent = `当前第 ${advPickIdx + 1} 优先建议（待拍 ${p.total_unshot ?? 0} 条 · 就绪 ${p.ready_scripts ?? 0} 条）：先拍「${title}」${sc}——${reason}`;
      } else if (msg) {
        msg.textContent = data.advice || "当前暂无待拍选题，去「选题库」挑一条新题吧。";
      }
      const d = new Date();
      if (tm) tm.textContent = `已刷新 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
      toast("✓ 参谋评估已刷新", "ok");
    } catch (e) {
      if (msg) msg.textContent = "参谋建议刷新失败：" + e.message;
      toast("刷新失败：" + e.message, "err");
    } finally {
      if (msg) msg.style.opacity = "1";
      if (btn) { btn.disabled = false; btn.textContent = "刷新评估 ↻"; }
    }
  });

  async function loadGoal() {
    const GOAL_KEY = "wb_daily_shoot_goal";
    let target = Math.max(1, Math.min(20, Number(localStorage.getItem(GOAL_KEY) || 2) || 2));
    const paint = (pubItems) => {
      const done = pubItems.length;
      const pct = Math.min(100, Math.round((done / target) * 100));
      const allDone = done >= target;
      const numEl = document.getElementById("homeGoalNum");
      if (numEl) {
        numEl.innerHTML = `${done}<small style="font-size:13px;color:var(--text-muted);font-weight:500;margin-left:4px;">/ ${target} 期</small>`;
        numEl.style.color = allDone ? "#6EE7B7" : "var(--gold)";
      }
      const tgtEl = document.getElementById("homeGoalTarget");
      if (tgtEl) tgtEl.textContent = String(target);
      const subEl = document.getElementById("homeGoalSub");
      if (subEl) subEl.textContent = allDone ? `今日目标已达成！超额 ${done - target} 期` : `今天还差 ${target - done} 期达标`;
      const badgeEl = document.getElementById("homeGoalBadge");
      if (badgeEl) {
        badgeEl.textContent = allDone ? "✓ 已达标" : "进行中";
        badgeEl.style.color = allDone ? "#6EE7B7" : "var(--gold)";
        badgeEl.style.borderColor = allDone ? "rgba(16,185,129,0.5)" : "rgba(223,186,116,0.38)";
        badgeEl.style.background = allDone ? "rgba(16,185,129,0.16)" : "rgba(223,186,116,0.12)";
      }
      const pctEl = document.getElementById("homeGoalPct");
      if (pctEl) {
        pctEl.textContent = `${pct}%`;
        pctEl.style.color = allDone ? "#6EE7B7" : "var(--gold)";
      }
      const barEl = document.getElementById("homeGoalBar");
      if (barEl) {
        barEl.style.width = `${pct}%`;
        barEl.className = "moushi-proj-fill" + (allDone ? " mint" : "");
      }
      const listEl = document.getElementById("homeGoalPubList");
      if (listEl) {
        listEl.innerHTML = pubItems.length
          ? pubItems.map((it) => `
            <div onclick="navigate('creation')" style="display:flex;align-items:center;gap:7px;padding:7px 9px;border-radius:8px;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.35);font-size:12px;color:#A7F3D0;cursor:pointer;">
              <span>●</span>
              <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(prettyTitle(it.title || ""))}</span>
              <span style="font-size:10.5px;opacity:0.85;white-space:nowrap;">${esc(String(it.status_updated_at || it.updated_at || it.created_at || "").slice(11, 16))}</span>
            </div>`).join("")
          : `<div class="text-xs text-muted" style="padding:10px;border:1px dashed rgba(255,255,255,0.14);border-radius:8px;text-align:center;">今天还没有设为「已发布」的选题</div>`;
      }
    };

    let todayPub = [];
    paint(todayPub);

    const bm = document.getElementById("btnGoalMinus");
    const bp = document.getElementById("btnGoalPlus");
    if (bm) bm.onclick = () => { target = Math.max(1, target - 1); localStorage.setItem(GOAL_KEY, String(target)); paint(todayPub); };
    if (bp) bp.onclick = () => { target = Math.min(20, target + 1); localStorage.setItem(GOAL_KEY, String(target)); paint(todayPub); };
  }

  document.getElementById("btnOssFactoryReset")?.addEventListener("click", () => {
    openModal({
      title: "⚠️ 警告 · 重设出厂版",
      bodyHtml: `
        <div style="font-size:13.5px;line-height:1.75;color:#F0EAE0;">
          <b style="color:#FCA5A5;">警告：确认重设并刷新页面后，以下内容将全部清空、无法恢复：</b><br/><br/>
          <div style="padding:11px 13px;border-radius:10px;background:rgba(239,68,68,0.11);border:1px solid rgba(239,68,68,0.45);font-size:13px;line-height:1.85;color:#FEE2E2;">
            • <b>后台运行记录</b>：全部运行任务与报错日志全部没有<br/>
            • <b>全网找爆款</b>：搜索记录、搜索结果、热评缓存、屏蔽与已看过全部没有<br/>
            • <b>同步抖音 / 视频收藏</b>：已同步收藏列表与热评缓存全部没有<br/>
            • <b>我的素材库</b>：本地视频素材大全里的全部记录、笔记与草稿全部没有
          </div>
          <label style="display:flex;align-items:center;gap:8px;margin-top:12px;font-size:12.8px;color:#CFC8BA;cursor:pointer;">
            <input type="checkbox" id="frDeleteFiles" style="accent-color:#EF4444;" />
            同时删除素材目录里已下载的视频与逐字稿文件（默认不勾，勾选后不可恢复）
          </label>
        </div>
      `,
      footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-danger" id="btnConfirmFactoryReset" style="font-weight:700;">确认重设并刷新</button>`,
      onMount() {
        document.getElementById("btnConfirmFactoryReset")?.addEventListener("click", async () => {
          const delFiles = Boolean(document.getElementById("frDeleteFiles")?.checked);
          const btn = document.getElementById("btnConfirmFactoryReset");
          btn.disabled = true;
          btn.textContent = "正在重设…";
          try {
            const r = await api("/api/factory-reset", {
              method: "POST",
              body: JSON.stringify({ confirm: "RESET", delete_files: delFiles }),
            });
            try { localStorage.clear(); sessionStorage.clear(); } catch (_) {}
            closeModal();
            toast(`✓ 已重设出厂版${r.deleted_files ? `（同时删除 ${r.deleted_files} 个素材文件）` : "（已保留硬盘原片）"}，正在刷新…`, "ok");
            setTimeout(() => {
              location.hash = "#home";
              location.reload();
            }, 350);
          } catch (e) {
            toast(e.message || "重设失败", "err");
            btn.disabled = false;
            btn.textContent = "确认重设并刷新";
          }
        });
      },
    });
  });

  WB.refreshHomeAdvisor = loadAdvisor;
  WB.refreshHomeGoal = loadGoal;
  await Promise.all([loadAdvisor(), loadGoal()]);
}

/* ==================== 1. 情报收集中心（选题库纯净版 / 也支持嵌入首页） ==================== */
async function renderIntelligence(container, opts = {}) {
  const embedded = Boolean(opts && opts.embedded);
  const PAGE_SIZE = 60;
  let distDays = "7";
  let curTab = "all"; // all | viral | pending
  let unreadOnly = false;
  let kw = "";
  let loadedItems = [];
  let feedTotal = 0;
  let curPage = 1;
  let seq = 0;
  let searchTimer = null;
  let built = false;

  WB.refreshIntelligence = draw;

  function radarPositions(n) {
    const base = [
      { left: "16%", top: "24%" }, { left: "58%", top: "16%" },
      { left: "72%", top: "46%" }, { left: "24%", top: "64%" },
      { left: "48%", top: "40%" }, { left: "10%", top: "46%" },
      { left: "60%", top: "68%" }, { left: "36%", top: "22%" },
    ];
    if (n <= base.length) return base;
    return Array.from({ length: n }, (_, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
      return { left: `${(50 + 40 * Math.cos(ang)).toFixed(1)}%`, top: `${(50 + 40 * Math.sin(ang)).toFixed(1)}%` };
    });
  }

  function distMarkup() {
    const s = WB.summary || {};
    const dist = (s.distribution || {})[distDays] || { total: 0, items: [] };
    const maxDist = Math.max(1, ...dist.items.map((x) => x.count));
    return {
      total: dist.total,
      bars: dist.items
        .map((d) => `
          <div class="dist-row">
            <span class="name">${esc(d.name)}</span>
            <div class="bar-bg"><div class="bar-fg" style="width:${Math.round((d.count / maxDist) * 100)}%"></div></div>
            <span class="val">${d.count}</span>
          </div>`)
        .join(""),
    };
  }

  function updateDist() {
    const d = distMarkup();
    const totalEl = document.getElementById("heroDistTotal");
    if (totalEl) totalEl.textContent = d.total;
    const barsEl = document.getElementById("heroDistBars");
    if (barsEl) barsEl.innerHTML = d.bars;
    container.querySelectorAll("[data-days]").forEach((b) => b.classList.toggle("active", b.dataset.days === distDays));
  }

  function feedMarkup(items, total) {
    if (!items.length) {
      return `<div class="empty-state">没有符合条件的素材。点击顶栏「添加 +」或「扫描本地」即可入库。</div>`;
    }
    const filtered = kw || unreadOnly;
    if (curTab === "viral") {
      return `<div class="date-group-head">爆款作品 · 按点赞由高到低 <span class="badge-pill">${filtered ? "筛选后 " : ""}共 ${total} 篇</span></div>` +
        items.map(materialCardHtml).join("");
    }
    const groups = {};
    for (const it of items) {
      const dkey = (it.created_at || it.published_at || "").slice(0, 10) || "未注明日期";
      (groups[dkey] = groups[dkey] || []).push(it);
    }
    return Object.entries(groups)
      .map(([dk, arr]) => `<div class="date-group-head">${esc(dk)} <span class="badge-pill">${arr.length} 篇</span></div>` + arr.map(materialCardHtml).join(""))
      .join("");
  }

  function footMarkup(shown, total) {
    return `<div class="flex items-center justify-between mt-3 text-xs text-muted" style="gap:8px;">
      <span>已显示 ${shown} / ${total} 条</span>
      ${shown < total
        ? `<button class="btn btn-sm" id="btnIntelMore">加载更多（还有 ${total - shown} 条）</button>`
        : (total ? `<span>已全部显示</span>` : "")}
    </div>`;
  }

  function syncSummary(s) {
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set("heroTotal", s.total);
    set("heroTopics", s.topics);
    set("heroReadyRate", s.ready_rate);
    set("heroBigTotal", s.total);
    set("heroAsrHours", s.asr_hours);
    set("heroTextWan", s.text_wan_chars);
    set("heroActivated", s.activated_platforms);
    set("kpiUnreadVal", s.unread);
    set("kpiPendingVal", s.pending);
    set("kpiContinueVal", s.topics);
    set("tabAll", s.total);
    set("tabViral", s.viral);
    set("tabPending", s.pending);
    set("draftStripCount", s.topics);
    const prog = document.getElementById("heroProgressFill");
    if (prog) prog.style.width = `${s.ready_rate}%`;
    const pills = document.getElementById("draftStripPills");
    if (pills) pills.innerHTML = s.recent_drafts.slice(0, 3).map((d) => `<span class="draft-pill" title="${esc(d.title)}" onclick="navigate('editor',{topicId:${d.id}})">${esc(prettyTitle(d.title))}</span>`).join("");
    const more = document.getElementById("draftStripMore");
    if (more) more.textContent = s.topics > 3 ? `查看全部 ${s.topics} →` : "创作中心 →";
    const nodes = document.getElementById("radarNodes");
    if (nodes) {
      const pos = radarPositions((s.platform_sidebar || []).length);
      nodes.innerHTML = (s.platform_sidebar || []).map((p, i) => `<span class="radar-node ${p.count > 0 ? "on" : ""}" style="left:${pos[i].left};top:${pos[i].top};" title="${esc(p.name)}: ${p.count} 条">${esc(p.code)}</span>`).join("");
    }
    syncFilterUI();
    updateDist();
  }

  function syncFilterUI() {
    container.querySelectorAll("[data-itab]").forEach((b) => b.classList.toggle("active", b.dataset.itab === curTab));
    const unreadBtn = document.getElementById("btnIntelUnread");
    if (unreadBtn) {
      unreadBtn.classList.toggle("btn-primary", unreadOnly);
      unreadBtn.textContent = `只看未读 (${WB.summary?.unread ?? 0})`;
    }
    const clearBtn = document.getElementById("intelSearchClear");
    if (clearBtn) clearBtn.classList.toggle("hidden", !(document.getElementById("intelSearch")?.value || ""));
  }

  function buildShell(s) {
    const d = distMarkup();
    container.innerHTML = `
      <div class="${embedded ? "home-radar-inner" : "page-wrap"}">
        <!-- Dark Hero Card（素材雷达总览 · 10秒一圈旋转扫描） -->
        <section class="hero-card">
          <div class="hero-left">
            <div class="radar-orbit">
              <div class="radar-sweep"></div>
              <div class="radar-ring" style="width:128px;height:128px;"></div>
              <div class="radar-ring" style="width:84px;height:84px;"></div>
              <div class="radar-ring" style="width:42px;height:42px;"></div>
              <div class="radar-center-dot"></div>
              <div id="radarNodes"></div>
              <div class="radar-foot"><span class="status-dot" style="margin-right:2px;background:#58B89D"></span>已激活 <b style="color:#B4F5DF" id="heroActivated">${s.activated_platforms}</b> 个来源平台</div>
            </div>
            <div>
              <div class="hero-head">
                <span>素材雷达总览</span>
                <button class="btn btn-xs" style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#fff;" id="btnHeroRefresh">↻ 刷新</button>
              </div>
              <div class="hero-big">
                <span class="num" id="heroBigTotal">${s.total}</span>
                <span class="lbl">累计入库作品</span>
              </div>
              <div class="progress-row"><span>正文就绪率</span><b>${s.ready_rate}%</b></div>
              <div class="progress-track"><div class="progress-fill" id="heroProgressFill" style="width:${s.ready_rate}%"></div></div>
              <div class="hero-stats">
                <div class="hero-stat"><div class="v" id="heroAsrHours">${s.asr_hours}</div><div class="k">ASR 识别 小时</div></div>
                <div class="hero-stat"><div class="v" id="heroTextWan">${s.text_wan_chars}</div><div class="k">正文 万字</div></div>
              </div>
            </div>
          </div>

          <div class="hero-right">
            <div class="hero-head" style="margin-bottom:11px;">
              <span style="color:#7DD3FC;font-weight:800;font-size:13.5px;">四大选题入口（点击直达）</span>
            </div>
            <div class="radar-cats-grid">
              <div class="radar-cat-card" onclick="navigate('live-news')">
                <div class="radar-cat-ico">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8"/><path d="M15 18h-5"/><path d="M10 6h8v4h-8V6Z"/></svg>
                </div>
                <div style="min-width:0;">
                  <div class="radar-cat-title">实时更新新闻 <span class="radar-cat-badge">热点</span></div>
                  <div class="radar-cat-desc">直连 AIHOT 中文热点资讯 · 划词收藏与单句改写</div>
                  <div class="radar-cat-go">进入实时新闻 →</div>
                </div>
              </div>
              <div class="radar-cat-card" onclick="navigate('viral')">
                <div class="radar-cat-ico">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                </div>
                <div style="min-width:0;">
                  <div class="radar-cat-title">全网找爆款 <span class="radar-cat-badge">高速下载</span></div>
                  <div class="radar-cat-desc">抖音 / B站 / 小红书高赞检索 · 并发分片高速抓原片</div>
                  <div class="radar-cat-go">进入找爆款 →</div>
                </div>
              </div>
              <div class="radar-cat-card" onclick="navigate('dy-favorites')">
                <div class="radar-cat-ico">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                </div>
                <div style="min-width:0;">
                  <div class="radar-cat-title">同步抖音收藏 <span class="radar-cat-badge">直连</span></div>
                  <div class="radar-cat-desc">一键同步收藏并带入赞 / 评 / 藏 / 转互动数据</div>
                  <div class="radar-cat-go">进入抖音收藏 →</div>
                </div>
              </div>
              <div class="radar-cat-card" onclick="navigate('creators')">
                <div class="radar-cat-ico">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/></svg>
                </div>
                <div style="min-width:0;">
                  <div class="radar-cat-title">对标账号 <span class="radar-cat-badge">${s.creators} 位</span></div>
                  <div class="radar-cat-desc">盯梢博主爆款 Top 5 · 切页不中断后台抓取</div>
                  <div class="radar-cat-go">进入对标账号 →</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 4 KPI Cards -->
        <section class="kpi-grid">
          <div class="kpi-card" onclick="navigate('creators')">
            <div class="top"><span>对标博主</span><span>↗</span></div>
            <div class="val">${s.creators}</div>
          </div>
          <div class="kpi-card" id="kpiUnread">
            <div class="top"><span>未读作品</span><span>↗</span></div>
            <div class="val" id="kpiUnreadVal">${s.unread}</div>
          </div>
          <div class="kpi-card" id="kpiContinue" onclick="navigate('creation')">
            <div class="top"><span>继续创作</span><span>↗</span></div>
            <div class="val" id="kpiContinueVal">${s.topics}</div>
          </div>
          <div class="kpi-card" id="kpiPending">
            <div class="top"><span>待转写 / 未完成</span><span>↗</span></div>
            <div class="val" id="kpiPendingVal">${s.pending}</div>
          </div>
        </section>

        <!-- Continue Writing Draft Strip -->
        <section class="draft-strip">
          <span class="fw-600 text-sm" style="white-space:nowrap;">继续创作 <span class="badge-pill" id="draftStripCount">${s.topics}</span></span>
          <span id="draftStripPills"></span>
          <button class="btn btn-ghost btn-sm" style="margin-left:auto;white-space:nowrap;" onclick="navigate('creation')" id="draftStripMore"></button>
        </section>

        <!-- Filter Bar -->
        <section class="filter-bar">
          <div class="tab-group">
            <button class="tab-underline ${curTab === "all" ? "active" : ""}" data-itab="all">全部 <span id="tabAll">${s.total}</span></button>
            <button class="tab-underline ${curTab === "viral" ? "active" : ""}" data-itab="viral"><span style="color:var(--viral-text)">●</span> 爆款 <span id="tabViral">${s.viral}</span></button>
            <button class="tab-underline ${curTab === "pending" ? "active" : ""}" data-itab="pending">待转写 <span id="tabPending">${s.pending}</span></button>
          </div>
          <div class="flex items-center gap-2">
            <div class="flex items-center gap-1" style="position:relative;">
              <input class="input" id="intelSearch" placeholder="搜索标题、作者、正文或标签…" style="width:220px;" />
              <button class="btn btn-xs hidden" id="intelSearchClear" title="清空搜索" style="position:absolute;right:4px;padding:0 6px;">×</button>
            </div>
            <button class="btn btn-sm" id="btnIntelUnread">只看未读 (${s.unread})</button>
            <button class="btn btn-sm" id="btnIntelMarkAll">全部标已读</button>
          </div>
        </section>

        <section id="intelFeed"></section>
        <div id="intelFeedFoot"></div>
      </div>
    `;
    syncSummary(s);
  }

  async function loadFeed(append = false, inheritedSeq = null) {
    const mySeq = inheritedSeq === null ? ++seq : inheritedSeq;
    if (inheritedSeq !== null && inheritedSeq !== seq) return;
    const page = append ? curPage + 1 : 1;
    try {
      const q = new URLSearchParams({
        tab: curTab,
        q: kw,
        unread: unreadOnly ? "1" : "0",
        page: String(page),
        page_size: String(PAGE_SIZE),
      });
      const list = await api(`/api/materials?${q.toString()}`);
      if (mySeq !== seq) return;
      curPage = list.page || page;
      feedTotal = list.total || 0;
      loadedItems = append ? loadedItems.concat(list.items || []) : (list.items || []).slice();
      const feedEl = document.getElementById("intelFeed");
      const footEl = document.getElementById("intelFeedFoot");
      if (!feedEl || !footEl) return;
      feedEl.innerHTML = feedMarkup(loadedItems, feedTotal);
      footEl.innerHTML = footMarkup(loadedItems.length, feedTotal);
      wireMaterialCardButtons(feedEl, draw);
      const moreBtn = document.getElementById("btnIntelMore");
      if (moreBtn) moreBtn.addEventListener("click", () => loadFeed(true));
    } catch (e) {
      if (mySeq !== seq) return;
      toast("加载素材失败：" + e.message, "err");
    }
  }

  function wireStatic() {
    document.getElementById("btnHeroRefresh").addEventListener("click", draw);
    container.querySelectorAll("[data-days]").forEach((b) =>
      b.addEventListener("click", () => {
        distDays = b.dataset.days;
        updateDist();
      })
    );
    document.getElementById("kpiUnread").addEventListener("click", () => {
      unreadOnly = true;
      curTab = "all";
      syncFilterUI();
      loadFeed(false);
    });
    document.getElementById("kpiPending").addEventListener("click", () => {
      curTab = "pending";
      unreadOnly = false;
      syncFilterUI();
      loadFeed(false);
    });
    container.querySelectorAll("[data-itab]").forEach((b) =>
      b.addEventListener("click", () => {
        curTab = b.dataset.itab;
        syncFilterUI();
        loadFeed(false);
      })
    );
    document.getElementById("btnIntelUnread").addEventListener("click", () => {
      unreadOnly = !unreadOnly;
      syncFilterUI();
      loadFeed(false);
    });
    document.getElementById("btnIntelMarkAll").addEventListener("click", () => {
      const n = WB.summary?.unread ?? 0;
      openModal({
        title: "确认全部标为已读",
        bodyHtml: `<div class="text-sm">当前有 <b>${n}</b> 条未读素材。标记后未读筛选将为空，且没有一键撤销，确定继续吗？</div>`,
        footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnConfirmMarkAll">确认全部标已读</button>`,
        onMount() {
          document.getElementById("btnConfirmMarkAll").addEventListener("click", async () => {
            try {
              await api("/api/materials/mark-all-read", { method: "POST", body: "{}" });
              closeModal();
              toast("已全部标为已读", "ok");
              await draw();
            } catch (e) {
              toast(e.message, "err");
            }
          });
        },
      });
    });
    const searchEl = document.getElementById("intelSearch");
    const clearBtn = document.getElementById("intelSearchClear");
    const applySearch = () => {
      if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
      kw = searchEl.value.trim();
      syncFilterUI();
      loadFeed(false);
    };
    searchEl.addEventListener("input", () => {
      clearBtn.classList.toggle("hidden", !searchEl.value);
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(applySearch, 250);
    });
    searchEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); applySearch(); }
      if (e.key === "Escape") { searchEl.value = ""; applySearch(); }
    });
    clearBtn.addEventListener("click", () => {
      searchEl.value = "";
      applySearch();
      searchEl.focus();
    });
  }

  async function draw() {
    const mySeq = ++seq;
    try {
      await refreshSummary();
      if (mySeq !== seq) return;
      const s = WB.summary;
      if (!built) {
        buildShell(s);
        wireStatic();
        built = true;
      } else {
        syncSummary(s);
      }
      await loadFeed(false, mySeq);
    } catch (e) {
      if (mySeq !== seq) return;
      toast("情报收集中心刷新失败：" + e.message, "err");
    }
  }

  await draw();
}

function materialCardHtml(m) {
  const likesStr = fmtLikes(m.likes);
  const shortTitle = esc(prettyTitle(m.title));
  return `
    <div class="feed-card" data-mid="${m.id}">
      ${m.is_read ? "" : '<span class="dot-unread" title="未读"></span>'}
      ${thumbHtml(m)}
      <div class="feed-body">
        <div class="feed-title" title="${esc(m.title)}" data-act="remix" data-mid="${m.id}">
          ${m.is_viral ? '<span class="badge-viral">爆</span>' : ""}${shortTitle}
        </div>
        <div class="feed-meta">
          <span>${esc(m.platform)}</span> ·
          <span>${esc(m.creator_name || "未知作者")}</span>
          ${(m.created_at || m.published_at) ? `· <span>采集 ${(esc((m.created_at || m.published_at).slice(5, 16)))}</span>` : ""}
          ${likesStr ? `· <span class="${m.is_viral ? "likes-hot" : ""}">${esc(likesStr)}</span>` : ""}
          ${m.status === "ready" ? `· <span class="badge-pill badge-green" style="padding:0 6px;">正文就绪</span>` : `· <span class="badge-pill badge-amber" style="padding:0 6px;">待转写</span>`}
          ${m.has_corrected ? `· <span class="badge-pill badge-blue" style="padding:0 6px;">已校正</span>` : ""}
          ${m.is_read ? "· 已读" : ""}
        </div>
      </div>
      <div class="feed-actions">
        ${m.status !== "ready" && m.has_video ? `<button class="btn btn-sm" data-act="transcribe" data-mid="${m.id}">转逐字稿</button>` : ""}
        <button class="btn btn-sm" data-act="adopt" data-mid="${m.id}" data-title="${esc(prettyTitle(m.title))}">采纳</button>
        <button class="btn btn-primary btn-sm" data-act="remix" data-mid="${m.id}">二创</button>
      </div>
    </div>
  `;
}

function compactWorkCardHtml(m) {
  const likesStr = fmtLikes(m.likes);
  return `
    <div class="compact-work-card" data-mid="${m.id}">
      <div class="cwc-top">
        ${thumbHtml(m, "width:84px;height:50px;")}
        <div style="min-width:0;flex:1;">
          <div class="fw-600 text-sm" title="${esc(m.title)}" data-act="remix" data-mid="${m.id}" style="cursor:pointer;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">
            ${m.is_viral ? '<span class="badge-viral">爆</span>' : ""}${esc(prettyTitle(m.title))}
          </div>
          <div class="text-xs text-muted mt-2">
            ${esc(m.platform)}${likesStr ? ` · <span class="${m.is_viral ? "likes-hot" : ""}" style="color:${m.is_viral ? "var(--like-red)" : "inherit"}">${esc(likesStr)}</span>` : ""} · ${m.status === "ready" ? "正文就绪" : "待转写"}
          </div>
        </div>
      </div>
      <div class="cwc-actions">
        ${m.status !== "ready" && m.has_video ? `<button class="btn btn-xs" data-act="transcribe" data-mid="${m.id}">转逐字稿</button>` : ""}
        <button class="btn btn-xs" data-act="adopt" data-mid="${m.id}" data-title="${esc(prettyTitle(m.title))}">采纳</button>
        <button class="btn btn-xs btn-primary" data-act="remix" data-mid="${m.id}">二创</button>
      </div>
    </div>
  `;
}

function wireMaterialCardButtons(root, reload) {
  root.querySelectorAll("[data-act='adopt']").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      openAdoptModal(Number(b.dataset.mid), b.dataset.title);
    })
  );
  root.querySelectorAll("[data-act='remix']").forEach((b) =>
    b.addEventListener("click", async (e) => {
      e.stopPropagation();
      const mid = Number(b.dataset.mid);
      try {
        await api(`/api/materials/${mid}/read`, { method: "POST", body: JSON.stringify({ is_read: true }) });
        navigate("editor", { topicId: null, materialId: mid, editorMode: "transcript" });
      } catch (err) {
        toast(err.message, "err");
      }
    })
  );
  root.querySelectorAll("[data-act='transcribe']").forEach((b) =>
    b.addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        await api(`/api/materials/${b.dataset.mid}/transcribe`, { method: "POST", body: "{}" });
        toast("已启动本机离线转写（mp4-text）", "ok");
        openLogsModal();
      } catch (err) {
        toast(err.message, "err");
      }
    })
  );
}

/* ==================== 整合页：行业爆款研究（行业热点 + 爆款研究） ==================== */
async function renderIndustryResearch(container, activeTab = "trends") {
  WB.radarSubTab = activeTab === "research" ? "research" : "trends";
  container.innerHTML = `
    <div style="padding:14px 22px 0;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
      <div class="tab-group" style="gap:4px;">
        <button class="tab-btn ${WB.radarSubTab === "trends" ? "active" : ""}" data-irtab="trends">♨ 行业热点</button>
        <button class="tab-btn ${WB.radarSubTab === "research" ? "active" : ""}" data-irtab="research">◎ 爆款研究</button>
      </div>
      <span class="text-xs text-muted">看全网热点 → 一键深研立项（同一入口完成）</span>
    </div>
    <div id="indResBody"></div>
  `;
  container.querySelectorAll("[data-irtab]").forEach((b) =>
    b.addEventListener("click", () => {
      WB.radarSubTab = b.dataset.irtab;
      renderIndustryResearch(container, WB.radarSubTab);
    })
  );
  const body = document.getElementById("indResBody");
  if (WB.radarSubTab === "research") return renderResearch(body);
  return renderTrends(body);
}

/* ==================== 2. 行业热点（真实免费 RSS / HN + 中文翻译切换） ==================== */
async function renderTrends(container) {
  let industry = WB.settings?.industry_focus || "AI 与大模型";
  let category = "全部";
  let sort = "time";
  let days = "0"; // 0 | 1 | 7
  let kw = "";
  let unreadOnly = false;
  const showOrigIds = new Set();

  async function draw(opts = {}) {
    const keepScroll = opts.keepScroll !== false;
    const prevScrolls = keepScroll ? [...container.querySelectorAll(".dual-col-scroll")].map((el) => el.scrollTop) : [0, 0];
    const prevMainScroll = keepScroll ? container.scrollTop : 0;
    const q = new URLSearchParams({ industry, category, sort, days, q: kw, unread: unreadOnly ? "1" : "0" });
    const data = await api(`/api/trends?${q.toString()}`);
    const onlineCnt = data.sources.filter((s) => s.status === "online").length;
    const enabledCnt = data.sources.filter((s) => s.enabled).length;
    const catCounts = data.category_counts || {};
    const brief = data.brief || null;
    const top5 = [...data.items].sort((a, b) => b.heat_score - a.heat_score).slice(0, 5);
    const displayTitle = (it) => (showOrigIds.has(it.id) || !it.title_zh ? it.title : it.title_zh);
    const displaySummary = (it) => (showOrigIds.has(it.id) || !it.summary_zh ? it.summary : it.summary_zh);

    container.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div class="flex items-center gap-2" style="flex-wrap:wrap;">
            <span class="page-title">行业热点</span>
            <select class="select" id="trendIndustrySel">
              ${(data.industries || ["AI 与大模型"]).map((x) => `<option ${x === industry ? "selected" : ""}>${esc(x)}</option>`).join("")}
            </select>
            <button class="btn btn-sm" id="btnTrendSources"><span style="color:${onlineCnt === enabledCnt && enabledCnt > 0 ? "var(--mint-dark)" : "#D97706"};">●</span> ${onlineCnt}/${enabledCnt} 个免费信源 ⌄</button>
          </div>
          <div class="flex items-center gap-2" style="flex-wrap:wrap;">
            <button class="btn btn-sm" id="btnTrendAuto">${WB.settings?.auto_trend_fetch === "on" ? "● 自动抓取: 开" : "自动抓取: 关"}</button>
            <button class="btn btn-sm" id="btnTrendDiscover" title="输入任意行业，让 AI 推荐并逐个实测免费公开 RSS/HN 源">✦ AI 发现赛道信源</button>
            <button class="btn btn-sm" id="btnTrendBrief">✦ ${brief ? "刷新今日选题" : "生成今日总览"}</button>
            <button class="btn btn-sm" id="btnTrendTransAll" title="调用已配置大模型批量翻译当前外文热点并缓存">译成中文</button>
            <button class="btn btn-primary btn-sm" id="btnTrendFetch">立即抓取</button>
          </div>
        </div>

        <div class="filter-bar">
          <div class="tab-group">
            ${["全部", "爆款风向", "一手动态", "行业资讯", "已有切口", "收藏"]
              .map((c) => `<button class="tab-btn ${category === c ? "active" : ""}" data-tcat="${c}">${c}${catCounts[c] !== undefined ? ` <span class="text-xs text-muted">${catCounts[c]}</span>` : ""}</button>`)
              .join("")}
          </div>
          <div class="flex items-center gap-2" style="flex-wrap:wrap;">
            <div class="tab-group" style="gap:2px;">
              ${[["1", "24h"], ["7", "7天"], ["0", "全部"]].map(([d, l]) => `<button class="btn btn-xs ${days === d ? "btn-primary" : ""}" data-tdays="${d}">${l}</button>`).join("")}
            </div>
            <input class="input" id="trendSearch" value="${esc(kw)}" placeholder="搜索中英文标题、摘要…" style="width:190px;" />
            <button class="btn btn-sm ${sort === "time" ? "btn-primary" : ""}" data-tsort="time">时间线</button>
            <button class="btn btn-sm ${sort === "heat" ? "btn-primary" : ""}" data-tsort="heat">按热度</button>
          </div>
        </div>

        ${brief ? `
        <div class="card mb-3">
          <div class="flex justify-between items-center mb-2" style="flex-wrap:wrap;gap:6px;">
            <div class="fw-700">✦ 今日行业总览 & AI 选题推荐 <span class="badge-pill ${brief.mode === "llm" ? "badge-green" : "badge-amber"}">${brief.mode === "llm" ? "Gemini 研判" : "本地汇总"}</span></div>
            <span class="text-xs text-muted">${esc(brief.date_str)} · 基于 ${brief.item_count} 条热点</span>
          </div>
          <div class="text-sm text-sub mb-3">${esc(brief.summary)}</div>
          <div class="brief-grid">
            ${(brief.picks || []).map((p, i) => `
              <div class="card" style="padding:11px;display:flex;flex-direction:column;gap:6px;">
                <div class="flex justify-between items-center text-xs">
                  <span class="fw-700" style="color:var(--gold);">AI 选题 0${i + 1}</span>
                  <span class="badge-pill badge-red">热度 ${p.heat || 80}</span>
                </div>
                <div class="fw-600 text-sm">${esc(p.title)}</div>
                <div class="text-xs text-sub">${esc(p.angle || "")}</div>
                <div class="info-box-analysis text-xs"><b>钩子：</b>${esc(p.hook || "")}</div>
                <div class="flex gap-2 mt-2" style="margin-top:auto;">
                  <button class="btn btn-xs btn-primary" data-bpick="${i}">应用选题</button>
                  ${p.ref_url ? `<a class="btn btn-xs" href="${esc(p.ref_url)}" target="_blank">原链 ↗</a>` : ""}
                </div>
              </div>`).join("")}
          </div>
        </div>` : ""}

        ${top5.length ? `
        <div class="card mb-3">
          <div class="flex justify-between items-center mb-2">
            <div class="fw-700">● 当前热点 Top 5</div>
            <span class="text-xs text-muted">全免费公开 RSS / Hacker News 接口实时聚合</span>
          </div>
          ${top5
            .map(
              (it, i) => `
            <div class="flex items-center justify-between gap-2" style="padding:7px 4px;border-top:${i ? "1px solid var(--border-soft)" : "none"};">
              <div style="min-width:0;flex:1;">
                <span class="text-muted fw-600" style="margin-right:8px;">${i + 1}</span>
                <a href="${esc(it.url)}" target="_blank" style="color:var(--text);font-weight:500;">${esc(displayTitle(it))}</a>
                <span class="badge-pill" style="margin-left:6px;">${esc(it.source_name)}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="fw-700 text-sm" style="color:var(--viral-text);white-space:nowrap;">${it.heat_score} 热度</span>
                <button class="btn btn-xs" data-torig="${it.id}">${showOrigIds.has(it.id) ? "看中文" : (it.title_zh ? "显示原文" : "译成中文")}</button>
              </div>
            </div>`
            )
            .join("")}
        </div>` : ""}

        ${data.items.length ? `
        <div class="timeline">
          ${data.items
            .map(
              (it) => `
            <div class="tl-item ${it.is_read ? "read" : ""}">
              <div class="card" style="padding:12px 14px;">
                <div class="flex justify-between items-center gap-2 mb-2" style="flex-wrap:wrap;">
                  <div class="flex items-center gap-2 text-xs text-muted">
                    <span class="badge-pill">${esc(it.source_name)}</span>
                    <span class="badge-pill ${it.category === "爆款风向" ? "badge-red" : "badge-blue"}">${esc(it.category)}</span>
                    <span>${esc(it.published_at || "")}</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="text-xs fw-700" style="color:var(--viral-text);">热度 ${it.heat_score}</span>
                    <button class="btn btn-xs" data-torig="${it.id}">${showOrigIds.has(it.id) ? "看中文" : (it.title_zh ? "显示原文" : "译成中文")}</button>
                    <button class="btn btn-xs" data-tbm="${it.id}" data-val="${it.is_bookmarked ? 0 : 1}">${it.is_bookmarked ? "★ 已藏" : "☆ 收藏"}</button>
                  </div>
                </div>
                <div class="fw-600" style="font-size:14px;">${esc(displayTitle(it))}</div>
                ${displaySummary(it) ? `<div class="text-sm text-sub mt-2">${esc(displaySummary(it))}</div>` : ""}
                <div class="flex gap-2 mt-3" style="flex-wrap:wrap;">
                  <button class="btn btn-xs btn-primary" data-tangle="${it.id}">${it.ai_angle?.hooks ? "看切口" : "生成切口"}</button>
                  <button class="btn btn-xs" data-tadopt="${it.id}" ${it.is_adopted ? "disabled" : ""}>${it.is_adopted ? "已收录 ✓" : "收录到仓库"}</button>
                  <button class="btn btn-xs" data-tdetail="${it.id}">详情 →</button>
                  <a class="btn btn-xs" href="${esc(it.url)}" target="_blank">原链 ↗</a>
                </div>
              </div>
            </div>`
            )
            .join("")}
        </div>` : `<div class="empty-state card">当前行业还没有抓取到热点数据。<br>点击右上角 <b>「立即抓取」</b>，直接从免费公开 RSS / Hacker News 拉取真实实时资讯（零 API 费）。</div>`}
      </div>
    `;

    document.getElementById("trendIndustrySel").addEventListener("change", (e) => {
      industry = e.target.value;
      draw();
    });
    document.getElementById("btnTrendSources").addEventListener("click", () => openTrendSourcesModal(industry, data.sources, draw));
    document.getElementById("btnTrendAuto")?.addEventListener("click", async () => {
      const next = WB.settings?.auto_trend_fetch !== "on";
      const r = await api("/api/trends/auto-toggle", { method: "POST", body: JSON.stringify({ enabled: next }) });
      if (WB.settings) WB.settings.auto_trend_fetch = r.auto_trend_fetch;
      toast(next ? "已开启每 6 小时自动抓取（工作台运行期间生效）" : "已关闭自动抓取", "ok");
      draw();
    });
    document.getElementById("btnTrendDiscover")?.addEventListener("click", () => {
      openModal({
        title: "关注领域 · AI 自动发现免费信源",
        wide: true,
        bodyHtml: `
          <div class="text-xs text-muted mb-2">输入任意赛道，AI 会推荐公开免登录的 RSS / Hacker News 信源并<b>逐个实测连通性</b>，只启用真能抓到内容的源。</div>
          <div class="flex gap-2 mb-3">
            <input class="input" id="discIndInput" value="${esc(industry)}" placeholder="例如：AI 编程、香港保险、宠物萌宠、餐饮与咖啡、情感心理" style="flex:1;" />
            <button class="btn btn-primary btn-sm" id="btnRunDiscover">发现并实测</button>
          </div>
          <div class="flex gap-2 mb-3" style="flex-wrap:wrap;">
            ${["AI 与大模型", "全网热榜", "香港保险与理财", "自媒体爆款", "AI 编程", "健康与健身", "情感与恋爱"].map((tag) => `<button class="draft-pill" data-dtag="${tag}">${tag}</button>`).join("")}
          </div>
          <div id="discOut" class="text-xs text-muted"></div>
        `,
        footHtml: `<button class="btn" onclick="closeModal()">关闭</button>`,
        onMount() {
          document.querySelectorAll("[data-dtag]").forEach((b) => b.addEventListener("click", () => { document.getElementById("discIndInput").value = b.dataset.dtag; }));
          document.getElementById("btnRunDiscover").addEventListener("click", async () => {
            const targetInd = document.getElementById("discIndInput").value.trim();
            if (!targetInd) return toast("请输入赛道名称", "err");
            const btn = document.getElementById("btnRunDiscover");
            const out = document.getElementById("discOut");
            btn.disabled = true; btn.textContent = "发现并实测中…";
            out.textContent = "正在让 AI 推荐并逐个 HTTP 实测信源连通性…";
            try {
              const r = await api("/api/trends/discover-sources", { method: "POST", body: JSON.stringify({ industry: targetInd }) });
              const res = r.result;
              industry = targetInd;
              if (WB.settings) WB.settings.industry_focus = targetInd;
              out.innerHTML = `<div class="mb-2 fw-600" style="color:#5CC4A0;">实测 ${res.tested} 个源，在线 ${res.online} 个，新增 ${res.added_items} 条资讯！</div>` +
                (res.details || []).map((d) => `<div style="padding:3px 0;">${d.ok ? "✅" : "❌"} <b>${esc(d.name)}</b> · ${d.ok ? d.count + " 条" : esc(d.error)}</div>`).join("");
              toast(`已切换至「${targetInd}」，启用 ${res.online} 个在线信源`, "ok");
              draw();
            } catch (e) {
              out.textContent = "❌ " + e.message;
              toast(e.message, "err");
            } finally {
              btn.disabled = false; btn.textContent = "发现并实测";
            }
          });
        },
      });
    });
    document.getElementById("btnTrendTransAll")?.addEventListener("click", async () => {
      const btn = document.getElementById("btnTrendTransAll");
      btn.disabled = true;
      btn.textContent = "翻译中…";
      try {
        const r = await api("/api/trends/translate", { method: "POST", body: JSON.stringify({ industry }) });
        const res = r.result || {};
        toast(res.translated > 0 ? `已翻译并缓存 ${res.translated} 条热点` : (res.message || "当前无需翻译"), "ok");
        showOrigIds.clear();
        draw();
      } catch (e) {
        toast(e.message, "err");
      } finally {
        btn.disabled = false;
        btn.textContent = "✦ 翻译成中文";
      }
    });
    document.getElementById("btnTrendFetch").addEventListener("click", async () => {
      const btn = document.getElementById("btnTrendFetch");
      btn.disabled = true;
      btn.textContent = "抓取中…";
      try {
        const r = await api("/api/trends/fetch", { method: "POST", body: JSON.stringify({ industry }) });
        const res = r.result;
        const trNote = res.auto_translated ? `，自动翻中文 ${res.auto_translated} 条` : "";
        toast(`完成：${res.online_sources}/${res.total_sources} 源在线，新增 ${res.added_items} 条热点${trNote}`, res.online_sources > 0 ? "ok" : "err");
        draw();
      } catch (e) {
        toast(e.message, "err");
      } finally {
        btn.disabled = false;
        btn.textContent = "立即抓取";
      }
    });
    document.getElementById("btnTrendBrief")?.addEventListener("click", async () => {
      const btn = document.getElementById("btnTrendBrief");
      btn.disabled = true; btn.textContent = "生成中…";
      try {
        await api("/api/trends/brief", { method: "POST", body: JSON.stringify({ industry, force: true }) });
        toast("已生成今日行业总览与 3 条推荐选题", "ok");
        draw();
      } catch (e) {
        toast(e.message, "err");
        btn.disabled = false; btn.textContent = "刷新今日选题";
      }
    });
    container.querySelectorAll("[data-tdays]").forEach((b) => b.addEventListener("click", () => { days = b.dataset.tdays; draw(); }));
    container.querySelectorAll("[data-bpick]").forEach((b) =>
      b.addEventListener("click", async () => {
        const p = (data.brief?.picks || [])[Number(b.dataset.bpick)];
        if (!p) return;
        const r = await api("/api/topics", {
          method: "POST",
          body: JSON.stringify({ title: p.title, status: "pending", idea: p.angle || "", outline: p.hook ? `01 钩子：${p.hook}\n02 核心事实：\n03 行动建议：` : "" }),
        });
        toast("已新建选题，跳转到创作编辑台", "ok");
        await refreshSummary();
        navigate("editor", { topicId: r.topic_id, editorMode: "write" });
      })
    );
    container.querySelectorAll("[data-tcat]").forEach((b) => b.addEventListener("click", () => { category = b.dataset.tcat; draw(); }));
    container.querySelectorAll("[data-tsort]").forEach((b) => b.addEventListener("click", () => { sort = b.dataset.tsort; draw(); }));
    document.getElementById("trendSearch").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { kw = e.target.value.trim(); draw(); }
    });
    container.querySelectorAll("[data-torig]").forEach((b) =>
      b.addEventListener("click", async () => {
        const id = Number(b.dataset.torig);
        const it = data.items.find((x) => x.id === id);
        if (!it) return;
        if (it.title_zh) {
          if (showOrigIds.has(id)) showOrigIds.delete(id);
          else showOrigIds.add(id);
          draw();
          return;
        }
        b.disabled = true;
        b.textContent = "翻译中…";
        try {
          const r = await api("/api/trends/translate", { method: "POST", body: JSON.stringify({ item_ids: [id] }) });
          showOrigIds.delete(id);
          toast(r.result?.translated ? "已翻译为中文" : (r.result?.message || "无需翻译"), "ok");
          draw();
        } catch (e) {
          toast(e.message, "err");
          b.disabled = false;
          b.textContent = "译成中文";
        }
      })
    );
    container.querySelectorAll("[data-tbm]").forEach((b) =>
      b.addEventListener("click", async () => {
        await api(`/api/trends/items/${b.dataset.tbm}/bookmark`, { method: "POST", body: JSON.stringify({ is_bookmarked: b.dataset.val === "1" }) });
        draw();
      })
    );
    container.querySelectorAll("[data-tadopt]").forEach((b) =>
      b.addEventListener("click", async () => {
        await api(`/api/trends/items/${b.dataset.tadopt}/adopt`, { method: "POST", body: "{}" });
        toast("已收录到采集仓库！", "ok");
        await refreshSummary();
        draw();
      })
    );
    container.querySelectorAll("[data-tangle]").forEach((b) =>
      b.addEventListener("click", async () => {
        const it = data.items.find((x) => x.id === Number(b.dataset.tangle));
        if (!it.ai_angle?.hooks) {
          const r = await api(`/api/trends/items/${it.id}/angle`, { method: "POST", body: "{}" });
          it.ai_angle = r.ai_angle;
        }
        openTrendDetailModal(it, draw);
      })
    );
    container.querySelectorAll("[data-tdetail]").forEach((b) =>
      b.addEventListener("click", () => {
        const it = data.items.find((x) => x.id === Number(b.dataset.tdetail));
        openTrendDetailModal(it, draw);
      })
    );
  }

  await draw();
}

function openTrendSourcesModal(industry, sources, onCloseReload) {
  openModal({
    title: `行业信源管理 · ${industry}`,
    wide: true,
    bodyHtml: `
      <div class="flex gap-2 mb-3">
        <input class="input" id="newSrcUrl" placeholder="粘贴公开 RSS 链接（例如 https://xxx/feed.xml）" style="flex:1;" />
        <input class="input" id="newSrcName" placeholder="显示名称" style="width:160px;" />
        <button class="btn btn-primary btn-sm" id="btnAddSrc">添加信源</button>
      </div>
      <div>
        ${sources
          .map(
            (s) => `
          <div class="card mb-2" style="padding:10px 12px;">
            <div class="flex justify-between items-center gap-2">
              <div style="min-width:0;flex:1;">
                <div class="fw-600">${esc(s.name)} <span class="badge-pill">${esc(s.origin === "builtin" ? "内置" : s.origin === "ai_discovered" ? "AI 发现" : "自定义")}</span> <span class="badge-pill">${esc(s.source_type)}</span></div>
                <div class="text-xs text-muted mt-2" style="word-break:break-all;">${esc(s.description)} · ${esc(s.url_or_query)}</div>
                ${s.last_error ? `<div class="text-xs mt-2" style="color:var(--viral-text);">上次失败：${esc(s.last_error)}</div>` : ""}
              </div>
              <div class="flex items-center gap-2">
                <span class="badge-pill ${s.status === "online" ? "badge-green" : s.status === "offline" ? "badge-red" : ""}">${s.status === "online" ? `在线 · ${s.item_count}条` : s.status === "offline" ? "离线" : "待抓取"}</span>
                <button class="btn btn-xs" data-srctoggle="${s.id}" data-en="${s.enabled ? 0 : 1}">${s.enabled ? "禁用" : "启用"}</button>
                ${s.origin !== "builtin" ? `<button class="btn btn-xs btn-danger" data-srcdel="${s.id}">删除</button>` : ""}
              </div>
            </div>
          </div>`
          )
          .join("")}
      </div>
    `,
    footHtml: `<button class="btn btn-primary" onclick="closeModal()">完成</button>`,
    onMount() {
      document.getElementById("btnAddSrc").addEventListener("click", async () => {
        try {
          await api("/api/trends/sources", {
            method: "POST",
            body: JSON.stringify({
              industry,
              url_or_query: document.getElementById("newSrcUrl").value.trim(),
              name: document.getElementById("newSrcName").value.trim(),
            }),
          });
          toast("已添加信源", "ok");
          closeModal();
          onCloseReload();
        } catch (e) {
          toast(e.message, "err");
        }
      });
      document.querySelectorAll("[data-srctoggle]").forEach((b) =>
        b.addEventListener("click", async () => {
          await api(`/api/trends/sources/${b.dataset.srctoggle}/toggle`, { method: "POST", body: JSON.stringify({ enabled: b.dataset.en === "1" }) });
          closeModal();
          onCloseReload();
        })
      );
      document.querySelectorAll("[data-srcdel]").forEach((b) =>
        b.addEventListener("click", async () => {
          await api(`/api/trends/sources/${b.dataset.srcdel}/delete`, { method: "POST", body: "{}" });
          closeModal();
          onCloseReload();
        })
      );
    },
  });
}

function openTrendDetailModal(it, reload) {
  const ang = it.ai_angle || {};
  openModal({
    title: "事件详情",
    wide: true,
    bodyHtml: `
      <div class="flex items-center gap-2 mb-2">
        <span class="badge-pill badge-red">热度 ${it.heat_score}</span>
        <span class="badge-pill">${esc(it.source_name)}</span>
        <span class="text-xs text-muted">${esc(it.published_at || "")}</span>
      </div>
      <div class="fw-700" style="font-size:17px;">${esc(it.title_zh || it.title)}</div>
      ${it.title_zh ? `<div class="text-xs text-muted mt-1">原文：${esc(it.title)}</div>` : ""}
      <div class="text-sm text-sub mt-2">${esc(it.summary_zh || it.summary || "")}</div>
      <div class="flex gap-2 mt-3" style="flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" id="btnEvResearch">✦ 一键爆款深研</button>
        <button class="btn btn-sm" id="btnEvAdopt">收录到采集仓库</button>
        <a class="btn btn-sm" href="${esc(it.url)}" target="_blank">打开原链 ↗</a>
      </div>
      ${ang.hooks ? `
      <div class="card mt-3" style="background:#FAFAFB;">
        <div class="fw-700 mb-2">爆款切口与脚本骨架（${esc(ang.mode === "llm" ? "LLM" : "本地规则模板")}）</div>
        <div class="info-box-analysis"><b>为什么值得聊：</b>${esc(ang.why)}</div>
        <div class="fw-600 text-sm mt-3 mb-2">3 个开场钩子</div>
        ${ang.hooks.map((h) => `<div style="padding:5px 0;border-bottom:1px solid var(--border-soft);">${esc(h)}</div>`).join("")}
        <div class="fw-600 text-sm mt-3 mb-2">推荐内容骨架</div>
        ${ang.skeleton.map((sk, i) => `<div style="padding:3px 0;">${i + 1}. ${esc(sk)}</div>`).join("")}
      </div>` : ""}
    `,
    footHtml: `<button class="btn btn-primary" onclick="closeModal()">关闭</button>`,
    onMount() {
      document.getElementById("btnEvResearch").addEventListener("click", async () => {
        try {
          const r = await api("/api/research/run", { method: "POST", body: JSON.stringify({ keyword: it.title.slice(0, 18) }) });
          closeModal();
          navigate("research", { researchReportId: r.report.id });
        } catch (e) {
          toast(e.message, "err");
        }
      });
      document.getElementById("btnEvAdopt").addEventListener("click", async () => {
        await api(`/api/trends/items/${it.id}/adopt`, { method: "POST", body: "{}" });
        toast("已收录到仓库", "ok");
        await refreshSummary();
        reload();
      });
    },
  });
}

/* ==================== 3. 爆款研究（全网/本地深度调研） ==================== */
async function renderResearch(container) {
  let subTab = "arch"; // arch | sources | comments | ledger
  let selTitleIdx = 0;
  let selHookIdx = 0;
  let lastLoadedRepId = null;
  const batchPickUrls = new Set();

  async function draw() {
    const listData = await api("/api/research");
    const reports = listData.reports || [];
    if (!WB.researchReportId && reports.length) WB.researchReportId = reports[0].id;
    let rep = null;
    if (WB.researchReportId) {
      try {
        rep = (await api(`/api/research/${WB.researchReportId}`)).report;
        if (lastLoadedRepId !== rep.id) {
          selTitleIdx = Number(rep.selected_title_idx) || 0;
          selHookIdx = Number(rep.selected_hook_idx) || 0;
          lastLoadedRepId = rep.id;
        }
      } catch {
        WB.researchReportId = null;
      }
    }

    container.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div class="flex items-center gap-2" style="flex-wrap:wrap;">
            <span class="page-title">爆款研究</span>
            <select class="select" id="resHistorySel">
              <option value="">历史 (${reports.length})</option>
              ${reports.map((r) => `<option value="${r.id}" ${r.id === WB.researchReportId ? "selected" : ""}>#${r.id} ${esc(r.keyword)} · ${r.score}分（${esc((r.created_at || "").slice(5, 16))}）</option>`).join("")}
            </select>
            <input class="input" id="resKeywordInput" placeholder="输入关键词（例如：保险、AI、薄肌）" value="${esc(rep?.keyword || "")}" style="width:240px;" />
            <button class="btn btn-primary btn-sm" id="btnRunResearch">✦ 一键深研</button>
          </div>
          <div class="text-xs text-muted">严格相关性防串台 · 接 GitHub 公开开源证据 + Gemini 深度研判</div>
        </div>

        ${rep ? renderReportHtml(rep, subTab, selTitleIdx, selHookIdx, batchPickUrls) : `
        <div class="card empty-state">
          <div class="fw-600 mb-2" style="font-size:15px;color:var(--text);">还没有爆款研究报告</div>
          <div>在上方输入关键词（如 <b>AI</b>、<b>保险</b>、<b>薄肌</b> 或 <b>工作台</b>），点「一键深研」，立刻生成红蓝海破局、开源证据、观众追问、标题×钩子工作台与 4 段式脚本架构。</div>
        </div>`}
      </div>
    `;

    document.getElementById("resHistorySel")?.addEventListener("change", (e) => {
      if (e.target.value) {
        WB.researchReportId = Number(e.target.value);
        lastLoadedRepId = null;
        draw();
      }
    });
    document.getElementById("btnRunResearch").addEventListener("click", async () => {
      const kw = document.getElementById("resKeywordInput").value.trim();
      if (!kw) return toast("请输入研究关键词", "err");
      const btn = document.getElementById("btnRunResearch");
      btn.disabled = true; btn.textContent = "深研中…";
      try {
        const r = await api("/api/research/run", { method: "POST", body: JSON.stringify({ keyword: kw }) });
        WB.researchReportId = r.report.id;
        lastLoadedRepId = r.report.id;
        selTitleIdx = 0; selHookIdx = 0;
        toast(`已生成「${kw}」深研报告（${r.report.score} 分 · ${r.report.mode === "llm" ? "Gemini" : "本地规则"}）`, "ok");
        draw();
      } catch (e) {
        toast(e.message, "err");
        btn.disabled = false; btn.textContent = "✦ 一键深研";
      }
    });
    container.querySelectorAll("[data-rtab]").forEach((b) => b.addEventListener("click", () => { subTab = b.dataset.rtab; draw(); }));
    container.querySelectorAll("[data-tidx]").forEach((b) =>
      b.addEventListener("click", async () => {
        selTitleIdx = Number(b.dataset.tidx);
        if (rep) await api(`/api/research/${rep.id}/select`, { method: "POST", body: JSON.stringify({ selected_title_idx: selTitleIdx }) }).catch(() => {});
        draw();
      })
    );
    container.querySelectorAll("[data-hidx]").forEach((b) =>
      b.addEventListener("click", async () => {
        selHookIdx = Number(b.dataset.hidx);
        if (rep) await api(`/api/research/${rep.id}/select`, { method: "POST", body: JSON.stringify({ selected_hook_idx: selHookIdx }) }).catch(() => {});
        draw();
      })
    );
    container.querySelectorAll("[data-qchk]").forEach((chk) =>
      chk.addEventListener("change", async () => {
        if (!rep) return;
        const qi = Number(chk.dataset.qchk);
        const qs = [...(rep.questions || [])];
        if (qs[qi]) {
          qs[qi] = { ...qs[qi], selected: chk.checked };
          await api(`/api/research/${rep.id}/select`, { method: "POST", body: JSON.stringify({ questions: qs }) }).catch(() => {});
          rep.questions = qs;
        }
      })
    );
    container.querySelectorAll("[data-bimpchk]").forEach((chk) =>
      chk.addEventListener("change", () => {
        const u = chk.dataset.bimpchk;
        if (chk.checked) batchPickUrls.add(u);
        else batchPickUrls.delete(u);
        const btn = document.getElementById("btnBatchImportRes");
        if (btn) {
          btn.disabled = !batchPickUrls.size;
          btn.textContent = batchPickUrls.size ? `批量导入拆解 (${batchPickUrls.size})` : "批量导入拆解";
        }
      })
    );
    document.getElementById("btnBatchImportRes")?.addEventListener("click", async () => {
      if (!rep || !batchPickUrls.size) return;
      const items = (rep.sources || [])
        .filter((s) => batchPickUrls.has(s.url))
        .map((s) => ({ url: s.url, title: s.title, platform: s.platform }));
      try {
        const r = await api("/api/research/batch-import", { method: "POST", body: JSON.stringify({ items }) });
        batchPickUrls.clear();
        toast(`已排队导入拆解 ${r.queued} 条视频（自动下载 + 离线转逐字稿）`, "ok");
        openLogsModal("download");
      } catch (e) {
        toast(e.message, "err");
      }
    });
    document.getElementById("btnCopyTitleHook")?.addEventListener("click", () => {
      if (!rep) return;
      const t = rep.titles_hooks.titles[selTitleIdx] || "";
      const h = rep.titles_hooks.hooks[selHookIdx]?.text || "";
      copyText(`标题：${t}\n\n开场钩子：${h}`);
    });
    document.getElementById("btnCreateFromReport")?.addEventListener("click", async () => {
      const title = rep.titles_hooks.titles[selTitleIdx] || rep.keyword;
      const hook = rep.titles_hooks.hooks[selHookIdx]?.text || "";
      const pickedQs = (rep.questions || []).filter((q) => q.selected).map((q, i) => `${i + 1}. ${q.text}`).join("\n");
      const body = `${hook}\n\n（由「${rep.keyword}」深研报告生成 · 评分 ${rep.score} 分 · 按你的习惯自由改写成真人直拍口语）\n\n` +
        rep.outline.map((o) => `【${o.idx} ${o.title} ${o.range}】\n${o.desc}`).join("\n\n") +
        (pickedQs ? `\n\n【已纳入必答追问】\n${pickedQs}` : "");
      const r = await api("/api/topics", { method: "POST", body: JSON.stringify({ title, research_report_id: rep.id, research_score: rep.score, content_text: body }) });
      await refreshSummary();
      navigate("editor", { topicId: r.topic_id, editorMode: "write" });
    });
  }

  await draw();
}

function renderReportHtml(rep, subTab, selTitleIdx, selHookIdx, batchPickUrls = new Set()) {
  const dims = rep.dims || {};
  const rb = rep.red_blue || { avoid: [], must: [], redlines: [], claims: [] };
  const claims = rb.claims || [];
  const qs = rep.questions || [];
  const th = rep.titles_hooks || { titles: [], hooks: [] };
  const outline = rep.outline || [];
  const ledger = rep.ledger || [];
  const sources = rep.sources || [];
  const biliSources = sources.filter((s) => s.kind === "bilibili");
  const ghCount = sources.filter((s) => s.kind === "github").length;
  const matCount = sources.filter((s) => s.kind === "material" || !s.kind).length;
  const trendCount = sources.filter((s) => s.kind === "trend").length;

  return `
    <!-- Report Top Card -->
    <div class="card mb-3">
      <div class="flex justify-between items-center gap-2" style="flex-wrap:wrap;">
        <div class="flex items-center gap-2" style="flex-wrap:wrap;">
          <span class="badge-pill badge-green" style="font-size:13px;font-weight:700;padding:4px 10px;">${rep.score} 分 · ${esc(rep.verdict)}</span>
          <span class="fw-700" style="font-size:16px;">「${esc(rep.keyword)}」</span>
          <span class="badge-pill ${rep.mode === "llm" ? "badge-green" : "badge-amber"}">${rep.mode === "llm" ? "Gemini 语义研判" : "本地规则"}</span>
        </div>
        <div class="flex gap-2">
          <button class="btn btn-sm" id="btnCopyTitleHook">复制标题+钩子</button>
          <button class="btn btn-primary btn-sm" id="btnCreateFromReport">用所选组合出初稿 →</button>
        </div>
      </div>
      <div class="text-sm text-sub mt-2">${esc(rep.summary)}</div>
      <div class="grid-4 mt-3" style="grid-template-columns:repeat(5,1fr);">
        ${Object.entries(dims)
          .map(
            ([k, v]) => `
          <div>
            <div class="flex justify-between text-xs mb-2"><span>${esc(k)}</span><b>${v}</b></div>
            <div class="dim-bar-track"><div class="dim-bar-fill" style="width:${v}%"></div></div>
          </div>`
          )
          .join("")}
      </div>
    </div>

    <!-- 3 Overview Cards -->
    <div class="grid-3 mb-3">
      <div class="card">
        <div class="fw-700 mb-2">01 · 红蓝海破局</div>
        ${(rb.avoid || []).map((x) => `<div class="text-xs mb-2"><span class="badge-viral">别讲</span>${esc(x)}</div>`).join("")}
        ${(rb.must || []).slice(0, 2).map((x) => `<div class="text-xs mb-2"><span class="badge-pill badge-green" style="margin-right:4px;">必讲</span>${esc(x)}</div>`).join("")}
      </div>
      <div class="card">
        <div class="fw-700 mb-2">02 · 观众必答追问（${qs.filter((q) => q.selected).length}/${qs.length}）</div>
        ${qs.length ? qs.slice(0, 3).map((q) => `<div class="text-xs mb-2">${q.selected ? "☑" : "☐"} ${esc(q.text.slice(0, 68))}</div>`).join("") : `<div class="text-xs text-muted">暂无严格相关评论或反问句，不强行拼凑无关句子。</div>`}
      </div>
      <div class="card">
        <div class="fw-700 mb-2">03 · 硬核账本与核查</div>
        <div class="text-sm fw-600">「${esc(rep.keyword)}」实证来源汇总</div>
        <div class="text-xs text-sub mt-2">• 本地 <b>${matCount}</b> · B站爆款 <b>${biliSources.length}</b> · 热点 <b>${trendCount}</b> · GitHub <b>${ghCount}</b></div>
        <div class="text-xs text-sub mt-2">• 方案对比 <b>${ledger.length}</b> 档 · 正反核查 <b>${claims.length}</b> 条</div>
        <div class="text-xs text-muted mt-2">切到「论点与核查」查看完整表格。</div>
      </div>
    </div>

    ${biliSources.length ? `
    <div class="card mb-3">
      <div class="flex justify-between items-center mb-2">
        <span class="fw-700 text-sm">爆款视觉参考（B站公开高播 · Ego Lite 实抓）</span>
        <span class="text-xs text-muted">${biliSources.length} 条封面参考</span>
      </div>
      <div class="grid-3">
        ${biliSources.slice(0, 6).map((b) => `
          <div class="card" style="padding:8px;">
            ${b.cover ? `<img referrerpolicy="no-referrer" loading="lazy" src="${esc(b.cover)}" alt="" style="width:100%;height:112px;object-fit:cover;border-radius:7px;display:block;margin-bottom:6px;" onerror="this.remove()" />` : ""}
            <div class="fw-600 text-xs" style="min-height:32px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(b.title)}</div>
            <div class="flex justify-between items-center text-xs text-muted mt-2">
              <span>${esc(b.creator)} · ${esc(b.views_text || "")}播</span>
              <a href="${esc(b.url)}" target="_blank" rel="noopener">原链 ↗</a>
            </div>
          </div>`).join("")}
      </div>
    </div>` : ""}

    <!-- 4 Research Sub Tabs -->
    <div class="tab-group mb-3">
      <button class="tab-btn ${subTab === "arch" ? "active" : ""}" data-rtab="arch">爆款架构与钩子</button>
      <button class="tab-btn ${subTab === "sources" ? "active" : ""}" data-rtab="sources">证据与开源 (${sources.length})</button>
      <button class="tab-btn ${subTab === "comments" ? "active" : ""}" data-rtab="comments">评论与追问 (${qs.length})</button>
      <button class="tab-btn ${subTab === "ledger" ? "active" : ""}" data-rtab="ledger">论点与核查 (${claims.length})</button>
    </div>

    ${subTab === "arch" ? `
      <div class="card mb-3" style="background:var(--warn-bg);border-color:var(--warn-border);">
        <div class="fw-700 text-sm mb-2" style="color:var(--warn-text);">△ 避坑红线</div>
        ${rb.redlines.map((r) => `<div class="text-xs" style="color:#92400E;">• ${esc(r)}</div>`).join("")}
      </div>
      <div class="card mb-3">
        <div class="fw-700 mb-2">标题与前 2 秒开场工作台（点击组合）</div>
        <div class="grid-2" style="align-items:stretch;">
          <div class="flex" style="flex-direction:column;">
            <div class="text-xs fw-600 text-muted mb-2">候选标题（3 选 1）</div>
            ${th.titles.map((t, i) => `
              <div class="card mb-2" data-tidx="${i}" style="flex:1;padding:10px 12px;cursor:pointer;border-color:${i === selTitleIdx ? "var(--gold)" : "var(--border)"};background:${i === selTitleIdx ? "rgba(223,186,116,0.14)" : "rgba(18,22,31,0.75)"};">
                <b>${i === selTitleIdx ? "●" : "○"} 0${i + 1}</b> ${esc(t)}
              </div>`).join("")}
          </div>
          <div class="flex" style="flex-direction:column;">
            <div class="text-xs fw-600 text-muted mb-2">前 2 秒开场钩子（3 选 1）</div>
            ${th.hooks.map((h, i) => `
              <div class="card mb-2" data-hidx="${i}" style="flex:1;padding:10px 12px;cursor:pointer;border-color:${i === selHookIdx ? "var(--gold)" : "var(--border)"};background:${i === selHookIdx ? "rgba(223,186,116,0.14)" : "rgba(18,22,31,0.75)"};">
                <span class="badge-pill" style="margin-right:6px;">${esc(h.type)}</span>${i === selHookIdx ? "●" : "○"} ${esc(h.text)}
              </div>`).join("")}
          </div>
        </div>
      </div>
      <div class="card">
        <div class="fw-700 mb-3">推荐爆款口播脚本架构（4 段式）</div>
        <div class="grid-2">
          ${outline.map((o) => `
            <div class="card" style="background:#FAFAFB;">
              <div class="flex justify-between mb-2"><b>${esc(o.idx)} ${esc(o.title)}</b><span class="badge-pill">${esc(o.range)}</span></div>
              <div class="text-sm text-sub">${esc(o.desc)}</div>
              <div class="flex gap-2 mt-2">${(o.tips || []).map((t) => `<span class="badge-pill badge-blue">${esc(t)}</span>`).join("")}</div>
            </div>`).join("")}
        </div>
      </div>
    ` : ""}

    ${subTab === "sources" ? `
      <div class="card">
        <div class="flex justify-between items-center mb-2">
          <span class="text-xs text-muted">勾选 B站 / 外链视频可一键批量导入下载并转写逐字稿</span>
          <button class="btn btn-xs btn-primary" id="btnBatchImportRes" ${batchPickUrls.size ? "" : "disabled"}>${batchPickUrls.size ? `批量导入拆解 (${batchPickUrls.size})` : "批量导入拆解"}</button>
        </div>
        ${sources.length ? sources.map((s) => `
          <div class="feed-card">
            ${(s.kind === "bilibili" && s.url) ? `<input type="checkbox" data-bimpchk="${esc(s.url)}" ${batchPickUrls.has(s.url) ? "checked" : ""} style="flex-shrink:0;cursor:pointer;" />` : ""}
            <div class="feed-body">
              <div class="fw-600">
                <span class="badge-pill ${s.kind === "github" ? "badge-amber" : s.kind === "bilibili" ? "badge-red" : s.kind === "trend" ? "badge-blue" : "badge-green"}">${esc(s.code)}</span>
                ${esc(s.title)}
              </div>
              <div class="feed-meta">
                ${esc(s.platform)} · ${esc(s.creator || "")}
                ${s.kind === "bilibili" ? `· ${esc(s.views_text || "")} 播 ${s.duration ? "· " + esc(s.duration) : ""}` : ""}
                ${s.kind === "github" ? `· ★ ${s.stars} Stars ${s.language ? "· " + esc(s.language) : ""} · 更新 ${esc(s.updated_at || "")}` : ""}
                ${s.kind === "trend" ? `· 热度 ${s.heat}` : ""}
                ${(!s.kind || s.kind === "material") ? `${s.likes ? `· ${fmtLikes(s.likes)}` : ""} · ${s.status === "ready" ? "正文就绪" : "待转写"}` : ""}
              </div>
            </div>
            ${s.material_id
              ? `<button class="btn btn-sm btn-primary" onclick="navigate('editor',{materialId:${s.material_id},editorMode:'transcript'})">查看逐字稿</button>`
              : s.url ? `<a class="btn btn-sm" href="${esc(s.url)}" target="_blank" rel="noopener">打开原链 ↗</a>` : ""}
          </div>`).join("") : `<div class="empty-state">暂无命中样本或开源证据。</div>`}
      </div>
    ` : ""}

    ${subTab === "comments" ? `
      <div class="card">
        <div class="text-xs text-muted mb-2">勾选后会在「用所选组合出初稿」时自动写入初稿「已纳入必答追问」。</div>
        ${qs.length ? qs.map((q, i) => `
          <label style="padding:9px 4px;border-bottom:1px solid var(--border-soft);cursor:pointer;" class="flex justify-between gap-2 items-center">
            <div class="flex gap-2 items-center">
              <input type="checkbox" data-qchk="${i}" ${q.selected ? "checked" : ""} />
              <span><b>0${i + 1}</b> ${esc(q.text)} <span class="text-xs text-muted">（来源：${esc(q.source)}）</span></span>
            </div>
            <span class="text-xs fw-600">${q.likes ? fmtLikes(q.likes) : ""}</span>
          </label>`).join("") : `<div class="empty-state">暂无严格相关的评论或反问样本。</div>`}
      </div>
    ` : ""}

    ${subTab === "ledger" ? `
      <div class="card mb-3">
        <div class="fw-700 mb-2">「${esc(rep.keyword)}」核心方案 / 档位真金白银对比账</div>
        <table class="data-table">
          <thead><tr><th>方案 / 档位</th><th>适用人群</th><th>核心成本与限制</th><th>真实短板</th><th>结论建议</th></tr></thead>
          <tbody>
            ${ledger.map((l) => `<tr><td class="fw-600">${esc(l.plan)}</td><td>${esc(l.audience)}</td><td>${esc(l.cost)}</td><td>${esc(l.shortfall)}</td><td><b>${esc(l.advice)}</b></td></tr>`).join("")}
          </tbody>
        </table>
      </div>
      ${claims.length ? `
      <div class="card">
        <div class="fw-700 mb-2">正反论点与事实交叉核查（${claims.length} 条）</div>
        <table class="data-table">
          <thead><tr><th>关键事实</th><th>支持论点</th><th>反面争议 / 限制</th><th>依据</th></tr></thead>
          <tbody>
            ${claims.map((c) => `<tr><td class="fw-600">${esc(c.fact)}</td><td>${esc(c.support)}</td><td>${esc(c.counter)}</td><td><span class="badge-pill badge-blue">${esc(c.ref || "")}</span></td></tr>`).join("")}
          </tbody>
        </table>
      </div>` : ""}
    ` : ""}
  `;
}

/* ==================== 4. 对标账号 ==================== */
const _creatorsBg = {
  syncAllRunning: false,
  syncingIds: new Set(),
  onDone: null,
};
async function renderCreators(container) {
  let plat = "全部平台";
  let statusTab = "active"; // active | paused
  let kw = "";
  let fullscreenWorks = false;
  let showBuckets = false;
  let showDisliked = false;
  let bioExpanded = false;
  let crSelectMode = false;
  let moreOpen = false;
  const checkedCreatorIds = new Set();
  const checkedWorkIds = new Set();

  function isNonBenchmark(c) {
    return Boolean(c?.is_system_bucket) || c?.name === "我拍的口播";
  }

  function ensureCoverLightbox() {
    let lb = document.getElementById("coverLightbox");
    if (!lb) {
      lb = document.createElement("div");
      lb.id = "coverLightbox";
      lb.className = "cover-lightbox";
      lb.innerHTML = `<img id="coverLightboxImg" src="" referrerpolicy="no-referrer" alt="放大封面" />`;
      lb.addEventListener("click", () => lb.classList.remove("open"));
      document.body.appendChild(lb);
    }
    return lb;
  }

  function openCoverLightbox(src) {
    if (!src) return;
    const lb = ensureCoverLightbox();
    const img = document.getElementById("coverLightboxImg");
    if (img) img.src = src;
    lb.classList.add("open");
  }

  if (!window.__wbLightboxEscBound) {
    window.__wbLightboxEscBound = true;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const lb = document.getElementById("coverLightbox");
        if (lb && lb.classList.contains("open")) {
          e.stopImmediatePropagation();
          lb.classList.remove("open");
        }
        const pop = document.getElementById("crMorePop");
        if (pop) pop.classList.remove("open");
      }
    }, true);
  }
  if (!window.__wbCrMenuCloseBound) {
    window.__wbCrMenuCloseBound = true;
    document.addEventListener("click", () => {
      const pop = document.getElementById("crMorePop");
      if (pop) pop.classList.remove("open");
    });
  }

  function openWorkDetailModal(w, selCr, onAdopted) {
    const tagArr = String(w.tags || "").split(/[,，]/).map((t) => t.trim()).filter(Boolean);
    const covSrc = String(w.cover_path || "").trim();
    const titleTxt = String(w.title || "").trim();
    const descTxt = String(w.description || "").trim();
    const sameCopy = !descTxt || descTxt === titleTxt;
    const copyTxt = sameCopy ? titleTxt : descTxt;
    openModal({
      title: `爆款详情 · ${selCr?.name || ""}`,
      wide: true,
      bodyHtml: `
        <div class="viral-modal-grid">
          <div class="viral-big-cover" id="modalBigCoverBox" title="${covSrc ? "点击全屏放大封面" : ""}">
            ${covSrc
              ? `<img src="${esc(covSrc)}" alt="封面大图" referrerpolicy="no-referrer" onerror="this.remove()" /><span class="viral-zoom-tip">点击全屏放大 ↗</span>`
              : `<span class="text-xs text-muted">暂无封面图</span>`}
          </div>
          <div style="display:flex;flex-direction:column;gap:12px;min-width:0;">
            <div>
              <div class="flex justify-between items-center mb-1">
                <span class="text-xs text-muted fw-600">${sameCopy ? "标题 / 完整文案" : "完整文案 / 简介"}</span>
                <button class="btn btn-xs" id="btnCopyWorkDesc">复制文案</button>
              </div>
              <div class="viral-detail-copy">${esc(copyTxt)}</div>
            </div>
            <div class="flex gap-2" style="flex-wrap:wrap;font-size:12px;">
              <span class="badge-pill badge-red">👍 赞 ${w.likes || 0}</span>
              <span class="badge-pill badge-amber">⭐ 藏 ${w.collects || 0}</span>
              <span class="badge-pill badge-green">↗ 转 ${w.shares || 0}</span>
              <span class="badge-pill">💬 评 ${w.comments_count || 0}</span>
              ${w.views ? `<span class="badge-pill">▶ 播 ${w.views}</span>` : ""}
              ${w.published_at ? `<span class="badge-pill">${esc(String(w.published_at).slice(0, 10))}</span>` : ""}
            </div>
            <div>
              <div class="flex justify-between items-center mb-1">
                <span class="text-xs text-muted fw-600">话题标签（${tagArr.length} 个）</span>
                ${tagArr.length ? `<button class="btn btn-xs" id="btnCopyWorkTags">复制标签</button>` : ""}
              </div>
              <div class="flex gap-2" style="flex-wrap:wrap;">
                ${tagArr.length ? tagArr.map((t) => `<span class="badge-pill badge-amber">#${esc(t)}</span>`).join("") : `<span class="text-xs text-muted">暂无标签</span>`}
              </div>
            </div>
          </div>
        </div>
      `,
      footHtml: `
        ${w.source_url ? `<a class="btn" href="${esc(w.source_url)}" target="_blank" rel="noopener">打开原视频 ↗</a>` : ""}
        ${w.is_adopted ? `<button class="btn" disabled>✓ 已在我的素材库</button>` : `<button class="btn btn-primary" id="btnModalAdoptWork">✓ 放进素材库</button>`}
      `,
      onMount() {
        if (covSrc) {
          document.getElementById("modalBigCoverBox")?.addEventListener("click", () => openCoverLightbox(covSrc));
        }
        document.getElementById("btnCopyWorkDesc")?.addEventListener("click", () => copyText(copyTxt));
        document.getElementById("btnCopyWorkTags")?.addEventListener("click", () => copyText(tagArr.map((t) => "#" + t).join(" ")));
        document.getElementById("btnModalAdoptWork")?.addEventListener("click", async () => {
          const r = await api(`/api/creators/${selCr.id}/adopt-works`, {
            method: "POST",
            body: JSON.stringify({ work_ids: [w.id] }),
          });
          if (r.ok) {
            checkedWorkIds.delete(w.id);
            toast("✓ 已放进「我的素材库」", "ok");
            closeModal();
            if (typeof refreshSummary === "function") await refreshSummary();
            onAdopted?.();
          }
        });
      },
    });
  }

  async function draw() {
    const q = new URLSearchParams({ platform: plat, q: kw, include_buckets: showBuckets ? "1" : "0" });
    const data = await api(`/api/creators?${q.toString()}`);
    const allCreators = data.creators || [];
    const bucketCount = data.bucket_count || 0;
    const lastAutoSync = data.last_auto_sync ? data.last_auto_sync.slice(5, 16) : "待首次运行";
    const activeCount = allCreators.filter((c) => (c.status || "active") !== "paused").length;
    const pausedCount = allCreators.filter((c) => (c.status || "active") === "paused").length;
    const creators = allCreators.filter((c) => {
      const st = (c.status || "active") === "paused" ? "paused" : "active";
      return st === statusTab;
    });

    const fmtNum = (n) => {
      if (n === null || n === undefined || n === "") return "—";
      const v = Number(n);
      if (!Number.isFinite(v) || v <= 0) return "0";
      if (v >= 100000000) return (v / 100000000).toFixed(1) + "亿";
      if (v >= 10000) return (v / 10000).toFixed(1) + "万";
      return String(v);
    };
    const fmtSyncDate = (s) => (s ? `同步 ${String(s).slice(5, 10)}` : "未同步");
    const viralScore = (w) => Number(w.likes || 0) + Number(w.collects || 0) * 2 + Number(w.shares || 0) * 3;
    const sel = creators.find((c) => c.id === WB.selectedCreatorId) || creators[0] || null;
    if (sel) WB.selectedCreatorId = sel.id;
    let works = [];
    let dislikedWorks = [];
    if (sel && !isNonBenchmark(sel)) {
      const worksRes = await api(`/api/creators/${sel.id}/works`);
      const rawWorks = worksRes.works || [];
      dislikedWorks = worksRes.disliked_works || [];
      works = [...rawWorks].sort((a, b) => viralScore(b) - viralScore(a));
    }
    const topWorks = works.slice(0, 5);
    const pendingWorksCount = works.filter((w) => !w.is_adopted).length;
    const maxL = Math.max(0, ...topWorks.map((w) => Number(w.likes || 0)));
    const maxC = Math.max(0, ...topWorks.map((w) => Number(w.collects || 0)));
    const maxS = Math.max(0, ...topWorks.map((w) => Number(w.shares || 0)));
    const plats = ["全部平台", "抖音", "B站", "小红书", "视频号", "YouTube", "公众号", "X"];
    const adoptCount = checkedWorkIds.size;

    container.innerHTML = `
      <div class="page-wrap cr-page-wrap">
        <div class="page-header">
          <div>
            <div class="flex items-center gap-2" style="flex-wrap:wrap;">
              <div class="page-title">对标账号</div>
              <span class="badge-pill badge-green" title="每天凌晨 00:00 自动刷新「监测中」且已填链接的账号">每天 00:00 自动刷新 · 上次 ${esc(lastAutoSync)}</span>
            </div>
            <div class="page-sub">选一位博主查看爆款 Top 5，勾合适的放进「我的素材库」；不想盯但不想删的点「暂停监测」</div>
          </div>
          <div class="cr-head-actions">
            <span class="cr-more-tip">想删除 / 批量管理 →</span>
            <div class="cr-menu-wrap">
              <button class="btn cr-btn-lg" id="btnCrMoreMenu" title="一键抓全部、显示系统分类、批量删除、清空全部">⋯ 更多 ▾</button>
              <div class="cr-menu-pop ${moreOpen ? "open" : ""}" id="crMorePop">
                <button class="cr-menu-item" id="miCrSyncAll"><span>↻ 一键抓全部爆款</span><span class="cr-menu-hint">后台</span></button>
                ${bucketCount ? `<button class="cr-menu-item" id="miCrToggleBuckets">${showBuckets ? "隐藏系统分类" : `显示系统分类 (${bucketCount})`}</button>` : ""}
                <div class="cr-menu-sep"></div>
                <button class="cr-menu-item danger" id="miCrBatchDel" ${creators.length ? "" : "disabled"}>批量删除博主…</button>
                <button class="cr-menu-item danger" id="miCrDelAll" ${allCreators.length ? "" : "disabled"}>清空全部对标…</button>
              </div>
            </div>
            <button class="btn btn-primary cr-btn-lg" id="btnAddCreator">+ 添加博主</button>
          </div>
        </div>

        <div class="filter-bar" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div class="flex items-center gap-2" style="flex-wrap:wrap;">
            <div class="cr-status-tabs">
              <button class="cr-status-tab ${statusTab === "active" ? "active" : ""}" data-cstab="active">监测中 <span class="cr-status-cnt">${activeCount}</span></button>
              <button class="cr-status-tab paused-tab ${statusTab === "paused" ? "active" : ""}" data-cstab="paused">已暂停 <span class="cr-status-cnt">${pausedCount}</span></button>
            </div>
            <div class="tab-group">
              ${plats.map((p) => `<button class="tab-btn ${plat === p ? "active" : ""}" data-cplat="${p}">${p}</button>`).join("")}
            </div>
          </div>
          <input class="input" id="creatorSearch" value="${esc(kw)}" placeholder="搜博主名或备注…" style="width:210px;" />
        </div>

        ${crSelectMode ? `
          <div class="cr-batch-banner">
            <span>已进入批量删除模式：勾选你要移除的博主（已采集进素材库的视频会保留）</span>
            <div class="flex gap-2">
              <button class="btn btn-xs" id="btnCrSelAll">全选本页</button>
              <button class="btn btn-xs btn-danger" id="btnCrDelConfirm" ${checkedCreatorIds.size ? "" : "disabled"}>删除所选 (${checkedCreatorIds.size})</button>
              <button class="btn btn-xs" id="btnCrDelCancel">退出</button>
            </div>
          </div>
        ` : ""}

        ${fullscreenWorks && sel && !isNonBenchmark(sel) ? `
          <div class="card table-scroll" style="padding:14px;">
            <div class="flex justify-between items-center mb-3" style="flex-wrap:wrap;gap:8px;">
              <div>
                <div class="fw-700" style="font-size:16px;">${esc(sel.name)} · 爆款明细表（${works.length} 条）</div>
                <div class="text-xs text-muted mt-1">已入素材库 ${sel.collected_count || 0} 条 · 爆款池待选 ${pendingWorksCount} 条 · 已屏蔽 ${dislikedWorks.length} 条</div>
              </div>
              <div class="flex gap-2">
                <button class="btn btn-sm btn-primary cr-adopt-btn" id="btnAdoptChecked" ${adoptCount ? "" : "disabled"}>✓ 放进素材库 (${adoptCount})</button>
                <button class="btn btn-sm" data-crsync="${sel.id}">↻ 抓爆款</button>
                <button class="btn btn-sm" id="btnExitFullWorks">返回卡片视图</button>
              </div>
            </div>
            <table class="data-table">
              <thead><tr><th>选</th><th>排名</th><th>封面 / 标题</th><th>点赞</th><th>收藏</th><th>分享</th><th>日期</th><th>操作</th></tr></thead>
              <tbody>
                ${works.length ? works.map((w, idx) => {
                  const covSrc = String(w.cover_path || "").trim();
                  return `
                  <tr>
                    <td><input type="checkbox" data-wchk="${w.id}" ${checkedWorkIds.has(w.id) ? "checked" : ""} ${w.is_adopted ? "disabled" : ""} /></td>
                    <td class="fw-700" style="color:var(--gold);">#${idx + 1}</td>
                    <td style="max-width:340px;">
                      <div class="flex items-center gap-2" data-wdetail="${w.id}" style="cursor:pointer;">
                        ${covSrc ? `<img src="${esc(covSrc)}" referrerpolicy="no-referrer" onerror="this.remove()" style="width:44px;height:58px;object-fit:cover;border-radius:6px;flex-shrink:0;border:1px solid rgba(255,255,255,0.1);" alt="封面" />` : `<div style="width:44px;height:58px;border-radius:6px;flex-shrink:0;background:#141923;display:grid;place-items:center;color:var(--gold);border:1px solid rgba(255,255,255,0.1);">▶</div>`}
                        <span class="fw-600" style="font-size:12.5px;line-height:1.35;">${esc(prettyTitle(w.title))}</span>
                      </div>
                    </td>
                    <td style="color:var(--gold);font-weight:700;">${fmtNum(w.likes)}</td>
                    <td>${fmtNum(w.collects)}</td>
                    <td>${fmtNum(w.shares)}</td>
                    <td class="text-xs text-muted">${w.published_at ? esc(w.published_at.slice(0, 10)) : "—"}</td>
                    <td style="white-space:nowrap;">
                      <button class="btn btn-xs" data-wdetail="${w.id}">详情</button>
                      ${w.source_url ? `<a class="btn btn-xs" href="${esc(w.source_url)}" target="_blank" rel="noopener">原片 ↗</a>` : ""}
                      ${w.is_adopted ? "" : `<button class="btn btn-xs btn-danger" data-wdislike="${w.id}" title="下次抓爆款自动跳过该视频">不喜欢</button>`}
                      ${w.is_adopted && w.adopted_material_id ? `<button class="btn btn-xs cr-btn-soft" onclick="navigate('editor',{materialId:${w.adopted_material_id},editorMode:'transcript'})">去仿写</button>` : `<button class="btn btn-xs cr-btn-soft" data-wadopt1="${w.id}">入库</button>`}
                    </td>
                  </tr>`;
                }).join("") : `<tr><td colspan="8" class="text-center text-muted" style="padding:24px;">爆款池暂无视频</td></tr>`}
              </tbody>
            </table>
          </div>
        ` : `
        <div class="creators-grid">
          <div class="card table-scroll" style="padding:0;">
            <table class="data-table">
              <thead><tr>${crSelectMode ? `<th style="width:34px;text-align:center;">选</th>` : ""}<th>创作者</th><th>粉丝 / 总赞</th><th>素材 / 待选</th><th style="text-align:right;">操作</th></tr></thead>
              <tbody>
                ${creators.length ? creators.map((c) => {
                  const isCrChk = checkedCreatorIds.has(c.id);
                  const nonBm = isNonBenchmark(c);
                  const staged = (sel && c.id === sel.id && !nonBm) ? pendingWorksCount : Number(c.staged_count || 0);
                  return `
                  <tr class="${sel && c.id === sel.id ? "row-active" : ""}" style="cursor:pointer;${isCrChk ? "background:rgba(239,68,68,0.10);" : ""}" data-csel="${c.id}" tabindex="0" role="button">
                    ${crSelectMode ? `<td style="text-align:center;" onclick="event.stopPropagation()"><input type="checkbox" class="cr-row-chk" data-crchk="${c.id}" ${isCrChk ? "checked" : ""} /></td>` : ""}
                    <td>
                      <div class="flex items-center gap-2" style="flex-wrap:wrap;">
                        <span class="plat-code" style="display:inline-grid;background:${platColor(c.platform)};flex-shrink:0;">${esc(platCode(c.platform))}</span>
                        <span class="fw-600">${esc(c.name)}</span>
                        ${nonBm ? `<span class="cr-tag-self">${c.is_system_bucket ? "系统分类" : "自有"}</span>` : ""}
                      </div>
                      ${c.ip_location ? `<div class="text-xs text-muted mt-1">${esc(c.ip_location)}</div>` : ""}
                    </td>
                    <td>
                      <div class="fw-600">${fmtNum(c.followers)}</div>
                      <div class="text-xs text-muted" style="white-space:nowrap;">赞 ${fmtNum(c.total_likes)}</div>
                      <div class="text-xs text-muted" style="white-space:nowrap;">${fmtSyncDate(c.followers_updated_at)}</div>
                    </td>
                    <td>
                      <div class="cr-count-stack">
                        <span class="cr-count-pill ${c.collected_count > 0 ? "jade" : ""}">素材 ${c.collected_count || 0}</span>
                        ${!nonBm ? `<span class="cr-count-pill ${staged > 0 ? "gold" : ""}">待选 ${staged}</span>` : ""}
                      </div>
                    </td>
                    <td style="text-align:right;white-space:nowrap;" onclick="event.stopPropagation()">
                      ${nonBm
                        ? `<span class="text-xs text-muted">不参与抓取</span>`
                        : `<button class="btn btn-xs cr-btn-soft" data-crsync="${c.id}" title="抓取该博主最多赞 / 藏 / 转的 5 条爆款">抓爆款</button>`}
                    </td>
                  </tr>`;
                }).join("") : `<tr><td colspan="5" class="text-center text-muted" style="padding:28px;">${statusTab === "paused" ? "还没有已暂停的博主。<br/>不想盯的博主点右侧「⏸ 暂停监测」，就会收来这里，不会堆积也不会删除。" : "没有符合条件的博主"}</td></tr>`}
              </tbody>
            </table>
          </div>

          <div class="flex" style="flex-direction:column;gap:12px;min-width:0;">
            <div class="card">
              ${sel ? (() => {
                const nonBm = isNonBenchmark(sel);
                const bio = String(sel.bio || sel.notes || "").trim();
                const hasLongBio = bio.length > 42 || bio.includes("\n");
                return `
                <div class="flex items-start justify-between mb-2" style="gap:8px;flex-wrap:wrap;">
                  <div style="min-width:0;flex:1;">
                    <div class="fw-700 flex items-center gap-2" style="font-size:17px;flex-wrap:wrap;">
                      <span>${esc(sel.name)}</span>
                      ${sel.ip_location ? `<span class="badge-pill" style="font-size:10.5px;">${esc(sel.ip_location)}</span>` : ""}
                      ${nonBm ? `<span class="cr-tag-self">${sel.is_system_bucket ? "系统归类" : "自有口播"}</span>` : ""}
                      ${(sel.status || "active") === "paused" ? `<span class="badge-pill badge-amber" style="font-size:10.5px;">已暂停监测</span>` : ""}
                    </div>
                    <div class="text-xs text-muted mt-1">${esc(sel.platform)} · ${fmtSyncDate(sel.followers_updated_at)}</div>
                    ${bio ? `
                      <div class="cr-bio-clamp ${bioExpanded ? "expanded" : ""}">${esc(bio)}</div>
                      ${hasLongBio ? `<button class="cr-link-mini" id="btnToggleCrBio">${bioExpanded ? "收起简介" : "展开完整简介"}</button>` : ""}
                    ` : ""}
                  </div>
                  ${!nonBm && dislikedWorks.length > 0 ? `<button class="btn btn-xs btn-danger" id="btnToggleDisliked" title="点击查看或恢复已标记不喜欢的视频">已屏蔽 ${dislikedWorks.length} 条 ${showDisliked ? "▴" : "▾"}</button>` : ""}
                </div>
                ${showDisliked && dislikedWorks.length ? `
                  <div class="card mb-3" style="padding:10px;border:1px dashed rgba(240,128,112,0.45);background:rgba(240,128,112,0.06);">
                    <div class="text-xs fw-600 mb-2" style="color:#F9ACA0;">已屏蔽视频（${dislikedWorks.length} 条，下次抓取自动跳过）</div>
                    ${dislikedWorks.map((dw) => `
                      <div class="flex justify-between items-center gap-2" style="padding:6px 0;border-top:1px solid rgba(255,255,255,0.06);">
                        <span class="text-xs" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(prettyTitle(dw.title))}</span>
                        <button class="btn btn-xs" data-wrestore="${dw.id}">恢复</button>
                      </div>
                    `).join("")}
                  </div>
                ` : ""}
                <div class="grid-4 mb-3" style="gap:8px;">
                  <div class="card" style="padding:9px 6px;text-align:center;"><div class="text-xs text-muted">粉丝数</div><div class="fw-700" style="font-size:16px;">${fmtNum(sel.followers)}</div></div>
                  <div class="card" style="padding:9px 6px;text-align:center;"><div class="text-xs text-muted">总获赞</div><div class="fw-700" style="font-size:16px;color:var(--gold);">${fmtNum(sel.total_likes)}</div></div>
                  <div class="card" style="padding:9px 6px;text-align:center;"><div class="text-xs text-muted">已入素材库</div><div class="fw-700" style="font-size:16px;color:#5CC4A0;">${sel.collected_count || 0}</div><div class="cr-helper-micro">素材库可看</div></div>
                  <div class="card" style="padding:9px 6px;text-align:center;"><div class="text-xs text-muted">爆款池待选</div><div class="fw-700" style="font-size:16px;">${pendingWorksCount}</div><div class="cr-helper-micro">尚未入库</div></div>
                </div>
                <div class="flex items-center justify-between gap-2" style="flex-wrap:wrap;">
                  <div class="flex items-center gap-2" style="flex-wrap:wrap;">
                    ${!nonBm ? `
                      <a class="btn btn-xs cr-btn-soft" href="${esc(creatorHomeUrl(sel))}" target="_blank" rel="noopener">${sel.url ? "主页 ↗" : "搜账号 ↗"}</a>
                      <button class="btn btn-xs cr-btn-soft" id="btnCrDistillConfirm" title="先打开确认弹窗，不会直接扣费">✦ 分析口吻</button>
                      <span class="cr-helper-micro">先确认 · 不直扣费</span>
                      <button class="btn btn-xs cr-btn-soft" id="btnEditCrUrl">编辑链接</button>
                      <button class="btn btn-xs cr-btn-soft" id="btnToggleCrStatus">${(sel.status || "active") === "paused" ? "▶ 恢复监测" : "⏸ 暂停监测"}</button>
                    ` : `<span class="text-xs text-muted">这是内部视频归类，不参与对标抓爆款。</span>`}
                  </div>
                  ${!sel.is_system_bucket ? `<button class="btn btn-xs btn-danger" id="btnDelCreator" title="移除该对标博主（已采集素材会保留）">删除</button>` : ""}
                </div>
                `;
              })() : `<div class="empty-state">左侧选择一位博主</div>`}
            </div>
            ${sel && !isNonBenchmark(sel) ? `
              <div class="card">
                <div class="flex justify-between items-start mb-2" style="flex-wrap:wrap;gap:6px;">
                  <div>
                    <div class="fw-700 text-sm">🔥 爆款 Top 5</div>
                    <div class="text-xs text-muted">热度 = 赞 + 藏×2 + 转×3 · 勾完点右侧金色按钮</div>
                  </div>
                  <div class="flex gap-2" style="flex-wrap:wrap;">
                    <button class="btn btn-xs" data-crsync="${sel.id}">↻ 抓爆款</button>
                    <button class="btn btn-xs" id="btnFullWorks">${works.length > 5 ? `明细表 (${works.length})` : "明细表"}</button>
                    <button class="btn btn-xs btn-primary cr-adopt-btn" id="btnAdoptChecked" ${adoptCount ? "" : "disabled"}>✓ 放进素材库 (${adoptCount})</button>
                  </div>
                </div>
                ${topWorks.length ? `
                  <div class="flex justify-between items-center mb-2 text-xs text-muted" style="flex-wrap:wrap;gap:6px;">
                    <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                      <input type="checkbox" id="chkAllWorks" ${topWorks.some((w) => !w.is_adopted) && topWorks.filter((w) => !w.is_adopted).every((w) => checkedWorkIds.has(w.id)) ? "checked" : ""} /> 全选未入库
                    </label>
                    <span>共 ${works.length} 条缓存</span>
                  </div>
                  <div style="display:flex;flex-direction:column;gap:8px;">
                    ${topWorks.map((w, i) => {
                      const tags = [];
                      if (maxL > 0 && Number(w.likes || 0) === maxL) tags.push('<span class="badge-pill badge-red" style="font-size:10px;padding:1px 6px;">最多赞</span>');
                      if (maxC > 0 && Number(w.collects || 0) === maxC) tags.push('<span class="badge-pill badge-amber" style="font-size:10px;padding:1px 6px;">最多藏</span>');
                      if (maxS > 0 && Number(w.shares || 0) === maxS) tags.push('<span class="badge-pill badge-green" style="font-size:10px;padding:1px 6px;">最多转</span>');
                      const covSrc = String(w.cover_path || "").trim();
                      return `
                      <div class="viral-work-item ${checkedWorkIds.has(w.id) ? "checked" : ""}">
                        <input type="checkbox" data-wchk="${w.id}" ${checkedWorkIds.has(w.id) ? "checked" : ""} ${w.is_adopted ? "disabled" : ""} style="margin-top:4px;cursor:pointer;accent-color:var(--gold);flex-shrink:0;" title="${w.is_adopted ? "已在素材库" : "勾选后可放进我的素材库"}" />
                        <div class="viral-work-cover" data-wdetail="${w.id}" title="点开查看大封面、完整文案和标签" style="width:76px;height:96px;">
                          <span class="viral-rank-no">${i + 1}</span>
                          ${covSrc ? `<img src="${esc(covSrc)}" alt="封面" referrerpolicy="no-referrer" onerror="this.remove()" />` : `<span style="color:var(--gold);font-size:20px;">▶</span>`}
                          <span class="viral-cov-hint">看大图</span>
                        </div>
                        <div style="min-width:0;flex:1;">
                          <div class="fw-600 text-sm" data-wdetail="${w.id}" style="line-height:1.38;margin-bottom:4px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;">${esc(prettyTitle(w.title))}</div>
                          <div class="flex gap-1 mb-1" style="flex-wrap:wrap;font-size:11px;">
                            ${tags.join("")}
                            <span class="badge-pill" title="点赞数">👍 ${fmtNum(w.likes)}</span>
                            <span class="badge-pill" title="收藏数">⭐ ${fmtNum(w.collects)}</span>
                            <span class="badge-pill" title="分享数">↗ ${fmtNum(w.shares)}</span>
                          </div>
                          ${(() => {
                            const wTags = String(w.tags || "").split(/[\s,，]+/).map((t) => t.replace(/^#+/, "").trim()).filter(Boolean);
                            if (!wTags.length) return "";
                            return `<div class="flex gap-1 mb-1" style="flex-wrap:wrap;">${wTags.slice(0, 6).map((t) => `<span class="badge-pill badge-amber" style="font-size:10px;padding:1px 6px;">#${esc(t)}</span>`).join("")}${wTags.length > 6 ? `<span class="text-xs text-muted">+${wTags.length - 6}</span>` : ""}</div>`;
                          })()}
                          <div class="flex justify-between items-center gap-2" style="flex-wrap:wrap;">
                            <span class="text-xs text-muted">${w.published_at ? esc(w.published_at.slice(0, 10)) : ""}</span>
                            <div class="flex gap-1" style="align-items:center;flex-wrap:wrap;">
                              <button class="btn btn-xs cr-btn-soft" data-wdetail="${w.id}">详情</button>
                              ${w.source_url ? `<a class="btn btn-xs cr-btn-soft" href="${esc(w.source_url)}" target="_blank" rel="noopener">原片 ↗</a>` : ""}
                              ${w.is_adopted ? "" : `<button class="btn btn-xs btn-danger" data-wdislike="${w.id}" title="下次抓爆款自动跳过该视频">不喜欢</button>`}
                              ${w.is_adopted && w.adopted_material_id ? `<button class="btn btn-xs cr-btn-soft" onclick="navigate('editor',{materialId:${w.adopted_material_id},editorMode:'transcript'})">去仿写</button>` : `<button class="btn btn-xs cr-btn-soft" data-wadopt1="${w.id}">入库</button>`}
                            </div>
                          </div>
                        </div>
                      </div>`;
                    }).join("")}
                  </div>
                ` : `
                  <div class="cr-empty-guide">
                    ${(sel.collected_count || 0) > 0
                      ? `<strong>「${esc(sel.name)}」已有 ${sel.collected_count} 条视频在「我的素材库」</strong>（之前通过链接直接采集）。<br/>爆款池专门放从主页新挑的 Top 5，点右上角「↻ 抓爆款」即可补进来。`
                      : `爆款池还没有缓存视频。点右上角「↻ 抓爆款」，每次自动从主页筛选 5 条最多赞 / 藏 / 转视频放这里。`}
                  </div>
                `}
              </div>` : ""}
          </div>
        </div>
        `}
      </div>
    `;

    document.getElementById("btnCrMoreMenu")?.addEventListener("click", (e) => {
      e.stopPropagation();
      moreOpen = !moreOpen;
      document.getElementById("crMorePop")?.classList.toggle("open", moreOpen);
    });
    document.getElementById("crMorePop")?.addEventListener("click", (e) => e.stopPropagation());
    document.getElementById("miCrToggleBuckets")?.addEventListener("click", () => { moreOpen = false; showBuckets = !showBuckets; draw(); });
    document.getElementById("miCrBatchDel")?.addEventListener("click", () => {
      moreOpen = false;
      crSelectMode = true;
      checkedCreatorIds.clear();
      draw();
    });
    document.getElementById("miCrDelAll")?.addEventListener("click", async () => {
      moreOpen = false;
      document.getElementById("crMorePop")?.classList.remove("open");
      if (!confirm("确定一键删除全部对标账号吗？\n（已采集进「本地素材大全」的视频会保留，不会删你硬盘文件）")) return;
      const r = await api("/api/creators/batch-delete", { method: "POST", body: JSON.stringify({ delete_all: true }) });
      checkedCreatorIds.clear();
      crSelectMode = false;
      WB.selectedCreatorId = null;
      toast(`✓ 已一键删除 ${r.deleted} 个对标账号`, "ok");
      await refreshSummary();
      draw();
    });
    const syncAllBtn = document.getElementById("miCrSyncAll");
    if (syncAllBtn) {
      if (_creatorsBg.syncAllRunning) {
        syncAllBtn.disabled = true;
        syncAllBtn.innerHTML = `<span>↻ 正在后台抓爆款…</span>`;
      }
      syncAllBtn.addEventListener("click", async () => {
        if (_creatorsBg.syncAllRunning) return;
        moreOpen = false;
        document.getElementById("crMorePop")?.classList.remove("open");
        _creatorsBg.syncAllRunning = true;
        toast("已在后台开始一键抓全部「监测中」博主爆款，切换页面也会继续运行", "ok");
        try {
          const r = await api("/api/creators/sync-all", { method: "POST", body: "{}" });
          if (!r.ok) {
            toast(r.error || "一键抓爆款失败", "err");
          } else {
            const skipHint = r.skipped_missing_url ? `（跳过 ${r.skipped_missing_url} 个未填链接）` : "";
            toast(`✓ 一键抓爆款完成：成功 ${r.synced_ok}/${r.total_targets} · 新增 ${r.added_works} 条 · 更新 ${r.updated_works} 条${skipHint}`, r.synced_ok > 0 || r.total_targets === 0 ? "ok" : "err");
            await refreshSummary();
          }
        } catch (e) {
          toast(e.message || "一键抓爆款出错", "err");
        } finally {
          _creatorsBg.syncAllRunning = false;
          if (WB.page === "creators" && typeof _creatorsBg.onDone === "function") _creatorsBg.onDone();
        }
      });
    }

    document.getElementById("btnToggleCrBio")?.addEventListener("click", () => { bioExpanded = !bioExpanded; draw(); });
    document.getElementById("btnToggleDisliked")?.addEventListener("click", () => { showDisliked = !showDisliked; draw(); });
    container.querySelectorAll("[data-cstab]").forEach((b) =>
      b.addEventListener("click", () => {
        statusTab = b.dataset.cstab;
        WB.selectedCreatorId = null;
        checkedWorkIds.clear();
        showDisliked = false;
        bioExpanded = false;
        draw();
      })
    );
    container.querySelectorAll("[data-wdislike]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        if (!sel) return;
        const wid = Number(btn.dataset.wdislike);
        const r = await api(`/api/creators/${sel.id}/dislike-work`, {
          method: "POST",
          body: JSON.stringify({ work_id: wid, disliked: true }),
        });
        if (r.ok) {
          checkedWorkIds.delete(wid);
          toast(`已标为「不喜欢」（共 ${r.disliked_count} 条），下次抓爆款自动跳过`, "ok");
          draw();
        }
      })
    );
    container.querySelectorAll("[data-wrestore]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        if (!sel) return;
        const wid = Number(btn.dataset.wrestore);
        const r = await api(`/api/creators/${sel.id}/dislike-work`, {
          method: "POST",
          body: JSON.stringify({ work_id: wid, disliked: false }),
        });
        if (r.ok) {
          toast("已恢复，下次抓取爆款会重新参与排名", "ok");
          draw();
        }
      })
    );
    container.querySelectorAll("[data-wchk]").forEach((cb) =>
      cb.addEventListener("change", () => {
        const wid = Number(cb.dataset.wchk);
        if (cb.checked) checkedWorkIds.add(wid);
        else checkedWorkIds.delete(wid);
        const btn = document.getElementById("btnAdoptChecked");
        if (btn) {
          btn.disabled = checkedWorkIds.size === 0;
          btn.textContent = `✓ 放进素材库 (${checkedWorkIds.size})`;
        }
        cb.closest(".viral-work-item")?.classList.toggle("checked", cb.checked);
      })
    );
    document.getElementById("chkAllWorks")?.addEventListener("change", (e) => {
      const pending = (fullscreenWorks ? works : topWorks).filter((w) => !w.is_adopted);
      if (e.target.checked) pending.forEach((w) => checkedWorkIds.add(w.id));
      else pending.forEach((w) => checkedWorkIds.delete(w.id));
      draw();
    });
    document.getElementById("btnAdoptChecked")?.addEventListener("click", async () => {
      if (!sel || !checkedWorkIds.size) return;
      const ids = [...checkedWorkIds];
      const r = await api(`/api/creators/${sel.id}/adopt-works`, {
        method: "POST",
        body: JSON.stringify({ work_ids: ids }),
      });
      if (r.ok) {
        checkedWorkIds.clear();
        toast(`✓ 已放进「我的素材库」共 ${r.adopted} 条${r.already ? `（${r.already} 条此前已在库中）` : ""}`, "ok");
        if (typeof refreshSummary === "function") await refreshSummary();
        draw();
      }
    });
    container.querySelectorAll("[data-wadopt1]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const wid = Number(btn.dataset.wadopt1);
        const r = await api(`/api/creators/${sel.id}/adopt-works`, {
          method: "POST",
          body: JSON.stringify({ work_ids: [wid] }),
        });
        if (r.ok) {
          checkedWorkIds.delete(wid);
          toast("✓ 已放进「我的素材库」", "ok");
          if (typeof refreshSummary === "function") await refreshSummary();
          draw();
        }
      })
    );
    container.querySelectorAll("[data-wdetail]").forEach((el) =>
      el.addEventListener("click", () => {
        const w = works.find((x) => x.id === Number(el.dataset.wdetail));
        if (w) openWorkDetailModal(w, sel, () => draw());
      })
    );
    container.querySelectorAll("[data-cplat]").forEach((b) => b.addEventListener("click", () => { plat = b.dataset.cplat; draw(); }));
    {
      let crTimer = null;
      const crInput = document.getElementById("creatorSearch");
      crInput?.addEventListener("input", (e) => {
        const val = e.target.value;
        const pos = e.target.selectionStart;
        clearTimeout(crTimer);
        crTimer = setTimeout(() => {
          kw = val.trim();
          draw().then(() => {
            const ni = document.getElementById("creatorSearch");
            if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (_) {} }
          });
        }, 220);
      });
    }
    document.getElementById("btnCrDelCancel")?.addEventListener("click", () => {
      crSelectMode = false;
      checkedCreatorIds.clear();
      draw();
    });
    document.getElementById("btnCrSelAll")?.addEventListener("click", () => {
      const allIds = creators.filter((c) => !c.is_system_bucket).map((c) => c.id);
      const allSelected = allIds.length > 0 && allIds.every((id) => checkedCreatorIds.has(id));
      if (allSelected) allIds.forEach((id) => checkedCreatorIds.delete(id));
      else allIds.forEach((id) => checkedCreatorIds.add(id));
      draw();
    });
    container.querySelectorAll("[data-crchk]").forEach((chk) =>
      chk.addEventListener("change", () => {
        const id = Number(chk.dataset.crchk);
        if (chk.checked) checkedCreatorIds.add(id);
        else checkedCreatorIds.delete(id);
        const btn = document.getElementById("btnCrDelConfirm");
        if (btn) { btn.disabled = checkedCreatorIds.size === 0; btn.textContent = `删除所选 (${checkedCreatorIds.size})`; }
        const tr = chk.closest("tr");
        if (tr) tr.style.background = chk.checked ? "rgba(239,68,68,0.10)" : "";
      })
    );
    document.getElementById("btnCrDelConfirm")?.addEventListener("click", async () => {
      const ids = [...checkedCreatorIds];
      if (!ids.length) return;
      if (!confirm(`确定删除选中的 ${ids.length} 个对标账号吗？（已采集进素材库的视频会保留）`)) return;
      const r = await api("/api/creators/batch-delete", { method: "POST", body: JSON.stringify({ ids }) });
      checkedCreatorIds.clear();
      crSelectMode = false;
      WB.selectedCreatorId = null;
      toast(`✓ 已删除 ${r.deleted} 个对标账号`, "ok");
      await refreshSummary();
      draw();
    });
    container.querySelectorAll("[data-csel]").forEach((tr) => tr.addEventListener("click", () => {
      if (crSelectMode) {
        const id = Number(tr.dataset.csel);
        if (checkedCreatorIds.has(id)) checkedCreatorIds.delete(id);
        else checkedCreatorIds.add(id);
        return draw();
      }
      WB.selectedCreatorId = Number(tr.dataset.csel);
      checkedWorkIds.clear();
      showDisliked = false;
      bioExpanded = false;
      draw();
    }));
    container.querySelectorAll("[data-crsync]").forEach((btn) => {
      const cid = Number(btn.dataset.crsync);
      if (_creatorsBg.syncingIds.has(cid)) {
        btn.disabled = true;
        btn.textContent = "抓爆款中…";
      }
      btn.addEventListener("click", async () => {
        if (_creatorsBg.syncingIds.has(cid)) return;
        const origTxt = btn.textContent;
        _creatorsBg.syncingIds.add(cid);
        btn.disabled = true; btn.textContent = "抓爆款中…";
        toast("已在后台开始抓取该博主爆款，切换页面也会继续运行", "ok");
        try {
          const r = await api(`/api/creators/${cid}/sync`, { method: "POST", body: JSON.stringify({ fetch_limit: 5 }) });
          if (!r.ok) {
            toast(r.error || "抓取未完成", "err");
          } else {
            const scanHint = r.scanned_works ? `扫描 ${r.scanned_works} 条 → ` : "";
            toast(`✓ 抓取爆款完成：${scanHint}精选 ${r.seen_works} 条（新增 ${r.added_works} / 更新 ${r.updated_works || 0}）· 粉丝 ${r.followers ?? "—"} · 总赞 ${r.total_likes ?? "—"}`, "ok");
            await refreshSummary();
          }
        } catch (e) { toast(e.message, "err"); }
        finally {
          _creatorsBg.syncingIds.delete(cid);
          if (WB.page === "creators" && typeof _creatorsBg.onDone === "function") {
            _creatorsBg.onDone();
          } else if (btn && btn.isConnected) {
            btn.disabled = false; btn.textContent = origTxt;
          }
        }
      });
    });
    _creatorsBg.onDone = () => { if (WB.page === "creators") draw(); };
    document.getElementById("btnFullWorks")?.addEventListener("click", () => { fullscreenWorks = true; draw(); });
    document.getElementById("btnExitFullWorks")?.addEventListener("click", () => { fullscreenWorks = false; draw(); });
    document.getElementById("btnEditCrUrl")?.addEventListener("click", () => {
      openModal({
        title: `编辑链接 · ${sel.name}`,
        bodyHtml: `
          <label class="text-sm fw-600">账号主页链接</label>
          <input class="input w-full mt-2" id="editCrUrlInput" value="${esc(sel.url || "")}" placeholder="https://www.douyin.com/user/..." />
          <div class="cr-modal-tip">填好后，点「抓爆款」会自动去这个主页挑 Top 5。</div>
          <label class="text-sm fw-600 mt-3" style="display:block;">备注（选填）</label>
          <input class="input w-full mt-2" id="editCrNotesInput" value="${esc(sel.notes || "")}" />
        `,
        footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnSaveCrUrl">保存</button>`,
        onMount() {
          document.getElementById("btnSaveCrUrl").addEventListener("click", async () => {
            await api(`/api/creators/${sel.id}/update`, {
              method: "POST",
              body: JSON.stringify({
                url: document.getElementById("editCrUrlInput").value.trim(),
                notes: document.getElementById("editCrNotesInput").value.trim(),
              }),
            });
            closeModal();
            toast("已保存账号主页链接", "ok");
            draw();
          });
        },
      });
    });
    document.getElementById("btnCrDistillConfirm")?.addEventListener("click", () => {
      if (!sel) return;
      openModal({
        title: `分析口吻 · ${sel.name}`,
        bodyHtml: `
          <div style="font-size:13px;line-height:1.7;color:var(--text-sub);">
            <p>这里会整理 <b style="color:#F7F2E8;">${esc(sel.name)}</b> 的常用句式、开头钩子和口头禅。</p>
            <p style="margin-top:8px;">打开此弹窗<b style="color:#5CC4A0;">不会直接扣费</b>；点下方「确认开始分析」才会生成。</p>
            <div class="card mt-3" style="padding:10px 12px;font-size:12px;">
              当前素材库已有：<b>${sel.collected_count || 0} 条</b>（建议 ≥ 5 条再分析，口吻更准）
            </div>
          </div>
        `,
        footHtml: `<button class="btn" onclick="closeModal()">先不了</button><button class="btn btn-primary" id="btnConfirmDistillRun">确认开始分析</button>`,
        onMount() {
          document.getElementById("btnConfirmDistillRun")?.addEventListener("click", () => {
            closeModal();
            distillCreatorVoice(sel.id, sel.name || "对标博主");
          });
        },
      });
    });
    document.getElementById("btnToggleCrStatus")?.addEventListener("click", async () => {
      const next = (sel.status || "active") === "paused" ? "active" : "paused";
      await api(`/api/creators/${sel.id}/update`, { method: "POST", body: JSON.stringify({ status: next }) });
      toast(next === "paused"
        ? `已将「${sel.name}」移到「已暂停」，每天 00:00 不再自动抓`
        : `已恢复监测「${sel.name}」，已移回「监测中」`, "ok");
      WB.selectedCreatorId = null;
      draw();
    });
    document.getElementById("btnDelCreator")?.addEventListener("click", async () => {
      if (!confirm(`确定删除对标博主「${sel.name}」吗？\n（只会移除博主记录，已采集的视频素材会保留）`)) return;
      await api(`/api/creators/${sel.id}/delete`, { method: "POST", body: "{}" });
      WB.selectedCreatorId = null;
      await refreshSummary();
      toast(`已删除博主：${sel.name}`, "ok");
      draw();
    });
    document.getElementById("btnAddCreator").addEventListener("click", () => {
      openModal({
        title: "添加博主",
        bodyHtml: `
          <label class="text-sm fw-600">博主昵称</label>
          <input class="input w-full mt-2" id="crName" placeholder="例如：某对标博主名称" />
          <label class="text-sm fw-600 mt-3" style="display:block;">平台</label>
          <select class="select w-full mt-2" id="crPlat"><option>抖音</option><option>B站</option><option>小红书</option><option>视频号</option><option>YouTube</option><option>公众号</option><option>X</option></select>
          <label class="text-sm fw-600 mt-3" style="display:block;">主页链接（选填）</label>
          <input class="input w-full mt-2" id="crUrl" placeholder="粘贴抖音 / 小红书分享链接或网址" />
          <div class="cr-modal-tip">💡 <b>怎么拿链接：</b>打开 App 进博主主页 → 右上角「分享」→「复制链接」直接粘贴。<br/>暂时没有也行，保存后点详情卡里的「搜账号 ↗」再补。</div>
          <label class="text-sm fw-600 mt-3" style="display:block;">备注（选填）</label>
          <input class="input w-full mt-2" id="crNotes" placeholder="例如：学习他的开头反差和短句节奏" />
        `,
        footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnSaveCr">保存</button>`,
        onMount() {
          document.getElementById("btnSaveCr").addEventListener("click", async () => {
            try {
              const r = await api("/api/creators", {
                method: "POST",
                body: JSON.stringify({
                  name: document.getElementById("crName").value.trim(),
                  platform: document.getElementById("crPlat").value,
                  url: document.getElementById("crUrl").value.trim(),
                  notes: document.getElementById("crNotes").value.trim(),
                }),
              });
              WB.selectedCreatorId = r.creator_id;
              statusTab = "active";
              closeModal();
              await refreshSummary();
              draw();
            } catch (e) {
              toast(e.message, "err");
            }
          });
        },
      });
    });
    wireMaterialCardButtons(container, draw);
  }

  await draw();
}

function creatorHomeUrl(c) {
  const raw = String(c?.url || "").trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  const kw = encodeURIComponent(String(c?.name || "").replace(/（.*?）/g, "").trim());
  const p = String(c?.platform || "");
  if (p === "B站") return `https://search.bilibili.com/upuser?keyword=${kw}`;
  if (p === "小红书") return `https://www.xiaohongshu.com/search_result?keyword=${kw}&type=51`;
  if (p === "YouTube") return `https://www.youtube.com/results?search_query=${kw}`;
  if (p === "X") return `https://x.com/search?q=${kw}&f=user`;
  return `https://www.douyin.com/search/${kw}?type=user`;
}

/* ==================== 5. 采集仓库 ==================== */
async function renderArchive(container) {
  let tab = "all"; // all | pending | deleted
  let sortBy = "time"; // time | likes
  let author = "全部作者";
  let ctype = "全部形式";
  let kw = "";
  let tagFilter = "";
  let page = 1;
  let batchMode = false;
  let remixOpen = false;
  let remixMax = false;
  let filtersExpanded = false;
  let listMin = false;
  let detailMin = false;
  let remixMode = "split"; // split | write
  let origMin = false;
  let allTopics = [];
  const checkedIds = new Set();
  if (typeof refreshSummary === "function") {
    try { await refreshSummary(); } catch (_) {}
  }

  function _archNoteKey(mid) {
    return `wb_arch_body_${mid}`;
  }
  function _archEnsureSelPop() {
    let pop = document.getElementById("archSelPop");
    if (pop) return pop;
    pop = document.createElement("div");
    pop.id = "archSelPop";
    pop.className = "arch-sel-pop";
    pop.innerHTML = `<button type="button" class="p-imp" id="archPopImp">导入正文 ↑</button><button type="button" class="p-rep" id="archPopRep">替换正文</button><button type="button" class="p-x" id="archPopX">×</button>`;
    document.body.appendChild(pop);
    const hide = () => pop.classList.remove("show");
    pop.querySelector("#archPopX").addEventListener("click", hide);
    document.addEventListener("mousedown", (e) => {
      if (!pop.contains(e.target) && !e.target.closest("#archTransFrame, #archStaticBody, #archRemixOrig")) hide();
    });
    window.addEventListener("scroll", hide, true);
    return pop;
  }
  _archEnsureSelPop();

  function _archEnsureCtxMenu() {
    let cm = document.getElementById("archCtxMenu");
    if (cm) return cm;
    cm = document.createElement("div");
    cm.id = "archCtxMenu";
    cm.className = "arch-ctx-menu";
    cm.innerHTML = `<button type="button" class="danger" id="archCtxDel">🗑 删除选中文字</button><button type="button" id="archCtxCopy">复制选中文字</button><button type="button" id="archCtxCut">剪切选中文字</button>`;
    document.body.appendChild(cm);
    const hide = () => cm.classList.remove("show");
    document.addEventListener("mousedown", (e) => { if (!cm.contains(e.target)) hide(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
    return cm;
  }
  _archEnsureCtxMenu();

  function _archStripTimestamps(txt) {
    return String(txt || "")
      .replace(/^\s*[-*•]?\s*`?\[\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–~]\s*\d{1,2}:\d{2}(?::\d{2})?)?\s*\]`?\s*/gm, "")
      .replace(/^\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–~]\s*\d{1,2}:\d{2}(?::\d{2})?)?\s+/gm, "")
      .replace(/^\s*\d{1,2}:\d{2}(?::\d{2})?\s*$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  async function _archLoadTopics() {
    // 开源版锁定了 /api/topics，跳过请求以免打开素材大全产生 403 报错
    allTopics = [];
  }

  async function draw(opts = {}) {
    const keepScroll = opts.keepScroll !== false;
    const prevScrolls = keepScroll ? [...container.querySelectorAll(".dual-col-scroll")].map((el) => el.scrollTop) : [0, 0];
    const prevMainScroll = keepScroll ? container.scrollTop : 0;
    const q = new URLSearchParams({
      tab,
      sort: sortBy,
      platform: WB.platformFilter,
      creator_name: author,
      content_type: ctype,
      q: tagFilter ? `${kw ? kw + " " : ""}${tagFilter}` : kw,
      page: String(page),
      page_size: "20",
    });
    const data = await api(`/api/materials?${q.toString()}`);
    // P0: 筛选/切换标签后若当前选中作品已不在筛选结果中，自动切换或清空，杜绝误删误操作！
    const validIds = new Set((data.items || []).map((x) => x.id));
    for (const cid of [...checkedIds]) { if (!validIds.has(cid)) checkedIds.delete(cid); }
    if (WB.selectedArchiveId && !validIds.has(WB.selectedArchiveId)) {
      WB.selectedArchiveId = data.items.length ? data.items[0].id : null;
    } else if (!WB.selectedArchiveId && data.items.length) {
      WB.selectedArchiveId = data.items[0].id;
    }
    let detail = null;
    if (WB.selectedArchiveId) {
      try {
        detail = await api(`/api/materials/${WB.selectedArchiveId}`);
      } catch {
        WB.selectedArchiveId = null;
      }
    }
    const platSide = WB.summary?.platform_sidebar || [];
    const platCountMap = new Map(platSide.map((p) => [p.name, Number(p.count || 0)]));
    const orderedPlats = ["抖音", "B站", "小红书", "YouTube", "公众号", "视频号", "X"].map((name) => ({
      name,
      count: platCountMap.has(name) ? platCountMap.get(name) : 0,
    }));
    const totalAllPlats = WB.summary?.total ?? data.total;
    const allChecked = data.items.length > 0 && data.items.every((m) => checkedIds.has(m.id));
    const latestScrolls = keepScroll ? [...container.querySelectorAll(".dual-col-scroll")].map((el) => el.scrollTop) : [0, 0];
    const restoreScrolls = latestScrolls.length ? latestScrolls : prevScrolls;
    const restoreMain = keepScroll ? (container.scrollTop || prevMainScroll) : 0;

    if (!allTopics.length) await _archLoadTopics();
    const thoughtNote = (detail?.notes || []).find((n) => n.type === "thought");
    const curMat = detail?.material || null;
    const savedBody = curMat
      ? (localStorage.getItem(_archNoteKey(curMat.id)) ?? (thoughtNote?.comment_text || ""))
      : "";
    const curOrigTxt = curMat ? (curMat.transcript_corrected_text || curMat.transcript_text || "暂无逐字稿正文").trim() : "请选择一条视频…";
    const curBodyLen = savedBody.replace(/\s+/g, "").length;
    const parseArchTags = (raw) => String(raw || "").split(/[,，\s#＃]+/).map((s) => s.trim()).filter(Boolean);
    const tagCountMap = new Map();
    (data.items || []).forEach((it) => parseArchTags(it.tags).forEach((t) => tagCountMap.set(t, (tagCountMap.get(t) || 0) + 1)));
    const topArchTags = [...tagCountMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
    const savedW1 = Number(localStorage.getItem("wb_arch_w1") || 0);
    const savedW2 = Number(localStorage.getItem("wb_arch_w2") || 0);
    const savedTopPct = Number(localStorage.getItem("wb_arch_top_pct") || 56);
    const boardCls = `arch-board${remixOpen ? " remix-open" : ""}${remixMax ? " remix-max" : ""}${filtersExpanded ? " filters-expanded" : ""}`;

    container.innerHTML = `
      <div class="${boardCls}" id="archBoard">
        <div class="dual-col arch-col-list${listMin ? " arch-min" : ""}" id="archColList" style="${savedW1 && !listMin ? `width:${savedW1}px;` : ""}">
          <div class="dual-col-head">
            <div class="flex justify-between items-center mb-1" style="gap:6px;flex-wrap:nowrap;">
              <div class="flex items-center gap-2" style="min-width:0;overflow:hidden;">
                <span class="page-title arch-vtitle" style="font-size:17px;white-space:nowrap;flex-shrink:0;">本地视频素材大全</span>
                <span class="text-xs text-muted arch-hide-min" style="white-space:nowrap;">${data.total} 篇 · ${esc(WB.platformFilter)}</span>
              </div>
              <div class="flex items-center gap-1" style="flex-shrink:0;">
                <button type="button" class="arch-win-btn arch-toggle-filters-btn arch-hide-min" id="btnArchToggleFilters" style="width:auto;padding:0 7px;font-size:11px;white-space:nowrap;" title="展开/收起筛选条">${filtersExpanded ? "收起 ▴" : "筛选 ▾"}</button>
                <button type="button" class="arch-win-btn" id="btnArchMinList" title="${listMin ? "展开列表" : "缩小成细条腾位置"}">${listMin ? "＋" : "－"}</button>
              </div>
            </div>
            <div class="arch-filter-body arch-hide-min">
            <div class="flex gap-1 mb-2 arch-hide-min" style="flex-wrap:wrap;">
              <button class="btn btn-xs ${sortBy === "time" ? "btn-primary" : ""}" id="btnArchSortTime">🕒 按时间</button>
              <button class="btn btn-xs ${sortBy === "likes" ? "btn-primary" : ""}" id="btnArchSortLikes">🔥 按点赞</button>
              <button class="btn btn-xs ${tab === "all" ? "btn-primary" : ""}" data-atab="all">全部</button>
              <button class="btn btn-xs ${tab === "pending" ? "btn-primary" : ""}" data-atab="pending">待转写</button>
              <button class="btn btn-xs ${tab === "failed" ? "btn-primary" : ""}" data-atab="failed">下载失败</button>
              <button class="btn btn-xs ${tab === "deleted" ? "btn-primary" : ""}" data-atab="deleted">已删除</button>
              <button class="btn btn-xs" onclick="openLogsModal()">任务队列</button>
              <button class="btn btn-xs btn-primary" onclick="openCollectModal()">+ 立即采集</button>
            </div>
            <div class="flex gap-1 mb-2 arch-hide-min" style="flex-wrap:wrap;">
              <button class="btn btn-xs ${WB.platformFilter === "全部平台" ? "btn-primary" : ""}" data-archplat="全部平台">全部平台 (${totalAllPlats})</button>
              ${orderedPlats.map((p) => `<button class="btn btn-xs ${WB.platformFilter === p.name ? "btn-primary" : ""}" data-archplat="${esc(p.name)}">${esc(p.name)} (${p.count})</button>`).join("")}
            </div>
            ${(topArchTags.length || tagFilter) ? `
            <div class="arch-tag-bar mb-2 arch-hide-min">
              <button type="button" class="arch-tag-chip ${!tagFilter ? "active" : ""}" data-archtag="">全部标签</button>
              ${tagFilter && !tagCountMap.has(tagFilter) ? `<button type="button" class="arch-tag-chip active" data-archtag="${esc(tagFilter)}">#${esc(tagFilter)} ×</button>` : ""}
              ${topArchTags.map(([t, n]) => `<button type="button" class="arch-tag-chip ${tagFilter === t ? "active" : ""}" data-archtag="${esc(t)}">#${esc(t)} ${n}</button>`).join("")}
            </div>` : ""}
            <div class="flex gap-2 mb-2 arch-hide-min">
              <input class="input" id="archSearch" value="${esc(kw)}" placeholder="搜索标题或作者…" style="flex:1;min-width:120px;" />
              <select class="select" id="archAuthor"><option>全部作者</option>${(data.authors || []).map((a) => `<option ${a === author ? "selected" : ""}>${esc(a)}</option>`).join("")}</select>
              <select class="select" id="archType"><option>全部形式</option><option ${ctype === "视频" ? "selected" : ""}>视频</option><option ${ctype === "图文" ? "selected" : ""}>图文</option></select>
            </div>
            <div class="flex justify-between items-center gap-2 arch-hide-min" style="padding-top:4px;border-top:1px dashed var(--border);">
              ${batchMode ? `
                <label class="flex items-center gap-2 text-xs text-sub" style="cursor:pointer;">
                  <input type="checkbox" id="archCheckAll" ${allChecked ? "checked" : ""} />
                  <span>全选本页 (${checkedIds.size}/${data.items.length})</span>
                </label>` : `<span class="text-xs text-muted">点任意视频即刻在右侧自动播放</span>`}
              <div class="flex gap-2" style="flex-wrap:wrap;">
                ${tab !== "deleted" ? `<button class="btn btn-xs" id="btnBatchRefreshMetrics" ${data.items.length ? "" : "disabled"} style="border-color:rgba(223,186,116,0.5);background:rgba(223,186,116,0.12);color:#DFBA74;font-weight:600;" title="依次更新本页有原文链接视频的最新赞/评/藏/转，并自动补齐缺失封面">↻ 一键更新数据</button>` : ""}
                <button class="btn btn-xs btn-danger" id="btnBatchDel">${batchMode ? (checkedIds.size ? `${tab === "deleted" ? "彻底删除选中" : "确认删除选中"} (${checkedIds.size})` : "退出选择") : (tab === "deleted" ? "彻底删除选中" : "一键删除选中")}</button>
                <button class="btn btn-xs btn-danger" id="btnOneClickClear" ${data.items.length ? "" : "disabled"}>${tab === "deleted" ? "一键清空回收站" : "一键删除本页"}</button>
                ${tab !== "deleted" ? `<button class="btn btn-xs btn-danger" id="btnOneClickClearAll" ${data.total ? "" : "disabled"} title="将本地素材大全全部移入回收站（可恢复，不删硬盘原视频）">一键删除全部</button>` : ""}
                ${batchMode ? `<button class="btn btn-xs" id="btnClearChecks">取消</button>` : ""}
              </div>
            </div>
            </div>
          </div>
          <div class="dual-col-scroll">
            ${data.items.length ? data.items.map((m) => {
              const isChk = checkedIds.has(m.id);
              const isSel = m.id === WB.selectedArchiveId;
              const isDel = tab === "deleted" || m.is_deleted === 1;
              const borderStyle = (isChk || isDel)
                ? ""
                : (isSel ? "border-color:#DFBA74;" : "");
              return `
              <div class="feed-card ${(isChk || isDel) ? "is-del-mark" : ""}" style="cursor:pointer;display:flex;flex-direction:column;align-items:stretch;gap:8px;${borderStyle}" data-asel="${m.id}" tabindex="0" role="button" title="${batchMode ? "点击勾选/取消删除" : "点击立刻播放并查看详情"}">
                <div style="display:flex;align-items:flex-start;gap:10px;min-width:0;width:100%;">
                  ${batchMode ? `<input type="checkbox" class="arch-chk" data-chk="${m.id}" ${isChk ? "checked" : ""} onclick="event.stopPropagation()" style="flex-shrink:0;cursor:pointer;width:16px;height:16px;margin-top:4px;accent-color:#DC4437;" />` : ""}
                  ${thumbHtml(m, "width:84px;height:54px;flex-shrink:0;")}
                  <div class="feed-body" style="flex:1;min-width:0;">
                    <div class="fw-600" style="font-size:13px;line-height:1.4;word-break:break-word;${(isChk || isDel) ? "color:#FBC7C1;" : ""}" title="${esc(m.title)}">${esc(prettyTitle(m.title))}</div>
                    <div class="feed-meta" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px;">
                      ${isDel ? `<span style="padding:1px 6px;border-radius:999px;background:rgba(220,68,55,0.18);border:1px solid rgba(220,68,55,0.4);color:#F6A096;font-weight:700;font-size:10.5px;">已删除</span>` : ""}
                      ${isChk && !isDel ? `<span style="padding:1px 6px;border-radius:999px;background:rgba(220,68,55,0.18);border:1px solid rgba(220,68,55,0.4);color:#F6A096;font-weight:700;font-size:10.5px;">待删除</span>` : ""}
                      <span>${esc(m.platform)} · ${esc(m.creator_name)} · ${m.status === "ready" ? `<span style="color:#6EE7B7;">正文就绪</span>` : m.status === "failed" ? `<span style="color:#F87171;font-weight:700;">下载失败</span>` : m.status === "downloading" ? `<span style="color:#60A5FA;">下载中…</span>` : "待转写"}</span>
                      ${(m.created_at || m.published_at) ? `<span style="padding:1px 6px;border-radius:6px;background:rgba(92,196,160,0.16);border:1px solid rgba(92,196,160,0.42);color:#6EE7B7;font-weight:700;font-size:11px;font-variant-numeric:tabular-nums;">🕒 ${esc((m.created_at || m.published_at).slice(5, 16))}</span>` : ""}
                    </div>
                    <div class="flex items-center gap-2 mt-1" style="flex-wrap:wrap;font-size:11px;color:var(--text-muted);font-variant-numeric:tabular-nums;">
                      <span style="color:${(m.platform === "B站" ? (m.views || m.likes) : m.likes) ? "#F59E8C" : "var(--text-muted)"};font-weight:${(m.platform === "B站" ? (m.views || m.likes) : m.likes) ? "600" : "400"};">${m.platform === "B站" ? `▶ ${(fmtLikes(m.views || m.likes) || "0").replace(/\s*赞$/, "")} 播放` : `♥ ${fmtLikes(m.likes) || "0 赞"}`}</span>
                      <span>💬 评 ${m.comments_count || 0}</span>
                      <span>⭐ 藏 ${m.collects || 0}</span>
                      <span>↗ 转 ${m.shares || 0}</span>
                    </div>
                    <div class="arch-tag-bar">
                      ${parseArchTags(m.tags).map((tg, ti) => `<span class="arch-m-tag ${ti === 0 ? "is-first" : ""}" data-archtag="${esc(tg)}" onclick="event.stopPropagation()" style="cursor:pointer;" title="点标签筛选">#${esc(tg)}</span>`).join("")}
                      <button type="button" class="arch-m-tag-add" data-arch-addtag="${m.id}" data-curtags="${esc(m.tags || "")}" onclick="event.stopPropagation()">+ 标签</button>
                    </div>
                    ${m.source_url
                      ? `<div style="margin-top:3px;font-size:11px;color:#7EA7E8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">原文：<a href="${esc(m.source_url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:#93C5FD;text-decoration:none;">${esc(m.source_url)}</a></div>`
                      : `<div style="margin-top:3px;font-size:11px;color:var(--text-muted);opacity:0.65;">暂无原文链接</div>`}
                  </div>
                </div>
                <div class="feed-actions" style="display:flex;flex-wrap:wrap;gap:6px;padding-top:6px;border-top:1px dashed rgba(255,255,255,0.06);width:100%;">
                  ${tab === "deleted"
                    ? `<button class="btn btn-xs" data-restore="${m.id}" onclick="event.stopPropagation()">恢复</button>
                       <button class="btn btn-xs btn-danger" data-harddel="${m.id}" data-title="${esc(prettyTitle(m.title))}" onclick="event.stopPropagation()">彻底删</button>`
                    : `<button class="btn btn-xs" data-refresh-metrics="${m.id}" data-title="${esc(prettyTitle(m.title))}" onclick="event.stopPropagation()" style="border-color:rgba(223,186,116,0.5);background:rgba(223,186,116,0.12);color:#DFBA74;font-weight:600;">↻ 更新数据</button>
                       <button class="btn btn-xs" data-retrans="${m.id}" data-title="${esc(prettyTitle(m.title))}" onclick="event.stopPropagation()" style="${(m.status !== "ready" || !m.has_video) ? "border-color:rgba(245,158,11,0.65);background:rgba(245,158,11,0.18);color:#FDE68A;font-weight:700;" : ""}" title="${m.has_video ? "重新离线转写逐字稿" : "重新下载视频并转写逐字稿（补齐播放器与逐字稿）"}">↻ 重抓逐字稿</button>
                       ${m.source_url ? `<a class="btn btn-xs" href="${esc(m.source_url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="border-color:rgba(96,165,250,0.45);background:rgba(96,165,250,0.10);color:#93C5FD;" title="打开原视频链接">原文 ↗</a>` : ""}
                       ${m.has_video ? `<a class="btn btn-xs" href="/api/media?path=${encodeURIComponent(m.video_path)}&download=1" download onclick="event.stopPropagation()" title="下载原视频到电脑">下载本地</a>` : ""}
                       <button class="btn btn-xs btn-primary" data-arch-open-remix="${m.id}" onclick="event.stopPropagation()">二次创作</button>
                       <button class="btn btn-xs btn-danger" data-rowdel="${m.id}" data-title="${esc(prettyTitle(m.title))}" onclick="event.stopPropagation()">删除</button>`}
                </div>
              </div>`;
            }).join("") : `<div class="empty-state">无匹配记录。</div>`}
            <div class="flex justify-between items-center mt-2 text-xs text-muted">
              <span>第 ${page} 页 · 共 ${data.total} 条</span>
              <div class="flex gap-2">
                <button class="btn btn-xs" ${page <= 1 ? "disabled" : ""} id="btnPrevPage">上一页</button>
                <button class="btn btn-xs" ${page * 20 >= data.total ? "disabled" : ""} id="btnNextPage">下一页</button>
              </div>
            </div>
          </div>
        </div>

        <div class="arch-resizer-v" id="archResV1" title="按住左右拖动调整列表与详情宽度"></div>

        <div class="dual-col arch-col-detail${detailMin ? " arch-min" : ""}" id="archColDetail" style="${savedW2 && !detailMin && remixOpen ? `flex:0 0 ${savedW2}px;width:${savedW2}px;` : ""}">
          <div class="dual-col-head flex justify-between items-center" style="gap:6px;">
            <span class="fw-700 arch-vtitle">作品详情</span>
            <div class="flex gap-2 items-center">
              ${curMat ? `<button class="btn btn-xs btn-primary arch-hide-min" id="btnArchDetailOpenRemix">二次创作 →</button>` : ""}
              ${curMat?.source_url ? `<a class="btn btn-xs arch-hide-min" href="${esc(curMat.source_url)}" target="_blank">原文 ↗</a>` : ""}
              <button type="button" class="arch-win-btn" id="btnArchMinDetail" title="${detailMin ? "展开详情" : "缩小成细条腾位置"}">${detailMin ? "＋" : "－"}</button>
            </div>
          </div>
          <div class="dual-col-scroll">
            ${curMat ? renderArchiveDetail(curMat, detail.linked_topics || [], { compact: remixOpen }) : `<div class="empty-state">选择一篇作品查看来源与正文，或将作品用于创作。</div>`}
          </div>
        </div>

        <div class="arch-resizer-v${remixOpen ? "" : " is-hidden"}" id="archResV2" title="按住左右拖动调整详情与二次创作宽度"></div>

        <div class="dual-col arch-col-remix" id="archColRemix">
          <div class="dual-col-head flex justify-between items-center" style="gap:6px;flex-wrap:wrap;">
            <div class="flex items-center gap-2" style="min-width:0;">
              <span class="fw-700" style="color:var(--gold);white-space:nowrap;">✦ 二次创作</span>
              <span class="text-xs text-sub" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:170px;">${curMat ? esc(prettyTitle(curMat.title)) : ""}</span>
            </div>
            <div class="flex gap-1 items-center">
              <button type="button" class="btn btn-xs" id="btnArchResetRatio" title="恢复默认列宽与上下高度比例">重置比例</button>
              <button type="button" class="btn btn-xs ${remixMode === "split" ? "btn-primary" : ""}" data-armode="split">对照写正文</button>
              <button type="button" class="btn btn-xs ${remixMode === "write" ? "btn-primary" : ""}" data-armode="write">纯正文</button>
              <button type="button" class="arch-win-btn" id="btnArchMaxRemix" title="放大铺满 / 还原">${remixMax ? "⤡" : "⤢"}</button>
              <button type="button" class="arch-win-btn" id="btnArchCloseRemix" title="收起二次创作">×</button>
            </div>
          </div>
          <div class="arch-remix-split" id="archRemixSplit">
            <div class="arch-remix-card note-main" id="archRemixTopBox" style="flex:${remixMode === "write" || origMin ? "1 1 auto" : `0 0 ${Math.max(22, Math.min(78, savedTopPct))}%`};">
              <div class="arch-remix-head" style="color:var(--gold);">
                <span>✍ 正文（拖下方横条调高度 · 划词直接导入）</span>
                <div class="flex gap-1 items-center" style="flex-wrap:wrap;">
                  <select class="select" id="archOldTopicSel" style="height:24px;font-size:11px;padding:0 5px;max-width:128px;">
                    <option value="">关联旧选题…</option>
                    ${allTopics.map((t) => `<option value="${t.id}">${esc(prettyTitle(t.title).slice(0, 18))}</option>`).join("")}
                  </select>
                  <button type="button" class="btn btn-xs" id="btnArchLinkTopic">关联</button>
                  <button type="button" class="btn btn-xs" id="btnArchCopyBody">复制</button>
                  <button type="button" class="btn btn-xs btn-primary" id="btnArchExportTopic">导出为新选题</button>
                </div>
              </div>
              <textarea class="textarea w-full" id="archRemixBody" style="flex:1;min-height:110px;border:none;border-radius:0;background:transparent;font-size:13px;line-height:1.8;resize:none;" placeholder="不用收藏了！直接用鼠标左键在中栏「逐字稿」或下方「视频原正文」划选任意文字，点浮出的「导入正文 ↑」就会直接进来，改完可直接导出选题。">${esc(savedBody)}</textarea>
            </div>

            <div class="arch-resizer-h" id="archResH" style="display:${remixMode === "write" || origMin ? "none" : "flex"};" title="按住上下拖动调整正文与原文高度比例"></div>

            <div class="arch-remix-card orig-ref${origMin ? " is-min" : ""}" id="archRemixOrigCard" style="display:${remixMode === "write" ? "none" : "flex"};">
              <div class="arch-remix-head">
                <span>视频原正文（纯净无时间戳 · 可缩小保留）</span>
                <div class="flex gap-1 items-center">
                  <button type="button" class="btn btn-xs" id="btnArchGoImitate">带去爆款仿写 →</button>
                  <button type="button" class="btn btn-xs btn-primary" id="btnArchOrigToBody">全部导入正文 ↑</button>
                  <button type="button" class="arch-win-btn" id="btnArchMinOrig" title="${origMin ? "展开视频原正文" : "缩小成细条腾位置"}">${origMin ? "＋" : "－"}</button>
                </div>
              </div>
              <div id="archRemixOrig" style="flex:1;overflow-y:auto;padding:10px 12px;font-size:12.6px;line-height:1.78;color:#E8E3D9;white-space:pre-wrap;user-select:text;cursor:text;">${esc(curOrigTxt)}</div>
            </div>

            <div class="flex justify-between items-center text-xs text-muted" style="flex-shrink:0;padding-top:6px;">
              <span>拖栏间竖条调左右宽 · 底部金色滚动条左右看</span>
              <span id="archBodyStats">${curBodyLen} 字 · 自动保存</span>
            </div>
          </div>
        </div>
      </div>
    `;

    {
      const newScrolls = container.querySelectorAll(".dual-col-scroll");
      newScrolls.forEach((el, i) => { if (restoreScrolls[i]) el.scrollTop = restoreScrolls[i]; });
      if (restoreMain) container.scrollTop = restoreMain;
    }

    container.querySelectorAll("[data-archplat]").forEach((b) =>
      b.addEventListener("click", () => {
        WB.platformFilter = b.dataset.archplat;
        page = 1;
        WB.selectedArchiveId = null;
        draw({ keepScroll: false });
      })
    );
    container.querySelectorAll("[data-atab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.atab; page = 1; WB.selectedArchiveId = null; draw({ keepScroll: false }); }));
    document.getElementById("btnArchSortTime")?.addEventListener("click", () => { sortBy = "time"; page = 1; draw({ keepScroll: false }); });
    document.getElementById("btnArchSortLikes")?.addEventListener("click", () => { sortBy = "likes"; page = 1; draw({ keepScroll: false }); });
    {
      let arTimer = null;
      document.getElementById("archSearch")?.addEventListener("input", (e) => {
        const val = e.target.value;
        const pos = e.target.selectionStart;
        clearTimeout(arTimer);
        arTimer = setTimeout(() => {
          kw = val.trim();
          page = 1;
          draw().then(() => {
            const ni = document.getElementById("archSearch");
            if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (_) {} }
          });
        }, 220);
      });
    }
    document.getElementById("archAuthor").addEventListener("change", (e) => { author = e.target.value; page = 1; draw(); });
    document.getElementById("archType").addEventListener("change", (e) => { ctype = e.target.value; page = 1; draw(); });
    document.getElementById("btnPrevPage")?.addEventListener("click", () => { page--; draw({ keepScroll: false }); });
    document.getElementById("btnNextPage")?.addEventListener("click", () => { page++; draw({ keepScroll: false }); });
    container.querySelectorAll("[data-asel]").forEach((el) => el.addEventListener("click", async () => {
      if (!batchMode && (window.getSelection()?.toString() || "").trim().length > 0) return;
      const id = Number(el.dataset.asel);
      WB.selectedArchiveId = id;
      if (batchMode) {
        if (checkedIds.has(id)) checkedIds.delete(id);
        else checkedIds.add(id);
      }
      await draw();
      const vid = container.querySelector(".video-box video");
      if (vid) {
        try { vid.currentTime = 0; } catch (_) {}
        vid.play().catch(() => {});
      }
    }));
    container.querySelectorAll("[data-retrans]").forEach((b) =>
      b.addEventListener("click", async () => {
        const id = Number(b.dataset.retrans);
        const oldTxt = b.textContent;
        b.disabled = true;
        b.textContent = "提交中…";
        try {
          const r = await api(`/api/materials/${id}/transcribe`, { method: "POST", body: "{}" });
          const tip = r && r.mode === "redownload"
            ? "已提交后台重抓原视频与逐字稿，完成后刷新即可播放和查看"
            : "已提交后台重新离线转写逐字稿，请稍候查看";
          toast(tip, "ok");
          b.textContent = "已提交后台";
        } catch (e) {
          toast(e.message || "重抓逐字稿失败", "err");
          b.disabled = false;
          b.textContent = oldTxt;
        }
      })
    );
    container.querySelectorAll("[data-refresh-metrics]").forEach((b) =>
      b.addEventListener("click", async () => {
        const id = Number(b.dataset.refreshMetrics);
        const title = b.dataset.title || "";
        const oldTxt = b.textContent;
        b.disabled = true;
        b.textContent = "更新中…";
        try {
          const r = await api(`/api/materials/${id}/refresh-metrics`, { method: "POST", body: "{}" });
          if (r && r.ok) {
            const srcNote = r.source === "cache" ? "（来自收藏缓存）" : "（实时重抓）";
            toast(`✓ 已更新「${title.slice(0, 12)}」：赞 ${r.likes ?? 0} / 评 ${r.comments_count ?? 0} / 藏 ${r.collects ?? 0} / 转 ${r.shares ?? 0} ${srcNote}`, "ok");
            await draw({ keepScroll: true });
          } else {
            toast((r && r.error) || "更新数据失败", "err");
            b.disabled = false;
            b.textContent = oldTxt;
          }
        } catch (e) {
          toast(e.message || "更新数据出错", "err");
          b.disabled = false;
          b.textContent = oldTxt;
        }
      })
    );
    container.querySelectorAll("[data-restore]").forEach((b) => b.addEventListener("click", async () => {
      await api(`/api/materials/${b.dataset.restore}/restore`, { method: "POST", body: "{}" });
      await refreshSummary();
      draw();
    }));
    document.getElementById("btnClearChecks")?.addEventListener("click", () => {
      checkedIds.clear();
      batchMode = false;
      draw();
    });
    container.querySelectorAll(".arch-chk").forEach((chk) =>
      chk.addEventListener("change", () => {
        const id = Number(chk.dataset.chk);
        if (chk.checked) checkedIds.add(id);
        else checkedIds.delete(id);
        draw();
      })
    );
    document.getElementById("archCheckAll")?.addEventListener("change", (e) => {
      if (e.target.checked) data.items.forEach((m) => checkedIds.add(m.id));
      else checkedIds.clear();
      draw();
    });
    container.querySelectorAll("[data-rowdel]").forEach((b) =>
      b.addEventListener("click", async () => {
        if (!confirm(`确定删除采集稿「${b.dataset.title}」吗？（可在「已删除」标签恢复）`)) return;
        await api(`/api/materials/${b.dataset.rowdel}/delete`, { method: "POST", body: "{}" });
        if (WB.selectedArchiveId === Number(b.dataset.rowdel)) WB.selectedArchiveId = null;
        checkedIds.delete(Number(b.dataset.rowdel));
        toast("已移入已删除回收站", "ok");
        await refreshSummary();
        draw();
      })
    );
    container.querySelectorAll("[data-harddel]").forEach((b) =>
      b.addEventListener("click", async () => {
        if (!confirm(`确定彻底删除「${b.dataset.title}」吗？不可恢复！`)) return;
        await api("/api/materials/batch-delete", { method: "POST", body: JSON.stringify({ ids: [Number(b.dataset.harddel)], hard: true }) });
        if (WB.selectedArchiveId === Number(b.dataset.harddel)) WB.selectedArchiveId = null;
        toast("已彻底删除", "ok");
        await refreshSummary();
        draw();
      })
    );
    document.getElementById("btnBatchRefreshMetrics")?.addEventListener("click", async () => {
      const targets = (data.items || []).filter((m) => String(m.source_url || "").trim());
      if (!targets.length) return toast("本页暂时没有带原文链接的素材可更新", "err");
      const btn = document.getElementById("btnBatchRefreshMetrics");
      let okCnt = 0;
      let covCnt = 0;
      if (btn) btn.disabled = true;
      for (let i = 0; i < targets.length; i++) {
        if (btn) btn.textContent = `更新中 ${i + 1}/${targets.length}…`;
        try {
          const r = await api(`/api/materials/${targets[i].id}/refresh-metrics`, { method: "POST", body: "{}" });
          if (r && r.ok) {
            okCnt++;
            if (r.cover_filled) covCnt++;
          }
        } catch (_) {}
      }
      toast(`✓ 一键更新完成：成功 ${okCnt}/${targets.length} 条${covCnt ? `（补齐 ${covCnt} 张封面）` : ""}`, okCnt ? "ok" : "err");
      await draw({ keepScroll: true });
    });
    document.getElementById("btnBatchDel")?.addEventListener("click", async () => {
      if (!batchMode) {
        batchMode = true;
        draw();
        return;
      }
      const ids = [...checkedIds];
      if (!ids.length) {
        batchMode = false;
        draw();
        return;
      }
      const isHard = tab === "deleted";
      if (!confirm(isHard ? `确定彻底删除选中的 ${ids.length} 篇吗？不可恢复！` : `确定把选中的 ${ids.length} 篇采集稿移入回收站吗？`)) return;
      const r = await api("/api/materials/batch-delete", { method: "POST", body: JSON.stringify({ ids, hard: isHard }) });
      checkedIds.clear();
      batchMode = false;
      WB.selectedArchiveId = null;
      toast(`已删除 ${r.deleted} 篇采集稿`, "ok");
      await refreshSummary();
      draw();
    });
    document.getElementById("btnOneClickClear")?.addEventListener("click", async () => {
      if (tab === "deleted") {
        if (!confirm("确定一键清空回收站吗？删除后无法恢复！")) return;
        const r = await api("/api/materials/batch-delete", { method: "POST", body: JSON.stringify({ empty_trash: true }) });
        toast(`已清空回收站（共 ${r.deleted} 篇）`, "ok");
      } else {
        const ids = data.items.map((m) => m.id);
        if (!ids.length) return;
        if (!confirm(`确定一键删除当前页全部 ${ids.length} 篇采集稿吗？（可在「已删除」中恢复）`)) return;
        const r = await api("/api/materials/batch-delete", { method: "POST", body: JSON.stringify({ ids, hard: false }) });
        toast(`已一键删除 ${r.deleted} 篇采集稿`, "ok");
      }
      checkedIds.clear();
      WB.selectedArchiveId = null;
      await refreshSummary();
      draw();
    });
    document.getElementById("btnOneClickClearAll")?.addEventListener("click", async () => {
      if (!confirm(`确定一键删除本地素材大全全部 ${data.total} 篇记录吗？\n（仅移入「已删除」回收站，随时可恢复，不会删除硬盘上的原视频文件）`)) return;
      const r = await api("/api/materials/batch-delete", { method: "POST", body: JSON.stringify({ all_active: true }) });
      toast(`已将全部 ${r.deleted} 篇素材移入回收站（可恢复）`, "ok");
      checkedIds.clear();
      WB.selectedArchiveId = null;
      await refreshSummary();
      draw();
    });
    document.getElementById("btnArchDel")?.addEventListener("click", async () => {
      if (!confirm(`确定删除「${prettyTitle(detail.material.title)}」吗？（可在「已删除」中恢复）`)) return;
      await api(`/api/materials/${detail.material.id}/delete`, { method: "POST", body: "{}" });
      WB.selectedArchiveId = null;
      await refreshSummary();
      draw();
    });
    document.getElementById("btnArchToggleUnread")?.addEventListener("click", async () => {
      const next = !detail.material.is_read;
      await api(`/api/materials/${detail.material.id}/read`, { method: "POST", body: JSON.stringify({ is_read: next }) });
      toast(next ? "已标为已读" : "已标为未读", "ok");
      await refreshSummary();
      draw();
    });
    document.getElementById("btnSaveExtraNotes")?.addEventListener("click", async () => {
      await api(`/api/materials/${detail.material.id}/extra-notes`, {
        method: "POST",
        body: JSON.stringify({ extra_notes: document.getElementById("archExtraNotes")?.value || "" }),
      });
      toast("补充素材已保存", "ok");
    });
    container.querySelectorAll("[data-unlink-tid]").forEach((b) =>
      b.addEventListener("click", async (e) => {
        e.stopPropagation();
        await api(`/api/topics/${b.dataset.unlinkTid}/unlink`, {
          method: "POST",
          body: JSON.stringify({ material_id: detail.material.id }),
        });
        toast("已从该选题移出", "ok");
        draw();
      })
    );
    document.getElementById("btnArchTrans")?.addEventListener("click", () => triggerTranscribe(detail.material.id));
    document.getElementById("btnArchRetryDl")?.addEventListener("click", async (e) => {
      const b = e.currentTarget;
      const retryUrl = b.dataset.retryurl || "";
      if (!retryUrl) return;
      b.disabled = true;
      b.textContent = "已重新提交…";
      try {
        await api("/api/materials/collect", {
          method: "POST",
          body: JSON.stringify({
            url_text: retryUrl,
            title: b.dataset.retrytitle || "",
            platform: b.dataset.retryplat || "",
          }),
        });
        toast("已重新加入后台下载队列，稍后自动刷新", "ok");
        setTimeout(() => draw(), 1200);
      } catch (err) {
        toast(err.message || "重试失败", "err");
        b.disabled = false;
        b.textContent = "↻ 重试下载";
      }
    });
    document.getElementById("btnArchWriteDesc")?.addEventListener("click", () => {
      const m = detail?.material;
      if (!m) return;
      bindAI("material", m.id, `高级描述 · ${prettyTitle(m.title).slice(0, 18)}`);
      const inp = document.getElementById("aiInput");
      if (inp) {
        const excerpt = (m.transcript_corrected_text || m.transcript_text || "").trim().slice(0, 1600);
        inp.value = `请严格根据【${prettyTitle(m.title)}】这条视频里主播真实说出的逐字稿，直接帮我写出匹配度极高、显得很高级的发布描述（不用做整篇二创，就配这条视频发出去用）。\n\n逐字稿摘要参考：\n${excerpt ? `"""\n${excerpt}\n"""` : "（请读取本素材逐字稿）"}\n\n请按以下结构分层输出（大白话、克制有质感、不油腻、无 AI 腔）：\n### 1. 一句话高级金句简介（放发布框第一行抓人）\n### 2. 匹配逐字稿的视频描述正文（80~140 字，自然呼应视频重点）\n### 3. 3 个备选标题（抖音≤16字 / 小红书≤20字）\n### 4. 精准话题标签（5~8 个 #标签）`;
        inp.focus();
      }
      toast("已打开「谋士」并按逐字稿填入高级描述指令，点发令即可生成", "ok");
    });
    document.getElementById("btnArchCopyTrans")?.addEventListener("click", () => {
      const m = detail?.material;
      if (!m) return;
      copyText(m.transcript_corrected_text || m.transcript_text || "");
      toast("✓ 已复制完整逐字稿", "ok");
    });
    document.getElementById("btnArchAiAnalyzeViral")?.addEventListener("click", () => {
      const m = detail?.material;
      if (!m) return;
      bindAI("material", m.id, `爆款归因 · ${prettyTitle(m.title).slice(0, 20)}`);
      const inp = document.getElementById("aiInput");
      if (inp) {
        const stats = `播放 ${m.views || "未知"} / 点赞 ${m.likes || 0} / 评论 ${m.comments_count || 0} / 收藏 ${m.collects || 0} / 转发 ${m.shares || 0}`;
        inp.value = `请深度分析【${prettyTitle(m.title)}】（数据：${stats}）的这篇完整逐字稿，为什么这条视频能拿到高播放量/高互动？和逐字稿本身有什么直接关系？\n\n请务必按以下 Markdown 小标题分层回答（大白话、说重点、引用原句）：\n### 1. 一句话总结爆款核心原因\n### 2. 前 3 秒钩子为什么留得住人\n### 3. 逐字稿里的节奏与情绪转折点\n### 4. 哪 2~3 句是真正拉高赞/评/藏/转的密码\n### 5. 我拍同赛道视频时，哪 3 点可以直接照抄`;
        inp.focus();
      }
      toast("已打开「谋士」并填入爆款归因分析指令", "ok");
    });
    document.getElementById("btnArchAiRewrite")?.addEventListener("click", () => {
      const m = detail?.material;
      if (!m) return;
      bindAI("material", m.id, `二次创作 · ${prettyTitle(m.title).slice(0, 20)}`);
      const inp = document.getElementById("aiInput");
      if (inp) {
        inp.value = `请基于【${prettyTitle(m.title)}】的完整逐字稿直接做「AI 二次创作」（短句、大白话、直接犀利、不要 AI 腔、禁“不是……而是……”），按以下小标题分层输出：\n### 备选标题（3 个）\n### 1. 开头钩子（前 3 秒）\n### 2. 痛点冲突\n### 3. 核心观点拆解\n### 4. 金句 / 反转\n### 5. 结尾互动钩子`;
        inp.focus();
      }
      toast("已打开「谋士」并填入二次创作指令", "ok");
    });
    document.getElementById("btnArchExcerpt")?.addEventListener("click", () => {
      const m = detail?.material;
      if (!m) return;
      const selTxt = (window.getSelection ? window.getSelection().toString() : "").trim();
      const q = selTxt || (m.transcript_corrected_text || m.transcript_text || "").slice(0, 180);
      openModal({
        title: `摘录笔记 · ${prettyTitle(m.title).slice(0, 24)}`,
        bodyHtml: `
          <label class="text-xs text-muted">摘录原句</label>
          <textarea class="textarea w-full mt-1 mb-2" id="archExQuote" rows="3">${esc(q)}</textarea>
          <label class="text-xs text-muted">我的想法 / 改写思路</label>
          <textarea class="textarea w-full mt-1" id="archExNote" rows="2" placeholder="记下这条笔记怎么用在下期视频…"></textarea>
        `,
        footHtml: `<button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="btnSaveArchEx">保存到我的笔记</button>`,
        onMount() {
          document.getElementById("btnSaveArchEx")?.addEventListener("click", async () => {
            await api("/api/notes", {
              method: "POST",
              body: JSON.stringify({
                material_id: m.id,
                type: "highlight",
                quote_text: document.getElementById("archExQuote").value.trim(),
                comment_text: document.getElementById("archExNote").value.trim(),
              }),
            });
            closeModal();
            toast("✓ 已摘录进「我的笔记」", "ok");
          });
        },
      });
    });

    // 标签筛选 / 原地增删标签
    container.querySelectorAll("[data-archtag]").forEach((el) =>
      el.addEventListener("click", () => {
        const tg = el.dataset.archtag || "";
        tagFilter = (tg && tg === tagFilter) ? "" : tg;
        page = 1;
        WB.selectedArchiveId = null;
        draw({ keepScroll: false });
      })
    );
    container.querySelectorAll("[data-arch-addtag]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const mid = Number(btn.dataset.archAddtag);
        const cur = btn.dataset.curtags || "";
        const val = prompt("编辑这条视频的标签（多个用逗号或空格隔开）：", cur);
        if (val === null) return;
        try {
          const r = await api(`/api/materials/${mid}/tags`, { method: "POST", body: JSON.stringify({ tags: val }) });
          if (r.ok) { toast("✓ 标签已保存", "ok"); await draw(); }
        } catch (e) { toast(e.message || "保存标签失败", "err"); }
      })
    );
    container.querySelectorAll("[data-arch-deltag]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const mid = Number(btn.dataset.mid);
        const rm = btn.dataset.archDeltag;
        const cur = parseArchTags(btn.dataset.curtags || "").filter((x) => x !== rm);
        try {
          const r = await api(`/api/materials/${mid}/tags`, { method: "POST", body: JSON.stringify({ tags: cur }) });
          if (r.ok) { toast(`已删除标签 #${rm}`, "ok"); await draw(); }
        } catch (e) { toast(e.message || "删除失败", "err"); }
      })
    );

    // 栏间左右拖动调宽度 + 二次创作上下拖动调比例
    const _bindColResize = (handleId, colId, storeKey, useFlex) => {
      const h = document.getElementById(handleId);
      const col = document.getElementById(colId);
      if (!h || !col) return;
      h.addEventListener("mousedown", (e) => {
        if (col.classList.contains("arch-min")) return;
        e.preventDefault();
        const sx = e.clientX;
        const sw = col.getBoundingClientRect().width;
        h.classList.add("active");
        const onMove = (ev) => {
          const nw = Math.max(260, Math.min(980, sw + (ev.clientX - sx)));
          if (useFlex) { col.style.flex = `0 0 ${Math.round(nw)}px`; }
          col.style.width = `${Math.round(nw)}px`;
          localStorage.setItem(storeKey, String(Math.round(nw)));
        };
        const onUp = () => {
          h.classList.remove("active");
          window.removeEventListener("mousemove", onMove);
          window.removeEventListener("mouseup", onUp);
        };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
      });
    };
    _bindColResize("archResV1", "archColList", "wb_arch_w1", false);
    _bindColResize("archResV2", "archColDetail", "wb_arch_w2", true);

    const archResH = document.getElementById("archResH");
    const archTopBox = document.getElementById("archRemixTopBox");
    const archSplit = document.getElementById("archRemixSplit");
    if (archResH && archTopBox && archSplit) {
      archResH.addEventListener("mousedown", (e) => {
        e.preventDefault();
        const sy = e.clientY;
        const totalH = Math.max(260, archSplit.getBoundingClientRect().height - 34);
        const startTopH = archTopBox.getBoundingClientRect().height;
        archResH.classList.add("active");
        const onMove = (ev) => {
          const pct = Math.max(22, Math.min(78, ((startTopH + (ev.clientY - sy)) / totalH) * 100));
          archTopBox.style.flex = `0 0 ${pct.toFixed(1)}%`;
          localStorage.setItem("wb_arch_top_pct", pct.toFixed(1));
        };
        const onUp = () => {
          archResH.classList.remove("active");
          window.removeEventListener("mousemove", onMove);
          window.removeEventListener("mouseup", onUp);
        };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
      });
    }
    document.getElementById("btnArchResetRatio")?.addEventListener("click", () => {
      ["wb_arch_w1", "wb_arch_w2", "wb_arch_top_pct"].forEach((k) => localStorage.removeItem(k));
      const cl = document.getElementById("archColList");
      const cd = document.getElementById("archColDetail");
      if (cl) cl.style.width = "";
      if (cd) { cd.style.width = ""; cd.style.flex = ""; }
      if (archTopBox) archTopBox.style.flex = "0 0 56%";
      toast("✓ 已恢复默认列宽与上下比例", "ok");
    });

    // 原地右侧展开「二次创作」+ 缩放 + 划词自动去时间戳直导正文 + 右键一键删字
    const _syncArchBodyPersist = async (nextVal) => {
      if (!curMat) return;
      localStorage.setItem(_archNoteKey(curMat.id), nextVal);
      const stEl = document.getElementById("archBodyStats");
      if (stEl) stEl.textContent = `${nextVal.replace(/\s+/g, "").length} 字 · 自动保存`;
      try {
        await api("/api/notes", { method: "POST", body: JSON.stringify({ material_id: curMat.id, type: "thought", comment_text: nextVal }) });
      } catch (_) {}
    };

    const _importToArchBody = async (txt, replace = false, stripTs = false) => {
      const clean = stripTs ? _archStripTimestamps(txt) : String(txt || "").trim();
      if (!clean || !curMat) return;
      if (!remixOpen) {
        remixOpen = true;
        document.getElementById("archBoard")?.classList.add("remix-open");
        document.getElementById("archResV2")?.classList.remove("is-hidden");
      }
      const ed = document.getElementById("archRemixBody");
      const next = replace ? clean : ((ed?.value.trim() ? ed.value.trim() + "\n" : "") + clean);
      if (ed) ed.value = next;
      await _syncArchBodyPersist(next);
      toast(replace ? "✓ 已替换到「正文」" : "✓ 已导入到「正文」（已去时间戳）", "ok");
    };

    const selPop = _archEnsureSelPop();
    selPop.querySelector("#archPopImp").onclick = () => {
      const t = selPop.dataset.sel || ""; const strip = selPop.dataset.fromTrans === "1"; selPop.classList.remove("show");
      _importToArchBody(t, false, strip);
      window.getSelection()?.removeAllRanges();
    };
    selPop.querySelector("#archPopRep").onclick = () => {
      const t = selPop.dataset.sel || ""; const strip = selPop.dataset.fromTrans === "1"; selPop.classList.remove("show");
      _importToArchBody(t, true, strip);
      window.getSelection()?.removeAllRanges();
    };
    ["archTransFrame", "archStaticBody", "archRemixOrig"].forEach((id) => {
      document.getElementById(id)?.addEventListener("mouseup", (e) => {
        setTimeout(() => {
          const s = window.getSelection();
          const txt = String(s || "").trim();
          if (!txt) { selPop.classList.remove("show"); return; }
          selPop.dataset.sel = txt;
          selPop.dataset.fromTrans = id === "archTransFrame" ? "1" : "0";
          const r = s.rangeCount ? s.getRangeAt(0).getBoundingClientRect() : null;
          const x = r ? r.left + r.width / 2 - 96 : e.clientX - 96;
          const y = (r && r.top < 118) ? Math.min(window.innerHeight - 54, r.bottom + 8) : Math.max(66, (r ? r.top : e.clientY) - 42);
          selPop.style.left = Math.max(12, Math.min(window.innerWidth - 220, x)) + "px";
          selPop.style.top = y + "px";
          selPop.classList.add("show");
        }, 20);
      });
    });

    // 正文框右键菜单：一键删除 / 复制 / 剪切选中文字（保留 ⌘Z 撤销）
    const bodyEl = document.getElementById("archRemixBody");
    const ctxMenu = _archEnsureCtxMenu();
    let _archCtxRange = [0, 0];
    if (bodyEl) {
      bodyEl.addEventListener("contextmenu", (e) => {
        const s = bodyEl.selectionStart, ed = bodyEl.selectionEnd;
        if (s === ed) { ctxMenu.classList.remove("show"); return; }
        e.preventDefault();
        _archCtxRange = [s, ed];
        ctxMenu.style.left = Math.min(window.innerWidth - 168, e.clientX) + "px";
        ctxMenu.style.top = Math.min(window.innerHeight - 130, e.clientY) + "px";
        ctxMenu.classList.add("show");
      });
      ctxMenu.querySelector("#archCtxDel").onclick = async () => {
        const [s, ed] = _archCtxRange; ctxMenu.classList.remove("show");
        bodyEl.focus(); bodyEl.setSelectionRange(s, ed);
        if (!document.execCommand("delete")) bodyEl.setRangeText("", s, ed, "start");
        await _syncArchBodyPersist(bodyEl.value);
        toast("✓ 已删除选中文字（⌘Z 可撤销）", "ok");
      };
      ctxMenu.querySelector("#archCtxCopy").onclick = async () => {
        const [s, ed] = _archCtxRange; ctxMenu.classList.remove("show");
        await navigator.clipboard.writeText(bodyEl.value.slice(s, ed));
        toast("✓ 已复制选中文字", "ok");
      };
      ctxMenu.querySelector("#archCtxCut").onclick = async () => {
        const [s, ed] = _archCtxRange; ctxMenu.classList.remove("show");
        await navigator.clipboard.writeText(bodyEl.value.slice(s, ed));
        bodyEl.focus(); bodyEl.setSelectionRange(s, ed);
        if (!document.execCommand("delete")) bodyEl.setRangeText("", s, ed, "start");
        await _syncArchBodyPersist(bodyEl.value);
        toast("✓ 已剪切选中文字", "ok");
      };
    }

    // 视频原正文缩小成 40px 细条 / 展开
    const _toggleArchOrigMin = (forceMin) => {
      origMin = forceMin !== undefined ? !!forceMin : !origMin;
      const card = document.getElementById("archRemixOrigCard");
      const rh = document.getElementById("archResH");
      const tp = document.getElementById("archRemixTopBox");
      const btn = document.getElementById("btnArchMinOrig");
      card?.classList.toggle("is-min", origMin);
      if (rh) rh.style.display = (origMin || remixMode === "write") ? "none" : "flex";
      if (tp) {
        const pct = Number(localStorage.getItem("wb_arch_top_pct") || 56);
        tp.style.flex = (origMin || remixMode === "write") ? "1 1 auto" : `0 0 ${Math.max(22, Math.min(78, pct))}%`;
      }
      if (btn) {
        btn.textContent = origMin ? "＋" : "－";
        btn.title = origMin ? "展开视频原正文" : "缩小成细条腾位置";
      }
    };
    document.getElementById("btnArchMinOrig")?.addEventListener("click", (e) => {
      e.stopPropagation();
      _toggleArchOrigMin();
    });
    document.getElementById("archRemixOrigCard")?.addEventListener("click", (e) => {
      if (origMin && !e.target.closest("button")) _toggleArchOrigMin(false);
    });

    container.querySelectorAll("[data-arch-open-remix]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const id = Number(btn.dataset.archOpenRemix);
        remixOpen = true;
        remixMax = false;
        if (WB.selectedArchiveId !== id) {
          WB.selectedArchiveId = id;
          await draw();
        } else {
          document.getElementById("archBoard")?.classList.add("remix-open");
          document.getElementById("archBoard")?.classList.remove("remix-max");
          document.getElementById("archResV2")?.classList.remove("is-hidden");
          const mx = document.getElementById("btnArchMaxRemix");
          if (mx) mx.textContent = "⤢";
        }
        document.getElementById("archRemixBody")?.focus();
      })
    );
    document.getElementById("btnArchDetailOpenRemix")?.addEventListener("click", () => {
      remixOpen = true;
      document.getElementById("archBoard")?.classList.add("remix-open");
      document.getElementById("archResV2")?.classList.remove("is-hidden");
      document.getElementById("archRemixBody")?.focus();
    });
    document.getElementById("btnArchCloseRemix")?.addEventListener("click", () => {
      remixOpen = false;
      remixMax = false;
      const b = document.getElementById("archBoard");
      b?.classList.remove("remix-open", "remix-max");
      document.getElementById("archResV2")?.classList.add("is-hidden");
      const mx = document.getElementById("btnArchMaxRemix");
      if (mx) mx.textContent = "⤢";
    });
    document.getElementById("btnArchMaxRemix")?.addEventListener("click", (e) => {
      remixMax = !remixMax;
      document.getElementById("archBoard")?.classList.toggle("remix-max", remixMax);
      e.currentTarget.textContent = remixMax ? "⤡" : "⤢";
    });
    document.getElementById("btnArchToggleFilters")?.addEventListener("click", (e) => {
      e.stopPropagation();
      filtersExpanded = !filtersExpanded;
      document.getElementById("archBoard")?.classList.toggle("filters-expanded", filtersExpanded);
      e.currentTarget.textContent = filtersExpanded ? "收起 ▴" : "筛选 ▾";
    });
    document.getElementById("btnArchMinList")?.addEventListener("click", (e) => {
      e.stopPropagation();
      listMin = !listMin;
      document.getElementById("archColList")?.classList.toggle("arch-min", listMin);
      e.currentTarget.textContent = listMin ? "＋" : "－";
    });
    document.getElementById("archColList")?.addEventListener("click", (e) => {
      if (listMin && !e.target.closest("button")) {
        listMin = false;
        document.getElementById("archColList")?.classList.remove("arch-min");
        const mb = document.getElementById("btnArchMinList");
        if (mb) mb.textContent = "－";
      }
    });
    document.getElementById("btnArchMinDetail")?.addEventListener("click", (e) => {
      e.stopPropagation();
      detailMin = !detailMin;
      document.getElementById("archColDetail")?.classList.toggle("arch-min", detailMin);
      e.currentTarget.textContent = detailMin ? "＋" : "－";
    });
    document.getElementById("archColDetail")?.addEventListener("click", (e) => {
      if (detailMin && !e.target.closest("button")) {
        detailMin = false;
        document.getElementById("archColDetail")?.classList.remove("arch-min");
        const mb = document.getElementById("btnArchMinDetail");
        if (mb) mb.textContent = "－";
      }
    });
    container.querySelectorAll("[data-armode]").forEach((b) =>
      b.addEventListener("click", () => {
        remixMode = b.dataset.armode;
        container.querySelectorAll("[data-armode]").forEach((x) => x.classList.toggle("btn-primary", x === b));
        const ref = container.querySelector(".arch-remix-card.orig-ref");
        const rh = document.getElementById("archResH");
        const tp = document.getElementById("archRemixTopBox");
        if (ref) ref.style.display = remixMode === "write" ? "none" : "flex";
        if (rh) rh.style.display = remixMode === "write" ? "none" : "flex";
        if (tp) {
          const pct = Number(localStorage.getItem("wb_arch_top_pct") || 56);
          tp.style.flex = remixMode === "write" ? "0 0 96%" : `0 0 ${pct}%`;
        }
      })
    );
    document.getElementById("archRemixBody")?.addEventListener("input", (e) => {
      if (!curMat) return;
      localStorage.setItem(_archNoteKey(curMat.id), e.target.value);
      const stEl = document.getElementById("archBodyStats");
      if (stEl) stEl.textContent = `${e.target.value.replace(/\s+/g, "").length} 字 · 自动保存`;
    });
    document.getElementById("archRemixBody")?.addEventListener("blur", async (e) => {
      if (!curMat) return;
      try {
        await api("/api/notes", { method: "POST", body: JSON.stringify({ material_id: curMat.id, type: "thought", comment_text: e.target.value }) });
      } catch (_) {}
    });
    document.getElementById("btnArchOrigToBody")?.addEventListener("click", () => _importToArchBody(curOrigTxt, false));
    document.getElementById("btnArchCopyBody")?.addEventListener("click", async () => {
      const txt = document.getElementById("archRemixBody")?.value || "";
      if (!txt.trim()) return toast("正文还是空的", "warn");
      await navigator.clipboard.writeText(txt);
      toast("✓ 已复制正文", "ok");
    });
    document.getElementById("btnArchGoImitate")?.addEventListener("click", () => {
      if (typeof window.showOssLockedModal === "function") window.showOssLockedModal("爆款仿写", "wip");
    });
    document.getElementById("btnArchLinkTopic")?.addEventListener("click", () => {
      if (typeof window.showOssLockedModal === "function") window.showOssLockedModal("选题（待整理→待拍摄）", "pro");
    });
    document.getElementById("btnArchExportTopic")?.addEventListener("click", () => {
      if (typeof window.showOssLockedModal === "function") window.showOssLockedModal("选题（待整理→待拍摄）", "pro");
    });

    // Live sync archive transcript frame with video playback
    const archVid = container.querySelector("#archDetailVideo");
    const archTbox = container.querySelector("#archTransFrame");
    if (archVid && archTbox) {
      const segEls = [...archTbox.querySelectorAll("[data-aseg]")];
      let lastHit = -1;
      const syncArch = () => {
        const ct = archVid.currentTime || 0;
        let hit = 0;
        for (let i = 0; i < segEls.length; i++) {
          if (ct >= Number(segEls[i].dataset.start || 0)) hit = i;
        }
        if (hit !== lastHit && segEls[hit]) {
          lastHit = hit;
          const lbl = document.getElementById("archCurTs");
          if (lbl) lbl.textContent = `● 正在播 ${segEls[hit].dataset.label || ""}`;
          segEls.forEach((el, i) => el.classList.toggle("playing", i === hit));
          segEls[hit].scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      };
      archVid.addEventListener("timeupdate", syncArch);
      segEls.forEach((el) =>
        el.addEventListener("click", () => {
          if (String(window.getSelection() || "").trim()) return;
          archVid.currentTime = Number(el.dataset.start || 0);
          archVid.play().catch(() => {});
        })
      );
    }
  }

  await draw();
}

function renderArchiveDetail(m, linkedTopics, opts = {}) {
  const compact = Boolean(opts && opts.compact);
  let rawSegs = [];
  if (Array.isArray(m.transcript_corrected_segments) && m.transcript_corrected_segments.length) {
    rawSegs = m.transcript_corrected_segments;
  } else if (Array.isArray(m.transcript_segments) && m.transcript_segments.length) {
    rawSegs = m.transcript_segments;
  } else {
    try {
      const jtxt = m.transcript_corrected_json || m.transcript_json || "";
      if (jtxt) rawSegs = JSON.parse(jtxt);
    } catch (_) {}
  }
  const segs = Array.isArray(rawSegs) && rawSegs.length
    ? rawSegs.map((s) => ({
        start: Number(s.start || s.s || 0),
        label: s.label || fmtDur(s.start || s.s || 0),
        text: String(s.text || s.t || "").trim(),
      })).filter((s) => s.text)
    : (m.transcript_corrected_text || m.transcript_text || "").split(/\n+/).map((line) => line.trim()).filter(Boolean).map((text, i) => ({
        start: i * 3,
        label: fmtDur(i * 3),
        text,
      }));

  const vidStyle = compact
    ? "height:210px;max-height:28vh;aspect-ratio:auto;"
    : "height:420px;max-height:54vh;aspect-ratio:auto;";
  const btnStyle = compact
    ? "font-size:12px;font-weight:700;padding:4px 10px;"
    : "font-size:14px;font-weight:700;padding:7px 14px;";

  return `
    ${m.has_video ? `<div class="video-box ${compact ? "mb-2" : "mb-3"}" style="${vidStyle}"><video id="archDetailVideo" controls autoplay playsinline preload="metadata" style="width:100%;height:100%;object-fit:contain;background:#000;" src="/api/media?path=${encodeURIComponent(m.video_path)}" onerror="this.parentElement.insertAdjacentHTML('afterend','<div class=&quot;text-xs&quot; style=&quot;color:#FCA5A5;margin:-6px 0 8px;&quot;>当前视频预览加载失败，可 <a href=&quot;/api/media?path=${encodeURIComponent(m.video_path)}&quot; target=&quot;_blank&quot; style=&quot;color:var(--gold);&quot;>点此新窗口直接播放 ↗</a></div>')"></video></div>` : ""}
    <div class="fw-700 arch-detail-title" style="font-size:${compact ? "14px" : "16px"};line-height:1.35;${compact ? "display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;" : ""}">${esc(m.title)}</div>
    <div class="flex gap-2 ${compact ? "mt-1" : "mt-2"}" style="flex-wrap:wrap;">
      <span class="badge-pill">${esc(m.platform)}</span>
      <span class="badge-pill">${esc(m.creator_name || "未知")}</span>
      ${!compact && (m.created_at || m.published_at) ? `<span class="badge-pill">采集 ${esc((m.created_at || m.published_at).slice(0, 16))}</span>` : ""}
      ${m.duration_sec ? `<span class="badge-pill">${fmtDur(m.duration_sec)}</span>` : ""}
      <span class="badge-pill ${m.status === "ready" ? "badge-green" : m.status === "failed" ? "badge-red" : m.status === "downloading" ? "badge-blue" : "badge-amber"}">${m.status === "ready" ? "正文就绪" : m.status === "failed" ? "下载失败" : m.status === "downloading" ? "下载中…" : "待转写"}</span>
      ${m.has_corrected ? `<span class="badge-pill badge-blue">含人工校正</span>` : ""}
    </div>
    ${compact ? "" : `
    <div class="arch-tag-bar mt-2">
      ${String(m.tags || "").split(/[,，\s#＃]+/).map((s) => s.trim()).filter(Boolean).map((tg, ti) => `<span class="arch-m-tag ${ti === 0 ? "is-first" : ""}">#${esc(tg)} <span class="arch-m-tag-x" data-arch-deltag="${esc(tg)}" data-mid="${m.id}" data-curtags="${esc(m.tags || "")}" title="移除该标签">×</span></span>`).join("")}
      <button type="button" class="arch-m-tag-add" data-arch-addtag="${m.id}" data-curtags="${esc(m.tags || "")}">+ 编辑标签</button>
    </div>`}

    <!-- 放大操作按钮 + 新手提示紧挨着放 -->
    <div class="flex gap-2 ${compact ? "mt-2" : "mt-3"} items-center arch-detail-actions" style="flex-wrap:wrap;padding-bottom:${compact ? "6px" : "10px"};border-bottom:1px dashed rgba(255,255,255,0.08);">
      <button class="btn" id="btnArchToggleUnread" style="${btnStyle}">${m.is_read ? "标为未读" : "标为已读"}</button>
      ${m.has_video ? `<a class="btn" href="/api/media?path=${encodeURIComponent(m.video_path)}&download=1" download style="${btnStyle}">⬇ 下载本地</a>` : ""}
      <button class="btn" id="btnArchTrans" data-retrans="${m.id}" style="${btnStyle}${(m.status !== "ready" || !m.has_video) ? "border-color:rgba(245,158,11,0.65);background:rgba(245,158,11,0.18);color:#FDE68A;" : ""}">↻ 重抓逐字稿</button>
      ${compact ? "" : `<button class="btn btn-primary" data-arch-open-remix="${m.id}" style="font-size:14px;font-weight:700;padding:7px 16px;">二次创作</button>`}
      <button class="btn btn-danger" id="btnArchDel" style="${btnStyle}">删除</button>
      ${m.status === "failed"
        ? `<span style="padding:6px 12px;border-radius:9px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.45);color:#FCA5A5;font-size:13px;font-weight:600;">⚠ 这条原片上次下载未成功（可能是平台限流或中途断流）。点左上方「任务队列」看原因，或点下方重试。</span>${m.source_url ? `<button class="btn btn-primary" id="btnArchRetryDl" data-retryurl="${esc(m.source_url)}" data-retrytitle="${esc(m.title || "")}" data-retryplat="${esc(m.platform || "")}" style="font-size:13.5px;font-weight:700;padding:7px 14px;">↻ 重试下载</button>` : ""}`
        : (compact ? "" : `<span class="arch-remix-tip" style="padding:6px 12px;border-radius:9px;background:rgba(223,186,116,0.12);border:1px solid rgba(223,186,116,0.34);color:#F7E3B5;font-size:13px;font-weight:600;">💡 看完逐字稿，觉得合适就点二次创作吧。</span>`)}
    </div>

    <!-- 画框 1（上方）：逐字稿（跟随视频播放实时动） -->
    <div class="card ${compact ? "mt-2" : "mt-3"}" style="padding:0;overflow:hidden;">
      <div class="flex justify-between items-center" style="padding:7px 10px;border-bottom:1px solid rgba(255,255,255,0.06);background:rgba(0,0,0,0.2);">
        <span class="fw-700 text-sm" style="color:var(--gold);">画框 1 · 逐字稿（随视频播放自动高亮滚动 · ${segs.length} 段）</span>
        <span class="text-xs text-sub" id="archCurTs">● 跟随播放已开启</span>
      </div>
      <div id="archTransFrame" style="max-height:260px;overflow-y:auto;padding:8px 10px;">
        ${segs.length ? segs.map((s, i) => `
          <div class="seg-row" data-aseg="${i}" data-start="${s.start}" data-label="${esc(s.label)}" style="cursor:pointer;">
            <span class="seg-ts">${esc(s.label)}</span>
            <span class="seg-txt">${esc(s.text)}</span>
          </div>`).join("") : `<div class="text-xs text-muted" style="padding:12px;">暂无逐字稿</div>`}
      </div>
    </div>

    <!-- 画框 2（下方）：正文（静态不动） -->
    <div class="card mt-3" style="padding:0;overflow:hidden;">
      <div class="flex justify-between items-center" style="padding:9px 12px;border-bottom:1px solid rgba(255,255,255,0.06);background:rgba(0,0,0,0.2);flex-wrap:wrap;gap:6px;">
        <span class="fw-700 text-sm">画框 2 · 正文（静态不动）</span>
        <div class="flex gap-1" style="flex-wrap:wrap;">
          <button class="btn btn-xs" id="btnArchAiAnalyzeViral" title="分析这篇逐字稿为什么能拿到高播放量">✦ AI 分析爆款原因</button>
          <button class="btn btn-xs" id="btnArchAiRewrite" title="直接基于逐字稿做分层 AI 二次创作">✦ AI 二次创作</button>
          <button class="btn btn-xs btn-primary" id="btnArchWriteDesc" title="按逐字稿生成匹配的高级发布描述">✦ AI 写高级描述</button>
          <button class="btn btn-xs" id="btnArchExcerpt">摘录笔记</button>
          <button class="btn btn-xs" id="btnArchCopyTrans">复制全文</button>
        </div>
      </div>
      <div id="archStaticBody" class="md-reader" style="max-height:260px;overflow-y:auto;max-width:none;padding:12px 14px;font-size:13px;line-height:1.8;">${renderMarkdown((m.transcript_corrected_text || m.transcript_text || "暂无逐字稿").slice(0, 4000))}</div>
    </div>
  `;
}
