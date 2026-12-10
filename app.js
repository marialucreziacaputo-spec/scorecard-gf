// =====================================================
// GF Routes Explorer – app.js
// =====================================================

// ---------- 1. Variabili globali ----------
let lanes = [];                                          // tutte le lane
let world = null;                                        // confini dei paesi
let scores = {};                                         // punteggi per forwarder e criterio
let state = { region: '', gf: '', sel: null, q: '' };    // filtri, selezione, ricerca

const fmt = n => Number(n).toLocaleString('it-IT');
const sum = (arr, k) => arr.reduce((s, l) => s + l[k], 0);

const CRIT = ['Response time', 'Follow-up needed', 'Delay information', 'Booking confirmation',
              'Pick-up & complete delivery', 'Documents & invoices', 'Support & local presence'];

// colore del punteggio: 1 = rosso, 3 = giallo, 5 = verde
const scoreColor = d3.scaleLinear().domain([1, 3, 5])
                     .range(['#e06c5f', '#f2c94c', '#6fbf73']).clamp(true);

// Coordinate (longitudine, latitudine): un punto per paese
const XY = {AE:[54.4,24.4],AR:[-58.4,-34.6],AU:[151.2,-33.9],BR:[-46.6,-23.5],CA:[-79.4,43.7],
  CL:[-70.7,-33.4],CN:[114.1,22.6],CO:[-74.1,4.7],CR:[-84.1,9.9],DE:[8.7,50.1],ES:[-3.7,40.4],
  FR:[2.5,49],ID:[106.8,-6.2],IE:[-6.3,53.3],IL:[34.8,32.1],IN:[77.2,28.6],IT:[9.2,45.5],
  JP:[139.7,35.7],KR:[126.9,37.5],LA:[102.6,18],MM:[96.2,16.8],MX:[-99.1,19.4],MY:[101.7,3.1],
  NL:[4.9,52.4],PE:[-77,-12],PH:[121,14.6],PL:[21,52.2],PT:[-9.1,38.7],SE:[18.1,59.3],
  SG:[103.8,1.35],TH:[100.5,13.7],TR:[28.9,41],TW:[121.5,25],UK:[-0.4,51.5],US:[-88,37.5],
  VN:[105.8,21],ZA:[28,-26.2]};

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
    return lane;
  });

  // menu forwarder
  const forwarders = [...new Set(lanes.map(l => l.forwarder))].sort();
  const select = document.getElementById('gf');
  forwarders.forEach(f => select.add(new Option(f, f)));

  drawHeat();
  render();
}).catch(err => {
  console.error(err);
  document.getElementById('figs').textContent = 'Errore nel caricamento dei dati (vedi Console).';
});

// ---------- 3. Filtri ----------
function filteredLanes() {
  const q = state.q.toLowerCase();
  return lanes.filter(l => {
    const okRegion = state.region === '' ||
                     l.origin_region === state.region ||
                     l.dest_region === state.region;
    const okGF = state.gf === '' || l.forwarder === state.gf;
    const text = [l.lane_key, l.forwarder, l.origin_city, l.dest_city,
                  l.origin_apt, l.dest_apt, l.commodity].join(' ').toLowerCase();
    const okSearch = q === '' || text.includes(q);
    return okRegion && okGF && okSearch;
  });
}

// ---------- 4. Disegno tutto ----------
function render() {
  const list = filteredLanes();
  showFigures(list);
  drawMap(list);
  showCard(list);
  showTable(list);
}

// ---------- 5. Numeri in alto ----------
function showFigures(list) {
  document.getElementById('figs').textContent =
    `${list.length} lanes · ${fmt(sum(list, 'chargeable_kg'))} kg · € ${fmt(sum(list, 'spending_eur'))}`;
}

