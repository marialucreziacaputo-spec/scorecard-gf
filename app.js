// =====================================================
// GF Routes Explorer – app.js
// =====================================================

// ---------- 1. Variabili globali ----------
let lanes = [];                                          // tutte le lane
let world = null;                                        // confini dei paesi
let scores = {};                                         // punteggi per forwarder e criterio
// filtri: region, gf (forwarder), o (paese origine), d (paese destinazione), top (n. rotte sulla mappa)
let state = { region: '', biz: '', gf: '', o: '', d: '', survey: false, top: 25, sel: null, q: '' };

// Siti che hanno risposto alla survey: una lane è "valutata" se parte da o arriva in uno di questi paesi
const SURVEY = ['CN', 'TH', 'BR'];
const isSurvey = l => SURVEY.includes(l.origin_country) || SURVEY.includes(l.dest_country);

const fmt = n => Number(n).toLocaleString('it-IT');
const sum = (arr, k) => arr.reduce((s, l) => s + (+l[k] || 0), 0);

const CRIT = ['Response time', 'Follow-up needed', 'Delay information', 'Booking confirmation',
              'Pick-up & complete delivery', 'Documents & invoices', 'Support & local presence'];

// colore del punteggio: 1 = rosso, 3 = giallo, 5 = verde
const scoreColor = d3.scaleLinear().domain([1, 3, 5])
                     .range(['#e06c5f', '#f2c94c', '#6fbf73']).clamp(true);
const scoreCell = s => `background:${scoreColor(s)}`;

// Coordinate (longitudine, latitudine): un punto per paese
const XY = {AE:[54.4,24.4],AR:[-58.4,-34.6],AU:[151.2,-33.9],BR:[-46.6,-23.5],CA:[-79.4,43.7],
  CL:[-70.7,-33.4],CN:[114.1,22.6],CO:[-74.1,4.7],CR:[-84.1,9.9],DE:[8.7,50.1],ES:[-3.7,40.4],
  FR:[2.5,49],ID:[106.8,-6.2],IE:[-6.3,53.3],IL:[34.8,32.1],IN:[77.2,28.6],IT:[9.2,45.5],
  JP:[139.7,35.7],KR:[126.9,37.5],LA:[102.6,18],MM:[96.2,16.8],MX:[-99.1,19.4],MY:[101.7,3.1],
  NL:[4.9,52.4],PE:[-77,-12],PH:[121,14.6],PL:[21,52.2],PT:[-9.1,38.7],SE:[18.1,59.3],
  SG:[103.8,1.35],TH:[100.5,13.7],TR:[28.9,41],TW:[121.5,25],UK:[-0.4,51.5],US:[-88,37.5],
  VN:[105.8,21],ZA:[28,-26.2]};

// Nomi dei paesi per i menu
const NAME = {AE:'UAE',AR:'Argentina',AU:'Australia',BR:'Brazil',CA:'Canada',CL:'Chile',CN:'China',
  CO:'Colombia',CR:'Costa Rica',DE:'Germany',ES:'Spain',FR:'France',ID:'Indonesia',IE:'Ireland',
  IL:'Israel',IN:'India',IT:'Italy',JP:'Japan',KR:'South Korea',LA:'Laos',MM:'Myanmar',MX:'Mexico',
  MY:'Malaysia',NL:'Netherlands',PE:'Peru',PH:'Philippines',PL:'Poland',PT:'Portugal',SE:'Sweden',
  SG:'Singapore',TH:'Thailand',TR:'Turkey',TW:'Taiwan',UK:'United Kingdom',US:'United States',
  VN:'Vietnam',ZA:'South Africa'};
const cname = c => NAME[c] || c;

