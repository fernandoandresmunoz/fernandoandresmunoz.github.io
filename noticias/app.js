const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const colors = ["#ff8a3d", "#4da3ff", "#52e19b", "#ff5d8f", "#ffc857", "#38bdf8", "#b78cff", "#fb7185", "#a3e635", "#f472b6"];
const state = {view:"daily",sourceId:82,range:"7d", gran:"dia", selectedId:null, activeIds:[], rankTab:"a", customFrom:null, customTo:null,ciK:1.5,sentSort:"negative",sentLimit:12,headlinePage:0,includeCurrentMonth:false,includeCurrentWeek:false};
let sources = [], currentSource = null, days = [], months = [], weeks = [], rolling24h = null, previous24h = null, articlesById = new Map(), entities = [];
const now = new Date();
const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const dayKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const dateLabel = date => new Intl.DateTimeFormat("es-CL", {day:"numeric", month:"short"}).format(date).replace(".", "");
const parseDay = value => new Date(`${value}T12:00:00`);
const articleDate = article => new Date(article.created_at || article.published || "");
const rankId = item => String(item.entidad_id ?? item.entidad);
const monthLabel = month => new Intl.DateTimeFormat("es-CL",{month:"short",year:"2-digit"}).format(new Date(`${month}-01T12:00:00`)).replace(".","");
const weekStartKey = date => {const monday=startOfDay(date);monday.setDate(monday.getDate()-((monday.getDay()+6)%7));return dayKey(monday);};
const weekRangeLabel = week => `${dateLabel(parseDay(week.from||week.week_start))} – ${dateLabel(parseDay(week.to||week.week_start))}`;

