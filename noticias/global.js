/* Vistas «Top global» y «Top Chile» · gráfico de barras consolidado (presencia / menciones),
   gráficos de línea (titulares y medios) + tarjetas por mes y por semana.
   Usa exclusivamente los datos ya cargados en `sources`. */
(function () {
  if (typeof state === "undefined" || typeof renderAll !== "function" || typeof sources === "undefined") return;
  const root = $("global-view");
  if (!root) return;

  const SHOW = 8;
  const EXCLUDE = new Set([83, 62, 112]);
  const CHILE_IDS = new Set([82, 107, 139]); // Emol, Radio Bío-Bío, Diario Financiero
  const META = {
    82: { c: "Chile", f: "🇨🇱" }, 107: { c: "Chile", f: "🇨🇱" }, 139: { c: "Chile", f: "🇨🇱" },
    108: { c: "Argentina", f: "🇦🇷" }, 130: { c: "Argentina", f: "🇦🇷" },
    132: { c: "Paraguay", f: "🇵🇾" }, 133: { c: "Paraguay", f: "🇵🇾" },
    134: { c: "Perú", f: "🇵🇪" }, 135: { c: "Perú", f: "🇵🇪" }
  };
  const ALIASES = {
    eeuu: "EE.UU", estadosunidos: "EE.UU", anglo: "Anglo American", milei: "Javier Milei",
    bocajuniors: "Boca", riverplate: "River", pena: "Santiago Peña", ueno: "Ueno Bank",
    donaldtrump: "Trump", joseantoniokast: "Kast"
  };
  const NOISE = new Set(["audio", "vivo", "ano"]);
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

  const VIEWS = {
    global: {
      filter: s => !EXCLUDE.has(Number(s.domain_id)),
      lead: "Presencia y entidades clave entre todos los medios de prensa por mes y por semana.",
      note: "Entidades y apariciones provienen de las APIs existentes de OneSource. Consolidado entre todos los medios activos.",
      badgeLabel: "Top 20 global",
      scopeText: n => `los ${n} medios activos`,
      titleSuffix: "todos los medios",
    },
    chile: {
      filter: s => CHILE_IDS.has(Number(s.domain_id)),
      lead: "Presencia y entidades clave en medios de Chile (Emol, Radio Bío-Bío y Diario Financiero) por mes y por semana.",
      note: "Entidades y apariciones provienen de las APIs existentes de OneSource. Consolidado de Emol, Radio Bío-Bío y Diario Financiero.",
      badgeLabel: "Top 20 Chile",
      scopeText: n => `Emol, Radio Bío-Bío y Diario Financiero (${n} medios)`,
      titleSuffix: "medios de Chile",
    },
  };

  const STATES = {
    global: { tab: "monthly", sub: "rankings", metric: "presence", gauss: "unified", alias: true, noise: true, pin: null, hover: null, hoverPeriod: null },
    chile: { tab: "monthly", sub: "rankings", metric: "presence", gauss: "unified", alias: true, noise: true, pin: null, hover: null, hoverPeriod: null },
  };
  const currentState = () => STATES[state.view] || STATES.global;
  const currentCfg = () => VIEWS[state.view] || VIEWS.global;
  const artCache = new WeakMap();
  let lastGauss = null;
  let lastViewData = null;

  function articleIndex(src) {
    let idx = artCache.get(src);
    if (idx) return idx;
    idx = new Map();
    const add = a => { if (a && a.id != null && !idx.has(String(a.id))) idx.set(String(a.id), a); };
    (src.days || []).forEach(d => (d.articles || []).forEach(add));
    [src.rolling_24h, src.previous_24h].forEach(w => ((w && w.articles) || []).forEach(add));
    artCache.set(src, idx);
    return idx;
  }

  function entitySentiment(bySrc) {
    let sum = 0, n = 0;
    bySrc.forEach((ids, src) => {
      const idx = articleIndex(src);
      ids.forEach(id => {
        const a = idx.get(id);
        if (!a || a.score_sentimiento == null) return;
        const sc = Number(a.score_sentimiento);
        if (Number.isFinite(sc)) { sum += sc; n++; }
      });
    });
    return n ? { avg: Math.round(sum / n), sum, n } : null;
  }

  const key = s => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
    .replace(/^(la|el|los|las|papa)\s+/, "").replace(/[^a-z0-9]+/g, "");
  const ICONS = {};
  Object.keys(ICON_SRC).forEach(n => { ICONS[key(n)] = ICON_SRC[n]; });
  const icon = k => ICONS[k] || "•";
  const num = v => Number(v) || 0;
  const fmt = v => num(v).toLocaleString("es-CL");

  function buildPeriods(cfg, G) {
    const activeSources = sources.filter(cfg.filter);
    const isWeekly = G.tab === "weekly";
    const byKey = new Map();

    activeSources.forEach(src => {
      const list = (isWeekly ? src.weeks : src.months) || [];
      list.forEach(p => {
        const pk = isWeekly ? p.week_start : p.month;
        if (!pk) return;
        let bucket = byKey.get(pk);
        if (!bucket) {
          bucket = {
            key: pk,
            period: p,
            count: 0,
            mediaSet: new Set(),
            complete: isWeekly ? !!p.complete : true,
            entities: new Map()
          };
          byKey.set(pk, bucket);
        }
        bucket.count += num(p.count);
        if (num(p.count) > 0 || (p.ranking_entidades || []).length) bucket.mediaSet.add(src.domain_id);
        if (isWeekly && !p.complete) bucket.complete = false;

        (p.ranking_entidades || []).forEach(it => {
          const raw = String(it.entidad == null ? "" : it.entidad).trim();
          if (!raw) return;
          const k0 = key(raw);
          if (G.noise && NOISE.has(k0)) return;
          const alias = G.alias ? ALIASES[k0] : null;
          const shown = alias || raw;
          const ek = G.alias ? key(shown) : raw.toLowerCase();
          let ent = bucket.entities.get(ek);
          if (!ent) {
            ent = { key: ek, name: shown, variants: new Map(), count: 0, mediaSet: new Set(), bySrc: new Map(), merged: false };
            bucket.entities.set(ek, ent);
          }
          const ap = num(it.apariciones);
          ent.count += ap;
          ent.mediaSet.add(src.domain_id);
          let idSet = ent.bySrc.get(src);
          if (!idSet) { idSet = new Set(); ent.bySrc.set(src, idSet); }
          (it.noticias_ids || []).forEach(id => idSet.add(String(id)));
          ent.variants.set(raw, (ent.variants.get(raw) || 0) + ap);
          if (G.alias && (ent.variants.size > 1 || (alias && alias !== raw))) ent.merged = true;
          if (!alias && ent.variants.size > 1) {
            const topVar = [...ent.variants.entries()].sort((a, b) => b[1] - a[1])[0];
            if (topVar) ent.name = topVar[0];
          }
        });
      });
    });

    const sorted = [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
    const cardStats = new Map();
    sorted.forEach(b => {
      b.top8 = [...b.entities.values()]
        .sort((a, c) => c.count - a.count || c.mediaSet.size - a.mediaSet.size)
        .slice(0, SHOW);
      b.top8.forEach(ent => {
        const sent = entitySentiment(ent.bySrc);
        ent.sentAvg = sent ? sent.avg : null;
        ent.sentSum = sent ? sent.sum : 0;
        ent.sentN = sent ? sent.n : 0;
        let cs = cardStats.get(ent.key);
        if (!cs) {
          cs = { key: ent.key, name: ent.name, total: 0, periodsCount: 0, merged: false };
          cardStats.set(ent.key, cs);
        }
        cs.name = ent.name;
        cs.total += ent.count;
        cs.periodsCount += 1;
        if (ent.merged) cs.merged = true;
      });
    });

    return { activeCount: activeSources.length, periods: sorted, stats: [...cardStats.values()] };
  }

  function renderLineCard(opts) {
    const { id, title, subtitle, badge, periods, values, color, maxVal, isWeekly, unitLabel } = opts;
    if (!periods.length) {
      return `<section class="panel"><div class="ph"><div><div class="pt">${esc(title)}</div><div class="ps">${esc(subtitle)}</div></div></div><p class="ps">Sin datos disponibles.</p></section>`;
    }
    const W = 780, H = 210, PL = 48, PR = 18, PT = 16, PB = 28;
    const cw = W - PL - PR, ch = H - PT - PB;
    const denom = Math.max(1, periods.length - 1);
    const xAt = i => (periods.length === 1 ? PL + cw / 2 : PL + (i / denom) * cw);
    const yAt = v => PT + ch - (v / maxVal) * ch;

    let svg = "";
    [0, 0.25, 0.5, 0.75, 1].forEach(f => {
      const y = PT + ch * (1 - f);
      svg += `<line x1="${PL}" y1="${y.toFixed(1)}" x2="${W - PR}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-width="1" opacity="0.55"/>`;
    });
    svg += `<text x="${PL - 8}" y="${PT + 6}" text-anchor="end" fill="var(--mute)" font-size="10">${fmt(maxVal)}</text>`;
    svg += `<text x="${PL - 8}" y="${PT + ch * 0.5 + 3}" text-anchor="end" fill="var(--mute)" font-size="10">${fmt(Math.round(maxVal / 2))}</text>`;
    svg += `<text x="${PL - 8}" y="${PT + ch + 3}" text-anchor="end" fill="var(--mute)" font-size="10">0</text>`;

    const pts = values.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ");
    const firstX = xAt(0).toFixed(1), lastX = xAt(periods.length - 1).toFixed(1), baseY = (PT + ch).toFixed(1);
    svg += `<polygon points="${firstX},${baseY} ${pts} ${lastX},${baseY}" fill="${color}" opacity="0.12"/>`;
    svg += `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    values.forEach((v, i) => {
      svg += `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(v).toFixed(1)}" r="3.2" fill="${color}"/>`;
    });

    const step = Math.max(1, Math.ceil((periods.length - 1) / 7));
    periods.forEach((b, i) => {
      if (i % step === 0 || i === periods.length - 1) {
        const anchor = i === 0 ? "start" : i === periods.length - 1 ? "end" : "middle";
        const lbl = isWeekly ? dateLabel(parseDay(b.period.from || b.key)) : monthLabel(b.key);
        svg += `<text x="${xAt(i).toFixed(1)}" y="${H - 6}" text-anchor="${anchor}" fill="var(--mute)" font-size="10">${esc(lbl)}</text>`;
      }
    });
    svg += `<line id="${id}-hl" x1="0" y1="${PT}" x2="0" y2="${PT + ch}" stroke="var(--mute)" stroke-width="1" stroke-dasharray="2 3" opacity="0"/>`;

    return `<section class="panel" style="margin-bottom:16px">` +
      `<div class="ph">` +
      `<div>` +
      `<div class="pt">${esc(title)}</div>` +
      `<div class="ps">${esc(subtitle)}</div>` +
      `</div>` +
      `<span class="tm-pill a">${esc(badge)}</span>` +
      `</div>` +
      `<div class="chart-box" id="${id}-box" data-unit="${esc(unitLabel)}">` +
      `<svg id="${id}-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${svg}</svg>` +
      `<div class="ctip" id="${id}-tip"></div>` +
      `</div>` +
      `</section>`;
  }

  function bindLineTooltip(id, periods, values, isWeekly, unitLabel) {
    const box = $(`${id}-box`), svg = $(`${id}-svg`), tip = $(`${id}-tip`), hl = $(`${id}-hl`);
    if (!box || !svg || !tip || !periods.length) return;
    const W = 780, PL = 48, PR = 18, cw = W - PL - PR;
    const denom = Math.max(1, periods.length - 1);
    const xAt = i => (periods.length === 1 ? PL + cw / 2 : PL + (i / denom) * cw);

    box.onpointermove = ev => {
      const r = svg.getBoundingClientRect();
      const relX = ((ev.clientX - r.left) / r.width) * W;
      const idx = periods.length === 1 ? 0 : Math.max(0, Math.min(periods.length - 1, Math.round(((relX - PL) / cw) * denom)));
      if (hl) {
        const gx = xAt(idx).toFixed(1);
        hl.setAttribute("x1", gx);
        hl.setAttribute("x2", gx);
        hl.setAttribute("opacity", "0.75");
      }
      const b = periods[idx];
      const lbl = isWeekly ? weekRangeLabel(b.period) : monthLabel(b.key);
      tip.innerHTML = `<span>${esc(lbl)}</span><b>${fmt(values[idx])} ${esc(unitLabel)}</b>`;
      tip.style.display = "block";
      const pct = periods.length === 1 ? 0.5 : idx / denom;
      tip.style.left = pct < 0.65 ? `calc(${pct * 100}% + 10px)` : "auto";
      tip.style.right = pct < 0.65 ? "auto" : `calc(${(1 - pct) * 100}% + 10px)`;
    };
    box.onpointerleave = () => {
      if (hl) hl.setAttribute("opacity", "0");
      tip.style.display = "none";
    };
  }

  function buildGauss(periods, isWeekly) {
    const pts = [];
    const G = currentState();
    if (G.gauss === "unified") {
      const map = new Map();
      periods.forEach(b => b.top8.forEach(ent => {
        if (ent.sentAvg == null || !ent.sentN) return;
        let g = map.get(ent.key);
        if (!g) { g = { key: ent.key, name: ent.name, sum: 0, n: 0 }; map.set(ent.key, g); }
        g.sum += ent.sentSum;
        g.n += ent.sentN;
      }));
      map.forEach(g => {
        pts.push({ key: g.key, pkey: null, label: g.name, val: g.sum / g.n, n: g.n });
      });
    } else {
      periods.forEach(b => {
        const pLbl = isWeekly ? weekRangeLabel(b.period) : monthLabel(b.key);
        b.top8.forEach(ent => {
          if (ent.sentAvg == null || !ent.sentN) return;
          pts.push({ key: ent.key, pkey: b.key, label: `${ent.name} · ${pLbl}`, val: ent.sentSum / ent.sentN, n: ent.sentN });
        });
      });
    }
    if (pts.length < 2) return { pts, mean: 0, std: 0 };
    const mean = pts.reduce((a, p) => a + p.val, 0) / pts.length;
    const variance = pts.reduce((a, p) => a + (p.val - mean) ** 2, 0) / pts.length;
    const std = Math.max(1, Math.sqrt(variance));
    const W = 780, PL = 34, PR = 34, PT = 34, PB = 26, cw = W - PL - PR, ch = 190 - PT - PB;
    const zToX = z => PL + ((Math.max(-3.15, Math.min(3.15, z)) + 3.2) / 6.4) * cw;
    const zToY = z => PT + ch - Math.exp(-0.5 * z * z) * ch;
    pts.forEach(p => {
      p.z = (p.val - mean) / std;
      p.x = zToX(p.z);
      p.y = zToY(p.z);
      p.color = p.val <= -25 ? "var(--tm-red)" : p.val >= 25 ? "var(--tm-green)" : "var(--tm-amber)";
    });
    return { pts, mean, std, W, PL, PR, PT, PB, cw, ch, zToX, zToY };
  }

  function gaussHtml(g, isWeekly) {
    const G = currentState(), isU = G.gauss === "unified";
    const hdr = `<div class="tm-boxh"><div>` +
      `<div class="tm-pills"><span class="tm-pill a">Distribución normal</span>` +
      (g.pts.length >= 2 ? `<span class="tm-pill">μ = ${g.mean > 0 ? "+" : g.mean < 0 ? "−" : ""}${Math.abs(Math.round(g.mean))}% · σ = ${Math.round(g.std)}%</span>` : "") +
      `</div><h2 class="tm-h2">Curva Gauss de sentimiento</h2>` +
      `<p class="tm-p">Pasa el mouse sobre cualquier entidad para ubicarla en la campana normal y ver su estado de ánimo.</p></div>` +
      `<div class="tm-sw">` +
      `<button type="button" data-ggauss="unified" class="${isU ? "on" : ""}">Unificada (por entidad)</button>` +
      `<button type="button" data-ggauss="byperiod" class="${!isU ? "on" : ""}">Por ${isWeekly ? "semana" : "mes"} (${g.pts.length})</button>` +
      `</div></div>`;

    if (g.pts.length < 2) {
      return `<section class="tm-box">${hdr}<p class="tm-gauss-empty">No hay suficientes entidades con sentimiento calculado en este período para graficar la campana.</p></section>`;
    }

    const { W, PT, ch, zToX, zToY, pts } = g;
    const baseY = PT + ch;
    const curvePts = [];
    for (let z = -3.2; z <= 3.201; z += 0.08) {
      curvePts.push(`${zToX(z).toFixed(1)},${zToY(z).toFixed(1)}`);
    }
    const ticks = [-3, -2, -1, 0, 1, 2, 3].map(z => {
      const x = zToX(z).toFixed(1);
      const lbl = z === 0 ? "μ" : (z > 0 ? `+${z}σ` : `${z}σ`);
      return `<line x1="${x}" y1="${PT - 6}" x2="${x}" y2="${baseY}" stroke="var(--tm-border)" stroke-width="1" stroke-dasharray="3 4"/>` +
        `<text x="${x}" y="${baseY + 18}" text-anchor="middle" fill="var(--tm-mut)" font-size="10" font-family="JetBrains Mono, monospace">${lbl}</text>`;
    }).join("");

    const dots = pts.map(p =>
      `<circle class="tm-gp" data-gk="${esc(p.key)}"${p.pkey ? ` data-gpkey="${esc(p.pkey)}"` : ""} cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${p.color}" opacity="0.82" stroke="var(--tm-bg)" stroke-width="1.2">` +
      `<title>${esc(p.label)}: ${p.val > 0 ? "+" : p.val < 0 ? "−" : ""}${Math.abs(Math.round(p.val))}% (${p.z >= 0 ? "+" : "−"}${Math.abs(p.z).toFixed(2)}σ)</title></circle>`
    ).join("");

    const areaPts = `${zToX(-3.2).toFixed(1)},${baseY} ${curvePts.join(" ")} ${zToX(3.2).toFixed(1)},${baseY}`;
    const svg = `<svg class="tm-gauss-svg" viewBox="0 0 ${W} 190" preserveAspectRatio="none">` +
      `<defs><linearGradient id="tm-ggrad2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0.28"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02"/></linearGradient></defs>` +
      `${ticks}` +
      `<line x1="${zToX(-3.2).toFixed(1)}" y1="${baseY}" x2="${zToX(3.2).toFixed(1)}" y2="${baseY}" stroke="var(--tm-border)" stroke-width="1"/>` +
      `<polygon points="${areaPts}" fill="url(#tm-ggrad2)"/>` +
      `<polyline points="${curvePts.join(" ")}" fill="none" stroke="#38bdf8" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<g id="tg-g-mark"></g>${dots}</svg>`;

    return `<section class="tm-box">${hdr}<div class="tm-gauss-wrap">${svg}</div></section>`;
  }

  function updateGaussMark(G, k) {
    const mark = root.querySelector("#tg-g-mark");
    if (!mark || !lastGauss || !lastGauss.pts.length) return;
    if (!k) { mark.innerHTML = ""; return; }
    const matches = lastGauss.pts.filter(p => p.key === k && (!G.hoverPeriod || !p.pkey || p.pkey === G.hoverPeriod));
    if (!matches.length) { mark.innerHTML = ""; return; }
    const baseY = lastGauss.PT + lastGauss.ch;
    mark.innerHTML = matches.map((p, idx) => {
      const x = p.x.toFixed(1), y = p.y.toFixed(1);
      const zStr = (p.z >= 0 ? "+" : "−") + Math.abs(p.z).toFixed(2) + "σ";
      const valStr = (p.val > 0 ? "+" : p.val < 0 ? "−" : "") + Math.abs(Math.round(p.val)) + "%";
      const lbl = idx === 0
        ? `<text x="${x}" y="${Math.max(14, lastGauss.PT - 14)}" text-anchor="${p.z < -2.1 ? "start" : p.z > 2.1 ? "end" : "middle"}" fill="${p.color}" font-size="11" font-weight="700" font-family="JetBrains Mono, monospace">${esc(p.label)} (${zStr} · ${valStr})</text>`
        : "";
      return `<line x1="${x}" y1="${Math.max(18, lastGauss.PT - 8)}" x2="${x}" y2="${baseY}" stroke="${p.color}" stroke-width="2" opacity="0.9"/>` +
        `${lbl}<circle cx="${x}" cy="${y}" r="6.5" fill="${p.color}" stroke="#fff" stroke-width="2"/>`;
    }).join("");
  }

  function applyHighlight(G) {
    const k = G.hover || G.pin;
    root.querySelectorAll("li[data-gk]").forEach(li => {
      li.classList.toggle("on", !!k && li.dataset.gk === k);
    });
    root.querySelectorAll(".tm-row[data-gk]").forEach(row => {
      row.classList.toggle("hl", !!k && row.dataset.gk === k);
    });
    root.classList.toggle("has-hl", !!k);
    updateGaussMark(G, k);
  }

  function render() {
    if (!sources.length) {
      root.innerHTML = `<p class="ps">Cargando datos…</p>`;
      return;
    }
    const cfg = currentCfg(), G = currentState();
    const isWeekly = G.tab === "weekly";
    const isChartsSub = G.sub === "charts";
    const isPres = G.metric === "presence";
    const { activeCount, periods, stats } = buildPeriods(cfg, G);
    const totalPeriods = Math.max(1, periods.length);
    const curKey = isWeekly ? weekStartKey(now) : dayKey(now).slice(0, 7);
    const unitPlural = isWeekly ? "semanas" : "meses";

    const toolbarHtml =
      `<div class="g-toolbar">` +
      `<div class="g-opts">` +
      `<div class="seg" role="group" aria-label="Agrupación">` +
      `<button type="button" data-gt="monthly" class="${!isWeekly ? "on" : ""}">Por mes</button>` +
      `<button type="button" data-gt="weekly" class="${isWeekly ? "on" : ""}">Por semana</button>` +
      `</div>` +
      `<div class="seg" role="group" aria-label="Vista interna">` +
      `<button type="button" data-gs="rankings" class="${!isChartsSub ? "on" : ""}">Rankings</button>` +
      `<button type="button" data-gs="charts" class="${isChartsSub ? "on" : ""}">Titulares y medios</button>` +
      `</div>` +
      `</div>` +
      (!isChartsSub ? `<div class="g-opts">` +
        `<button type="button" class="g-tg ${G.alias ? "on" : ""}" data-ga="alias">Consolidar alias <b>${G.alias ? "ON" : "OFF"}</b></button>` +
        `<button type="button" class="g-tg ${G.noise ? "on" : ""}" data-ga="noise">Ocultar ruido <b>${G.noise ? "ON" : "OFF"}</b></button>` +
        (G.pin ? `<button type="button" class="g-tg on" data-gclear>✕ Quitar resaltado</button>` : "") +
        `</div>` : "") +
      `</div>`;

    if (isChartsSub) {
      const counts = periods.map(b => b.count);
      const medias = periods.map(b => b.mediaSet.size);
      const maxTit = Math.max(10, ...counts);
      const maxMed = Math.max(activeCount, ...medias, 1);
      const totalTit = counts.reduce((a, c) => a + c, 0);
      const lastMed = medias.length ? medias[medias.length - 1] : 0;

      root.innerHTML = toolbarHtml +
        renderLineCard({
          id: "g-tit",
          title: `Titulares analizados ${isWeekly ? "por semana" : "por mes"} · ${cfg.titleSuffix}`,
          subtitle: `Suma total de artículos incluidos en cada ${isWeekly ? "semana" : "mes"} entre ${cfg.scopeText(activeCount)}`,
          badge: `${fmt(totalTit)} titulares acumulados`,
          periods,
          values: counts,
          color: "#ff8a3d",
          maxVal: maxTit,
          isWeekly,
          unitLabel: "titulares"
        }) +
        renderLineCard({
          id: "g-med",
          title: `Cantidad de medios activos ${isWeekly ? "por semana" : "por mes"}`,
          subtitle: `Medios con titulares registrados en cada ${isWeekly ? "semana" : "mes"} (de ${activeCount} posibles)`,
          badge: `${lastMed}/${activeCount} en el último período`,
          periods,
          values: medias,
          color: "#52e19b",
          maxVal: maxMed,
          isWeekly,
          unitLabel: "medios"
        });

      bindLineTooltip("g-tit", periods, counts, isWeekly, "titulares");
      bindLineTooltip("g-med", periods, medias, isWeekly, "medios");
      return;
    }

    const top20 = [...stats].sort((a, b) =>
      isPres
        ? (b.periodsCount - a.periodsCount || b.total - a.total)
        : (b.total - a.total || b.periodsCount - a.periodsCount)
    ).slice(0, 20);

    const maxV = Math.max(1, ...top20.map(s => (isPres ? totalPeriods : s.total)));
    const barsHtml = top20.map((s, i) => {
      const val = isPres ? s.periodsCount : s.total;
      const width = Math.max(3, (val / maxV) * 100);
      const color = s.merged ? "g" : s.periodsCount >= Math.ceil(totalPeriods * 0.6) ? "a" : "r";
      const metric = isPres
        ? `${s.periodsCount}/${totalPeriods} <small>(${fmt(s.total)})</small>`
        : `${fmt(s.total)} <small>(${s.periodsCount}/${totalPeriods})</small>`;
      return `<div class="tm-row tm-hr" data-gk="${esc(s.key)}" tabindex="0">` +
        `<span class="tm-rk">${String(i + 1).padStart(2, "0")}</span>` +
        `<span class="tm-hl"><span class="tm-ic">${icon(s.key)}</span><span class="tm-nm">${esc(s.name)}</span>${s.merged ? `<span class="tm-b g">alias</span>` : ""}</span>` +
        `<span class="tm-tr"><i class="tm-fill ${color}" style="width:${width.toFixed(1)}%"></i></span>` +
        `<b class="tm-hv">${metric}</b></div>`;
    }).join("");

    const cardsHtml = periods.map(b => {
      const label = isWeekly ? weekRangeLabel(b.period) : monthLabel(b.key);
      const isCurrent = b.key === curKey;
      const partial = isWeekly ? !b.complete : isCurrent;
      const top8 = b.top8;

      const rows = top8.length
        ? top8.map(item => {
          const sent = item.sentAvg != null
            ? `<span class="tm-s ${item.sentAvg <= -25 ? "r" : item.sentAvg >= 25 ? "g" : "n"}" style="margin-left:auto" title="Sentimiento promedio de ${item.sentN} titular(es) asociado(s)">${item.sentAvg > 0 ? "+" : item.sentAvg < 0 ? "−" : ""}${Math.abs(item.sentAvg)}%</span>`
            : "";
          return `<li data-gk="${esc(item.key)}" title="Presente en ${item.mediaSet.size} de ${b.mediaSet.size} medios">` +
            `<span>${esc(item.name)}</span>${sent}<b>${fmt(item.count)}</b></li>`;
        }).join("")
        : `<li class="empty">Sin entidades</li>`;

      return `<article class="month-card" data-gper="${esc(b.key)}">` +
        `<h3>${esc(label)}</h3>` +
        `<small>${fmt(b.count)} titulares · ${b.mediaSet.size} medios${partial ? ` · ${isWeekly ? "semana" : "mes"} ${isCurrent ? "en curso" : "parcial"}` : ""}</small>` +
        `<ol>${rows}</ol></article>`;
    }).join("") || `<p class="ps">No hay datos ${isWeekly ? "semanales" : "mensuales"} disponibles.</p>`;

    const gauss = buildGauss(periods, isWeekly);
    lastGauss = gauss;
    lastViewData = { periods, stats, isWeekly, names: new Map(stats.map(s => [s.key, s.name])) };

    root.innerHTML = toolbarHtml +
      `<section class="tm-box tm-hero">` +
      `<div class="tm-boxh">` +
      `<div>` +
      `<div class="tm-pills"><span class="tm-pill a">Resumen ejecutivo</span><span class="tm-pill">${cfg.badgeLabel} · ${totalPeriods} ${unitPlural}</span></div>` +
      `<h2 class="tm-h2">Gráfico consolidado ${isWeekly ? "por semana" : "por mes"}</h2>` +
      `<p class="tm-p">Consolida entidades entre ${cfg.scopeText(activeCount)} a lo largo de ${totalPeriods} ${unitPlural}. Haz clic en una barra para resaltarla en las tarjetas.</p>` +
      `</div>` +
      `<div class="tm-sw">` +
      `<button type="button" data-gm="mentions" class="${!isPres ? "on" : ""}">Menciones totales</button>` +
      `<button type="button" data-gm="presence" class="${isPres ? "on" : ""}">Presencia (X/${totalPeriods} ${unitPlural})</button>` +
      `</div>` +
      `</div>` +
      `<div class="tm-hero-rows">${barsHtml || `<p class="ps">Sin datos.</p>`}</div>` +
      `</section>` +
      `${gaussHtml(gauss, isWeekly)}` +
      `<section class="panel">` +
      `<div class="ph">` +
      `<div>` +
      `<div class="pt">Entidades clave ${isWeekly ? "por semana" : "por mes"} · ${cfg.titleSuffix}</div>` +
      `<div class="ps">Top ${SHOW} consolidado de cada ${isWeekly ? "semana" : "mes"} entre ${cfg.scopeText(activeCount)}, según el ranking de OneSource</div>` +
      `</div>` +
      `</div>` +
      `<div class="month-grid">${cardsHtml}</div>` +
      `</section>`;

    applyHighlight(G);
  }

  function showView() {
    ["sentiment-view", "main-grid", "headlines", "kpis", "custom-bar", "range-controls", "daily-controls", "media-view"].forEach(id => {
      const el = $(id);
      if (el) el.style.display = "none";
    });
    const lab = $("f-src") && $("f-src").closest("label");
    if (lab) lab.style.display = "none";
    const cfg = currentCfg();
    root.style.display = "block";
    $("page-title").innerHTML = 'Noticias, <em>quién sale en ellas.</em>';
    $("page-lead").textContent = cfg.lead;
    $("data-note").textContent = cfg.note;
    render();
  }

  const baseRenderAll = renderAll;
  renderAll = function () {
    if (state.view !== "global" && state.view !== "chile") {
      root.style.display = "none";
      baseRenderAll();
      return;
    }
    try {
      showView();
    } catch (error) {
      console.error("Top global/Chile:", error);
      root.innerHTML = `<p class="ps">No se pudo mostrar la vista: ${esc(error.message)}</p>`;
    }
  };

  function openEntityDialog(k, pkey) {
    if (!window.MediaDialog || !window.MediaDialog.openCustom || !lastViewData) return false;
    const G = currentState();
    const { periods, isWeekly, names } = lastViewData;
    const bySrc = new Map();
    let range = isWeekly ? "Todas las semanas" : "Todos los meses";
    let entName = names.get(k) || k;

    const addFromEnt = ent => {
      if (!ent) return;
      entName = ent.name || entName;
      ent.bySrc.forEach((ids, src) => {
        let set = bySrc.get(src);
        if (!set) { set = new Set(); bySrc.set(src, set); }
        ids.forEach(id => set.add(id));
      });
    };

    if (pkey) {
      const b = periods.find(p => p.key === pkey);
      if (b) {
        range = isWeekly ? weekRangeLabel(b.period) : monthLabel(b.key);
        addFromEnt(b.top8.find(e => e.key === k) || b.entities.get(k));
      }
    } else {
      periods.forEach(b => addFromEnt(b.top8.find(e => e.key === k)));
    }

    const by = [...bySrc.entries()].map(([src, ids]) => {
      const id = Number(src.domain_id);
      return { id, src, name: src.source, meta: META[id] || {}, ids: [...ids] };
    });

    const dlNames = new Map(names);
    dlNames.set(k, entName);

    window.MediaDialog.openCustom(k, {
      range,
      stats: [{ key: k, name: entName, by }],
      names: dlNames,
      onPin: pk => { G.pin = pk; G.hover = null; G.hoverPeriod = null; render(); },
      onClose: () => { G.hover = null; G.hoverPeriod = null; applyHighlight(G); }
    });
    return true;
  }

  root.addEventListener("click", e => {
    const G = currentState();
    const gt = e.target.closest("[data-gt]");
    if (gt) { G.tab = gt.dataset.gt; render(); return; }
    const gs = e.target.closest("[data-gs]");
    if (gs) { G.sub = gs.dataset.gs; render(); return; }
    const gm = e.target.closest("[data-gm]");
    if (gm) { G.metric = gm.dataset.gm; render(); return; }
    const ggauss = e.target.closest("[data-ggauss]");
    if (ggauss) { G.gauss = ggauss.dataset.ggauss; render(); return; }
    const ga = e.target.closest("[data-ga]");
    if (ga) { G[ga.dataset.ga] = !G[ga.dataset.ga]; render(); return; }
    if (e.target.closest("[data-gclear]")) { G.pin = null; render(); return; }
    const el = e.target.closest("[data-gk]");
    if (el) {
      const card = el.closest("[data-gper]");
      const pkey = (el.dataset.gpkey) || (card ? card.dataset.gper : null);
      if (!openEntityDialog(el.dataset.gk, pkey)) {
        G.pin = G.pin === el.dataset.gk ? null : el.dataset.gk;
        render();
      }
    }
  });
  root.addEventListener("mouseover", e => {
    const G = currentState();
    const el = e.target.closest("[data-gk]");
    G.hover = el ? el.dataset.gk : null;
    const card = el && el.closest("[data-gper]");
    G.hoverPeriod = (el && el.dataset.gpkey) || (card ? card.dataset.gper : null);
    applyHighlight(G);
  });
  root.addEventListener("mouseout", e => {
    const to = e.relatedTarget;
    if (!to || !to.closest || !to.closest("[data-gk]")) {
      const G = currentState();
      G.hover = null;
      G.hoverPeriod = null;
      applyHighlight(G);
    }
  });
})();