// ---------- 6. Mappa ----------
function drawMap(list) {
  const svg = d3.select('#svg');
  const width = svg.node().clientWidth;
  const height = svg.node().clientHeight;
  svg.selectAll('*').remove();

  const proj = d3.geoNaturalEarth1().fitSize([width, height], { type: 'Sphere' });
  const path = d3.geoPath(proj);

  // paesi
  svg.append('g').selectAll('path')
    .data(world.features)
    .join('path')
    .attr('class', 'land')
    .attr('d', path);

  // rotte paese → paese, dalle più grandi (sotto) alle più piccole (sopra)
  const routes = d3.rollups(list, v => sum(v, 'chargeable_kg'), l => l.route)
    .map(([route, kg]) => {
      const [o, d] = route.split(' → ');
      return { route, o, d, kg };
    })
    .filter(r => XY[r.o] && XY[r.d] && r.o !== r.d)
    .sort((a, b) => b.kg - a.kg);

  const maxKg = d3.max(routes, r => r.kg) || 1;
  const thickness = d3.scaleSqrt().domain([0, maxKg]).range([1, 10]);

  // rotta da evidenziare: quella cliccata, oppure quella della lane cliccata
  let selRoute = null;
  if (state.sel && state.sel.route) selRoute = state.sel.route;
  if (state.sel && state.sel.lane) {
    const l = lanes.find(x => x.lane_key === state.sel.lane);
    if (l) selRoute = l.route;
  }

  svg.append('g').selectAll('path')
    .data(routes)
    .join('path')
    .attr('class', r => {
      if (!selRoute) return 'route';                       // niente selezionato: tutte normali
      return r.route === selRoute ? 'route on' : 'route dim';   // selezionata accesa, altre spente
    })
    .attr('stroke-width', r => thickness(r.kg))
    .attr('d', r => {
      const [x1, y1] = proj(XY[r.o]);
      const [x2, y2] = proj(XY[r.d]);
      const mx = (x1 + x2) / 2 - (y2 - y1) * 0.25;
      const my = (y1 + y2) / 2 + (x2 - x1) * 0.25;
      return `M${x1},${y1} Q${mx},${my} ${x2},${y2}`;
    })
    .on('click', (event, r) => {
      state.sel = { route: r.route };
      render();
    })
    .append('title')
    .text(r => `${r.route}: ${fmt(r.kg)} kg`);

  // punti dei paesi
  const countries = [...new Set(routes.flatMap(r => [r.o, r.d]))];
  const g = svg.append('g').selectAll('g')
    .data(countries)
    .join('g')
    .attr('transform', c => `translate(${proj(XY[c])})`);
    
  // se c'è una rotta selezionata, spengo i paesi che non ne fanno parte
  const selCountries = selRoute ? selRoute.split(' → ') : null;
  g.attr('class', c => selCountries && !selCountries.includes(c) ? 'dim' : '');
  g.append('circle').attr('class', 'dot').attr('r', 4);
  g.append('text').attr('class', 'label').attr('x', 7).attr('dy', '0.35em').text(c => c);
}

// ---------- 7. Scheda dettagli ----------
function scoreTable(forwarder) {
  const s = scores[forwarder];
  if (!s) return '<p class="note">No survey scores for this forwarder.</p>';
  return `
    <p class="kick" style="margin-top:14px">Service scores (sample)</p>
    <table>
      ${CRIT.map(c => s[c] == null
        ? `<tr><th>${c}</th><td class="n">N/A</td></tr>`
        : `<tr><th>${c}</th><td class="n" style="background:${scoreColor(s[c])}">${s[c].toFixed(1)}</td></tr>`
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
        <p class="kick">Lane ${l.lane_key}</p>
        <h3>${l.origin_city} → ${l.dest_city}</h3>
        <div class="kv">
          <div><b>${fmt(l.chargeable_kg)}</b>kg</div>
          <div><b>€ ${fmt(l.spending_eur)}</b>spending</div>
          <div><b>${l.forwarder}</b>forwarder</div>
        </div>
        <table>
          <tr><th>From</th><td>${l.origin_city}, ${l.origin_country} (${l.origin_apt})</td></tr>
          <tr><th>To</th><td>${l.dest_city}, ${l.dest_country} (${l.dest_apt})</td></tr>
          <tr><th>Commodity</th><td>${l.commodity}</td></tr>
          <tr><th>Scope 2027</th><td>${l.scope_2027}</td></tr>
          <tr><th>Regions</th><td>${l.origin_region} → ${l.dest_region}</td></tr>
        </table>
        ${scoreTable(l.forwarder)}
        <p><button class="back" data-route="${l.route}">See the whole ${l.route} route</button></p>`;
      return;
    }
  }

  // CASO 2: rotta cliccata
  if (state.sel && state.sel.route) {
    const rl = list.filter(l => l.route === state.sel.route)
                   .sort((a, b) => b.chargeable_kg - a.chargeable_kg);
    const rows = rl.map(l => `
      <tr class="click" data-lane="${l.lane_key}">
        <td>${l.forwarder}</td>
        <td>${l.origin_city} → ${l.dest_city}</td>
        <td class="n">${fmt(l.chargeable_kg)}</td>
      </tr>`).join('');
    card.innerHTML = `
      <button class="back">← Back</button>
      <p class="kick">Route</p>
      <h3>${state.sel.route}</h3>
      <div class="kv">
        <div><b>${fmt(sum(rl, 'chargeable_kg'))}</b>kg</div>
        <div><b>€ ${fmt(sum(rl, 'spending_eur'))}</b>spending</div>
        <div><b>${rl.length}</b>lanes</div>
      </div>
      <table>
        <tr><th>Forwarder</th><th>Cities</th><th class="n">kg</th></tr>
        ${rows}
      </table>`;
    return;
  }

  // CASO 3: niente selezionato → panoramica
  const byGF = d3.rollups(list, v => sum(v, 'chargeable_kg'), l => l.forwarder)
                 .sort((a, b) => b[1] - a[1]);
  card.innerHTML = `
    <p class="kick">Overview</p>
    <h3>Click a route on the map</h3>
    <table>
      <tr><th>Forwarder</th><th class="n">kg</th></tr>
      ${byGF.map(([f, kg]) => `<tr><td>${f}</td><td class="n">${fmt(kg)}</td></tr>`).join('')}
    </table>`;
}