function daySpan() {
  if (state.range === "hoy") return 1;
  if (state.range === "30d") return 30;
  if (state.range === "custom" && state.customFrom && state.customTo) return Math.max(1, Math.round((state.customTo-state.customFrom)/86400000)+1);
  return 7;
}
function rangeBounds() {
  if (state.range === "hoy" && rolling24h?.from && rolling24h?.to) return [new Date(rolling24h.from), new Date(rolling24h.to)];
  if (state.range === "custom" && state.customFrom && state.customTo) return [startOfDay(state.customFrom), new Date(startOfDay(state.customTo).getTime()+86400000-1)];
  const end = startOfDay(now); end.setDate(end.getDate()+1);
  const from = new Date(end); from.setDate(from.getDate()-daySpan());
  return [from, new Date(end.getTime()-1)];
}
function selectedDays() {
  if (state.range === "hoy" && rolling24h) return [{...rolling24h,date:rolling24h.to.slice(0,10)}];
  const [from,to] = rangeBounds();
  return days.filter(day => { const date=parseDay(day.date); return date>=from && date<=to; });
}
function buildEntities() {
  const chosen = selectedDays(), byId = new Map();
  chosen.forEach(day => (day.ranking_entidades||[]).forEach(item => {
    const id=rankId(item);
    if (!byId.has(id)) byId.set(id,{id,name:item.entidad,entityId:item.entidad_id,total:0,mentions:[],articleIds:new Set(),color:colors[byId.size%colors.length]});
    const entity=byId.get(id); entity.total+=Number(item.apariciones)||0;
    entity.articleIds = new Set([...entity.articleIds,...(item.noticias_ids||[]).map(String)]);
  }));
  const [from] = rangeBounds(), span=Math.min(daySpan(),31), priorFrom=new Date(from); priorFrom.setDate(priorFrom.getDate()-daySpan());
  const priorDays=state.range==="hoy"&&previous24h?[previous24h]:days.filter(day=>{const date=parseDay(day.date);return date>=priorFrom&&date<from;});
  return [...byId.values()].map(entity=>{
    entity.mentions=state.range==="hoy"?[Number((chosen[0]?.ranking_entidades||[]).find(item=>rankId(item)===entity.id)?.apariciones||0)]:Array.from({length:span},(_,i)=>{const date=new Date(from);date.setDate(date.getDate()+i);const day=days.find(value=>value.date===dayKey(date));return (day?.ranking_entidades||[]).find(item=>rankId(item)===entity.id)?.apariciones||0;});
    const prior=priorDays.reduce((sum,day)=>sum+Number((day.ranking_entidades||[]).find(item=>rankId(item)===entity.id)?.apariciones||0),0);
    entity.delta=prior?Math.round((entity.total-prior)/prior*100):(entity.total?null:0);
    entity.articles=[...entity.articleIds].map(id=>articlesById.get(id)).filter(Boolean);
    return entity;
  }).sort((a,b)=>b.total-a.total);
}
function buildMonthlyEntities() {
  const byId=new Map();
  months.forEach((month,index)=>(month.ranking_entidades||[]).forEach(item=>{
    const id=rankId(item);
    if(!byId.has(id))byId.set(id,{id,name:item.entidad,entityId:item.entidad_id,total:0,mentions:Array(months.length).fill(0),articleIds:new Set(),color:colors[byId.size%colors.length]});
    const entity=byId.get(id),count=Number(item.apariciones)||0;entity.total+=count;entity.mentions[index]=count;
  }));
  const currentMonth=dayKey(now).slice(0,7),completeMonths=months.filter(month=>month.month<currentMonth),last=completeMonths.length-1,prior=last-1;
  return [...byId.values()].map(entity=>{const current=last>=0?entity.mentions[months.indexOf(completeMonths[last])]||0:0,previous=prior>=0?entity.mentions[months.indexOf(completeMonths[prior])]||0:0;entity.delta=previous?Math.round((current-previous)/previous*100):(current?null:0);entity.articles=[];return entity;}).sort((a,b)=>b.total-a.total);
}
function buildWeeklyEntities() {
  const byId=new Map();
  weeks.forEach((week,index)=>(week.ranking_entidades||[]).forEach(item=>{
    const id=rankId(item);
    if(!byId.has(id))byId.set(id,{id,name:item.entidad,entityId:item.entidad_id,total:0,mentions:Array(weeks.length).fill(0),articleIds:new Set(),color:colors[byId.size%colors.length]});
    const entity=byId.get(id),count=Number(item.apariciones)||0;entity.total+=count;entity.mentions[index]=count;
  }));
  const complete=weeks.map((week,index)=>({week,index})).filter(({week})=>week.complete),last=complete.length-1,prior=last-1;
  return [...byId.values()].map(entity=>{const current=last>=0?entity.mentions[complete[last].index]||0:0,previous=prior>=0?entity.mentions[complete[prior].index]||0:0;entity.delta=previous?Math.round((current-previous)/previous*100):(current?null:0);entity.articles=[];return entity;}).sort((a,b)=>b.total-a.total);
}
function miniSpark(values,color) {
  if(!values.length)return "";
  const max=Math.max(1,...values),points=values.map((value,i)=>`${(i/Math.max(1,values.length-1)*54).toFixed(1)},${(16-value/max*14).toFixed(1)}`).join(" ");
  return `<svg class="rspark" viewBox="0 0 54 18" aria-hidden="true"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function renderPills() {
  const visible=entities.filter(entity=>state.activeIds.includes(entity.id));
  $("entity-pills").innerHTML=visible.map(entity=>`<button class="epill${entity.id===state.selectedId?" sel":""}" style="--ec:${entity.color}" data-id="${esc(entity.id)}"><i></i>${esc(entity.name)}</button>`).join("")+`<button class="epill-add" id="pill-add">+ añadir</button>`;
  $("entity-pills").querySelectorAll(".epill").forEach(button=>button.onclick=()=>{state.selectedId=button.dataset.id;renderAll();});
  $("pill-add").onclick=openModal;
}
function renderChart() {
  const svg=$("main-svg"),W=640,H=220,PL=38,PR=14,PT=14,PB=26,cw=W-PL-PR,ch=H-PT-PB;
  const comparator=state.view==="monthly"||state.view==="weekly",isWeekly=state.view==="weekly";
  $("period-chart-toggle").style.display="none";
  if(comparator){
    const series=isWeekly?weeks:months,currentKey=isWeekly?weekStartKey(now):dayKey(now).slice(0,7),hasCurrent=series.some(item=>(isWeekly?item.week_start:item.month)===currentKey),includeCurrent=isWeekly?state.includeCurrentWeek:state.includeCurrentMonth;
    const labels=series.filter(item=>includeCurrent||!hasCurrent||(isWeekly?item.week_start:item.month)!==currentKey),labelIndexes=labels.map(item=>series.indexOf(item)),shown=entities.filter(entity=>state.activeIds.includes(entity.id)),xAt=i=>labels.length===1?PL+cw/2:PL+(i/(labels.length-1))*cw;
    $("period-chart-toggle").style.display=hasCurrent?"inline-flex":"none";$("include-current-period").checked=includeCurrent;$("include-current-period-label").textContent=isWeekly?"Incluir semana actual":"Incluir mes actual";
    $("chart-title").textContent=isWeekly?"Tendencia semana a semana":"Tendencia mes a mes";
    $("chart-sub").textContent=hasCurrent&&!includeCurrent?`Apariciones por ${isWeekly?"semana":"mes"} · sin ${isWeekly?"la semana":"el mes"} actual`:hasCurrent?`Apariciones por ${isWeekly?"semana":"mes"} · incluye el período actual parcial`:`Apariciones por ${isWeekly?"semana":"mes"} · ranking de la API`;
    const max=Math.max(1,...shown.flatMap(entity=>labelIndexes.map(index=>entity.mentions[index]||0))),yAt=value=>PT+ch-value/max*ch;
    let html="";[0,.25,.5,.75,1].forEach(f=>{const y=PT+ch*(1-f);html+=`<line x1="${PL}" y1="${y}" x2="${W-PR}" y2="${y}" stroke="var(--line)" opacity=".55"/>`;});
    html+=`<text x="${PL-8}" y="${PT+6}" text-anchor="end" fill="var(--mute)" font-size="10">${max}</text><text x="${PL-8}" y="${PT+ch+3}" text-anchor="end" fill="var(--mute)" font-size="10">0</text>`;
    shown.forEach(entity=>{const points=labelIndexes.map((index,i)=>`${xAt(i)},${yAt(entity.mentions[index]||0)}`).join(" ");html+=`<polyline points="${points}" fill="none" stroke="${entity.color}" stroke-width="${entity.id===state.selectedId?3:2}" stroke-linecap="round" stroke-linejoin="round"/>`;});
    const tickStep=isWeekly?Math.max(1,Math.ceil((labels.length-1)/5)):1;
    labels.forEach((item,i)=>{if(i%tickStep!==0&&i!==labels.length-1)return;const anchor=i===0?"start":i===labels.length-1?"end":"middle",label=isWeekly?weekRangeLabel(item):monthLabel(item.month);html+=`<text x="${xAt(i)}" y="${H-6}" text-anchor="${anchor}" fill="var(--mute)" font-size="10">${esc(label)}</text>`;});
    svg.innerHTML=html;renderPills();return;
  }
  const chosen=selectedDays().filter(day=>day.date!==dayKey(now)), buckets=state.gran==="semana"?Array.from({length:Math.ceil(chosen.length/7)},(_,i)=>chosen.slice(i*7,(i+1)*7)):chosen.map(day=>[day]), labels=buckets.map(bucket=>bucket[0]);
  const xAt=i=>labels.length===1?PL+cw/2:PL+(i/(labels.length-1))*cw, shown=entities.filter(entity=>state.activeIds.includes(entity.id));
  $("chart-title").textContent="Tendencia de entidades";
  $("chart-sub").textContent=`Apariciones informadas por la API · ${state.gran==="dia"?"por día":"por semana"} · hasta ayer`;
  const valueAt=(entity,index)=>buckets[index].reduce((sum,day)=>sum+Number((day.ranking_entidades||[]).find(item=>rankId(item)===entity.id)?.apariciones||0),0);
  const max=Math.max(1,...shown.flatMap(entity=>labels.map((_,i)=>valueAt(entity,i)))),yAt=value=>PT+ch-value/max*ch;
  let html="";[0,.25,.5,.75,1].forEach(f=>{const y=PT+ch*(1-f);html+=`<line x1="${PL}" y1="${y}" x2="${W-PR}" y2="${y}" stroke="var(--line)" opacity=".55"/>`;});
  html+=`<text x="${PL-8}" y="${PT+6}" text-anchor="end" fill="var(--mute)" font-size="10">${max}</text><text x="${PL-8}" y="${PT+ch+3}" text-anchor="end" fill="var(--mute)" font-size="10">0</text>`;
  if(!labels.length){html+=`<text x="${PL+cw/2}" y="${PT+ch/2}" text-anchor="middle" fill="var(--mute)" font-size="12">No hay días completos anteriores en este período</text>`;svg.innerHTML=html;renderPills();return;}
  shown.forEach(entity=>{const points=labels.map((_,i)=>`${xAt(i)},${yAt(valueAt(entity,i))}`).join(" ");html+=`<polyline points="${points}" fill="none" stroke="${entity.color}" stroke-width="${entity.id===state.selectedId?3:2}" stroke-linecap="round" stroke-linejoin="round"/>`;if(labels.length===1)html+=`<circle cx="${xAt(0)}" cy="${yAt(valueAt(entity,0))}" r="4" fill="${entity.color}"/>`;});
  const tickStep=Math.max(1,Math.ceil((labels.length-1)/6));
  const tickIndexes=labels.map((_,i)=>i).filter(i=>i%tickStep===0||i===labels.length-1);
  tickIndexes.forEach(i=>{const anchor=i===0?"start":i===labels.length-1?"end":"middle";html+=`<text x="${xAt(i)}" y="${H-6}" text-anchor="${anchor}" fill="var(--mute)" font-size="10">${esc(dateLabel(parseDay(labels[i].date)))}</text>`;});
  svg.innerHTML=html;renderPills();
}
function renderRanking() {
  const list=[...entities].sort((a,b)=>state.rankTab==="a"?b.total-a.total:(b.delta??Infinity)-(a.delta??Infinity));
  const comparator=state.view==="monthly"||state.view==="weekly";$("rank-title").textContent=comparator?"Entidades del período":"Ranking de entidades";$("rank-sub").textContent=state.view==="monthly"?"Variación entre los dos últimos meses completos":state.view==="weekly"?"Variación entre las dos últimas semanas completas":"Apariciones devueltas por la API";
  $("rlist").innerHTML=list.slice(0,8).map((entity,i)=>{const change=entity.delta===null?"nuevo":`${entity.delta>0?"▲ +":entity.delta<0?"▼ ":""}${entity.delta}${entity.delta===0?"":"%"}`,cls=entity.delta===null||entity.delta>0?"up":entity.delta<0?"dn":"fl";return `<div class="rrow${entity.id===state.selectedId?" on":""}" data-id="${esc(entity.id)}"><span class="rnum">${i+1}</span><span class="rn">${esc(entity.name)}</span>${miniSpark(entity.mentions,entity.color)}<span class="rcnt">${entity.total}</span><span class="rchg ${cls}">${change}</span></div>`;}).join("")||`<p class="ps">La API no devolvió entidades para este período.</p>`;
  $("rlist").querySelectorAll("[data-id]").forEach(row=>row.onclick=()=>selectEntity(row.dataset.id));$("btn-all").textContent="Ver todas las entidades →";
}
function sectionOf(article) {const match=(article.link||"").match(/\/noticias\/([^/]+)\//i);return match?match[1].toLowerCase():"Emol";}
function highlightEntity(title,name) {
  const text=String(title||"Titular sin título");
  if(!name)return esc(text);
  const pattern=new RegExp(`(${String(name).replace(/[.*+?^${}()|[\]\\]/g,"\\$&")})`,"giu");
  return text.split(pattern).map(part=>part.toLocaleLowerCase()===String(name).toLocaleLowerCase()?`<mark class="entity-hit">${esc(part)}</mark>`:esc(part)).join("");
}
function renderHeadlines() {
  if(state.view==="monthly"||state.view==="weekly"){
    $("headline-pager").innerHTML="";
    const isWeekly=state.view==="weekly",periods=isWeekly?weeks:months;
    $("hl-title").textContent=isWeekly?"Entidades clave por semana":"Entidades clave por mes";$("hl-sub").textContent=`Top 8 de cada ${isWeekly?"semana":"mes"}, según el ranking de OneSource`;
    $("hlist").classList.add("month-grid");
    $("hlist").innerHTML=periods.map(period=>{const isCurrent=isWeekly?period.week_start===weekStartKey(now):period.month===dayKey(now).slice(0,7),label=isWeekly?weekRangeLabel(period):monthLabel(period.month),partial=isWeekly?!period.complete:isCurrent;return `<article class="month-card"><h3>${esc(label)}</h3><small>${Number(period.count||0).toLocaleString("es-CL")} titulares${partial?` · ${isWeekly?"semana":"mes"} ${isCurrent?"en curso":"parcial"}`:""}</small><ol>${(period.ranking_entidades||[]).slice(0,8).map(item=>`<li data-entity="${esc(rankId(item))}"><span>${esc(item.entidad)}</span><b>${Number(item.apariciones||0).toLocaleString("es-CL")}</b></li>`).join("")||"<li class=\"empty\">Sin entidades</li>"}</ol></article>`;}).join("")||`<p class="ps">No hay datos ${isWeekly?"semanales":"mensuales"} disponibles desde agosto de 2026.</p>`;
    $("hlist").querySelectorAll("[data-entity]").forEach(row=>row.onclick=()=>selectEntity(row.dataset.entity));
    return;
  }
  $("hlist").classList.remove("month-grid");
  const selected=entities.find(entity=>entity.id===state.selectedId),list=(selected?selected.articles:selectedDays().flatMap(day=>day.articles||[])).slice().sort((a,b)=>(articleDate(b)?.getTime()||0)-(articleDate(a)?.getTime()||0));
  $("hl-title").textContent=selected?`Titulares con ${selected.name}`:"Titulares recientes";$("hl-sub").textContent=selected?"Noticias asociadas a esta entidad según la API":"Artículos incluidos en los días consultados";
  const pageSize=10,pageCount=Math.ceil(list.length/pageSize);state.headlinePage=Math.min(state.headlinePage,Math.max(0,pageCount-1));const start=state.headlinePage*pageSize;
  $("hlist").innerHTML=list.slice(start,start+pageSize).map(article=>{const date=articleDate(article),link=article.link&&/^https?:\/\//i.test(article.link)?article.link:"#";return `<div class="hrow"><span class="hdate">${date&&!Number.isNaN(date.getTime())?esc(dateLabel(date)):"—"}</span><span class="hsec">${esc(sectionOf(article))}</span><div class="htitle"><a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${highlightEntity(article.title,selected?.name)}</a></div><span class="hsent neu">${esc(currentSource?.source||"Noticias")}</span></div>`;}).join("")||`<p class="ps">No hay titulares asociados en este período.</p>`;
  const pager=$("headline-pager");pager.innerHTML=list.length>pageSize?`<span class="headline-page-info">${start+1}–${Math.min(start+pageSize,list.length)} de ${list.length}</span><div class="headline-page-actions"><button type="button" data-page="prev" ${state.headlinePage===0?"disabled":""}>← Anterior</button><span>Página ${state.headlinePage+1} de ${pageCount}</span><button type="button" data-page="next" ${state.headlinePage>=pageCount-1?"disabled":""}>Siguiente →</button></div>`:"";
  pager.querySelectorAll("button[data-page]").forEach(button=>button.onclick=()=>{state.headlinePage+=button.dataset.page==="next"?1:-1;renderHeadlines();});
}
function sentimentArticles(){return selectedDays().flatMap(day=>day.articles||[]).map(article=>({...article,score:Number(article.score_sentimiento)})).filter(article=>Number.isFinite(article.score));}
function sentimentClass(article){const label=String(article.sentimiento_predicho||"").toUpperCase();return ["NEG","NEU","POS"].includes(label)?label:"—";}
function formatScore(value){return Number.isFinite(value)?value.toLocaleString("es-CL",{minimumFractionDigits:2,maximumFractionDigits:2}):"—";}
function erf(value){const sign=value<0?-1:1,x=Math.abs(value),t=1/(1+0.3275911*x);return sign*(1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x));}
function renderSentiment(){
  const all=selectedDays().flatMap(day=>day.articles||[]),valid=sentimentArticles(),scores=valid.map(article=>article.score),n=scores.length;
  const [from,to]=rangeBounds();$("drange").textContent=state.range==="hoy"?"Últimas 24 horas":`${dateLabel(from)} – ${dateLabel(to)}`;
  if(!n){$("sent-mean").textContent="—";$("sent-majority").textContent="—";$("sent-count").textContent="0";$("sent-count-note").textContent=`Sin scores en ${all.length} titulares para este período.`;["stat-mean","stat-median","stat-sigma","stat-minmax","stat-total","ci-lower","ci-upper","ci-in-range","ci-coverage","ci-normal","ci-width"].forEach(id=>$(id).textContent="—");$("sentiment-hist").innerHTML="";$("sentiment-timeline").innerHTML="";$("sentiment-classes").innerHTML=`<div class="sent-empty">No hay scores de sentimiento para este filtro.</div>`;$("sentiment-sections").innerHTML="";$("sentiment-articles").innerHTML=`<tr><td colspan="5" class="sent-empty">No hay titulares con score.</td></tr>`;return;}
  const mean=scores.reduce((a,b)=>a+b,0)/n,sorted=[...scores].sort((a,b)=>a-b),median=n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2,sigma=Math.sqrt(scores.reduce((sum,x)=>sum+(x-mean)**2,0)/n),min=sorted[0],max=sorted.at(-1),lower=mean-state.ciK*sigma,upper=mean+state.ciK*sigma,inRange=scores.filter(x=>x>=lower&&x<=upper).length;
  const classInfo={POS:{count:0,sum:0,color:"#4ade80"},NEU:{count:0,sum:0,color:"#94a3b8"},NEG:{count:0,sum:0,color:"#fb7185"}};valid.forEach(article=>{const cls=sentimentClass(article);if(classInfo[cls]){classInfo[cls].count++;classInfo[cls].sum+=article.score;}});
  const majority=Object.entries(classInfo).sort((a,b)=>b[1].count-a[1].count)[0];
  $("sent-mean").textContent=formatScore(mean);$("sent-mean").style.color=mean< -5?"var(--up)":mean>5?"var(--dn)":"var(--mute)";$("sent-mean-note").textContent=`${currentSource?.source||"Fuente"} · ${state.range==="hoy"?"últimas 24 horas":state.range==="custom"?"período elegido":state.range==="30d"?"últimos 30 días":"últimos 7 días"}`;
  $("sent-majority").textContent=majority?.[0]||"—";$("sent-majority").style.color=classInfo[majority?.[0]]?.color||"var(--ink)";$("sent-majority-note").textContent=`${majority?.[1].count||0} de ${n} artículos clasificados`;
  $("sent-count").textContent=n.toLocaleString("es-CL");$("sent-count-note").textContent=`con score de ${all.length.toLocaleString("es-CL")} titulares`;
  $("stat-mean").textContent=formatScore(mean);$("stat-median").textContent=formatScore(median);$("stat-sigma").textContent=formatScore(sigma);$("stat-minmax").textContent=`${formatScore(min)} / ${formatScore(max)}`;$("stat-total").textContent=n.toLocaleString("es-CL");
  $("ci-k").textContent=state.ciK.toFixed(2);$("ci-lower").textContent=formatScore(lower);$("ci-upper").textContent=formatScore(upper);$("ci-in-range").textContent=`${inRange} / ${n}`;$("ci-coverage").textContent=`${(inRange/n*100).toLocaleString("es-CL",{maximumFractionDigits:1})}%`;$("ci-normal").textContent=`${(erf(state.ciK/Math.SQRT2)*100).toLocaleString("es-CL",{maximumFractionDigits:1})}%`;$("ci-width").textContent=formatScore(upper-lower);
  $("sentiment-classes").innerHTML=["NEG","NEU","POS"].map(cls=>{const item=classInfo[cls],avg=item.count?item.sum/item.count:0,pct=item.count/n*100;return `<div class="sent-class-row"><span class="sent-badge ${cls}">${cls}</span><div><div class="sent-class-track"><i style="width:${pct}%;background:${item.color}"></i></div><small class="ps">${item.count} · ${pct.toLocaleString("es-CL",{maximumFractionDigits:1})}% · media ${item.count?formatScore(avg):"—"}</small></div><b>${item.count}</b></div>`;}).join("");
  renderSentimentHistogram(scores,mean,sigma,lower,upper);renderSentimentTimeline();renderSentimentSections(valid);renderSentimentTable(valid);
}
function renderSentimentHistogram(scores,mean,sigma,lower,upper){
  const svg=$("sentiment-hist"),W=760,H=270,L=48,R=18,T=16,B=42,plotW=W-L-R,plotH=H-T-B,min=Math.min(...scores),max=Math.max(...scores),span=max-min||2,lo=min-span*.04,hi=max+span*.04,bins=10,width=(hi-lo)/bins,counts=Array(bins).fill(0);
  scores.forEach(score=>counts[Math.min(bins-1,Math.max(0,Math.floor((score-lo)/width)))]++);const peak=Math.max(1,...counts),normalExpected=x=>sigma? scores.length*width/(sigma*Math.sqrt(2*Math.PI))*Math.exp(-.5*((x-mean)/sigma)**2):0,yMax=Math.max(peak,...Array.from({length:51},(_,i)=>normalExpected(lo+(hi-lo)*i/50)))*1.15,xAt=x=>L+(x-lo)/(hi-lo)*plotW,yAt=y=>T+plotH-y/yMax*plotH;
  let html="";[0,.25,.5,.75,1].forEach(f=>{const y=T+plotH*(1-f);html+=`<line x1="${L}" y1="${y}" x2="${W-R}" y2="${y}" stroke="var(--line)"/><text x="${L-8}" y="${y+3}" text-anchor="end" fill="var(--mute)" font-size="10">${Math.round(yMax*f)}</text>`;});
  counts.forEach((count,i)=>{const x=L+i*plotW/bins,bw=plotW/bins;html+=`<rect x="${x+2}" y="${yAt(count)}" width="${Math.max(1,bw-4)}" height="${T+plotH-yAt(count)}" rx="3" fill="#38bdf8" opacity=".55"><title>${formatScore(lo+(i+.5)*width)}: ${count} artículos</title></rect>`;});
  const curve=Array.from({length:81},(_,i)=>{const x=lo+(hi-lo)*i/80;return `${xAt(x)},${yAt(normalExpected(x))}`;}).join(" ");html+=`<polyline points="${curve}" fill="none" stroke="#f59e0b" stroke-width="2.4" stroke-linejoin="round"/>`;
  [lo,(lo+hi)/2,hi].forEach((x,i)=>html+=`<text x="${xAt(x)}" y="${H-12}" text-anchor="${i===0?"start":i===2?"end":"middle"}" fill="var(--mute)" font-size="10">${formatScore(x)}</text>`);
  [lower,upper].forEach((x,i)=>{const px=xAt(Math.max(lo,Math.min(hi,x)));html+=`<line x1="${px}" y1="${T}" x2="${px}" y2="${T+plotH}" stroke="#c084fc" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${px+4}" y="${T+12+i*14}" fill="#c084fc" font-size="9">${i===0?"μ−kσ":"μ+kσ"}</text>`;});svg.innerHTML=html;
}
function renderSentimentTimeline(){
  const svg=$("sentiment-timeline"),W=760,H=270,L=48,R=18,T=16,B=38,plotW=W-L-R,plotH=H-T-B,points=selectedDays().map(day=>{const scores=(day.articles||[]).map(a=>Number(a.score_sentimiento)).filter(Number.isFinite);return {date:day.date,mean:scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null,count:scores.length};}).filter(d=>d.mean!==null);
  if(!points.length){svg.innerHTML="";return;}const min=Math.min(-100,...points.map(p=>p.mean)),max=Math.max(100,...points.map(p=>p.mean)),xAt=i=>points.length===1?L+plotW/2:L+i/(points.length-1)*plotW,yAt=v=>T+(max-v)/(max-min)*plotH;let html="";
  [-100,-50,0,50,100].forEach(v=>{const y=yAt(v);html+=`<line x1="${L}" y1="${y}" x2="${W-R}" y2="${y}" stroke="var(--line)" opacity="${v===0?".9":".55"}"/><text x="${L-8}" y="${y+3}" text-anchor="end" fill="var(--mute)" font-size="10">${v}</text>`;});
  html+=`<polyline points="${points.map((p,i)=>`${xAt(i)},${yAt(p.mean)}`).join(" ")}" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linejoin="round"/>`;points.forEach((p,i)=>{html+=`<circle cx="${xAt(i)}" cy="${yAt(p.mean)}" r="3.5" fill="#38bdf8"><title>${esc(p.date)}: ${formatScore(p.mean)} (${p.count} scores)</title></circle>`;});
  const step=Math.max(1,Math.ceil((points.length-1)/6));points.forEach((p,i)=>{if(i%step===0||i===points.length-1){const anchor=i===0?"start":i===points.length-1?"end":"middle";html+=`<text x="${xAt(i)}" y="${H-8}" text-anchor="${anchor}" fill="var(--mute)" font-size="10">${esc(dateLabel(parseDay(p.date)))}</text>`;}});svg.innerHTML=html;
}
function renderSentimentSections(articles){
  const groups=new Map();articles.forEach(article=>{const section=sectionOf(article),cls=sentimentClass(article);if(!groups.has(section))groups.set(section,{scores:[],NEG:0,NEU:0,POS:0});const g=groups.get(section);g.scores.push(article.score);if(g[cls]!==undefined)g[cls]++;});
  $("sentiment-sections").innerHTML=[...groups.entries()].sort((a,b)=>b[1].scores.length-a[1].scores.length).map(([section,g])=>`<tr><td>${esc(section)}</td><td>${g.scores.length}</td><td>${formatScore(g.scores.reduce((a,b)=>a+b,0)/g.scores.length)}</td><td>${g.NEG}</td><td>${g.NEU}</td><td>${g.POS}</td></tr>`).join("")||`<tr><td colspan="6" class="sent-empty">Sin datos</td></tr>`;
}
function renderSentimentTable(articles){
  const sort=state.sentSort,sorted=[...articles].sort((a,b)=>sort==="positive"?b.score-a.score:sort==="neutral"?Math.abs(a.score)-Math.abs(b.score):a.score-b.score),linkOf=a=>a.link&&/^https?:\/\//i.test(a.link)?a.link:"#";
  $("sentiment-articles").innerHTML=sorted.slice(0,state.sentLimit).map(article=>{const cls=sentimentClass(article),date=articleDate(article);return `<tr><td>${date&&!Number.isNaN(date.getTime())?esc(new Intl.DateTimeFormat("es-CL",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(date)):"—"}</td><td><span class="sent-badge ${cls}">${cls}</span></td><td><span class="sent-score" style="color:${article.score<0?"#fb7185":article.score>0?"#4ade80":"#94a3b8"}">${formatScore(article.score)}</span></td><td>${esc(sectionOf(article))}</td><td><a href="${esc(linkOf(article))}" target="_blank" rel="noopener noreferrer">${esc(article.title||"Titular sin título")}</a></td></tr>`;}).join("")||`<tr><td colspan="5" class="sent-empty">No hay titulares con score de sentimiento.</td></tr>`;
}
function renderKPIs() {
  if(state.view==="monthly"||state.view==="weekly"){
    const isWeekly=state.view==="weekly",periods=isWeekly?weeks:months,entityIds=new Set(periods.flatMap(period=>(period.ranking_entidades||[]).map(rankId))),total=periods.reduce((sum,period)=>sum+Number(period.count||0),0),latest=periods.at(-1),first=periods[0],label=period=>isWeekly?weekRangeLabel(period):monthLabel(period.month);
    $("k-tit").textContent=periods.length.toLocaleString("es-CL");$("k-tit-label").textContent=isWeekly?"Semanas comparadas":"Meses comparados";$("k-tit-s").textContent=periods.length?`${label(first)} – ${label(latest)}${isWeekly?!latest.complete?" · semana actual parcial":"":latest.month===dayKey(now).slice(0,7)?" · mes actual parcial":""}`:"Desde agosto de 2026";
    $("k-ent").textContent=entityIds.size.toLocaleString("es-CL");$("k-ent-label").textContent="Entidades en los rankings";$("k-ent-s").textContent=`API · ${currentSource?.source||"Noticias"}`;
    $("k-updated").textContent=total.toLocaleString("es-CL");$("k-updated-label").textContent="Titulares analizados";$("k-window").textContent="Acumulado del período";$("drange").textContent=periods.length?`${label(first)} – ${label(latest)}`:"";return;
  }
  $("k-tit-label").textContent="Titulares en el período";$("k-ent-label").textContent="Entidades del ranking";$("k-updated-label").textContent="Última actualización";
  const chosen=selectedDays(),ids=new Set(chosen.flatMap(day=>(day.ranking_entidades||[]).map(rankId)));
  $("k-tit").textContent=chosen.reduce((sum,day)=>sum+day.count,0).toLocaleString("es-CL");$("k-tit-s").textContent=`Fuente: ${currentSource?.source||"Noticias"}`;$("k-ent").textContent=ids.size.toLocaleString("es-CL");
  const latest=chosen.map(day=>parseDay(day.date)).sort((a,b)=>b-a)[0];$("k-updated").textContent=latest?dateLabel(latest):"—";
  $("k-window").textContent=state.range==="hoy"?"Últimas 24 horas":state.range==="30d"?"Últimos 30 días":state.range==="custom"?"Período elegido":"Últimos 7 días";
  const [from,to]=rangeBounds();$("drange").textContent=state.range==="hoy"?"Últimas 24 horas":`${dateLabel(from)} – ${dateLabel(to)}`;
}
function renderAll() {const sentiment=state.view==="sentiment";$("sentiment-view").style.display=sentiment?"block":"none";$("main-grid").style.display=sentiment?"none":"";$("headlines").style.display=sentiment?"none":"";$("kpis").style.display=sentiment?"none":"";$("page-title").innerHTML=sentiment?'Sentimiento, <em>qué tono tienen las noticias.</em>':'Noticias, <em>quién sale en ellas.</em>';$("page-lead").textContent=sentiment?'Una vista independiente para explorar los scores, las categorías y su evolución, tal como los entrega la API.':`Las entidades que la API reconoce en los titulares de ${currentSource?.source||"la fuente seleccionada"} y cómo cambian sus apariciones.`;$("data-note").textContent=sentiment?'Los scores y las categorías POS, NEU y NEG se leen desde los datos entregados por la API de artículos. Los gráficos y medidas resumen esos valores.':'Entidades y apariciones provienen de las APIs existentes de OneSource. Comparativas desde agosto de 2026.';if(sentiment){renderSentiment();return;}entities=state.view==="monthly"?buildMonthlyEntities():state.view==="weekly"?buildWeeklyEntities():buildEntities();if(!entities.some(entity=>entity.id===state.selectedId))state.selectedId=entities[0]?.id||null;state.activeIds=state.activeIds.filter(id=>entities.some(entity=>entity.id===id));if(!state.activeIds.length)state.activeIds=entities.slice(0,5).map(entity=>entity.id);renderKPIs();renderChart();renderRanking();renderHeadlines();}
function selectEntity(id){state.selectedId=id;state.headlinePage=0;if(!state.activeIds.includes(id))state.activeIds=[...state.activeIds.slice(-4),id];renderAll();}
function openModal(){const body=$("modal-body");body.innerHTML=entities.map((entity,i)=>`<div class="rrow${entity.id===state.selectedId?" on":""}" data-id="${esc(entity.id)}"><span class="rnum">${i+1}</span><span class="rn">${esc(entity.name)}</span>${miniSpark(entity.mentions,entity.color)}<span class="rcnt">${entity.total}</span><span class="rchg">${entity.delta===null?"nuevo":`${entity.delta>0?"+":""}${entity.delta}%`}</span></div>`).join("");body.querySelectorAll("[data-id]").forEach(row=>row.onclick=()=>{selectEntity(row.dataset.id);$("modal-bg").classList.remove("open");});$("modal-bg").classList.add("open");}

