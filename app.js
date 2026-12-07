/* 외식산업경영론 서술형 연습 — 키워드 채점 + (선택) Claude AI 채점 */
(() => {
  const QS = window.QUESTIONS || [];
  const $ = (s) => document.querySelector(s);
  const LS_REC = "fsm-records-v1";
  const LS_CFG = "fsm-ai-config-v1";

  const CATS = [
    { key: "ALL", label: "전체" },
    { key: "W9", label: "W9 식품안전" },
    { key: "W10", label: "W10 마케팅" },
    { key: "W11", label: "W11 리더십" },
    { key: "W12", label: "W12 ESG" },
    { key: "W14", label: "W14 플랫폼" },
    { key: "R", label: "리딩자료" },
    { key: "MIX", label: "통합형" },
  ];

  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  let records = load(LS_REC, {});
  let cfg = load(LS_CFG, { key: "", model: "claude-sonnet-5-5" });
  let state = { cat: "ALL", onlyWeak: false, onlyNew: false, idx: 0 };
  let view = [];
  let timerStart = Date.now(), timerId = null;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s).toLowerCase().replace(/\s+/g, "");

  /* ---------- 필터 ---------- */
  function renderFilters() {
    const f = $("#filters");
    const count = (k) => (k === "ALL" ? QS.length : QS.filter((q) => q.cat === k).length);
    f.innerHTML =
      CATS.map((c) => `<button class="chip ${state.cat === c.key ? "on" : ""}" data-cat="${c.key}">${c.label}<span class="n">${count(c.key)}</span></button>`).join("") +
      `<span class="sep"></span>
       <button class="chip ${state.onlyNew ? "on" : ""}" data-t="new">안 푼 문제</button>
       <button class="chip ${state.onlyWeak ? "on" : ""}" data-t="weak">70점 미만 복습</button>`;
    f.querySelectorAll("[data-cat]").forEach((b) => (b.onclick = () => { state.cat = b.dataset.cat; refresh(0); }));
    f.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => {
      if (b.dataset.t === "new") { state.onlyNew = !state.onlyNew; state.onlyWeak = false; }
      else { state.onlyWeak = !state.onlyWeak; state.onlyNew = false; }
      refresh(0);
    }));
  }

  function buildView() {
    view = QS.filter((q) => state.cat === "ALL" || q.cat === state.cat)
      .filter((q) => !state.onlyNew || !records[q.id]?.count)
      .filter((q) => !state.onlyWeak || (records[q.id]?.count && records[q.id].best < 70));
  }

  /* ---------- 문제 목록 ---------- */
  function badge(id) {
    const r = records[id];
    if (!r?.count) return "";
    const s = r.best;
    const cls = s >= 85 ? "hi" : s >= 70 ? "mid" : "lo";
    return `<span class="s ${cls}">${s}</span>`;
  }
  function renderList() {
    const el = $("#qlist");
    if (!view.length) { el.innerHTML = `<div class="item muted">조건에 맞는 문제가 없어요.</div>`; return; }
    el.innerHTML = view.map((q, i) => `
      <div class="item ${i === state.idx ? "on" : ""}" data-i="${i}">
        <span class="code">${esc(q.cat === "R" ? "리딩" : q.cat === "MIX" ? "통합" : q.cat)}<br>${esc(q.code)}</span>
        <span class="t">${esc(q.question)}</span>${badge(q.id)}
      </div>`).join("");
    el.querySelectorAll(".item[data-i]").forEach((d) => (d.onclick = () => show(+d.dataset.i)));
    el.querySelector(".item.on")?.scrollIntoView({ block: "nearest" });
  }

  /* ---------- 문제 표시 ---------- */
  function cur() { return view[state.idx]; }

  function show(i) {
    if (!view.length) { $("#qtext").textContent = "문제를 선택하세요."; return; }
    state.idx = Math.max(0, Math.min(i, view.length - 1));
    const q = cur();
    $("#qtags").innerHTML = `<span class="tag">${esc(q.topic)}</span><span class="tag">${esc(q.code)}</span>${q.level ? `<span class="tag lv">${esc(q.level)}</span>` : ""}`;
    $("#qtext").textContent = q.question;
    $("#qpos").textContent = `${state.idx + 1} / ${view.length}`;
    const tip = q.tip || q.rubric.map((r) => r.label).join(" / ");
    $("#qtip").textContent = tip;
    $("#tipBox").open = false;
    $("#answer").value = records[q.id]?.draft || "";
    updateCount();
    $("#result").innerHTML = "";
    $("#aiResult").innerHTML = "";
    $("#modelBox").classList.add("hidden");
    $("#btnPrev").disabled = state.idx === 0;
    $("#btnNext").disabled = state.idx === view.length - 1;
    history.replaceState(null, "", "#" + q.id);
    restartTimer();
    renderList();
  }

  function refresh(i) { buildView(); renderFilters(); show(i); }

  /* ---------- 타이머·글자수 ---------- */
  function restartTimer() {
    timerStart = Date.now();
    clearInterval(timerId);
    timerId = setInterval(() => {
      const s = Math.floor((Date.now() - timerStart) / 1000);
      $("#timer").textContent = `⏱ ${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    }, 1000);
  }
  function updateCount() {
    const q = cur(); const n = $("#answer").value.trim().length;
    const target = q ? Math.round(q.model.length * 0.6) : 0;
    $("#charCount").textContent = `${n}자 · 권장 ${target}자 이상`;
  }
  let draftT;
  $("#answer").addEventListener("input", () => {
    updateCount();
    clearTimeout(draftT);
    draftT = setTimeout(() => {
      const q = cur(); if (!q) return;
      records[q.id] = { ...(records[q.id] || {}), draft: $("#answer").value };
      save(LS_REC, records);
    }, 400);
  });

  /* ---------- 키워드 채점 ---------- */
  function keywordGrade(q, ans) {
    const a = norm(ans);
    const items = q.rubric.map((r) => {
      const hit = r.kw.find((k) => a.includes(norm(k)));
      return { label: r.label, kw: r.kw, hit };
    });
    const got = items.filter((x) => x.hit).length;
    const coverage = got / items.length;
    const len = ans.trim().length;
    const lenFactor = Math.min(1, len / Math.max(1, q.model.length * 0.5));
    let score = Math.round(100 * (0.85 * coverage + 0.15 * lenFactor));
    if (len < 40) score = Math.min(score, Math.round(coverage * 50));
    return { score, items, got, len, lenFactor };
  }

  function gradeInfo(s) {
    if (s >= 85) return { g: "A", c: "var(--green)", bg: "var(--soft-green)", msg: "핵심 포인트를 거의 다 썼어요. 문장 흐름만 다듬으면 됩니다." };
    if (s >= 70) return { g: "B", c: "var(--blue)", bg: "var(--soft-blue)", msg: "큰 틀은 맞아요. 빠진 포인트를 보완하면 A입니다." };
    if (s >= 50) return { g: "C", c: "var(--amber)", bg: "var(--soft-amber)", msg: "개념은 잡혀 있지만 수업 용어·수치가 부족해요." };
    return { g: "D", c: "var(--red)", bg: "var(--soft-red)", msg: "모범답안을 읽고 핵심 키워드부터 다시 정리해 보세요." };
  }

  function onGrade() {
    const q = cur(); if (!q) return;
    const ans = $("#answer").value;
    if (ans.trim().length < 5) { $("#result").innerHTML = `<div class="res res-note">답안을 먼저 작성해 주세요.</div>`; return; }
    const r = keywordGrade(q, ans);
    const gi = gradeInfo(r.score);
    const missing = r.items.filter((x) => !x.hit);
    $("#result").innerHTML = `
      <div class="res">
        <div class="res-top">
          <div class="score">${r.score}<small> / 100</small></div>
          <span class="grade" style="color:${gi.c};background:${gi.bg}">${gi.g}</span>
          <div class="bar"><span style="width:${r.score}%;background:${gi.c}"></span></div>
          <span class="muted small">포인트 ${r.got}/${r.items.length} · ${r.len}자</span>
        </div>
        <ul class="checks">
          ${r.items.map((x) => `
            <li class="${x.hit ? "ok" : "no"}">
              <span class="ic">${x.hit ? "✓" : "✗"}</span>
              <div><div>${esc(x.label)}</div>
              <div class="kw">${x.hit ? `인식된 표현: “${esc(x.hit)}”` : `이런 표현이 들어가야 해요: ${x.kw.slice(0, 4).map(esc).join(", ")}`}</div></div>
            </li>`).join("")}
        </ul>
        <div class="res-note">${gi.msg}${missing.length ? ` 보완할 포인트: <b>${missing.map((m) => esc(m.label)).join(", ")}</b>` : ""}${r.lenFactor < 1 ? " · 분량을 조금 더 늘려 보세요." : ""}</div>
      </div>`;
    const prev = records[q.id] || {};
    records[q.id] = { ...prev, draft: ans, last: r.score, best: Math.max(prev.best || 0, r.score), count: (prev.count || 0) + 1, at: Date.now() };
    save(LS_REC, records);
    renderList();
  }

  /* ---------- 모범답안 ---------- */
  function highlight(text, kws) {
    let h = esc(text);
    const list = [...new Set(kws.filter((k) => k.length >= 2))].sort((a, b) => b.length - a.length);
    for (const k of list) {
      const re = new RegExp(esc(k).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      h = h.replace(re, (m) => `\u0001${m}\u0002`);
    }
    return h.replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>").replace(/<mark>([^<]*)<mark>/g, "<mark>$1").replace(/<\/mark>([^<]*)<\/mark>/g, "$1</mark>");
  }
  function onModel() {
    const q = cur(); if (!q) return;
    const box = $("#modelBox");
    if (!box.classList.contains("hidden")) { box.classList.add("hidden"); return; }
    const kws = q.rubric.flatMap((r) => r.kw);
    box.innerHTML = `<h4>모범답안</h4>${highlight(q.model, kws)}${q.tip ? `<p class="muted small" style="margin:.8rem 0 0">채점 포인트: ${esc(q.tip)}</p>` : ""}`;
    box.classList.remove("hidden");
  }

  /* ---------- AI 정밀 채점 (Anthropic API, 선택) ---------- */
  async function onAI() {
    const q = cur(); if (!q) return;
    const ans = $("#answer").value.trim();
    const out = $("#aiResult");
    if (ans.length < 5) { out.innerHTML = `<div class="ai err">답안을 먼저 작성해 주세요.</div>`; return; }
    if (!cfg.key) { $("#dlgSettings").showModal(); fillSettings(); return; }
    const btn = $("#btnAI"); btn.disabled = true; btn.textContent = "AI 채점 중…";
    out.innerHTML = `<div class="ai muted">교수님 관점으로 답안을 읽고 있어요…</div>`;

    const system = `당신은 대학교 관광경영학과 '외식산업경영론' 담당 교수입니다. 기말고사 서술형 답안을 엄격하지만 건설적으로 채점합니다.
채점 기준: (1) 수업 핵심 개념·용어의 정확성 (2) 채점 포인트 충족 (3) 외식업 사례 적용 (4) 논리 구조(정의→구성요소→적용→시사점).
모범답안과 표현이 달라도 의미가 맞으면 인정하세요. 사실 오류는 반드시 지적하세요.
반드시 아래 JSON만 출력하세요(코드블록 금지):
{"score":0-100 정수,"grade":"A|B|C|D","strengths":["..."],"missing":["..."],"errors":["사실 오류, 없으면 빈 배열"],"feedback":"2~3문장 총평","improved":"학생 답안을 살려 고친 모범 수준 답안(400~700자)"}`;
    const user = `[문제]\n${q.question}\n\n[채점 포인트]\n${q.tip || q.rubric.map((r) => r.label).join(" / ")}\n\n[모범답안]\n${q.model}\n\n[학생 답안]\n${ans}`;

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": cfg.key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({ model: cfg.model || "claude-sonnet-5-5", max_tokens: 2000, system, messages: [{ role: "user", content: user }] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
      const text = (data.content || []).map((c) => c.text || "").join("");
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error("응답을 해석하지 못했어요.");
      const j = JSON.parse(m[0]);
      const gi = gradeInfo(+j.score || 0);
      const li = (arr) => (arr && arr.length ? `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<span class="muted">없음</span>`);
      out.innerHTML = `
        <div class="ai">
          <h4>AI 정밀 채점 <span class="grade" style="color:${gi.c};background:${gi.bg};margin-left:.4rem">${esc(j.grade || gi.g)} · ${+j.score || 0}점</span></h4>
          <div class="blk"><b>총평</b>${esc(j.feedback || "")}</div>
          <div class="blk"><b>잘 쓴 점</b>${li(j.strengths)}</div>
          <div class="blk"><b>빠진 내용</b>${li(j.missing)}</div>
          <div class="blk"><b>사실 오류</b>${li(j.errors)}</div>
          <details class="blk"><summary><b style="display:inline">내 답안을 살린 개선 답안</b></summary><p>${esc(j.improved || "")}</p></details>
        </div>`;
      const prev = records[q.id] || {};
      records[q.id] = { ...prev, ai: +j.score || 0, aiAt: Date.now() };
      save(LS_REC, records);
    } catch (e) {
      out.innerHTML = `<div class="ai err"><b>AI 채점 실패</b><br>${esc(e.message)}<br><span class="small">API 키·모델명을 확인하거나, 키워드 채점을 이용하세요.</span></div>`;
    } finally {
      btn.disabled = false; btn.textContent = "AI 정밀 채점";
    }
  }

  /* ---------- 설정·현황 ---------- */
  function fillSettings() { $("#apiKey").value = cfg.key || ""; $("#apiModel").value = cfg.model || "claude-sonnet-5-5"; }
  $("#btnSettings").onclick = () => { fillSettings(); $("#dlgSettings").showModal(); };
  $("#saveSettings").onclick = () => { cfg = { key: $("#apiKey").value.trim(), model: $("#apiModel").value.trim() || "claude-sonnet-5-5" }; save(LS_CFG, cfg); };
  $("#clearKey").onclick = () => { cfg = { key: "", model: cfg.model }; save(LS_CFG, cfg); };

  function renderStats() {
    const rows = CATS.filter((c) => c.key !== "ALL").map((c) => {
      const qs = QS.filter((q) => q.cat === c.key);
      const done = qs.filter((q) => records[q.id]?.count);
      const avg = done.length ? Math.round(done.reduce((s, q) => s + records[q.id].best, 0) / done.length) : 0;
      const pct = Math.round((done.length / qs.length) * 100);
      return `<div class="stat-row"><span>${c.label}</span><div class="bar"><span style="width:${pct}%;background:var(--blue)"></span></div><span class="small">${done.length}/${qs.length} · 평균 ${avg}</span></div>`;
    }).join("");
    const done = QS.filter((q) => records[q.id]?.count);
    const weak = done.filter((q) => records[q.id].best < 70);
    $("#statsBody").innerHTML = `<p class="muted">푼 문제 ${done.length}/${QS.length} · 70점 미만 ${weak.length}개 (최고점 기준)</p>${rows}`;
  }
  $("#btnStats").onclick = () => { renderStats(); $("#dlgStats").showModal(); };
  $("#closeStats").onclick = () => $("#dlgStats").close();
  $("#resetStats").onclick = () => {
    if (confirm("모든 풀이 기록과 작성 중인 답안을 지울까요?")) { records = {}; save(LS_REC, records); renderStats(); refresh(state.idx); }
  };

  /* ---------- 버튼 ---------- */
  $("#btnGrade").onclick = onGrade;
  $("#btnAI").onclick = onAI;
  $("#btnModel").onclick = onModel;
  $("#btnClear").onclick = () => { $("#answer").value = ""; $("#answer").dispatchEvent(new Event("input")); $("#result").innerHTML = ""; $("#aiResult").innerHTML = ""; };
  $("#btnPrev").onclick = () => show(state.idx - 1);
  $("#btnNext").onclick = () => show(state.idx + 1);
  $("#btnRandom").onclick = () => view.length && show(Math.floor(Math.random() * view.length));
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); onGrade(); }
  });

  /* ---------- 시작 ---------- */
  buildView(); renderFilters();
  const hashId = location.hash.slice(1);
  const start = Math.max(0, view.findIndex((q) => q.id === hashId));
  show(start);
})();
