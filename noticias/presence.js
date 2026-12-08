/* Sub-tab «Presencia» dentro de las comparativas semanal y mensual.
   +1 punto por cada semana (o mes) en que una entidad aparece en el top 8 de esa tabla.
   Solo lee los datos que ya carga app.js (weeks / months); no hace ninguna petición nueva.
   Si este archivo falla, la página sigue funcionando igual que antes. */
(function () {
  if (typeof state === "undefined" || typeof renderAll !== "function" || typeof weeks === "undefined") return;

  const TOP_N = 8;
  const P = { mode: "trend", top: 15, sel: null };
  const isCmp = () => state.view === "monthly" || state.view === "weekly";
  const isWeekly = () => state.view === "weekly";

  // Semanas o meses que entran al cálculo (mismo criterio que el gráfico de tendencia)
  function periods() {
    const w = isWeekly(), series = w ? weeks : months;
    const curKey = w ? weekStartKey(now) : dayKey(now).slice(0, 7);
    const include = w ? state.includeCurrentWeek : state.includeCurrentMonth;
    return series
      .filter(p => include || (w ? p.week_start : p.month) !== curKey)
      .map(p => ({
        label: w ? weekRangeLabel(p) : monthLabel(p.month),
        partial: w ? !p.complete : p.month === curKey,
        top: (p.ranking_entidades || []).slice(0, TOP_N)
      }));
  }

  function compute() {
    const ps = periods(), map = new Map();
    ps.forEach((p, i) => p.top.forEach((item, pos) => {
      const id = rankId(item);
      let e = map.get(id);
      if (!e) { e = { id, name: item.entidad, points: 0, total: 0, hits: Array(ps.length).fill(0) }; map.set(id, e); }
      if (e.hits[i]) return; // una entidad suma como máximo 1 punto por período
      e.points++;
      e.total += Number(item.apariciones) || 0;
      e.hits[i] = pos + 1;
    }));
    const list = [...map.values()].sort((a, b) => b.points - a.points || b.total - a.total || String(a.name).localeCompare(String(b.name), "es"));
    return { ps, list };
  }

  function render() {
    const w = isWeekly(), unit = w ? "semana" : "mes", units = w ? "semanas" : "meses";
    const { ps, list } = compute(), N = ps.length;
    const view = $("presence-view"), detail = $("presence-detail");

    $("chart-title").textContent = `Presencia en el top ${TOP_N} ${w ? "semanal" : "mensual"}`;
    $("chart-sub").textContent = N
      ? `+1 punto por cada ${unit} en que la entidad aparece en el top ${TOP_N} · máximo ${N}`
      : "Sin datos";

    if (!N) {
      view.innerHTML = `<p class="ps">No hay ${units} disponibles.</p>`;
      detail.innerHTML = "";
      return;
    }

    const shown = list.slice(0, P.top);
    if (!shown.some(e => e.id === P.sel)) P.sel = shown[0] ? shown[0].id : null;
    const ticks = [0, .25, .5, .75, 1].map(f => Math.round(N * f));

    view.innerHTML =
      `<div class="pr-top"><div class="seg" role="group" aria-label="Cantidad de entidades">${[10, 15, 25].map(n => `<button type="button" data-top="${n}" class="${P.top === n ? "on" : ""}">Top ${n}</button>`).join("")}</div></div>` +
      `<div class="pr-axis"><span>#</span><span>Entidad</span><span class="pr-ticks">${ticks.map(t => `<span>${t}</span>`).join("")}</span><span style="text-align:right">Puntos</span></div>` +
      shown.map((e, i) => `<button type="button" class="pbar${e.id === P.sel ? " sel" : ""}" data-id="${esc(e.id)}"><span class="mute-n">${i + 1}</span><span class="pn">${esc(e.name)}</span><span class="ptrack"><i style="width:${(e.points / N * 100).toFixed(1)}%"></i></span><span class="ppts">${e.points} <span>de ${N}</span></span></button>`).join("") +
      `<p class="ps pr-note">Empates: se ordenan por apariciones totales en esas tablas. ${w ? "En «Comparativa mensual» el mismo gráfico cuenta meses." : "En «Comparativa semanal» el mismo gráfico cuenta semanas."}</p>`;

    // Detalle de la entidad seleccionada
    const e = list.find(x => x.id === P.sel);
    if (!e) { detail.innerHTML = ""; return; }
    const best = Math.min(...e.hits.filter(Boolean));
    let streak = 0;
    for (let i = N - 1; i >= 0 && e.hits[i]; i--) streak++;
    let lastOut = null;
    for (let i = N - 1; i >= 0; i--) if (!e.hits[i]) { lastOut = ps[i].label; break; }
    const dots = ps.map((p, i) => `<i class="${e.hits[i] ? "on" : ""}${p.partial ? " cur" : ""}" title="${esc(p.label)}${e.hits[i] ? ` · puesto ${e.hits[i]}` : " · fuera del top " + TOP_N}"></i>`).join("");
    detail.innerHTML =
      `<div class="pt">Detalle · <span style="color:var(--acc)">${esc(e.name)}</span></div>` +
      `<div class="ps">Al hacer clic en otra barra cambia la entidad</div>` +
      `<div class="pd-big">${e.points} <span>de ${N} ${units}</span></div>` +
      `<div class="pd-dots" role="img" aria-label="${esc(e.name)}: aparece en ${e.points} de ${N} ${units}">${dots}</div>` +
      `<div class="pd-ends"><span>${esc(ps[0].label)}</span><span>${esc(ps[N - 1].label)}</span></div>` +
      `<div class="pd-row"><span>Mejor posición</span><strong>${Number.isFinite(best) ? best + ".º" : "—"}</strong></div>` +
      `<div class="pd-row"><span>Racha actual</span><strong>${streak} ${streak === 1 ? unit : units}</strong></div>` +
      `<div class="pd-row"><span>Última vez fuera del top ${TOP_N}</span><strong>${lastOut ? esc(lastOut) : "nunca"}</strong></div>` +
      `<div class="pd-leg"><span><i style="background:var(--acc);border:1.5px solid var(--acc)"></i>Aparece</span><span><i style="border:1.5px solid var(--mute)"></i>No aparece</span><span><i style="border:1.5px dashed var(--mute)"></i>${w ? "Semana" : "Mes"} en curso</span></div>`;
  }

  // Muestra u oculta el modo Presencia según la vista y el sub-tab elegido
  function sync() {
    const cmp = isCmp(), on = cmp && P.mode === "presence";
    const modeSeg = $("chart-mode");
    modeSeg.style.display = cmp ? "inline-flex" : "none";
    modeSeg.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.cm === P.mode));
    $("chart-box").style.display = on ? "none" : "";
    $("entity-pills").style.display = on ? "none" : "";
    $("presence-view").style.display = on ? "block" : "none";
    [...$("rlist").parentElement.children].forEach(el => {
      if (el.id === "presence-detail") el.style.display = on ? "block" : "none";
      else el.style.display = on ? "none" : "";
    });
    if (on) render();
  }

  // Engancha el render existente sin modificarlo
  const baseRenderAll = renderAll;
  renderAll = function () {
    baseRenderAll();
    try { sync(); } catch (error) { console.error("Presencia:", error); }
  };

  $("chart-mode").addEventListener("click", event => {
    const b = event.target.closest("button[data-cm]");
    if (!b) return;
    P.mode = b.dataset.cm;
    sync();
  });
  $("presence-view").addEventListener("click", event => {
    const top = event.target.closest("[data-top]"), bar = event.target.closest("[data-id]");
    if (top) P.top = Number(top.dataset.top);
    else if (bar) P.sel = bar.dataset.id;
    else return;
    render();
  });
  $("include-current-period").addEventListener("change", () => {
    if (isCmp() && P.mode === "presence") render();
  });

  sync();
})();
