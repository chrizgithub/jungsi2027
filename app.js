(function () {
  const SUBJECTS = [
    { group: "국어", items: [["국어(화작)", "표준점수"], ["국어(언매)", "표준점수"]] },
    { group: "수학", items: [["수학(미적)", "표준점수"], ["수학(기하)", "표준점수"], ["수학(확통)", "표준점수"]] },
    { group: "영어", items: [["영어", "등급"]] },
    { group: "한국사", items: [["한국사", "등급"]] },
    { group: "과학탐구", items: [["물리학 Ⅰ", "표준점수"], ["물리학 Ⅱ", "표준점수"], ["생명과학 Ⅰ", "표준점수"], ["생명과학 Ⅱ", "표준점수"], ["지구과학 Ⅰ", "표준점수"], ["지구과학 Ⅱ", "표준점수"], ["화학 Ⅰ", "표준점수"], ["화학 Ⅱ", "표준점수"]] },
    { group: "사회탐구", items: [["경제", "표준점수"], ["동아시아사", "표준점수"], ["사회·문화", "표준점수"], ["생활과 윤리", "표준점수"], ["세계사", "표준점수"], ["세계지리", "표준점수"], ["윤리와 사상", "표준점수"], ["정치와 법", "표준점수"], ["한국지리", "표준점수"]] },
    { group: "제2외국어", items: [["독일어 Ⅰ", "등급"], ["러시아어 Ⅰ", "등급"], ["베트남어 Ⅰ", "등급"], ["스페인어 Ⅰ", "등급"], ["아랍어 Ⅰ", "등급"], ["일본어 Ⅰ", "등급"], ["중국어 Ⅰ", "등급"], ["프랑스어 Ⅰ", "등급"], ["한문 Ⅰ", "등급"]] },
  ];

  const form = document.getElementById("score-form");
  const calcBtn = document.getElementById("calc-btn");
  const resultPanel = document.getElementById("result-panel");
  const statusLine = document.getElementById("status-line");
  const summaryEl = document.getElementById("summary");
  const body = document.getElementById("result-body");
  const countLine = document.getElementById("count-line");
  const q = document.getElementById("q");
  const kindFilter = document.getElementById("kind-filter");
  const verdictFilter = document.getElementById("verdict-filter");
  const tabs = document.getElementById("track-tabs");
  const tableWrap = document.getElementById("table-wrap");

  let wb = null;
  let track = "문과";
  let rows = [];
  let filteredRows = [];
  let rowHeight = 37;
  const ROW_BUFFER = 12;

  function buildForm() {
    const defaults = (window.JUN2_DATA && window.JUN2_DATA.defaults) || {};
    form.innerHTML = "";
    for (const group of SUBJECTS) {
      const row = document.createElement("div");
      row.className = "score-row";
      const title = document.createElement("h3");
      title.textContent = group.group;
      const fields = document.createElement("div");
      fields.className = "score-fields";
      for (const [name, kind] of group.items) {
        const wrap = document.createElement("div");
        wrap.className = "field";
        const id = "s-" + name;
        wrap.innerHTML = `<label for="${id}">${name} (${kind})</label>`;
        const input = document.createElement("input");
        input.id = id;
        input.dataset.subject = name;
        input.inputMode = "decimal";
        input.placeholder = kind === "등급" ? "1~9" : "표준점수";
        if (defaults[name] != null) input.value = defaults[name];
        wrap.appendChild(input);
        fields.appendChild(wrap);
      }
      row.appendChild(title);
      row.appendChild(fields);
      form.appendChild(row);
    }
  }

  function readScores() {
    const scores = {};
    form.querySelectorAll("input[data-subject]").forEach((input) => {
      const v = input.value.trim();
      if (v !== "") scores[input.dataset.subject] = Number(v);
    });
    return scores;
  }

  function verdictClass(v) {
    if (v === "적정점수 이상") return "safe";
    if (v === "예상점수 이상") return "expected";
    if (v === "소신점수 이상") return "risk";
    if (v === "소신점수 미만") return "below";
    return "blocked";
  }

  function fmt(n, d) {
    if (n == null || n === "" || Number.isNaN(Number(n))) return "-";
    return Number(n).toFixed(d);
  }

  function renderSummary(summary) {
    summaryEl.innerHTML = [
      ["전체", summary.total],
      ["적정 이상", summary.safe],
      ["예상 이상", summary.expected],
      ["소신 이상", summary.risk],
      ["소신 미만", summary.below],
      ["결격·제외", summary.blocked],
    ].map(([k, v]) => `<div class="chip">${k} ${v}</div>`).join("");
  }

  function fillKinds() {
    const kinds = [...new Set(rows.map((r) => r.kind).filter(Boolean))];
    const current = kindFilter.value;
    kindFilter.innerHTML = `<option value="">대학구분 전체</option>` + kinds.map((k) => `<option value="${k}">${k}</option>`).join("");
    kindFilter.value = current;
  }

  const VERDICT_RANK = {
    "적정점수 이상": 3,
    "예상점수 이상": 2,
    "소신점수 이상": 1,
  };

  function matchesVerdict(row, filter) {
    if (!filter) return true;
    if (filter === "blocked") {
      return !["적정점수 이상", "예상점수 이상", "소신점수 이상", "소신점수 미만"].includes(row.verdict);
    }
    if (filter === "소신점수 미만") return row.verdict === "소신점수 미만";
    const need = VERDICT_RANK[filter] || 0;
    return (VERDICT_RANK[row.verdict] || 0) >= need;
  }

  function applyFilters() {
    const query = q.value.trim();
    const kind = kindFilter.value;
    const verdict = verdictFilter.value;
    filteredRows = rows.filter((r) => {
      if (query && !(String(r.univ).includes(query) || String(r.major).includes(query) || String(r.univShort || "").includes(query))) return false;
      if (kind && r.kind !== kind) return false;
      return matchesVerdict(r, verdict);
    });
    tableWrap.scrollTop = 0;
    renderVisibleRows();
    countLine.textContent = `${filteredRows.length}개 표시`;
  }

  function makeSpacer(height) {
    const tr = document.createElement("tr");
    tr.className = "spacer";
    const td = document.createElement("td");
    td.colSpan = 9;
    td.style.height = `${Math.max(0, height)}px`;
    tr.appendChild(td);
    return tr;
  }

  function renderVisibleRows() {
    const total = filteredRows.length;
    const start = Math.max(0, Math.floor(tableWrap.scrollTop / rowHeight) - ROW_BUFFER);
    const visibleCount = Math.ceil(tableWrap.clientHeight / rowHeight) + ROW_BUFFER * 2;
    const end = Math.min(total, start + visibleCount);
    const frag = document.createDocumentFragment();
    frag.appendChild(makeSpacer(start * rowHeight));
    for (let i = start; i < end; i++) {
      const r = filteredRows[i];
      const tr = document.createElement("tr");
      tr.className = verdictClass(r.verdict);
      const cells = [
        r.univ,
        r.major,
        r.verdict,
        fmt(r.total, 2),
        r.pct == null || r.pct === "" ? "-" : fmt(r.pct, 3),
        fmt(r.safe, 2),
        fmt(r.expected, 2),
        fmt(r.risk, 2),
        r.group || "-",
      ];
      cells.forEach((text, idx) => {
        const td = document.createElement("td");
        if (idx === 0 && r.univ) {
          const link = document.createElement("a");
          link.href = "https://search.naver.com/search.naver?ie=UTF-8&sm=whl_hty&query=" + encodeURIComponent(r.univ);
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = r.univ;
          td.appendChild(link);
        } else {
          td.textContent = text == null ? "" : String(text);
        }
        tr.appendChild(td);
      });
      frag.appendChild(tr);
    }
    frag.appendChild(makeSpacer((total - end) * rowHeight));
    body.replaceChildren(frag);
    const sample = body.querySelector("tr:not(.spacer)");
    if (sample) {
      const measured = sample.getBoundingClientRect().height;
      if (measured > 0 && Math.abs(measured - rowHeight) > 0.5) {
        rowHeight = measured;
        renderVisibleRows();
      }
    }
  }

  function renderTable() {
    applyFilters();
  }

  function calculate() {
    statusLine.textContent = "계산 중입니다. 처음 열 때는 몇 초 걸릴 수 있습니다.";
    resultPanel.hidden = false;
    calcBtn.disabled = true;
    setTimeout(() => {
      try {
        if (!wb) wb = new Jun2Engine.Workbook(window.JUN2_DATA);
        const t0 = performance.now();
        const result = Jun2Engine.analyze(wb, readScores(), track);
        rows = result.rows;
        renderSummary(result.summary);
        fillKinds();
        renderTable();
        if (wb) {
          wb.cache = Object.create(null);
          wb.rangeCache = Object.create(null);
          wb.lookupCache = Object.create(null);
        }
        statusLine.textContent = `${track} 기준 · ${Math.round(performance.now() - t0)}ms`;
      } catch (err) {
        statusLine.textContent = "계산 중 오류가 났습니다: " + (err && err.message ? err.message : err);
      } finally {
        calcBtn.disabled = false;
      }
    }, 30);
  }

  calcBtn.addEventListener("click", calculate);
  q.addEventListener("input", renderTable);
  kindFilter.addEventListener("change", renderTable);
  verdictFilter.addEventListener("change", renderTable);
  tableWrap.addEventListener("scroll", renderVisibleRows, { passive: true });
  tabs.addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-track]");
    if (!btn) return;
    track = btn.dataset.track;
    tabs.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === btn));
    if (rows.length) calculate();
  });

  buildForm();
  calculate();
})();
