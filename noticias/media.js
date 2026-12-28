/* Vista «Medios» · terminal regional.
   Toma la semana o el mes más reciente de cada medio y, en vez del top 8 recortado, usa TODAS las
   entidades que ya trae `data.json` (hasta 50 por medio): fusiona alias, descarta ruido y siempre
   muestra 8 filas (las entidades de los puestos #9+ «suben» para completar). Solo lee los datos que
   carga app.js (`sources` → `weeks` / `months`); no hace peticiones nuevas.
   Si este archivo falla, el resto de la página sigue funcionando igual que antes. */
(function () {
  if (typeof state === "undefined" || typeof renderAll !== "function" || typeof sources === "undefined") return;
  const root = $("media-view");
  if (!root) return;

  const SHOW = 8;

  // ---- Reglas editables --------------------------------------------------------------------
  // Medios que no son prensa (aparecen en el generador pero no tienen titulares)
  const EXCLUDE = new Set([83, 62, 112]);
  // País de cada medio, por domain_id
  const META = {
    82: { c: "Chile", f: "🇨🇱" }, 107: { c: "Chile", f: "🇨🇱" },
    108: { c: "Argentina", f: "🇦🇷" }, 130: { c: "Argentina", f: "🇦🇷" },
    132: { c: "Paraguay", f: "🇵🇾" }, 133: { c: "Paraguay", f: "🇵🇾" },
    134: { c: "Perú", f: "🇵🇪" }, 135: { c: "Perú", f: "🇵🇪" }
  };
  const CODES = { Chile: "CL", Argentina: "AR", Paraguay: "PY", "Perú": "PE" };
  // Clave normalizada → nombre canónico. La clave ignora tildes, mayúsculas, puntuación y artículos iniciales,
  // así que «EEUU», «EE.UU» y «Ee. Uu», o «la Argentina» y «Argentina», ya se fusionan solos.
  const ALIASES = {
    eeuu: "EE.UU", estadosunidos: "EE.UU", anglo: "Anglo American", milei: "Javier Milei",
    bocajuniors: "Boca", riverplate: "River", pena: "Santiago Peña", ueno: "Ueno Bank",
    donaldtrump: "Trump", joseantoniokast: "Kast"
  };
  const NOISE = new Set(["audio", "vivo", "ano"]);
  const SEASONAL = new Set(["navidad", "anonuevo", "fiestaspatrias", "nochebuena"]);
  const ICON_SRC = {
    "Navidad": "🎄", "Gobierno": "🏛", "Javier Milei": "🏛", "Kast": "🏛", "Bachelet": "🏛", "Kicillof": "🏛", "Santiago Peña": "🏛",
    "Boluarte": "🏛", "Congreso": "🏛", "Senado": "🏛", "Lula": "🏛", "Bcp": "🏦", "Ueno Bank": "🏦", "Mercosur": "🤝", "Dólar": "💵",
    "Economía": "📈", "Cobre": "⛏", "Los Bronces": "⛏", "Anglo American": "⛏", "Itaipú": "⚡", "Mapocho": "🌊", "Inundaciones": "🌊",
    "El Niño": "🌧", "Lluvias": "🌧", "Clima": "⛅", "Sismo": "🌋", "Temblor": "🌋", "Chile": "🌎", "Argentina": "🌎", "Paraguay": "🌎",
    "Perú": "🌎", "Brasil": "🌎", "España": "🌎", "China": "🌎", "EE.UU": "🇺🇸", "Trump": "🇺🇸", "Santiago": "📍", "Biobío": "📍",
    "Córdoba": "📍", "Rosario": "📍", "Asunción": "📍", "Concepción": "📍", "Lima": "📍", "Buenos Aires": "📍", "Rabat": "📍",
    "Metro": "🚇", "Carabinero": "🚓", "Policía": "🚓", "Justicia": "⚖️", "Colo Colo": "⚽", "Boca": "⚽", "River": "⚽", "Olimpia": "⚽",
    "Cerro Porteño": "⚽", "Alianza Lima": "⚽", "Universitario": "⚽", "Maradona": "⚽", "Tini Stoessel": "🎤", "Wanda Nara": "✨",
    "Gran Hermano": "📺", "WhatsApp": "📱", "León XIV": "⛪"
  };

  // ---- Utilidades ---------------------------------------------------------------------------
  const key = s => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
    .replace(/^(la|el|los|las|papa)\s+/, "").replace(/[^a-z0-9]+/g, "");
  const ICONS = {};
  Object.keys(ICON_SRC).forEach(n => { ICONS[key(n)] = ICON_SRC[n]; });
  const icon = k => ICONS[k] || "•";
  const num = v => Number(v) || 0;
  const fmt = v => num(v).toLocaleString("es-CL");
  const pct = v => v.toLocaleString("es-CL", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
  const isMedia = () => state.view === "media";
  const isDaily = () => M.tab === "daily";
  const isWeekly = () => M.tab === "weekly";
  const isCustom = () => M.tab === "custom";
  const activeMode = () => isDaily() ? "daily" : (isWeekly() || (isCustom() && M.customKind === "week")) ? "weekly" : "monthly";

  const M = { tab: "weekly", customKind: "week", customWeek: null, customMonth: null, alias: true, noise: true, seasonal: false, pct: false, promoted: true, chart: "mentions", pin: null, hover: null };
  let names = new Map();

  function availablePeriods() {
    const activeSrcs = sources.filter(s => !EXCLUDE.has(Number(s.domain_id)));
    const wMap = new Map(), mMap = new Map();
    activeSrcs.forEach(s => {
      (s.weeks || []).forEach(w => { if (w.week_start && !wMap.has(w.week_start)) wMap.set(w.week_start, w); });
      (s.months || []).forEach(m => { if (m.month && !mMap.has(m.month)) mMap.set(m.month, m); });
    });
    const weeksList = [...wMap.values()].sort((a, b) => b.week_start.localeCompare(a.week_start));
    const monthsList = [...mMap.values()].sort((a, b) => b.month.localeCompare(a.month));
    return { weeksList, monthsList };
  }

  // Día (últimas 24h), semana o mes seleccionado (o más reciente) de un medio
  function pick(src) {
    const mode = activeMode();
    if (mode === "daily") {
      if (src.rolling_24h && ((src.rolling_24h.ranking_entidades || []).length || src.rolling_24h.count)) return src.rolling_24h;
      const d = src.days || [];
      return d.length ? d[d.length - 1] : null;
    }
    if (isCustom()) {
      if (M.customKind === "week") {
        const list = src.weeks || [];
        return (M.customWeek && list.find(w => w.week_start === M.customWeek)) || (list.length ? list[list.length - 1] : null);
      }
      const list = src.months || [];
      return (M.customMonth && list.find(m => m.month === M.customMonth)) || (list.length ? list[list.length - 1] : null);
    }
    const list = (mode === "weekly" ? src.weeks : src.months) || [];
    return list.length ? list[list.length - 1] : null;
  }
  const partialOf = p => {
    const mode = activeMode();
    return mode === "daily" ? false : mode === "weekly" ? !p.complete : p.month === dayKey(now).slice(0, 7);
  };
  const labelOf = p => {
    const mode = activeMode();
    if (mode === "daily") {
      if (p.from && p.to) {
        const a = p.from.slice(0, 10), b = p.to.slice(0, 10);
        return a === b ? dateLabel(parseDay(b)) : `${dateLabel(parseDay(a))} – ${dateLabel(parseDay(b))}`;
      }
      return p.date ? dateLabel(parseDay(p.date)) : "Últimas 24h";
    }
    return mode === "weekly" ? weekRangeLabel(p) : monthLabel(p.month);
  };

  function collect() {
    return sources.filter(s => !EXCLUDE.has(Number(s.domain_id))).map(src => {
      const p = pick(src), id = Number(src.domain_id);
      return { id, name: src.source, meta: META[id] || {}, period: p, raw: p ? (p.ranking_entidades || []) : [] };
    });
  }

  // ---- Pipeline: todas las entidades → alias / ruido / estacionales → siempre 8 filas ----------
  function pipeline(cards) {
    const info = { promoted: 0, aliases: new Map(), noise: new Set(), seasonal: new Set(), buffer: 0 };
    const out = cards.map(c => {
      info.buffer = Math.max(info.buffer, c.raw.length);
      const merged = new Map();
      c.raw.forEach((it, idx) => {
        const rank = idx + 1, raw = String(it.entidad == null ? "" : it.entidad).trim();
        if (!raw) return;
        const k0 = key(raw);
        if (M.noise && NOISE.has(k0)) { info.noise.add(raw); return; }
        const alias = M.alias ? ALIASES[k0] : null;
        const shown = alias || raw;
        if (M.seasonal && SEASONAL.has(key(shown))) { info.seasonal.add(shown); return; }
        const k = M.alias ? key(shown) : raw.toLowerCase();
        let e = merged.get(k);
        if (!e) { e = { key: k, alias, variants: new Map(), count: 0, best: rank }; merged.set(k, e); }
        e.count += num(it.apariciones);
        e.variants.set(raw, (e.variants.get(raw) || 0) + num(it.apariciones));
        if (rank < e.best) e.best = rank;
        if (alias && alias !== raw) info.aliases.set(raw, alias);
      });
      const total = num(c.period && c.period.count) || 1;
      const rows = [...merged.values()].map(e => {
        const vs = [...e.variants.entries()].sort((a, b) => b[1] - a[1]);
        const variants = vs.map(v => v[0]);
        const name = e.alias || variants[0];
        const isMerged = M.alias && variants.length > 1;
        return {
          key: e.key, name, count: e.count, best: e.best, variants,
          isMerged, wasRemapped: M.alias && !isMerged && !!e.alias && e.alias !== variants[0],
          isPromoted: e.best > SHOW, percent: e.count / total * 100
        };
      }).sort((a, b) => b.count - a.count || a.best - b.best).slice(0, SHOW);
      rows.forEach((r, i) => { r.rank = i + 1; if (r.isPromoted) info.promoted++; });
      return Object.assign({}, c, { rows, bufferSize: c.raw.length });
    });
    return { cards: out, info };
  }

  function regionalStats(cards) {
    const map = new Map();
    cards.forEach(c => c.rows.forEach(r => {
      let s = map.get(r.key);
      if (!s) { s = { key: r.key, name: r.name, total: 0, media: 0, countries: new Set(), merged: false }; map.set(r.key, s); }
      s.total += r.count; s.media++;
      if (c.meta.c) s.countries.add(c.meta.c);
      if (r.isMerged || r.wasRemapped) s.merged = true;
    }));
    return [...map.values()];
  }

  // ---- Render --------------------------------------------------------------------------------
  const toggle = (id, label, on, color, badge) =>
    `<button type="button" class="tm-tg ${on ? "on " + color : ""}" data-tg="${id}"><i class="tm-dot"></i><span>${label}</span><b>${badge}</b></button>`;

  function rowHtml(r, ctx) {
    const val = M.pct ? pct(r.percent) : fmt(r.count);
    const width = Math.max(6, (M.pct ? r.percent : r.count) / ctx.max * 100);
    const color = r.isMerged || r.wasRemapped ? "g" : ctx.common.has(r.key) ? "a" : "r";
    const badge = r.isMerged
      ? `<span class="tm-b g" title="Alias fusionados: ${esc(r.variants.join(" + "))}">+</span>`
      : r.wasRemapped ? `<span class="tm-b g" title="Normalizado desde: ${esc(r.variants.join(", "))}">≈</span>` : "";
    const prom = M.promoted && r.isPromoted
      ? `<span class="tm-b g" title="Subió desde el puesto #${r.best} de las entidades de la API">↑#${r.best}</span>` : "";
    return `<div class="tm-row" data-k="${esc(r.key)}" tabindex="0"><i class="tm-fill ${color}" style="width:${width.toFixed(1)}%"></i>` +
      `<span class="tm-rk">${r.rank}</span><span class="tm-ic">${icon(r.key)}</span><span class="tm-nm">${esc(r.name)}</span>${badge}${prom}<b class="tm-v">${val}</b></div>`;
  }

  function cardHtml(c, labels, common, unit) {
    const p = c.period, has = c.rows.length > 0;
    const sub = has
      ? `${fmt(p.count)} tit.${partialOf(p) ? ` · ${unit} en curso` : ""}${labels.length > 1 ? ` · ${labelOf(p)}` : ""}`
      : "Sin datos en el periodo";
    const prom = c.rows.filter(r => r.isPromoted).length;
    const max = Math.max(1, ...c.rows.map(r => (M.pct ? r.percent : r.count)));
    const body = has
      ? c.rows.map(r => rowHtml(r, { max, common })).join("") + Array.from({ length: SHOW - c.rows.length }, () => `<div class="tm-row empty"><span class="tm-rk">·</span><span class="tm-nm">—</span></div>`).join("")
      : `<div class="tm-row empty"><span class="tm-nm">Sin entidades</span></div>`;
    const mode = activeMode();
    const where = mode === "daily" ? "diaria" : mode === "weekly" ? "semanal" : "mensual";
    return `<article class="tm-card"><div class="tm-ch"><div class="tm-cn"><h3>${esc(c.name)}</h3><small>${esc(sub)}${M.promoted && prom ? ` <em>↑${prom}</em>` : ""}</small></div>` +
      `<div class="tm-cr">${c.meta.c ? `<span class="tm-flag">${c.meta.f} ${esc(c.meta.c)}</span>` : ""}` +
      `<button type="button" class="tm-go" data-go="${c.id}" title="Abrir la comparativa ${where} de ${esc(c.name)}" aria-label="Abrir la comparativa ${where} de ${esc(c.name)}">↗</button></div></div>` +
      `<div class="tm-rows">${body}</div></article>`;
  }

  function render() {
    if (!sources.length) { root.innerHTML = `<p class="ps">Cargando medios…</p>`; return; }
    const { weeksList, monthsList } = availablePeriods();
    if (!M.customWeek || !weeksList.some(x => x.week_start === M.customWeek)) M.customWeek = weeksList[0] ? weeksList[0].week_start : null;
    if (!M.customMonth || !monthsList.some(x => x.month === M.customMonth)) M.customMonth = monthsList[0] ? monthsList[0].month : null;
    const mode = activeMode(), d = mode === "daily", w = mode === "weekly", c = isCustom();
    const unit = d ? "día" : w ? "semana" : "mes";
    const { cards, info } = pipeline(collect());
    const live = cards.filter(c => c.rows.length), n = live.length;
    const stats = regionalStats(cards);
    const common = new Set(stats.filter(s => s.media >= 2).map(s => s.key));
    names = new Map(stats.map(s => [s.key, s.name]));
    const labels = [...new Set(cards.filter(c => c.period).map(c => labelOf(c.period)))];
    const anyPartial = cards.some(c => c.period && partialOf(c.period));
    const range = labels.length === 1 ? labels[0] : labels.length ? "periodo según cada medio" : "";
    const headlines = live.reduce((a, c) => a + num(c.period.count), 0);
    const codes = [...new Set(live.map(c => CODES[c.meta.c]).filter(Boolean))].join(" · ");

    // Banner de evento regional
    let ban;
    if (M.seasonal && info.seasonal.size) {
      ban = { cls: "g", ic: "🧭", t: "Agenda subyacente activa", h: `Se ocultó <b>${esc([...info.seasonal].join(", "))}</b> para dejar visibles los temas estructurales en cada país.` };
    } else {
      const ev = stats.filter(s => SEASONAL.has(s.key) && s.media >= 2).sort((a, b) => b.media - a.media || b.total - a.total)[0];
      const dom = stats.filter(s => n > 1 && s.media >= Math.ceil(n * 0.6)).sort((a, b) => b.media - a.media || b.total - a.total)[0];
      if (ev) ban = { cls: "a", ic: icon(ev.key), t: "Evento regional detectado", h: `<b>${esc(ev.name)}</b> aparece en <b>${ev.media}/${n}</b> medios (${fmt(ev.total)} menciones en el top ${SHOW}).` };
      else if (dom) ban = { cls: "", ic: "📡", t: "Tema común dominante", h: `<b>${esc(dom.name)}</b> está en el top de <b>${dom.media}/${n}</b> medios.` };
      else ban = { cls: "", ic: "📡", t: "Monitoreo regional", h: "Sin eventos estacionales dominantes en el top actual." };
    }

    // Reglas activas
    const aliasChips = M.alias && info.aliases.size
      ? [...info.aliases.entries()].slice(0, 6).map(([a, b]) => `<span class="tm-chip g">${esc(a)} → ${esc(b)}</span>`).join("") + (info.aliases.size > 6 ? `<span class="tm-chip">+${info.aliases.size - 6} más</span>` : "")
      : "";
    const rules = `<span class="tm-up">Reglas activas:</span>` + aliasChips +
      (M.alias ? `<span class="tm-chip g">+ variantes sin tildes/artículos (EEUU = EE.UU)</span>` : "") +
      (M.noise ? `<span class="tm-chip r">Ruido: ${esc(info.noise.size ? [...info.noise].join(", ") : "AUDIO, año, VIVO")}</span>` : "") +
      (M.seasonal ? `<span class="tm-chip a">Estacional oculto: ${esc(info.seasonal.size ? [...info.seasonal].join(", ") : "Navidad")}</span>` : "");

    // Gráfico regional (top 10)
    const isP = M.chart === "presence";
    const top10 = [...stats].sort((a, b) => isP ? (b.media - a.media || b.total - a.total) : (b.total - a.total || b.media - a.media)).slice(0, 10);
    const maxV = Math.max(1, ...top10.map(s => (isP ? n : s.total)));
    const hero = top10.map((s, i) => {
      const val = isP ? s.media : s.total, width = Math.max(3, val / maxV * 100);
      const color = s.merged ? "g" : s.countries.size >= 2 ? "a" : "r";
      const metric = isP ? `${s.media}/${n} <small>(${fmt(s.total)})</small>` : `${fmt(s.total)} <small>(${s.media}/${n})</small>`;
      return `<div class="tm-row tm-hr" data-k="${esc(s.key)}" tabindex="0"><span class="tm-rk">${String(i + 1).padStart(2, "0")}</span>` +
        `<span class="tm-hl"><span class="tm-ic">${icon(s.key)}</span><span class="tm-nm">${esc(s.name)}</span>${s.merged ? `<span class="tm-b g">alias</span>` : ""}</span>` +
        `<span class="tm-tr"><i class="tm-fill ${color}" style="width:${width.toFixed(1)}%"></i></span><b class="tm-hv">${metric}</b></div>`;
    }).join("");

    // Entidades en común
    const commonList = stats.filter(s => s.media >= 2).sort((a, b) => b.media - a.media || b.total - a.total);
    const chips = commonList.length
      ? commonList.map(s => `<button type="button" class="tm-cc ${s.merged ? "g" : s.countries.size >= 2 ? "a" : ""}" data-k="${esc(s.key)}"><span>${icon(s.key)}</span><b>${esc(s.name)}</b><em>${s.media}/${n}</em></button>`).join("")
      : `<span class="ps">Ninguna entidad se repite entre los medios en este periodo.</span>`;

    root.innerHTML =
      `<div class="tm-top"><div class="tm-top-l">` +
      `<div class="tm-pills"><span class="tm-pill r"><i class="tm-pulse"></i>${d ? "Últimas 24 horas" : (w ? "Semana" : "Mes") + (c ? " seleccionada" : " más reciente")}${range ? " · " + esc(range) : ""}${anyPartial ? " · en curso" : ""}</span>` +
      `<span class="tm-pill g">Buffer: ${info.buffer || 0} → top ${SHOW}</span><span class="tm-st">${n} medios activos · ${fmt(headlines)} titulares</span></div>` +
      `<h2 class="tm-h">Monitor regional de medios${codes ? `<span class="tm-cty">${esc(codes)}</span>` : ""}</h2>` +
      `<p class="tm-p">Usa todas las entidades que la API devuelve por medio: fusiona alias, descarta el ruido y <b>promueve</b> los puestos #${SHOW + 1} en adelante para mantener siempre ${SHOW} filas.</p></div>` +
      `<div class="tm-ban ${ban.cls}"><span class="tm-ban-i">${ban.ic}</span><div><div class="tm-ban-t">${ban.t}</div><div class="tm-ban-h">${ban.h}</div></div></div></div>` +
      `<div class="tm-bar"><div class="seg" role="group" aria-label="Periodo">` +
      `<button type="button" data-mt="daily" class="${M.tab === "daily" ? "on" : ""}">Último día</button>` +
      `<button type="button" data-mt="weekly" class="${M.tab === "weekly" ? "on" : ""}">Última semana</button>` +
      `<button type="button" data-mt="monthly" class="${M.tab === "monthly" ? "on" : ""}">Último mes</button>` +
      `<button type="button" data-mt="custom" class="${c ? "on" : ""}">Elegir período</button></div>` +
      (c ? `<div class="tm-cust"><div class="seg" role="group" aria-label="Tipo de período">` +
        `<button type="button" data-ck="week" class="${M.customKind === "week" ? "on" : ""}">Semana</button>` +
        `<button type="button" data-ck="month" class="${M.customKind === "month" ? "on" : ""}">Mes</button></div>` +
        `<select class="tm-sel" data-cp aria-label="Seleccionar ${M.customKind === "week" ? "semana" : "mes"}">` +
        (M.customKind === "week"
          ? weeksList.map(wk => `<option value="${esc(wk.week_start)}"${wk.week_start === M.customWeek ? " selected" : ""}>${esc(weekRangeLabel(wk))}${!wk.complete ? " (parcial)" : ""}</option>`).join("")
          : monthsList.map(mo => `<option value="${esc(mo.month)}"${mo.month === M.customMonth ? " selected" : ""}>${esc(monthLabel(mo.month))}${mo.month === dayKey(now).slice(0, 7) ? " (en curso)" : ""}</option>`).join("")) +
        `</select></div>` : "") +
      `</div>` +
      `<section class="tm-box"><div class="tm-boxh"><span class="tm-up">Controles del pipeline</span><span class="tm-pill g tm-prom">↑ ${info.promoted} promovidas desde #${SHOW + 1}+</span>` +
      `<button type="button" class="tm-reset" data-reset hidden>✕ Limpiar filtro cruzado (<span data-reset-l></span>)</button></div>` +
      `<div class="tm-tgs">${toggle("alias", "Consolidar alias", M.alias, "g", M.alias ? "ON" : "OFF")}${toggle("noise", "Ocultar ruido", M.noise, "r", M.noise ? "ON" : "OFF")}` +
      `${toggle("seasonal", "Ocultar estacionales", M.seasonal, "a", M.seasonal ? "ON" : "OFF")}${toggle("pct", M.pct ? "Penetración %" : "Menciones", M.pct, "a", M.pct ? "%" : "ABS")}` +
      `${toggle("promoted", `Mostrar promovidas (#${SHOW + 1}+)`, M.promoted, "g", M.promoted ? "ON" : "OFF")}</div>` +
      `<div class="tm-rules">${rules}</div></section>` +
      `<section class="tm-box tm-hero"><div class="tm-boxh"><div><div class="tm-pills"><span class="tm-pill a">Resumen ejecutivo</span><span class="tm-pill">Top 10 regional</span></div>` +
      `<h2 class="tm-h2">Gráfico regional consolidado</h2><p class="tm-p">Consolida alias y resume los países en una sola vista. Haz clic en una barra para resaltar esa entidad en las tarjetas.</p></div>` +
      `<div class="tm-sw"><button type="button" data-cm="mentions" class="${isP ? "" : "on"}">Menciones totales</button><button type="button" data-cm="presence" class="${isP ? "on" : ""}">Presencia por medio (X/${n})</button></div></div>` +
      `<div class="tm-hero-rows">${hero || `<p class="ps">Sin datos.</p>`}</div></section>` +
      `<section class="tm-box"><div class="tm-boxh"><div class="tm-pills"><h2 class="tm-h3">Entidades en común</h2><span class="tm-pill">${commonList.length}</span></div>` +
      `<span class="tm-hint">Haz clic en un chip para resaltarla en las ${n} tarjetas y en el gráfico</span></div><div class="tm-chips">${chips}</div></section>` +
      `<section><div class="tm-boxh tm-gh"><div><h2 class="tm-h3">Top ${SHOW} por medio</h2><p class="tm-p">Cada tarjeta siempre muestra ${SHOW} filas tras el pipeline (todas las entidades → ${SHOW}).</p></div>` +
      `<div class="tm-leg"><span><i class="g"></i>Alias fusionado</span><span><i class="a"></i>En común</span><span><i class="r"></i>Local</span><span class="tm-b g">↑#9</span><span>Promovida</span></div></div>` +
      `<div class="tm-grid">${cards.map(c => cardHtml(c, labels, common, unit)).join("")}</div></section>` +
      `<footer class="tm-foot">Los datos crudos (hasta ${info.buffer || 50} entidades por medio) no se modifican: la limpieza, la fusión y el recorte a ${SHOW} se calculan al vuelo en esta página. Las reglas de alias, ruido y estacionales están al inicio de <code>media.js</code>.</footer>`;
    applyHl();
  }

  // Resalta una entidad en todos los medios (cursor encima, o fijada con un clic)
  function applyHl() {
    const k = M.hover || M.pin;
    root.querySelectorAll("[data-k]").forEach(el => el.classList.toggle("hl", !!k && el.dataset.k === k));
    root.classList.toggle("has-hl", !!k);
    const btn = root.querySelector("[data-reset]");
    if (btn) {
      btn.hidden = !M.pin;
      const l = btn.querySelector("[data-reset-l]");
      if (l && M.pin) l.textContent = names.get(M.pin) || M.pin;
    }
  }

  // Abre la comparativa del medio elegido con las vistas y controles que ya existen
  function openSource(id) {
    const sel = $("f-src");
    sel.value = String(id);
    sel.dispatchEvent(new Event("change"));
    const mode = activeMode();
    const btn = $("view-seg").querySelector(`[data-view="${mode}"]`);
    if (btn && !btn.disabled) btn.click();
    if (mode === "daily") {
      const rBtn = $("range-controls") && $("range-controls").querySelector('[data-r="hoy"]');
      if (rBtn) rBtn.click();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showMedia() {
    ["sentiment-view", "main-grid", "headlines", "kpis", "custom-bar", "range-controls", "daily-controls"].forEach(id => { const el = $(id); if (el) el.style.display = "none"; });
    const lab = $("f-src").closest("label");
    if (lab) lab.style.display = "none";
    root.style.display = "block";
    $("page-title").innerHTML = 'Noticias, <em>quién sale en ellas.</em>';
    $("page-lead").textContent = "Todas las entidades que la API reconoce en cada medio, limpias y comparadas: siempre las 8 que más pesan.";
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

  const TOGGLES = { alias: "alias", noise: "noise", seasonal: "seasonal", pct: "pct", promoted: "promoted" };
  root.addEventListener("click", e => {
    const tab = e.target.closest("[data-mt]");
    if (tab) { M.tab = tab.dataset.mt; render(); return; }
    const ck = e.target.closest("[data-ck]");
    if (ck) { M.customKind = ck.dataset.ck; render(); return; }
    const tg = e.target.closest("[data-tg]");
    if (tg && TOGGLES[tg.dataset.tg]) { M[TOGGLES[tg.dataset.tg]] = !M[TOGGLES[tg.dataset.tg]]; render(); return; }
    const cm = e.target.closest("[data-cm]");
    if (cm) { M.chart = cm.dataset.cm; render(); return; }
    if (e.target.closest("[data-reset]")) { M.pin = null; applyHl(); return; }
    const go = e.target.closest("[data-go]");
    if (go) { openSource(go.dataset.go); return; }
    const row = e.target.closest("[data-k]");
    if (row) { M.pin = M.pin === row.dataset.k ? null : row.dataset.k; applyHl(); }
  });
  root.addEventListener("change", e => {
    const cp = e.target.closest("[data-cp]");
    if (!cp) return;
    if (M.customKind === "week") M.customWeek = cp.value;
    else M.customMonth = cp.value;
    render();
  });
  const over = e => { const el = e.target.closest("[data-k]"); M.hover = el ? el.dataset.k : null; applyHl(); };
  const out = e => { const to = e.relatedTarget; if (!to || !to.closest || !to.closest("[data-k]")) { M.hover = null; applyHl(); } };
  root.addEventListener("mouseover", over);
  root.addEventListener("mouseout", out);
  root.addEventListener("focusin", over);
  root.addEventListener("focusout", out);
  root.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const el = e.target.closest("[data-k][tabindex]");
    if (el) { e.preventDefault(); M.pin = M.pin === el.dataset.k ? null : el.dataset.k; applyHl(); }
  });
})();
