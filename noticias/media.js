/* Vista «Medios»: la última tabla semanal o mensual (top 8) de cada medio, lado a lado.
   Solo lee los datos que ya carga app.js (`sources`, con sus `weeks` y `months`); no hace peticiones nuevas.
   Si este archivo falla, la página sigue funcionando igual que antes. */
(function () {
  if (typeof state === "undefined" || typeof renderAll !== "function" || typeof sources === "undefined") return;
  const root = $("media-view");
  if (!root) return;

  const TOP_N = 8;
  const M = { tab: "weekly", pin: null, hover: null };
  const isMedia = () => state.view === "media";
  const norm = s => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const num = v => Number(v) || 0;
  const fmt = v => num(v).toLocaleString("es-CL");
  const isWeekly = () => M.tab === "weekly";

  // Semana o mes más reciente de un medio, aunque esté en curso
  function pick(src) {
    const list = (isWeekly() ? src.weeks : src.months) || [];
    return list.length ? list[list.length - 1] : null;
  }
  const partialOf = p => (isWeekly() ? !p.complete : p.month === dayKey(now).slice(0, 7));
  const labelOf = p => (isWeekly() ? weekRangeLabel(p) : monthLabel(p.month));

  function collect() {
    return sources.map(src => {
      const p = pick(src);
      return { id: Number(src.domain_id), name: src.source, period: p, top: p ? (p.ranking_entidades || []).slice(0, TOP_N) : [] };
    });
  }

  function card(c, unit, labels) {
    const p = c.period;
    const sub = p && c.top.length
      ? `${fmt(p.count)} titulares${partialOf(p) ? ` · ${unit} en curso` : ""}${labels.length > 1 ? ` · ${labelOf(p)}` : ""}`
      : "Sin datos en el periodo";
    const max = Math.max(1, ...c.top.map(i => num(i.apariciones)));
    const rows = c.top.length
      ? c.top.map(i => `<li data-k="${esc(norm(i.entidad))}" tabindex="0"><i style="width:${(num(i.apariciones) / max * 100).toFixed(1)}%"></i><span>${esc(i.entidad)}</span><b>${fmt(i.apariciones)}</b></li>`).join("")
      : `<li class="empty">Sin entidades</li>`;
    const where = isWeekly() ? "semanal" : "mensual";
    return `<article class="mx-med"><div class="mx-hd"><div><h3>${esc(c.name)}</h3><small>${esc(sub)}</small></div>` +
      `<button type="button" class="mx-go" data-go="${c.id}" title="Abrir la comparativa ${where} de ${esc(c.name)}" aria-label="Abrir la comparativa ${where} de ${esc(c.name)}">↗</button></div><ol>${rows}</ol></article>`;
  }

  function render() {
    if (!sources.length) { root.innerHTML = `<p class="ps">Cargando medios…</p>`; return; }
    const w = isWeekly(), unit = w ? "semana" : "mes";
    const cards = collect(), data = cards.filter(c => c.top.length);
    const labels = [...new Set(cards.filter(c => c.period).map(c => labelOf(c.period)))];
    const anyPartial = cards.some(c => c.period && partialOf(c.period));
    const range = labels.length === 1 ? labels[0] + (anyPartial ? ` · ${unit} en curso` : "") : labels.length ? "Periodo según cada medio" : "";

    // Entidades que aparecen en el top 8 de más de un medio (se comparan por nombre)
    const map = new Map();
    data.forEach(c => c.top.forEach(i => {
      const k = norm(i.entidad);
      let e = map.get(k);
      if (!e) { e = { key: k, name: i.entidad, medios: 0, total: 0 }; map.set(k, e); }
      e.medios++; e.total += num(i.apariciones);
    }));
    const common = [...map.values()].filter(e => e.medios >= 2).sort((a, b) => b.medios - a.medios || b.total - a.total).slice(0, 8);

    root.innerHTML =
      `<div class="mx-top"><div class="seg" role="group" aria-label="Periodo">` +
      `<button type="button" data-mt="weekly" class="${w ? "on" : ""}">Última semana</button><button type="button" data-mt="monthly" class="${w ? "" : "on"}">Último mes</button></div>` +
      `<div class="mx-meta"><span class="mx-range">${esc(range)}</span></div></div>` +
      `<div class="mx-card"><span class="pt">Entidades en común</span><div class="ps">Las que aparecen en el top ${TOP_N} de más de un medio</div>` +
      `<div class="mx-chips">${common.length ? common.map(e => `<button type="button" class="mx-chip" data-pin="${esc(e.key)}"><b>${esc(e.name)}</b> en ${e.medios} de ${data.length}</button>`).join("") : `<span class="ps">Ninguna entidad se repite entre los medios en este periodo.</span>`}</div></div>` +
      `<div class="mx-card"><span class="pt">Top ${TOP_N} por medio</span><div class="ps">${w ? "Semana más reciente" : "Mes más reciente"} de cada medio, aunque esté en curso, según el ranking de OneSource</div>` +
      `<div class="mx-grid">${cards.map(c => card(c, unit, labels)).join("")}</div></div>`;
    applyHl();
  }

  // Resalta una entidad en todas las tarjetas (al pasar el cursor, o fijada con un clic)
  function applyHl() {
    const key = M.hover || M.pin, grid = root.querySelector(".mx-grid");
    root.querySelectorAll("[data-k]").forEach(el => el.classList.toggle("hl", !!key && el.dataset.k === key));
    root.querySelectorAll("[data-pin]").forEach(el => el.classList.toggle("on", !!key && el.dataset.pin === key));
    if (grid) grid.classList.toggle("has-hl", !!key);
  }

  // Abre la comparativa del medio elegido con las vistas y controles que ya existen
  function openSource(id) {
    const sel = $("f-src");
    sel.value = String(id);
    sel.dispatchEvent(new Event("change"));
    const btn = $("view-seg").querySelector(`[data-view="${M.tab}"]`);
    if (btn && !btn.disabled) btn.click();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showMedia() {
    ["sentiment-view", "main-grid", "headlines", "kpis", "custom-bar", "range-controls", "daily-controls"].forEach(id => { const el = $(id); if (el) el.style.display = "none"; });
    const lab = $("f-src").closest("label");
    if (lab) lab.style.display = "none";
    root.style.display = "block";
    $("page-title").innerHTML = 'Noticias, <em>quién sale en ellas.</em>';
    $("page-lead").textContent = "La última tabla de cada medio, lado a lado, para ver qué entidades se repiten y cuáles son propias de cada uno.";
    $("data-note").textContent = "Entidades y apariciones provienen de las APIs existentes de OneSource. Esta vista usa los datos ya cargados de todos los medios.";
    render();
  }

  // Engancha el render existente sin modificarlo: fuera de «Medios» todo corre igual que antes
  const baseRenderAll = renderAll;
  renderAll = function () {
    if (!isMedia()) {
      baseRenderAll();
      root.style.display = "none";
      const lab = $("f-src").closest("label");
      if (lab) lab.style.display = "";
      return;
    }
    try { showMedia(); } catch (error) {
      console.error("Medios:", error);
      root.innerHTML = `<p class="ps">No se pudo mostrar la vista Medios: ${esc(error.message)}</p>`;
    }
  };

  root.addEventListener("click", e => {
    const tab = e.target.closest("[data-mt]");
    if (tab) { M.tab = tab.dataset.mt; render(); return; }
    const go = e.target.closest("[data-go]");
    if (go) { openSource(go.dataset.go); return; }
    const pin = e.target.closest("[data-pin],[data-k]");
    if (pin) { const k = pin.dataset.pin || pin.dataset.k; M.pin = M.pin === k ? null : k; applyHl(); }
  });
  const over = e => { const el = e.target.closest("[data-k],[data-pin]"); M.hover = el ? (el.dataset.k || el.dataset.pin) : null; applyHl(); };
  const out = e => { const to = e.relatedTarget; if (!to || !to.closest || !to.closest("[data-k],[data-pin]")) { M.hover = null; applyHl(); } };
  root.addEventListener("mouseover", over);
  root.addEventListener("mouseout", out);
  root.addEventListener("focusin", over);
  root.addEventListener("focusout", out);
  root.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const li = e.target.closest("li[data-k]");
    if (li) { e.preventDefault(); M.pin = M.pin === li.dataset.k ? null : li.dataset.k; applyHl(); }
  });
})();