// ---------- 2. Carico i dati ----------
Promise.all([
  fetch('data.json').then(r => r.json()),
  fetch('world.json').then(r => r.json())
]).then(([data, w]) => {
  world = topojson.feature(w, w.objects.countries);
  scores = data.scores || {};

  lanes = data.lanes.map(row => {
    const lane = {};
    data.cols.forEach((col, i) => lane[col] = row[i]);
    lane.route = lane.origin_country + ' → ' + lane.dest_country;
    lane.grp = String(lane.lane_key).split('|')[0];          // LUX / ESS
    return lane;
  })
  // scarta le lane senza volumi: spending e chargeable kg entrambi a 0 (o vuoti)
  .filter(l => (+l.spending_eur || 0) !== 0 || (+l.chargeable_kg || 0) !== 0);

  drawHeat();
  render();
}).catch(err => {
  console.error(err);
  document.getElementById('figs').textContent = 'Errore nel caricamento dei dati (vedi Console).';
});

// ---------- 3. Filtri ----------
// skip = nome di un filtro da ignorare (serve per riempire i menu a cascata)
function filteredLanes(skip) {
  const q = state.q.toLowerCase();
  return lanes.filter(l => {
    if (skip !== 'region' && state.region &&
        l.origin_region !== state.region && l.dest_region !== state.region) return false;
    if (skip !== 'gf' && state.gf && l.forwarder !== state.gf) return false;
    if (skip !== 'o'  && state.o  && l.origin_country !== state.o) return false;
    if (skip !== 'd'  && state.d  && l.dest_country !== state.d) return false;
    if (state.survey && !isSurvey(l)) return false;
    if (state.biz && l.grp !== state.biz) return false;
    if (q) {
      const text = [l.lane_key, l.forwarder, l.origin_city, l.dest_city,
                    l.origin_apt, l.dest_apt, l.commodity].join(' ').toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });
}

// Riempie un menu con le sole opzioni disponibili dati gli altri filtri, con il numero di lane
function fillSelect(id, key, allLabel, label) {
  const sel = document.getElementById(id);
  const counts = d3.rollups(filteredLanes(key), v => v.length, l => l[field(key)])
                   .sort((a, b) => label(a[0]).localeCompare(label(b[0])));
  const current = state[key];
  if (current && !counts.some(([k]) => k === current)) counts.unshift([current, 0]);
  sel.innerHTML = `<option value="">${allLabel}</option>` +
    counts.map(([k, n]) => `<option value="${k}">${label(k)} (${n})</option>`).join('');
  sel.value = current;
}
function field(key) {
  return { gf: 'forwarder', o: 'origin_country', d: 'dest_country' }[key];
}

function updateControls() {
  fillSelect('gf',   'gf', 'All forwarders',   f => f);
  fillSelect('orig', 'o',  'All origins',      c => `${cname(c)} · ${c}`);
  fillSelect('dest', 'd',  'All destinations', c => `${cname(c)} · ${c}`);
  document.getElementById('region').value = state.region;
  document.getElementById('biz').value = state.biz;
  document.getElementById('survey').value = state.survey ? '1' : '';
  document.getElementById('top').value = String(state.top);
  // evidenzio i menu con un filtro attivo
  ['gf', 'orig', 'dest', 'region', 'biz', 'survey'].forEach(id => {
    const el = document.getElementById(id);
    el.classList.toggle('set', el.value !== '');
  });
  const any = state.region || state.biz || state.gf || state.o || state.d || state.survey || state.q;
  document.getElementById('reset').disabled = !any;
}

// ---------- 4. Disegno tutto ----------
function render() {
  const list = filteredLanes();
  updateControls();
  document.getElementById('download').textContent = reportLabel();
  showFigures(list);
  drawMap(list);
  showCard(list);
  showTable(list);
}

// ---------- 5. Numeri in alto ----------
function showFigures(list) {
  const routes = new Set(list.map(l => l.route)).size;
  document.getElementById('figs').innerHTML = `
    <div><b>${fmt(list.length)}</b><span>Lanes</span></div>
    <div><b>${fmt(routes)}</b><span>Country routes</span></div>
    <div><b>${fmt(Math.round(sum(list, 'chargeable_kg')))}</b><span>Chargeable kg</span></div>
    <div><b>€ ${fmt(Math.round(sum(list, 'spending_eur')))}</b><span>Spending</span></div>`;
}

// ---------- 6. Mappa ----------
let zoom = null;                 // comportamento zoom/pan (riusato dai pulsanti)

function drawMap(list) {
  const svg = d3.select('#svg');
  const width = svg.node().clientWidth;
  const height = svg.node().clientHeight;
  svg.selectAll('*').remove();

  // rotte paese → paese, ordinate per volume (per scegliere le prime N)
  const agg = v => ({ kg: sum(v, 'chargeable_kg'), eur: sum(v, 'spending_eur'), n: v.length });
  const all = d3.rollups(list, agg, l => l.route)
    .map(([route, a]) => {
      const [o, d] = route.split(' → ');
      return { route, o, d, ...a };
    })
    .filter(r => XY[r.o] && XY[r.d] && r.o !== r.d)
    .sort((a, b) => b.kg - a.kg);

  // rotta da evidenziare: quella cliccata, oppure quella della lane cliccata
  let selRoute = null;
  if (state.sel && state.sel.route) selRoute = state.sel.route;
  if (state.sel && state.sel.lane) {
    const l = lanes.find(x => x.lane_key === state.sel.lane);
    if (l) selRoute = l.route;
  }

  // solo le prime N rotte (ma la rotta selezionata resta sempre visibile)
  let routes = state.top ? all.slice(0, state.top) : all;
  if (selRoute && !routes.some(r => r.route === selRoute)) {
    const extra = all.find(r => r.route === selRoute);
    if (extra) routes = [...routes, extra];
  }
  document.getElementById('mapnote').innerHTML = all.length === 0
    ? 'No routes match the current filters'
    : `Showing <b>${routes.length}</b> of <b>${all.length}</b> routes by volume`;

  // una linea per rotta e gruppo (LUX / ESS), così i due gruppi si distinguono per colore
  const shown = new Set(routes.map(r => r.route));
  const lines = d3.rollups(list.filter(l => shown.has(l.route)), agg, l => l.route, l => l.grp)
    .flatMap(([route, byGrp]) => byGrp.map(([grp, a]) => {
      const [o, d] = route.split(' → ');
      return { route, grp, o, d, ...a };
    }))
    .filter(r => XY[r.o] && XY[r.d] && r.o !== r.d)
    .sort((a, b) => b.kg - a.kg);

  // proiezione: mondo senza Antartide che riempie la larghezza,
  // oppure zoom automatico sui paesi coinvolti se c'è un filtro
  const proj = d3.geoNaturalEarth1();
  const filtered = state.region || state.biz || state.gf || state.o || state.d || state.survey || state.q;
  const pts = routes.flatMap(r => [XY[r.o], XY[r.d]]);
  if (filtered && pts.length) {
    const padded = pts.flatMap(([x, y]) => [[x - 14, y - 9], [x + 14, y + 9]]);
    proj.fitExtent([[24, 24], [width - 24, height - 24]], { type: 'MultiPoint', coordinates: padded });
  } else {
    const worldBox = [[-170, -50], [170, 75], [-170, 75], [170, -50], [0, 75], [0, -50]];
    proj.fitExtent([[0, 10], [width, height - 10]], { type: 'MultiPoint', coordinates: worldBox });
  }
  const path = d3.geoPath(proj);

  const root = svg.append('g');

  root.append('g').selectAll('path')
    .data(world.features)
    .join('path')
    .attr('class', 'land')
    .attr('d', path);

  const maxKg = d3.max(lines, r => r.kg) || 1;
  const thickness = d3.scaleSqrt().domain([0, maxKg]).range([0.8, 6]);
  const tip = document.getElementById('tip');

  // curve sottili; LUX e ESS sulla stessa rotta hanno curvature diverse per non sovrapporsi
  // più grandi sotto, più piccole sopra (così restano cliccabili)
  const routeSel = root.append('g').selectAll('path')
    .data(lines)
    .join('path')
    .attr('class', r => `route ${r.grp}` + (!selRoute ? '' : r.route === selRoute ? ' on' : ' dim'))
    .attr('d', r => {
      const [x1, y1] = proj(XY[r.o]);
      const [x2, y2] = proj(XY[r.d]);
      const bend = r.grp === 'ESS' ? 0.30 : 0.18;
      const mx = (x1 + x2) / 2 - (y2 - y1) * bend;
      const my = (y1 + y2) / 2 + (x2 - x1) * bend;
      return `M${x1},${y1} Q${mx},${my} ${x2},${y2}`;
    })
    .on('click', (event, r) => { state.sel = { route: r.route }; render(); })
    .on('mousemove', (event, r) => {
      const box = document.getElementById('map').getBoundingClientRect();
      tip.innerHTML = `<b>${cname(r.o)} → ${cname(r.d)} · ${r.grp}</b>
        <div><span>kg</span>${fmt(Math.round(r.kg))}</div>
        <div><span>€</span>${fmt(Math.round(r.eur))}</div>
        <div><span>lanes</span>${r.n}</div>`;
      tip.style.left = (event.clientX - box.left + 14) + 'px';
      tip.style.top  = (event.clientY - box.top + 14) + 'px';
      tip.style.opacity = 1;
    })
    .on('mouseleave', () => { tip.style.opacity = 0; });

  // punti dei paesi (cliccabili: imposta il filtro destinazione / origine)
  const countries = [...new Set(routes.flatMap(r => [r.o, r.d]))];
  const selCountries = selRoute ? selRoute.split(' → ') : null;
  const g = root.append('g').selectAll('g')
    .data(countries)
    .join('g')
    .attr('class', c => 'place' + (selCountries && !selCountries.includes(c) ? ' dim' : ''))
    .attr('transform', c => `translate(${proj(XY[c])})`);
  g.append('circle').attr('class', 'dot');
  g.append('text').attr('class', 'label').attr('dy', '0.35em').text(c => c);
  g.append('title').text(c => cname(c));

  // dimensioni che non devono crescere con lo zoom
  function resize(k) {
    routeSel.attr('stroke-width', r => (selRoute === r.route ? Math.max(thickness(r.kg), 3) : thickness(r.kg)) / k);
    g.select('circle').attr('r', 3.5 / k).attr('stroke-width', 1.5 / k);
    g.select('text').attr('x', 6 / k).style('font-size', (11 / k) + 'px');
  }
  resize(1);

  zoom = d3.zoom()
    .scaleExtent([1, 12])
    .translateExtent([[-width, -height], [2 * width, 2 * height]])
    .on('zoom', e => { root.attr('transform', e.transform); resize(e.transform.k); });
  svg.call(zoom).on('dblclick.zoom', null);
}

// ---------- 7. Scheda dettagli ----------
function scoreTable(forwarder) {
  const s = scores[forwarder];
  if (!s) return '<p class="note">No survey scores for this forwarder.</p>';
  const c = coverage(forwarder);
  return `
    <p class="kick" style="margin-top:20px">Service scores (sample)${c == null ? '' :
      ` · based on ${Math.round(c * 100)}% of its volume`}</p>
    <table class="compact">
      ${CRIT.map(c => s[c] == null
        ? `<tr><th>${c}</th><td class="n">N/A</td></tr>`
        : `<tr><th>${c}</th><td class="n sc" style="${scoreCell(s[c])}">${s[c].toFixed(1)}</td></tr>`
      ).join('')}
    </table>`;
}

function showCard(list) {
  const card = document.getElementById('card');

  // CASO 1: lane cliccata
  if (state.sel && state.sel.lane) {
    const l = lanes.find(x => x.lane_key === state.sel.lane);
    if (l) {
      card.innerHTML = `
        <button class="back">← Back</button>
        <p class="kick">Lane ${l.lane_key} <span class="tag ${l.grp}">${l.grp}</span></p>
        <h3>${l.origin_city} → ${l.dest_city}</h3>
        <div class="kv">
          <div><b>${fmt(l.chargeable_kg)}</b>kg</div>
          <div><b>€ ${fmt(l.spending_eur)}</b>spending</div>
          <div><b>${l.forwarder}</b>forwarder</div>
        </div>
        <table class="compact">
          <tr><th>From</th><td>${l.origin_city}, ${cname(l.origin_country)} (${l.origin_apt})</td></tr>
          <tr><th>To</th><td>${l.dest_city}, ${cname(l.dest_country)} (${l.dest_apt})</td></tr>
          <tr><th>Commodity</th><td>${l.commodity}</td></tr>
          <tr><th>Scope 2027</th><td>${l.scope_2027}</td></tr>
          <tr><th>Regions</th><td>${l.origin_region} → ${l.dest_region}</td></tr>
        </table>
        ${scoreTable(l.forwarder)}
        <p><button class="back" data-route="${l.route}">See the whole ${l.route} route</button></p>`;
      return;
    }
  }

  // CASO 2: rotta cliccata (o una sola rotta rimasta dopo i filtri)
  const only = [...new Set(list.map(l => l.route))];
  const route = (state.sel && state.sel.route) || (only.length === 1 && only[0]);
  if (route) {
    const rl = list.filter(l => l.route === route)
                   .sort((a, b) => b.chargeable_kg - a.chargeable_kg);
    const [o, d] = route.split(' → ');
    const rows = rl.map(l => `
      <tr class="click" data-lane="${l.lane_key}">
        <td>${l.forwarder} <span class="tag ${l.grp}">${l.grp}</span></td>
        <td>${l.origin_city} → ${l.dest_city}</td>
        <td class="n">${fmt(l.chargeable_kg)}</td>
      </tr>`).join('');
    card.innerHTML = `
      ${state.sel ? '<button class="back">← Back</button>' : ''}
      <p class="kick">Route</p>
      <h3>${cname(o)} → ${cname(d)}</h3>
      <div class="kv">
        <div><b>${fmt(Math.round(sum(rl, 'chargeable_kg')))}</b>kg</div>
        <div><b>€ ${fmt(Math.round(sum(rl, 'spending_eur')))}</b>spending</div>
        <div><b>${rl.length}</b>lanes</div>
      </div>
      <table class="compact">
        <tr><th>Forwarder</th><th>Cities</th><th class="n">kg</th></tr>
        ${rows}
      </table>`;
    return;
  }

  // CASO 3: niente selezionato → panoramica (forwarder + rotte principali)
  const tot = sum(list, 'chargeable_kg') || 1;
  const byGF = d3.rollups(list, v => sum(v, 'chargeable_kg'), l => l.forwarder)
                 .sort((a, b) => b[1] - a[1]);
  const byRoute = d3.rollups(list, v => sum(v, 'chargeable_kg'), l => l.route)
                    .sort((a, b) => b[1] - a[1]).slice(0, 8);
  const bar = kg => `<span class="bar"><i style="width:${(kg / tot * 100).toFixed(1)}%"></i></span>`;
  card.innerHTML = `
    <p class="kick">Overview</p>
    <h3>Select a route</h3>
    <p class="note" style="margin-top:-6px">Click a line on the map, or one of the routes below.</p>
    <p class="kick" style="margin-top:18px">Top routes by kg</p>
    <table class="compact">
      ${byRoute.map(([r, kg]) => `<tr class="click" data-route="${r}">
        <td>${r}</td><td class="w">${bar(kg)}</td><td class="n">${fmt(Math.round(kg))}</td></tr>`).join('')}
    </table>
    <p class="kick" style="margin-top:18px">Forwarders by kg</p>
    <table class="compact">
      ${byGF.map(([f, kg]) => `<tr class="click" data-gf="${f}">
        <td>${f}</td><td class="w">${bar(kg)}</td><td class="n">${fmt(Math.round(kg))}</td></tr>`).join('')}
    </table>`;
}

// ---------- 8. Tabella ----------
function showTable(list) {
  const sorted = [...list].sort((a, b) => b.chargeable_kg - a.chargeable_kg);

  let html = `
    <thead><tr>
      <th>Lane</th><th>Forwarder</th><th>From</th><th>To</th>
      <th>Commodity</th><th>Scope 2027</th>
      <th class="n">Chargeable kg</th><th class="n">Spending EUR</th>
    </tr></thead><tbody>`;

  sorted.forEach(l => {
    html += `
      <tr class="click" data-lane="${l.lane_key}">
        <td class="mono">${l.lane_key} <span class="tag ${l.grp}">${l.grp}</span></td>
        <td>${l.forwarder}</td>
        <td>${l.origin_city} (${l.origin_apt}), ${l.origin_country}</td>
        <td>${l.dest_city} (${l.dest_apt}), ${l.dest_country}</td>
        <td>${l.commodity}</td>
        <td>${l.scope_2027}</td>
        <td class="n">${fmt(l.chargeable_kg)}</td>
        <td class="n">${fmt(l.spending_eur)}</td>
      </tr>`;
  });

  document.getElementById('tbl').innerHTML = html + '</tbody>';
}

// ---------- 9. Scorecard (heatmap) ----------
// Quota dei kg del forwarder che parte dai siti della survey (su tutte le lane, senza filtri)
function coverage(forwarder) {
  const fl = lanes.filter(l => l.forwarder === forwarder);
  const tot = sum(fl, 'chargeable_kg');
  return tot ? sum(fl.filter(isSurvey), 'chargeable_kg') / tot : null;
}
function coverageCell(forwarder) {
  const c = coverage(forwarder);
  if (c == null) return `<td class="c cov">N/A</td>`;
  const pct = Math.round(c * 100);
  return `<td class="cov${pct < 50 ? ' low' : ''}">
    <span class="covbar"><i style="width:${pct}%"></i></span><span class="covn">${pct}%</span></td>`;
}

function drawHeat() {
  const heat = document.getElementById('heat');
  const gfs = Object.keys(scores);
  if (!heat || gfs.length === 0) return;

  const avg = f => d3.mean(CRIT, c => scores[f][c]);
  gfs.sort((a, b) => avg(b) - avg(a));          // dal migliore al peggiore

  let html = `<thead><tr><th>Forwarder</th>
    <th class="cov" title="Share of the forwarder's chargeable kg shipped from or to survey sites (${SURVEY.join(', ')})">% volume covered</th>
    ${CRIT.map(c => `<th class="c">${c}</th>`).join('')}<th class="c">Average</th></tr></thead><tbody>`;

  gfs.forEach(f => {
    html += `<tr class="gfrow" data-gf="${f}"><th>${f}</th>${coverageCell(f)}`;
    CRIT.forEach(c => {
      const s = scores[f][c];
      html += s == null
        ? `<td class="c na">N/A</td>`
        : `<td class="c" style="${scoreCell(s)}">${s.toFixed(1)}</td>`;
    });
    const a = avg(f);
    html += `<td class="c avg" style="${scoreCell(a)}">${a.toFixed(2)}</td></tr>`;
  });

  heat.innerHTML = html + '</tbody>';
}

// ---------- 10. Eventi ----------
function setFilter(key, value) {
  state[key] = value;
  state.sel = null;
  render();
}

document.getElementById('gf').addEventListener('change',     e => setFilter('gf', e.target.value));
document.getElementById('orig').addEventListener('change',   e => setFilter('o',  e.target.value));
document.getElementById('dest').addEventListener('change',   e => setFilter('d',  e.target.value));
document.getElementById('region').addEventListener('change', e => setFilter('region', e.target.value));
document.getElementById('biz').addEventListener('change',    e => setFilter('biz', e.target.value));
document.getElementById('survey').addEventListener('change', e => setFilter('survey', e.target.value === '1'));
document.getElementById('top').addEventListener('change',    e => { state.top = +e.target.value; render(); });

// Mostra / nascondi filtri
document.getElementById('togglefilters').addEventListener('click', e => {
  const grid = document.getElementById('filtergrid');
  grid.hidden = !grid.hidden;
  e.target.textContent = grid.hidden ? 'Show filters' : 'Hide filters';
  e.target.setAttribute('aria-expanded', !grid.hidden);
});

// Menu laterale: evidenzio la sezione cliccata
document.querySelectorAll('.side a').forEach(a => a.addEventListener('click', () => {
  document.querySelectorAll('.side a').forEach(x => x.classList.toggle('active', x === a));
}));

// ---------- 11. Download report (CSV) ----------
// Il report segue quello che si sta guardando: forwarder scelto (es. K&N), altri filtri, rotta selezionata
function reportScope() {
  let list = filteredLanes();
  const route = state.sel && state.sel.route;
  if (route) list = list.filter(l => l.route === route);
  return { list, route };
}

function reportLabel() {
  const { route } = reportScope();
  const what = [state.gf, route].filter(Boolean).join(' · ');
  return what ? `Download ${what} report (CSV)` : 'Download report (CSV)';
}

function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function buildReport() {
  const { list, route } = reportScope();
  const num = n => String(+n || 0).replace('.', ',');                   // Excel italiano: virgola decimale
  const txt = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const line = cells => cells.join(';');
  const out = [];

  // Intestazione: di chi è il report e con quali filtri
  const f = [state.o && `Origin=${state.o}`, state.d && `Destination=${state.d}`,
             state.region && `Region=${state.region}`, state.biz && `Group=${state.biz}`,
             state.survey && 'Survey sites only', state.q && `Search=${state.q}`,
             route && `Route=${route}`].filter(Boolean).join(', ') || 'none';
  out.push(line([txt('Scorecard GF - Air RFQ 2027'), txt(`Forwarder: ${state.gf || 'All forwarders'}`)]));
  out.push(line([txt(`Other filters: ${f}`), txt(`Date: ${localDate()}`)]));
  out.push('');

  // Punteggi della survey: il forwarder scelto, oppure tutti quelli presenti nel report
  const gfs = (state.gf ? [state.gf] : [...new Set(list.map(l => l.forwarder))]).filter(g => scores[g]);
  if (gfs.length) {
    out.push(txt('SERVICE SCORES (1 = worst, 5 = best, sample answers)'));
    out.push(line(['Forwarder', '% volume covered by survey', ...CRIT, 'Average'].map(txt)));
    gfs.sort((a, b) => d3.mean(CRIT, c => scores[b][c]) - d3.mean(CRIT, c => scores[a][c])).forEach(g => {
      const c = coverage(g);
      out.push(line([txt(g), c == null ? txt('N/A') : num(Math.round(c * 100)),
        ...CRIT.map(k => scores[g][k] == null ? txt('N/A') : num(scores[g][k].toFixed(1))),
        num(d3.mean(CRIT, k => scores[g][k]).toFixed(2))]));
    });
    out.push('');
  } else if (state.gf) {
    out.push(txt(`No survey scores for ${state.gf}`));
    out.push('');
  }

  // Totali
  out.push(txt('SUMMARY'));
  out.push(line(['Lanes', 'Chargeable kg', 'Spending EUR'].map(txt)));
  out.push(line([list.length, num(sum(list, 'chargeable_kg')), num(sum(list, 'spending_eur'))]));
  out.push('');

  // Lane
  out.push(txt('LANES'));
  out.push(lanesCSV(list, txt, num));

  const slug = [state.gf || 'all-forwarders', route].filter(Boolean).join('-')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return { csv: '﻿' + out.join('\r\n'), filename: `scorecard-gf-${slug}-${localDate()}.csv` };
}

function lanesCSV(list, txt, num) {
  const head = ['Lane', 'Group', 'Forwarder', 'Origin city', 'Origin airport', 'Origin country',
                'Destination city', 'Destination airport', 'Destination country', 'Origin region',
                'Destination region', 'Commodity', 'Scope 2027', 'Survey site lane',
                'Chargeable kg', 'Spending EUR'];
  const rows = [...list].sort((a, b) => b.chargeable_kg - a.chargeable_kg).map(l => [
    txt(l.lane_key), txt(l.grp), txt(l.forwarder), txt(l.origin_city), txt(l.origin_apt), txt(l.origin_country),
    txt(l.dest_city), txt(l.dest_apt), txt(l.dest_country), txt(l.origin_region), txt(l.dest_region),
    txt(l.commodity), txt(l.scope_2027), txt(isSurvey(l) ? 'Yes' : 'No'),
    num(l.chargeable_kg), num(l.spending_eur)].join(';'));
  return [head.map(txt).join(';'), ...rows].join('\r\n');
}

function showMsg(text) {
  const m = document.getElementById('msg');
  m.textContent = text;
  m.hidden = !text;
}

document.getElementById('download').addEventListener('click', async () => {
  const { csv, filename } = buildReport();
  showMsg('');
  // Pagina pubblicata su claude.ai: il download passa dalla capability "downloads"
  if (window.claude && typeof window.claude.use === 'function') {
    try {
      const dl = await window.claude.use('downloads');
      if (dl) {
        await dl.save({ filename, data: csv });
        return;
      }
      showMsg('Download is not available in this view. Open the page in a browser on a computer.');
    } catch (err) {
      if (err && err.code === 'declined') return;
      if (err && err.code === 'rate_limited') showMsg('A download is already waiting for confirmation. Try again in a moment.');
      else showMsg('The file could not be saved here. Open the page in a browser on a computer and try again.');
    }
    return;
  }
  // File in locale: download normale dal browser
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

document.getElementById('swap').addEventListener('click', () => {
  [state.o, state.d] = [state.d, state.o];
  state.sel = null;
  render();
});

document.getElementById('reset').addEventListener('click', () => {
  Object.assign(state, { region: '', biz: '', gf: '', o: '', d: '', survey: false, q: '', sel: null });
  document.getElementById('q').value = '';
  render();
});

document.getElementById('q').addEventListener('input', e => setFilter('q', e.target.value));

// zoom con i pulsanti
const svgSel = () => d3.select('#svg').transition().duration(300);
document.getElementById('zin').addEventListener('click',  () => zoom && svgSel().call(zoom.scaleBy, 1.6));
document.getElementById('zout').addEventListener('click', () => zoom && svgSel().call(zoom.scaleBy, 1 / 1.6));
document.getElementById('zfit').addEventListener('click', () => zoom && svgSel().call(zoom.transform, d3.zoomIdentity));

// Clic: forwarder (heatmap o panoramica), rotta, lane, "Back"
document.addEventListener('click', e => {
  const gfRow = e.target.closest('[data-gf]');
  if (gfRow) {
    setFilter('gf', gfRow.dataset.gf);
    if (gfRow.classList.contains('gfrow')) document.getElementById('mapsec').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  const routeBtn = e.target.closest('[data-route]');
  if (routeBtn) {
    state.sel = { route: routeBtn.dataset.route };
    render();
    return;
  }
  const row = e.target.closest('[data-lane]');
  if (row) {
    state.sel = { lane: row.dataset.lane };
    render();
    document.getElementById('card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  if (e.target.classList.contains('back')) {
    state.sel = null;
    render();
  }
});

// Ridisegno se cambia la dimensione della finestra
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (world) render(); }, 150);
});