$("rng-seg").onclick=event=>{const button=event.target.closest("button");if(!button)return;state.range=button.dataset.r;$("rng-seg").querySelectorAll("button").forEach(item=>item.classList.toggle("on",item===button));$("custom-bar").classList.toggle("open",state.range==="custom");renderAll();};
$("f-src").onchange=event=>{state.sourceId=Number(event.target.value);currentSource=sources.find(source=>Number(source.domain_id)===state.sourceId);if(!currentSource)return;days=currentSource.days||[];months=currentSource.months||[];weeks=currentSource.weeks||[];rolling24h=currentSource.rolling_24h||null;previous24h=currentSource.previous_24h||null;articlesById=new Map([...days.flatMap(day=>day.articles||[]),...(rolling24h?.articles||[])].map(article=>[String(article.id),article]));state.selectedId=null;state.activeIds=[];$("source-label").textContent=currentSource.source;renderAll();};
$("view-seg").onclick=event=>{const button=event.target.closest("button");if(!button)return;state.view=button.dataset.view;$("view-seg").querySelectorAll("button").forEach(item=>item.classList.toggle("on",item===button));const comparator=state.view==="monthly"||state.view==="weekly";$("range-controls").style.display=comparator?"none":"flex";$("daily-controls").style.display=state.view==="daily"?"flex":"none";$("custom-bar").style.display=!comparator&&state.range==="custom"?"flex":"none";renderAll();};
$("ci-minus").onclick=()=>{state.ciK=Math.max(.25,Math.round((state.ciK-.25)*100)/100);renderSentiment();};$("ci-plus").onclick=()=>{state.ciK=Math.min(4,Math.round((state.ciK+.25)*100)/100);renderSentiment();};
$("sent-sort").onchange=event=>{state.sentSort=event.target.value;renderSentimentTable(sentimentArticles());};$("sent-limit").onchange=event=>{state.sentLimit=Number(event.target.value);renderSentimentTable(sentimentArticles());};
$("include-current-period").onchange=event=>{if(state.view==="weekly")state.includeCurrentWeek=event.target.checked;else state.includeCurrentMonth=event.target.checked;renderChart();};
$("gran-seg").onclick=event=>{const button=event.target.closest("button");if(!button)return;state.gran=button.dataset.g;$("gran-seg").querySelectorAll("button").forEach(item=>item.classList.toggle("on",item===button));renderChart();};
$("rank-seg").onclick=event=>{const button=event.target.closest("button");if(!button)return;state.rankTab=button.dataset.rk;$("rank-seg").querySelectorAll("button").forEach(item=>item.classList.toggle("on",item===button));renderRanking();};
$("f-sec").disabled=true;
$("apply-custom").onclick=()=>{const from=$("date-from").value,to=$("date-to").value;if(!from||!to||from>to){$("data-note").textContent="Selecciona un período válido.";return;}state.customFrom=new Date(`${from}T00:00:00`);state.customTo=new Date(`${to}T00:00:00`);state.range="custom";$("rng-seg").querySelectorAll("button").forEach(button=>button.classList.toggle("on",button.dataset.r==="custom"));renderAll();};
$("btn-all").onclick=openModal;$("modal-x").onclick=()=>$("modal-bg").classList.remove("open");$("modal-bg").onclick=event=>{if(event.target===$("modal-bg"))$("modal-bg").classList.remove("open");};
async function loadNews(){try{const response=await fetch("/noticias/data.json",{cache:"no-cache"});if(!response.ok)throw new Error(`HTTP ${response.status}`);const payload=await response.json();sources=Array.isArray(payload.sources)?payload.sources:[];if(!sources.length&&payload.days)sources=[{source:payload.source||"Emol",domain_id:payload.domain_id||82,days:payload.days,months:payload.months||[],weeks:payload.weeks||[],rolling_24h:payload.rolling_24h,previous_24h:payload.previous_24h}];const sourceSelect=$("f-src");sourceSelect.innerHTML=sources.map(source=>`<option value="${Number(source.domain_id)}">${esc(source.source)} · ${Number(source.domain_id)}</option>`).join("");if(!sources.length)throw new Error("No hay fuentes disponibles.");if(!sources.some(source=>Number(source.domain_id)===state.sourceId))state.sourceId=Number(sources[0].domain_id);sourceSelect.value=String(state.sourceId);currentSource=sources.find(source=>Number(source.domain_id)===state.sourceId);days=currentSource.days||[];months=currentSource.months||[];weeks=currentSource.weeks||[];rolling24h=currentSource.rolling_24h||null;previous24h=currentSource.previous_24h||null;articlesById=new Map([...days.flatMap(day=>day.articles||[]),...(rolling24h?.articles||[])].map(article=>[String(article.id),article]));$("source-label").textContent=currentSource.source;$("upd").textContent=`Actualizado ${new Intl.DateTimeFormat("es-CL",{day:"2-digit",month:"2-digit",year:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(payload.generated_at))}`;if(!days.length&&!rolling24h)throw new Error("No hay rankings diarios para esta fuente.");$("data-note").textContent="Entidades y apariciones provienen de las APIs existentes de OneSource. Comparativas desde agosto de 2026.";$("view-seg").querySelector('[data-view="monthly"]').disabled=!months.length;$("view-seg").querySelector('[data-view="weekly"]').disabled=!weeks.length;renderAll();}catch(error){$("upd").textContent="No se pudieron cargar titulares";$("data-note").textContent="No hay datos de ranking disponibles. Ejecuta actualizar_noticias.py en pagina_libros para consultar las APIs existentes.";$("hlist").innerHTML=`<p class="ps">No se pudo leer el ranking de noticias. ${esc(error.message)}</p>`;$("k-tit").textContent="—";$("k-ent").textContent="—";$("k-updated").textContent="—";}}
renderAll();loadNews();
