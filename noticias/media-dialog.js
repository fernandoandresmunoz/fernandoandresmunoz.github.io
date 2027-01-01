/* Ventana con los titulares de una entidad (vista «Medios»).
   Se abre al hacer clic en una entidad: una fila de tarjeta muestra los titulares de ese medio, una barra del gráfico
   o un chip muestran los de todos los medios. Usa los titulares que ya están en `data.json` (los últimos 30 días,
   con sus enlaces) y los `noticias_ids` de cada entidad. Pagina de 10 en 10. No hace peticiones.
   Si este archivo falla, la vista Medios sigue funcionando (el clic solo resalta la entidad). */
(function () {
  const B = window.__media;
  if (!B) return;
  const { M, icon, applyHl } = B;

  const PER_PAGE = 10;
  const D = { key: null, scope: "all", page: 1, sort: "recent", ctx: null };
  const idxCache = new WeakMap();
  let dlg = null;

  // Índice id → titular (por medio), con los días guardados y las ventanas de 24 h
  function articleIndex(src) {
    let idx = idxCache.get(src);
    if (idx) return idx;
    idx = new Map();
    const add = a => { if (a && a.id != null && !idx.has(String(a.id))) idx.set(String(a.id), a); };
    (src.days || []).forEach(d => (d.articles || []).forEach(add));
    [src.rolling_24h, src.previous_24h].forEach(w => ((w && w.articles) || []).forEach(add));
    idxCache.set(src, idx);
    return idx;
  }

  function headlinesFor(k) {
    const srcStats = D.ctx ? D.ctx.stats : B.last.stats;
    const srcNames = D.ctx ? D.ctx.names : B.names;
    const st = srcStats.find(s => s.key === k);
    const perMedia = st ? st.by.map(b => {
      const idx = articleIndex(b.src), seen = new Set(), items = [];
      let missing = 0;
      b.ids.forEach(raw => {
        const id = String(raw);
        if (seen.has(id)) return;
        seen.add(id);
        const a = idx.get(id);
        if (!a) { missing++; return; }
        const score = a.score_sentimiento == null ? null : Number(a.score_sentimiento);
        items.push({
          title: String(a.title || "(sin título)"), link: a.link, ts: Date.parse(a.created_at || a.published || "") || 0,
          id: b.id, medio: b.name, meta: b.meta, score: Number.isFinite(score) ? score : null, label: a.sentimiento_predicho || ""
        });
      });
      return { id: b.id, name: b.name, meta: b.meta, items, missing };
    }).sort((a, b) => b.items.length - a.items.length) : [];
    return { name: srcNames.get(k) || k, perMedia };
  }

  const when = ts => ts
    ? `${new Date(ts).toLocaleDateString("es-CL", { day: "numeric", month: "short" }).replace(".", "")} · ${new Date(ts).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false })}`
    : "";
  const sentPill = it => {
    if (it.score == null && !it.label) return "";
    const lab = String(it.label || (it.score <= -25 ? "NEG" : it.score >= 25 ? "POS" : "NEU")).toUpperCase().slice(0, 3);
    const cls = lab === "NEG" ? "r" : lab === "POS" ? "g" : "n";
    const sc = it.score == null ? "" : " " + (it.score > 0 ? "+" : it.score < 0 ? "−" : "") + Math.abs(Math.round(it.score));
    return `<span class="td-s ${cls}">${esc(lab)}${sc}</span>`;
  };

  function renderDialog() {
    const info = headlinesFor(D.key);
    const scoped = D.scope === "all" ? info.perMedia : info.perMedia.filter(m => String(m.id) === String(D.scope));
    const items = scoped.flatMap(m => m.items);
    const missing = scoped.reduce((a, m) => a + m.missing, 0);
    const hasScore = items.some(i => i.score != null);
    if (D.sort === "neg" && hasScore) items.sort((a, b) => (a.score == null) - (b.score == null) || a.score - b.score || b.ts - a.ts);
    else items.sort((a, b) => b.ts - a.ts);
    const pages = Math.max(1, Math.ceil(items.length / PER_PAGE));
    D.page = Math.min(Math.max(1, D.page), pages);
    const from = (D.page - 1) * PER_PAGE, slice = items.slice(from, from + PER_PAGE);

    const allCount = info.perMedia.reduce((a, m) => a + m.items.length, 0);
    const scope = info.perMedia.length > 1
      ? `<div class="td-scope" role="group" aria-label="Filtrar por medio"><button type="button" data-d="scope" data-v="all" class="${D.scope === "all" ? "on" : ""}">Todos <em>${allCount}</em></button>` +
        info.perMedia.map(m => `<button type="button" data-d="scope" data-v="${m.id}" class="${String(D.scope) === String(m.id) ? "on" : ""}">${m.meta && m.meta.f ? m.meta.f + " " : ""}${esc(m.name)} <em>${m.items.length}</em></button>`).join("") + `</div>`
      : "";
    const sort = hasScore
      ? `<div class="td-sort" role="group" aria-label="Orden"><button type="button" data-d="sort" data-v="recent" class="${D.sort === "recent" ? "on" : ""}">Recientes</button><button type="button" data-d="sort" data-v="neg" class="${D.sort === "neg" ? "on" : ""}">Más negativos</button></div>`
      : "";
    const list = slice.length
      ? `<ul class="td-list">${slice.map(it => {
          const ok = /^https?:\/\//i.test(String(it.link || ""));
          const inner = `<span class="td-t">${esc(it.title)}</span><span class="td-m"><span>${it.meta && it.meta.f ? it.meta.f + " " : ""}${esc(it.medio)}</span>${it.ts ? `<span>${when(it.ts)}</span>` : ""}${sentPill(it)}</span>`;
          return `<li>${ok ? `<a class="td-a" href="${esc(it.link)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : `<div class="td-a">${inner}</div>`}</li>`;
        }).join("")}</ul>`
      : `<p class="td-empty">${missing ? `Los ${missing} titulares de este periodo son anteriores a los últimos 30 días que guarda esta página.` : "No hay titulares disponibles para esta entidad en los datos cargados."}</p>`;
    const pager = pages > 1
      ? `<div class="td-pager"><button type="button" data-d="page" data-v="${D.page - 1}"${D.page <= 1 ? " disabled" : ""}>‹ Anterior</button><span>Página ${D.page} de ${pages}</span><button type="button" data-d="page" data-v="${D.page + 1}"${D.page >= pages ? " disabled" : ""}>Siguiente ›</button></div>`
      : "";

    const rangeText = D.ctx ? D.ctx.range : B.last.range;
    dlg.innerHTML =
      `<div class="td-head"><div class="td-hl"><h2 id="tm-dlg-title"><span>${icon(D.key)}</span> ${esc(info.name)}</h2>` +
      `<p>${rangeText ? esc(rangeText) + " · " : ""}${items.length} titular${items.length === 1 ? "" : "es"}${D.scope === "all" ? " en " + info.perMedia.filter(m => m.items.length).length + " medio(s)" : ""}</p></div>` +
      `<div class="td-ha"><button type="button" data-d="pin" title="Resaltar esta entidad en todos los medios">📌 Resaltar</button><button type="button" data-d="close" aria-label="Cerrar">✕</button></div></div>` +
      (scope || sort ? `<div class="td-tools">${scope}${sort}</div>` : "") +
      `<div class="td-body" tabindex="-1" role="region" aria-label="Titulares de ${esc(info.name)}">${list}</div>` +
      `<div class="td-foot"><span>${items.length ? `Mostrando ${from + 1}–${from + slice.length} de ${items.length}` : "0 titulares"}</span>` +
      `${missing ? `<span class="td-note">+${missing} fuera de los últimos 30 días</span>` : ""}${pager}</div>`;
  }

  function ensureDialog() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "tm-dlg";
    dlg.setAttribute("aria-labelledby", "tm-dlg-title");
    dlg.addEventListener("click", e => {
      if (e.target === dlg) { dlg.close(); return; }          // clic en el fondo
      const b = e.target.closest("[data-d]");
      if (!b || b.disabled) return;
      const v = b.dataset.v;
      if (b.dataset.d === "close") { dlg.close(); return; }
      if (b.dataset.d === "pin") {
        if (D.ctx && D.ctx.onPin) D.ctx.onPin(D.key);
        else { M.pin = D.key; applyHl(); }
        dlg.close();
        return;
      }
      if (b.dataset.d === "scope") { D.scope = v; D.page = 1; }
      else if (b.dataset.d === "sort") { D.sort = v; D.page = 1; }
      else if (b.dataset.d === "page") D.page = Number(v);
      renderDialog();
      const body = dlg.querySelector(".td-body");
      if (body) { body.scrollTop = 0; if (b.dataset.d === "page") body.focus({ preventScroll: true }); }
    });
    dlg.addEventListener("keydown", e => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      D.page += e.key === "ArrowRight" ? 1 : -1;
      renderDialog();
    });
    dlg.addEventListener("close", () => {
      document.documentElement.classList.remove("tm-lock");
      const cleanup = () => {
        const active = document.activeElement;
        if (active && active.closest && active.closest("#media-view [data-k], #global-view [data-gk]")) active.blur();
        if (D.ctx && D.ctx.onClose) D.ctx.onClose();
        else { M.hover = null; applyHl(); }
      };
      cleanup();
      requestAnimationFrame(cleanup);
    });
    document.body.appendChild(dlg);
    return dlg;
  }

  function openDialog(k, scope, ctx) {
    Object.assign(D, { key: k, scope: scope || "all", page: 1, sort: "recent", ctx: ctx || null });
    ensureDialog();
    renderDialog();
    document.documentElement.classList.add("tm-lock");
    if (typeof dlg.showModal === "function") { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute("open", "");
  }

  // Fila de una tarjeta → titulares de ese medio; barra del gráfico o chip → todos los medios
  function openRow(el) {
    const card = el.closest("[data-mid]");
    openDialog(el.dataset.k, card ? card.dataset.mid : "all", null);
  }

  function openCustom(k, ctx) {
    openDialog(k, "all", ctx);
  }

  window.MediaDialog = { openRow, openDialog, openCustom };
})();