// ---------- 8. Tabella ----------
function showTable(list) {
  const sorted = [...list].sort((a, b) => b.chargeable_kg - a.chargeable_kg);

  let html = `
    <tr>
      <th>Lane</th><th>Forwarder</th><th>From</th><th>To</th>
      <th>Commodity</th><th>Scope 2027</th>
      <th class="n">Chargeable kg</th><th class="n">Spending EUR</th>
    </tr>`;

  sorted.forEach(l => {
    html += `
      <tr class="click" data-lane="${l.lane_key}">
        <td>${l.lane_key}</td>
        <td>${l.forwarder}</td>
        <td>${l.origin_city} (${l.origin_apt}), ${l.origin_country}</td>
        <td>${l.dest_city} (${l.dest_apt}), ${l.dest_country}</td>
        <td>${l.commodity}</td>
        <td>${l.scope_2027}</td>
        <td class="n">${fmt(l.chargeable_kg)}</td>
        <td class="n">${fmt(l.spending_eur)}</td>
      </tr>`;
  });

  document.getElementById('tbl').innerHTML = html;
}

// ---------- 9. Scorecard (heatmap) ----------
function drawHeat() {
  const heat = document.getElementById('heat');
  const gfs = Object.keys(scores);
  if (!heat || gfs.length === 0) return;

  const avg = f => d3.mean(CRIT, c => scores[f][c]);
  gfs.sort((a, b) => avg(b) - avg(a));          // dal migliore al peggiore

  let html = `<tr><th>Forwarder</th>${CRIT.map(c => `<th class="c">${c}</th>`).join('')}<th class="c">Average</th></tr>`;

  gfs.forEach(f => {
    html += `<tr class="gfrow" data-gf="${f}"><th>${f}</th>`;
    CRIT.forEach(c => {
      const s = scores[f][c];
      html += s == null
        ? `<td class="c">N/A</td>`
        : `<td class="c" style="background:${scoreColor(s)}">${s.toFixed(1)}</td>`;
    });
    html += `<td class="c" style="background:${scoreColor(avg(f))};font-weight:700">${avg(f).toFixed(2)}</td></tr>`;
  });

  heat.innerHTML = html;
}

// ---------- 10. Eventi ----------
// Pulsanti regione
document.querySelectorAll('.chip').forEach(btn => {
  btn.addEventListener('click', () => {
    state.region = btn.dataset.region;
    state.sel = null;
    document.querySelectorAll('.chip').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    render();
  });
});

// Menu forwarder
document.getElementById('gf').addEventListener('change', e => {
  state.gf = e.target.value;
  state.sel = null;
  render();
});

// Ricerca
document.getElementById('q').addEventListener('input', e => {
  state.q = e.target.value;
  state.sel = null;
  render();
});

// Clic: forwarder nella heatmap, rotta, lane, "Back"
document.addEventListener('click', e => {
  const gfRow = e.target.closest('[data-gf]');
  if (gfRow) {
    state.gf = gfRow.dataset.gf;
    state.sel = null;
    document.getElementById('gf').value = state.gf;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
window.addEventListener('resize', () => { if (world) render(); });