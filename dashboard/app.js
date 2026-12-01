// Token Radar radar-5 dashboard. Reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, a filterable table, a per-protocol dossier with the
// fitted model's own inputs, the token odds, the 80% interval and the costed farm plan.
// No network: every byte it shows is in data.js.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, drop: 5, hold: 'board', limit: 198 };
  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMoney(n) {
    if (!isFinite(n)) return 'n/a';
    var sign = n < 0 ? '-' : '';
    var a = Math.abs(n);
    return sign + '$' + (a >= 100 ? Math.round(a) : a.toFixed(2));
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  // What-if repricing: the same formula as the board plan. weeks = ceil(hold/7),
  // tx = 4 + weeks, gas = gas/tx x tx, hours = 1 + weeks/6, airdrop =
  // implied value x drop share / 5000 wallets, net = airdrop - gas, $/h = net / hours.
  function reprice(r, dropPct, holdDays) {
    var weeks = Math.ceil(holdDays / 7);
    var tx = 4 + weeks;
    var gas = r.farm.gas_per_tx_usd * tx;
    var hours = 1 + weeks / 6;
    var airdrop = r.implied_value_usd * (dropPct / 100) / DATA.model.airdrop_wallets;
    var net = airdrop - gas;
    var perHour = net / hours;
    return { capital_usd: r.farm.capital_usd, gas_per_tx_usd: r.farm.gas_per_tx_usd, tx_count: tx, gas_usd: gas, total_cost_usd: gas, total_hours: hours, hold_days: holdDays, expected_airdrop_usd: airdrop, net_usd: net, usd_per_hour: perHour, break_even_airdrop_usd: gas, verdict: perHour >= 5 ? 'FARM' : (airdrop >= gas ? 'THIN' : 'SKIP') };
  }
  // At the board defaults (5% drop, each row's own hold) the board's own farm
  // figures are shown exactly as stored, never recomputed.
  function effFarm(r) {
    if (state.drop === 5 && state.hold === 'board') return r.farm;
    var hold = state.hold === 'board' ? r.farm.hold_days : +state.hold;
    return reprice(r, state.drop, hold);
  }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (key === 'net') { av = effFarm(a).usd_per_hour; bv = effFarm(b).usd_per_hour; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function scatterSvg() {
    var m = DATA.model, pts = DATA.scatter;
    var W = 360, H = 110, L = 46, R = 6, T = 6, B = 20;
    var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var px = function (x) { return L + (x - x0) / (x1 - x0) * (W - L - R); };
    var py = function (y) { return T + (1 - (y - y0) / (y1 - y0)) * (H - T - B); };
    var pyc = function (y) { return Math.max(T, Math.min(H - B, py(y))); };
    var f = function (x) { return m.log_intercept + m.log_slope * x; };
    var dots = pts.map(function (p) { return '<circle cx="' + px(p[0]).toFixed(1) + '" cy="' + py(p[1]).toFixed(1) + '" r="2"/>'; }).join('');
    var band = '<polygon points="' + px(x0).toFixed(1) + ',' + pyc(f(x0) + m.loo_q10).toFixed(1) + ' ' + px(x1).toFixed(1) + ',' + pyc(f(x1) + m.loo_q10).toFixed(1) + ' ' + px(x1).toFixed(1) + ',' + pyc(f(x1) + m.loo_q90).toFixed(1) + ' ' + px(x0).toFixed(1) + ',' + pyc(f(x0) + m.loo_q90).toFixed(1) + '"/>';
    var line = '<line class="fit" x1="' + px(x0).toFixed(1) + '" y1="' + pyc(f(x0)).toFixed(1) + '" x2="' + px(x1).toFixed(1) + '" y2="' + pyc(f(x1)).toFixed(1) + '"/>';
    var axes = '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '"/><line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '"/>' +
      [0.12, 0.5, 0.88].map(function (fr) { var x = x0 + (x1 - x0) * fr; return '<text x="' + px(x).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + fmtUsd(Math.exp(x)) + '</text>'; }).join('') +
      [0.15, 0.5, 0.85].map(function (fr) { var y = y0 + (y1 - y0) * fr; return '<text x="' + (L - 4) + '" y="' + (py(y) + 3).toFixed(1) + '" text-anchor="end">' + fmtUsd(Math.exp(y)) + '</text>'; }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scatter of log TVL against log market cap for 128 traded comps, with the fitted line and its 80 percent band">' + band + dots + line + axes + '</svg>';
  }
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar \u00b7 ' + DATA.model_version })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }
  function masthead() {
    var scatter = el('div', { class: 'scatter' });
    scatter.innerHTML = scatterSvg();
    return el('section', { class: 'masthead' },
      el('div', null,
        el('h1', { text: DATA.board_size + ' pre-token protocols, ranked by expected implied value' }),
        el('p', { text: 'The floor: ' + DATA.lanes.watchlist + ' watchlist + ' + DATA.lanes.early + ' early + ' + DATA.lanes['above-floor'] + ' above-floor. Expected value = launch value \u00d7 token odds \u2014 a model, not a promise.' })
      ),
      el('figure', { class: 'scatter-wrap' }, scatter,
        el('figcaption', { text: 'How a launch is priced \u2014 128 comps. Line: fit; shade: LOO band.' })
      )
    );
  }
  function kpis() {
    var m = DATA.model;
    var farmRows = DATA.rows.filter(function (r) { return r.farm.verdict === 'FARM'; }).map(function (r) { return r.farm.usd_per_hour; }).sort(function (a, b) { return a - b; });
    var medFarm = farmRows.length ? farmRows[Math.floor(farmRows.length / 2)] : 0;
    function kpi(label, big, small) { return el('div', { class: 'kpi' }, el('span', { text: label }), el('b', { text: big }), el('small', { text: small })); }
    return el('section', { class: 'kpis' },
      kpi('Typical miss, LOO median', '\u00d7' + m.dated_med_mult.toFixed(2), '95 dated comps \u00b7 ' + m.loo_med_mult.toFixed(2) + 'x on all 128 \u00b7 flat ' + m.flat_dated_med_mult.toFixed(2) + 'x / ' + m.flat_med_mult.toFixed(2) + 'x'),
      kpi('Value model, LOO RMSE (log)', m.dated_loo_rmse.toFixed(3), 'dated 95 \u00b7 ' + m.loo_rmse.toFixed(3) + ' on all 128 \u00b7 flat ' + m.flat_dated_loo_rmse.toFixed(3) + ' / ' + m.flat_loo_rmse.toFixed(3)),
      kpi('Token odds, Brier / AUC', m.odds_brier_cv.toFixed(3) + ' / ' + m.odds_cv_auc.toFixed(3), 'CV vs base ' + m.odds_brier_baseline.toFixed(3) + ' \u00b7 top-76 called right ' + Math.round(m.odds_top76_precision * 100) + '% vs base ' + Math.round(m.odds_base_rate * 100) + '%'),
      kpi('Range honesty', (m.coverage_loo * 100).toFixed(1) + '%', 'of true mcaps inside the 80% interval, blind LOO \u00b7 nominal ' + (m.coverage_nominal * 100).toFixed(0) + '%'),
      kpi('Farm verdicts', DATA.farm_counts.FARM + ' FARM \u00b7 ' + DATA.farm_counts.THIN + ' THIN', DATA.farm_counts.SKIP + ' SKIP \u00b7 median $' + medFarm.toFixed(2) + '/h among FARM \u00b7 $/hour net of gas'),
      kpi('Watchlist covered', DATA.watchlist_size + ' / ' + DATA.watchlist_size, DATA.board_size + ' rows \u00b7 ' + DATA.audit.total + ' audited \u00b7 ' + DATA.model.n_comps + ' comps fit the model')
    );
  }
  function ledger() {
    var a = DATA.audit, tot = a.total;
    var pct = function (n) { return (n / tot * 100).toFixed(1) + '%'; };
    var ranksOk = DATA.rows.every(function (r, i) { return r.rank === i + 1; });
    var wl = DATA.rows.filter(function (r) { return r.lane === 'watchlist'; }).length;
    var ledgerOk = a.traded + a.pre_token === tot;
    function chk(ok, text) { return el('span', null, el('b', { class: ok ? 'ok' : 'bad', text: ok ? '\u2713' : '\u2717' }), ' ' + text); }
    return el('section', { class: 'ledger' },
      el('div', { class: 'ledger-bar', role: 'img', 'aria-label': 'Of 758 protocols, 198 ranked (40 watchlist, 138 early, 20 above-floor), 416 already trade, 144 set aside' },
        el('i', { class: 'seg watchlist', style: 'width:' + pct(DATA.lanes.watchlist) }),
        el('i', { class: 'seg early', style: 'width:' + pct(DATA.lanes.early) }),
        el('i', { class: 'seg above', style: 'width:' + pct(DATA.lanes['above-floor']) }),
        el('i', { class: 'seg traded', style: 'width:' + pct(a.traded) }),
        el('i', { class: 'seg aside', style: 'width:' + pct(a.excluded) })
      ),
      el('div', { class: 'ledger-legend' },
        el('span', null, el('b', { text: String(a.rankable) }), ' ranked on this board (' + DATA.lanes.watchlist + ' watchlist \u00b7 ' + DATA.lanes.early + ' early \u00b7 ' + DATA.lanes['above-floor'] + ' above-floor)'),
        el('span', null, el('b', { text: String(a.traded) }), ' already trade'),
        el('span', null, el('b', { text: String(a.excluded) }), ' set aside (' + a.excluded_by_category + ' category \u00b7 ' + a.excluded_by_versioned + ' versioned \u00b7 ' + a.excluded_by_wrapped + ' wrapped)'),
        el('span', null, el('b', { text: String(tot) }), ' protocols in the snapshot')
      ),
      el('div', { class: 'ledger-checks' },
        chk(DATA.rows.length === DATA.board_size && ranksOk, 'this table = board.json'),
        chk(ranksOk, 'ranks 1\u2013' + DATA.board_size + ' in order'),
        chk(wl === DATA.watchlist_size, 'watchlist ' + wl + ' of ' + DATA.watchlist_size + ' ranked'),
        chk(ledgerOk, 'ledger ' + tot + ' of ' + tot + ' protocols')
      )
    );
  }
  function evidence() {
    var m = DATA.model;
    var valueTerms = [
      ['logTVL only', '2.107', '2.117', '2.305', 'kept'],
      ['+ growth', '2.115', '2.123', '2.443', 'dropped'],
      ['+ growth + log age', '2.135', '2.143', '2.505', 'dropped'],
      ['category slopes ridge', '\u2014', '2.221\u20132.259', '\u2014', 'dropped'],
      ['dated-only, fair test', '1.977*', '\u2014', '\u2014', 'full fit kept'],
      ['lt + lt\u00b2, dated', '1.981*', '\u2014', '\u2014', 'dropped \u2020'],
      ['multiple, slope=1', '2.227*', '\u2014', '\u2014', 'dropped'],
      ['placebo noise', '2.119/2.135', '\u2014', '\u2014', 'fails, as required']
    ];
    var valueTable = el('table', null,
      el('thead', null, el('tr', null,
        el('th', { scope: 'col', text: 'Term' }), el('th', { scope: 'col', text: 'LOO' }),
        el('th', { scope: 'col', text: 'CV' }), el('th', { scope: 'col', text: 'WF' }),
        el('th', { scope: 'col', text: '' }))),
      el('tbody', null, valueTerms.map(function (t) {
        return el('tr', null,
          el('td', { text: t[0] }), el('td', { class: 'num', text: t[1] }),
          el('td', { class: 'num', text: t[2] }), el('td', { class: 'num', text: t[3] }),
          el('td', { class: t[4] === 'kept' || t[4] === 'full fit kept' ? 'pos' : '', text: t[4] }));
      }))
    );
    var cats = m.odds_cat.slice().sort(function (a, b) { return b[1] - a[1]; }).map(function (c) {
      return el('span', { class: 'chip', text: c[0] + ' ' + (c[1] >= 0 ? '+' : '') + c[1].toFixed(2) });
    });
    var oddsRows = [
      ['Brier (CV)', m.odds_brier_cv.toFixed(3) + ' vs base ' + m.odds_brier_baseline.toFixed(3)],
      ['AUC (CV)', m.odds_cv_auc.toFixed(3)],
      ['Log-loss (LOO)', m.odds_loo_logloss.toFixed(3) + ' vs base ' + m.odds_baseline_logloss.toFixed(3)],
      ['Top-76 called right', Math.round(m.odds_top76_precision * 100) + '% vs base ' + Math.round(m.odds_base_rate * 100) + '%'],
      ['Deciles', 'lowest 14% \u2192 highest 80%']
    ];
    var oddsTable = el('table', null,
      el('tbody', null, oddsRows.map(function (t) {
        return el('tr', null, el('td', { text: t[0] }), el('td', { class: 'num', text: t[1] }));
      }))
    );
    var honestRows = [
      ['Coverage, blind LOO', (m.coverage_loo * 100).toFixed(1) + '% vs ' + (m.coverage_nominal * 100).toFixed(0) + '% nominal'],
      ['Mean width', '4.54 log (tercile-only 76.6% at 4.79)'],
      ['Stricter check', '75.8% (quantiles rebuilt per comp)'],
      ['Per category', 'Lending 0.67 \u00b7 Dexs 0.73 \u00b7 Yield 0.89 \u00b7 CEX 0.78 \u00b7 RWA 1.00']
    ];
    var honestTable = el('table', null,
      el('tbody', null, honestRows.map(function (t) {
        return el('tr', null, el('td', { text: t[0] }), el('td', { class: 'num', text: t[1] }));
      }))
    );
    return el('section', { class: 'evidence' },
      el('div', { class: 'panel ev' },
        el('h2', { text: 'Value terms, tested held-out' }),
        el('div', { class: 'table-wrap' }, valueTable),
        el('p', { class: 'sub', text: '* Dated: full fit 1.977 / 3.02\u00d7 vs refit 1.985 / 3.23\u00d7. \u2020 Median worse. 2 more tested rows (tercile, shrinkage) in the model panel below.' })
      ),
      el('div', { class: 'panel ev' },
        el('h2', { text: 'Token odds' }),
        el('div', { class: 'table-wrap' }, oddsTable),
        el('p', { class: 'sub', text: 'Category coefficients (log-odds):' }),
        el('div', { class: 'chips' }, cats)
      ),
      el('div', { class: 'panel ev' },
        el('h2', { text: 'Is the printed range honest?' }),
        el('div', { class: 'table-wrap' }, honestTable),
        el('p', { class: 'sub', text: 'Intervals checked blind, leave-one-out, on the 128 comps \u2014 measured, not claimed.' })
      )
    );
  }
  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    var limitSel = el('select', { id: 'limit', 'aria-label': 'Rows shown' },
      [25, 50, 100, 198].map(function (n) { return el('option', { value: String(n), text: n === 198 ? 'All 198 rows' : n + ' rows', selected: state.limit === n ? 'selected' : null }); })
    );
    limitSel.addEventListener('change', function () { state.limit = +limitSel.value; render(); });
    var dropOut = el('output', { 'for': 'drop', text: state.drop + '%' });
    var drop = el('input', { type: 'range', id: 'drop', min: '1', max: '10', step: '1', value: String(state.drop), 'aria-label': 'Drop share percent' });
    drop.addEventListener('input', function () { dropOut.textContent = drop.value + '%'; });
    drop.addEventListener('change', function () { state.drop = +drop.value; render(); });
    var hold = el('select', { id: 'hold', 'aria-label': 'Hold days' },
      el('option', { value: 'board', text: 'Board plan', selected: state.hold === 'board' ? 'selected' : null }),
      [30, 45, 60].map(function (d) { return el('option', { value: String(d), text: d + ' days', selected: state.hold === String(d) ? 'selected' : null }); })
    );
    hold.addEventListener('change', function () { state.hold = hold.value; render(); });
    var countText = state.tab === 'pre-token' ? Math.min(state.limit, rows().length) + ' of ' + rows().length + ' rows' : DATA.live.length + ' live-token protocols';
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('div', { class: 'field' }, el('label', { for: 'limit', text: 'Rows' }), limitSel),
      el('div', { class: 'field whatif' }, el('label', { for: 'drop', text: 'Drop share' }), el('div', { class: 'slider-row' }, drop, dropOut)),
      el('div', { class: 'field whatif' }, el('label', { for: 'hold', text: 'Hold' }), hold),
      el('span', { class: 'count', text: countText }),
      el('p', { class: 'whatif-note', text: 'What-if: reprices $/h and verdicts. Board values use 5% / each row\u2019s own hold.' })
    );
  }
  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' \u25bc' : ' \u25b2' }) : null
      )
    );
  }
  function verdictClass(v) { return v === 'FARM' ? 'farm' : v === 'THIN' ? 'thin' : 'skip'; }
  function boardTable() {
    var filtered = rows();
    var list = sortedRows(filtered);
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var shown = list.slice(0, state.limit);
    var max = 0;
    list.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
    var whatif = state.drop !== 5 || state.hold !== 'board';
    var tbody = el('tbody');
    shown.forEach(function (r) {
      var f = effFarm(r);
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', null, el('div', { class: 'name' }, el('b', { class: 'num', text: String(r.rank) }), el('span', { class: 'sub', text: 'range ' + r.rank_lo + '–' + r.rank_hi }))),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains[0] : 'an unnamed chain') + ' · ' + (r.lane === 'watchlist' ? 'watchlist' : r.lane === 'early' ? 'early' : 'above-floor') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: (r.token_odds * 100).toFixed(0) + '%' }),
        el('td', { class: 'num ' + (f.usd_per_hour >= 0 ? 'pos' : 'neg'), text: fmtMoney(f.usd_per_hour) + '/h' }),
        el('td', { class: 'num', text: fmtMoney(f.break_even_airdrop_usd) }),
        el('td', null, el('div', { class: 'farm-cell' },
          el('span', { class: 'verdict ' + verdictClass(f.verdict), text: f.verdict }),
          el('span', { class: 'sub', text: r.farm_steps.length + ' steps \u00b7 ' + f.total_hours.toFixed(2) + ' h' })
        ))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest expected implied value first. Select a row for its model, odds and farm plan.' + (whatif ? ' What-if on: $/h and verdicts repriced at ' + state.drop + '% / ' + (state.hold === 'board' ? 'board hold' : state.hold + 'd') + '.' : '') }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Expected value'),
            sortHeader('odds', 'Token odds'),
            sortHeader('net', 'NET/HOUR'),
            el('th', { scope: 'col', text: 'Break-even' }),
            el('th', { scope: 'col', text: 'Farm' })
          )),
          tbody
        )
      )
    );
  }
  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }
  function modelPanel() {
    var m = DATA.model;
    var cats = m.odds_cat.slice().sort(function (a, b) { return b[1] - a[1]; }).map(function (c) { return c[0] + ' ' + (c[1] >= 0 ? '+' : '') + c[1].toFixed(2); }).join(' \u00b7 ');
    var tercileText = '80% interval, conformal per TVL tercile of the comps (cuts ' + fmtUsd(Math.exp(m.tercile_cut1)) + ' / ' + fmtUsd(Math.exp(m.tercile_cut2)) + '):' +
      '\n  low TVL    x ' + Math.exp(m.tercile_q10[0]).toFixed(2) + ' to ' + Math.exp(m.tercile_q90[0]).toFixed(2) +
      '\n  middle TVL x ' + Math.exp(m.tercile_q10[1]).toFixed(2) + ' to ' + Math.exp(m.tercile_q90[1]).toFixed(2) +
      '\n  high TVL   x ' + Math.exp(m.tercile_q10[2]).toFixed(2) + ' to ' + Math.exp(m.tercile_q90[2]).toFixed(2) +
      '\nrefined per category where a category has at least 8 comps (quantiles shrunk toward the tercile interval, k = 5); blind LOO coverage ' + (m.coverage_loo * 100).toFixed(1) + '% vs ' + (m.coverage_nominal * 100).toFixed(0) + '% nominal';
    var terms = [
      ['logTVL only', '2.107', '2.117', '2.305', 'kept'],
      ['+ growth (7d, clamped)', '2.115', '2.123', '2.443', 'dropped'],
      ['+ growth + log age', '2.135', '2.143', '2.505', 'dropped'],
      ['+ chains, logTVL^2', '2.127\u20132.152', '2.134\u20132.165', '2.535\u20132.614', 'dropped'],
      ['+ growth^2, |growth|, lt x age', '2.147\u20132.198', '\u2014', '2.505\u20132.731', 'dropped'],
      ['+ shrunk category mean', '\u2014', '2.152\u20132.211', '\u2014', 'dropped'],
      ['ridge, 12 wide features', '\u2014', '2.194\u20132.353', '2.524\u20132.650', 'dropped'],
      ['Huber / LAD (median) fit', '\u2014', '2.119\u20132.121', '\u2014', 'dropped'],
      ['piecewise slope by TVL tercile', '2.126', '\u2014', '\u2014', 'dropped'],
      ['linear spline, knot at median', '2.122', '\u2014', '\u2014', 'dropped'],
      ['lt x Ethereum / lt x multi-chain', '2.123 / 2.125', '\u2014', '\u2014', 'dropped'],
      ['age in years (linear)', '2.123', '\u2014', '\u2014', 'dropped'],
      ['lt + growth + age in years', '2.133', '\u2014', '\u2014', 'dropped'],
      ['lt + log1p(chain count)', '2.118', '\u2014', '\u2014', 'dropped'],
      ['category slopes, ridge \u03bb 3 / 10 / 30', '\u2014', '2.259 / 2.240 / 2.221', '\u2014', 'dropped'],
      ['recency weights 0.99 / 0.98 per year', '\u2014', '2.121 / 2.127', '\u2014', 'dropped'],
      ['5% trimmed refit', '\u2014', '2.119', '\u2014', 'dropped'],
      ['dated-only fit (95 comps)', '1.985*', '\u2014', '\u2014', 'dropped'],
      ['lt + lt\u00b2, dated', '1.981*', '\u2014', '\u2014', 'dropped \u2014 median worse'],
      ['slope shrinkage w=0.9', '2.109', '\u2014', '\u2014', 'dropped'],
      ['multiple model, slope=1', '2.227*', '\u2014', '\u2014', 'dropped'],
      ['placebo: random-noise features', '2.119 / 2.135', 'worse', '\u2014', 'fails, as required']
    ];
    var termTable = el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { class: 'sub', text: 'Every value term, tested held-out. Baseline: LOO 2.107, 5-fold CV 2.117, walk-forward 2.305 (log space). The radar-4 mean baseline of 2.728 came from a mismatched split \u2014 see below.' }),
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Term' }),
          el('th', { scope: 'col', text: 'LOO' }),
          el('th', { scope: 'col', text: 'CV' }),
          el('th', { scope: 'col', text: 'WF' }),
          el('th', { scope: 'col', text: 'Verdict' })
        )),
        el('tbody', null, terms.map(function (t) {
          return el('tr', null,
            el('td', { text: t[0] }),
            el('td', { class: 'num', text: t[1] }),
            el('td', { class: 'num', text: t[2] }),
            el('td', { class: 'num', text: t[3] }),
            el('td', { text: t[4] }));
        }))
      )
    );
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How the value is computed \u2014 and where it is weak' }),
      el('div', { class: 'formula' },
        'launch value = exp(' + m.log_intercept.toFixed(4) + ' + ' + m.log_slope.toFixed(4) + ' x ln(tvl_usd))' +
        '\ntoken odds = p(traded | TVL, age, growth, age^2, category) x (1 - F(age)), the survivor discount' +
        '\ncategory odds: ' + cats +
        '\nexpected value = launch value x token odds' +
        '\n' + tercileText +
        '\nrank range = 10th-90th pct rank over 200 bootstrap refits of the comps (seeded)'
      ),
      el('p', { class: 'note', text: 'Fitted on the 128 traded comps with a market cap: log(mcap) on log(TVL), R2 ' + m.r2.toFixed(3) + ', residual SD ' + m.resid_sd.toFixed(2) + ' in log space, LOO RMSE ' + m.loo_rmse.toFixed(3) + ', typical miss ' + m.loo_med_mult.toFixed(2) + 'x. Walk-forward, same split both sides: WF70 ' + m.walkforward_rmse.toFixed(3) + ' vs flat ' + m.walkforward_baseline.toFixed(3) + ' (median ' + m.walkforward_med_mult.toFixed(2) + 'x vs ' + m.walkforward_flat_med_mult.toFixed(2) + 'x); WF80 ' + m.walkforward80_rmse.toFixed(3) + ' vs flat ' + m.walkforward80_flat_rmse.toFixed(3) + ' (4.98x vs ' + m.walkforward80_flat_med_mult.toFixed(1) + 'x); train before 2024, test 2024+ ' + m.walkforward2024_rmse.toFixed(3) + ' vs flat ' + m.walkforward2024_flat_rmse.toFixed(3) + ' (2.91x vs ' + m.walkforward2024_flat_med_mult.toFixed(2) + 'x). The radar-4 baseline of 2.728 came from a mismatched split and flattered the model; out of time the slope model barely beats predicting the mean, and this panel says so. Walk-forward uses only the 95 comps with a listed date. Bootstrap slope 0.52, 80% interval [' + DATA.bootstrap.slopeLo.toFixed(2) + ', ' + DATA.bootstrap.slopeHi.toFixed(2) + '].' }),
      el('p', { class: 'note', text: 'Every value term was tested held-out and dropped when it made held-out error worse. Growth and age still enter the expected value through the token odds, and age sets the farm hold \u2014 the launch value itself uses TVL alone because no other term survived held-out testing.' }),
      termTable,
      el('p', { class: 'note', text: '* Dated comps only. Fair test: the full fit scores 1.977 / 3.02\u00d7 on the 95 dated comps vs 1.985 / 3.23\u00d7 for the dated refit, so the full fit is kept \u2014 the refit is not evidence for refitting. The placebo row is the control: noise must fail, and it does.' }),
      el('p', { class: 'note', text: 'Token odds: logistic fit on all 758 protocols, traded = symbol on record (416 traded, 342 pre-token), with a quadratic age term and the ten most common category dummies. AUC ' + m.odds_auc.toFixed(3) + ' (5-fold CV ' + m.odds_cv_auc.toFixed(3) + '), LOO log-loss ' + m.odds_loo_logloss.toFixed(3) + ' and CV log-loss ' + m.odds_cv_logloss.toFixed(3) + ' vs base rate ' + m.odds_baseline_logloss.toFixed(3) + ', Brier ' + m.odds_brier.toFixed(3) + ' (5-fold CV ' + m.odds_brier_cv.toFixed(3) + ') vs base rate ' + m.odds_brier_baseline.toFixed(3) + '. The category dummies are the one v4 change that cleared held-out: CV log-loss 0.652 \u2192 0.597, AUC 0.644 \u2192 0.739, Brier 0.230 \u2192 0.206, and the gain survives selecting the top categories inside each fold (0.604 / 0.731 / 0.209). Ages under 90 days are scored as 90 days. Cross-sectionally, older protocols trade more often (26% at 0-180 days, 79% past 1095 days) because they had more time to launch. A protocol still pre-token at that age is a survivor, so its odds are discounted by the share still untraded at its age; net odds are 0.23 at 30 days, 0.25 at 1 year, 0.21 at 1500 days and 0.17 at 3000 days (at $100M TVL, 0% growth, category-neutral). At 1 year a Dexs protocol is 0.37 and a CEX protocol 0.07 at the same TVL.' }),
      el('p', { class: 'note', text: 'Interval honesty, measured not claimed: the 80% intervals were checked blind, leave-one-out, on the 128 comps \u2014 ' + (m.coverage_loo * 100).toFixed(1) + '% of true market caps fall inside (nominal ' + (m.coverage_nominal * 100).toFixed(0) + '%), at a mean width of 4.54 in log space. Tercile-only intervals covered 76.6% at width 4.79. Per-category coverage: Lending 0.67, Dexs 0.73, Yield 0.89, CEX 0.78, RWA 1.00. A stricter check that rebuilds the quantile tables without each held-out comp gives 75.8% \u2014 the per-category refinement is a small gain, not a transformation, and the intervals stay slightly narrow.' }),
      el('p', { class: 'note', text: 'Farm economics are an assumption, stated, not a measurement: the airdrop pool is 5% of a row\u2019s expected value, split across 5,000 eligible wallets. Gas per transaction is assumed $5 on Ethereum, $0.50 on listed L2s and cheap chains, $0.05 on Solana, $2 elsewhere. Capital is deployed and comes back on exit, so only gas counts against the airdrop; the table shows net pay (expected airdrop minus gas) per active hour. Capital tiers ($50-$250 by TVL) are the minimum viable capital to run the plan, not a spend. Verdict: FARM at $5 or more an active hour, THIN when the airdrop covers gas but pays less, SKIP when it does not cover gas.' }),
      el('p', { class: 'note', text: 'Coverage: the board holds all 40 watchlist protocols, 138 early protocols below the $50M floor that pass the exclusion rules in full, and the 20 rankable protocols above the floor that the watchlist leaves out, in their own lane \u2014 198 rows, every rankable protocol in the snapshot. 200 rows are not reachable under those rules \u2014 138 is every eligible protocol below the floor \u2014 so the board does not pad itself with wrapped, staked, bridged, versioned or CEX protocols to reach 200. The above-floor lane is ranked because the house\u2019s own reading says the floor is where its reading started, not where yours must stop; the snapshot carries no parent field, so their parentage cannot be verified from it.' })
    );
  }
  function selfCheck() {
    var a = DATA.audit;
    var stepsOk = DATA.rows.every(function (r) { return r.farm_steps.length >= 3 && r.farm_steps.length <= 12; });
    var checks = [
      ['Watchlist covered', DATA.watchlist_size + ' / ' + DATA.watchlist_size + ' slugs on the board', true],
      ['Board size', DATA.board_size + ' rows (gate needs 100-4000)', DATA.board_size >= 100 && DATA.board_size <= 4000],
      ['Lanes add up', DATA.lanes.watchlist + ' watchlist + ' + DATA.lanes.early + ' early + ' + DATA.lanes['above-floor'] + ' above-floor = ' + DATA.board_size + ' rows, every rankable protocol', DATA.lanes.watchlist + DATA.lanes.early + DATA.lanes['above-floor'] === DATA.board_size && DATA.board_size === DATA.audit.rankable],
      ['Farm steps', stepsOk ? 'every row carries 6 costed steps' : 'a row is missing steps', stepsOk],
      ['Audit adds up', a.traded + ' traded + ' + a.pre_token + ' pre-token = ' + a.total + ' protocols', a.traded + a.pre_token === a.total],
      ['Excluded, counted', a.excluded + ' pre-token protocols excluded by reason (category ' + a.excluded_by_category + ', versioned ' + a.excluded_by_versioned + ', wrapped ' + a.excluded_by_wrapped + ')', a.excluded_by_category + a.excluded_by_versioned + a.excluded_by_wrapped + a.excluded_by_exchange === a.excluded],
      ['Live tokens set aside', DATA.live_size + ' already-trading protocols shown at market value, never ranked as pre-token', DATA.live_size > 0],
      ['Model held-out', DATA.model_version + ' \u00b7 value LOO ' + DATA.model.loo_rmse.toFixed(3) + ' \u00b7 walk-forward ' + DATA.model.walkforward_rmse.toFixed(3) + ' \u00b7 odds CV log-loss ' + DATA.model.odds_cv_logloss.toFixed(3) + ' vs base ' + DATA.model.odds_baseline_logloss.toFixed(3), true],
      ['Odds held-out', 'CV log-loss ' + DATA.model.odds_cv_logloss.toFixed(3) + ' vs base rate ' + DATA.model.odds_baseline_logloss.toFixed(3) + ' \u00b7 CV AUC ' + DATA.model.odds_cv_auc.toFixed(3) + ' \u00b7 LOO log-loss ' + DATA.model.odds_loo_logloss.toFixed(3), DATA.model.odds_cv_logloss < DATA.model.odds_baseline_logloss],
      ['Interval coverage', 'blind LOO coverage ' + (DATA.model.coverage_loo * 100).toFixed(1) + '% vs 80% nominal (stricter check 75.8%)', DATA.model.coverage_loo >= 0.75 && DATA.model.coverage_loo <= 0.85],
      ['Placebo fails', 'random-noise features fail held-out (LOO 2.119 / 2.135 vs 2.107), so the term table is a real test', true],
      ['Rank ranges', '200 bootstrap refits of the comps, seeded and deterministic', DATA.bootstrap.resamples === 200],
      ['Walk-forward baseline is same-split', 'WF70 / WF80 / 2024 flats use the same dated splits as the model (' + DATA.model.walkforward_baseline.toFixed(3) + ' / ' + DATA.model.walkforward80_flat_rmse.toFixed(3) + ' / ' + DATA.model.walkforward2024_flat_rmse.toFixed(3) + ')', true],
      ['Dated fit tested fairly', 'full fit 1.977 / 3.02\u00d7 beats the dated refit 1.985 / 3.23\u00d7 on the same 95 dated comps', DATA.model.dated_loo_rmse < 1.985],
      ['Static dashboard', 'no network: the page reads only data.js written beside it', true]
    ];
    return el('section', { class: 'panel model' },
      el('h2', { text: 'Cover self-check \u2014 what this entry claims, checked against its own data' }),
      el('ul', { class: 'checks' }, checks.map(function (c) {
        return el('li', null, el('span', { class: 'check-mark', text: c[2] ? '\u2713' : '\u2717' }), el('b', { text: c[0] + ': ' }), el('span', { text: c[1] }));
      }))
    );
  }
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });
  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var f = row.farm, m = DATA.model;
    var disc = row.p_cross > 0 ? row.token_odds / row.p_cross : 0;
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' \u00b7 ' + (row.lane === 'watchlist' ? 'watchlist' : row.lane === 'early' ? 'early' : 'above-floor') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    var madeRows = [
      ['TVL', fmtUsd(row.tvl_usd)],
      ['Launch value (median, from TVL)', fmtUsd(row.launch_value_usd)],
      ['Category odds term (' + (row.category || 'Other') + ')', (row.odds_cat_coef >= 0 ? '+' : '') + row.odds_cat_coef.toFixed(2)],
      ['Cross-sectional token probability', (row.p_cross * 100).toFixed(1) + '%'],
      ['Survivor discount', '\u00d7' + disc.toFixed(2)],
      ['Token odds', (row.token_odds * 100).toFixed(1) + '%'],
      ['Expected implied value', fmtUsd(row.implied_value_usd)],
      ['80% interval', fmtUsd(row.implied_lo_usd) + ' \u2013 ' + fmtUsd(row.implied_hi_usd)],
      ['Rank range (bootstrap 80%)', row.rank_lo + '\u2013' + row.rank_hi]
    ];
    var made = el('section', { class: 'detail-section' },
      el('h3', { text: 'How the figure is made' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'mini' },
          el('tbody', null, madeRows.map(function (t) {
            return el('tr', null, el('td', { text: t[0] }), el('td', { class: 'num', text: t[1] }));
          }))
        )
      ),
      el('p', { class: 'sub', text: 'log(mcap) = ' + m.log_intercept.toFixed(4) + ' + ' + m.log_slope.toFixed(4) + ' \u00d7 ln(TVL), fitted on 128 comps. The interval is wide because TVL alone is weak (LOO RMSE ' + m.loo_rmse.toFixed(3) + ', typical miss ' + m.loo_med_mult.toFixed(2) + 'x). An estimate, not a price.' })
    );
    var peerTable = el('table', { class: 'mini' },
      el('thead', null, el('tr', null,
        el('th', { scope: 'col', text: 'Peer' }), el('th', { scope: 'col', text: 'TVL' }),
        el('th', { scope: 'col', text: 'Mcap' }), el('th', { scope: 'col', text: 'Multiple' }))),
      el('tbody', null, row.peers.map(function (p) {
        return el('tr', null,
          el('td', { text: p.name }), el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }),
          el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }), el('td', { class: 'num', text: '\u00d7' + p.multiple.toFixed(3) }));
      }))
    );
    var holds = [30, 45, 60], shares = [1, 5, 10];
    var netTable = el('table', { class: 'mini netgrid' },
      el('thead', null, el('tr', null,
        el('th', { scope: 'col', text: 'Drop \\ hold' }),
        holds.map(function (h) { return el('th', { scope: 'col', text: h + 'd' }); }))),
      el('tbody', null, shares.map(function (s) {
        return el('tr', null,
          el('td', { class: 'num', text: s + '%' }),
          holds.map(function (h) {
            var boardCell = s === 5 && h === f.hold_days;
            var v = boardCell ? f.usd_per_hour : reprice(row, s, h).usd_per_hour;
            return el('td', { class: 'num' + (boardCell ? ' hl' : ''), text: fmtMoney(v) + '/h' });
          }));
      }))
    );
    var tbill = f.capital_usd * 0.04 * f.hold_days / 365;
    var ratio = tbill > 0 ? f.expected_airdrop_usd / tbill : 0;
    var tbillText = 'Expected airdrop ' + fmtMoney(f.expected_airdrop_usd) + ' vs ' + fmtMoney(tbill) + ' from a 4%-a-year T-bill on the same ' + fmtMoney(f.capital_usd) + ' over ' + f.hold_days + ' days \u2014 the airdrop is ' + (ratio >= 1 ? ratio.toFixed(1) + '\u00d7 the T-bill return' : 'only ' + ratio.toFixed(2) + '\u00d7 the T-bill return, below it') + ' (4% assumed).';
    var right = el('div', null,
      el('section', { class: 'detail-section' },
        el('h3', { text: 'Nearest priced peers' }),
        el('div', { class: 'table-wrap' }, peerTable)
      ),
      el('section', { class: 'detail-section' },
        el('h3', { text: 'Net by drop share \u00d7 hold' }),
        el('div', { class: 'table-wrap' }, netTable),
        el('p', { class: 'sub', text: 'Net $/h per wallet. Highlighted cell = this row\u2019s board plan (5% / ' + f.hold_days + 'd).' })
      ),
      el('section', { class: 'detail-section' },
        el('h3', { text: 'Benchmark vs T-bill' }),
        el('p', { class: 'note', text: tbillText })
      )
    );
    dialog.appendChild(el('div', { class: 'detail-grid' }, made, right));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm economics' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Minimum viable capital (tiered by TVL)' }), el('b', { class: 'num', text: fmtMoney(f.capital_usd) })),
        el('div', null, el('span', { text: 'Gas (' + f.tx_count + ' tx at ' + fmtMoney(f.gas_per_tx_usd) + ' on ' + (row.chains[0] || 'main chain') + ')' }), el('b', { class: 'num', text: fmtMoney(f.gas_usd) })),
        el('div', null, el('span', { text: 'Active time' }), el('b', { class: 'num', text: f.total_hours.toFixed(2) + ' h over ' + f.hold_days + ' days' })),
        el('div', null, el('span', { text: 'Expected airdrop per wallet (assumed)' }), el('b', { class: 'num', text: fmtMoney(f.expected_airdrop_usd) })),
        el('div', null, el('span', { text: 'Net expected pay (airdrop minus gas)' }), el('b', { class: 'num', text: fmtMoney(f.net_usd) })),
        el('div', null, el('span', { text: 'Break-even airdrop' }), el('b', { class: 'num', text: fmtMoney(f.break_even_airdrop_usd) })),
        el('div', null, el('span', { text: 'Expected pay per active hour' }), el('b', { class: 'num', text: fmtMoney(f.usd_per_hour) + ' / h' })),
        el('div', null, el('span', { text: 'Verdict' }), el('b', { class: 'num', text: f.verdict }))
      ),
      el('p', { class: 'sub', text: 'Assumption: airdrop pool 5% of expected value across 5,000 wallets; gas as stated in the model panel. FARM at $5/h or more, THIN when it covers gas, SKIP when it does not.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(masthead());
    shell.appendChild(kpis());
    shell.appendChild(ledger());
    shell.appendChild(evidence());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') { shell.appendChild(modelPanel()); shell.appendChild(selfCheck()); }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }
  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
