// ══════════════════════════════════════════════════════════
//  PIN LOCK
// ══════════════════════════════════════════════════════════
(function initPin() {
  const SECRET = '74852';
  const overlay = document.getElementById('pinOverlay');
  if (!overlay) return;

  // Already unlocked this session
  if (sessionStorage.getItem('pp_unlocked') === '1') {
    overlay.remove();
    return;
  }

  const digits = Array.from(overlay.querySelectorAll('.pin-digit'));
  const errEl  = document.getElementById('pinError');

  // Auto-focus first digit
  digits[0].focus();

  digits.forEach((inp, i) => {
    inp.addEventListener('input', () => {
      const v = inp.value.replace(/[^0-9]/g,'');
      inp.value = v ? v[v.length-1] : '';
      inp.classList.toggle('filled', !!inp.value);

      if (inp.value && i < digits.length - 1) {
        digits[i+1].focus();
      }
      if (digits.every(d => d.value)) {
        checkPin();
      }
    });

    inp.addEventListener('keydown', e => {
      if (e.key === 'Backspace' && !inp.value && i > 0) {
        digits[i-1].value = '';
        digits[i-1].classList.remove('filled');
        digits[i-1].focus();
      }
    });

    // Paste support — e.g. paste all 5 digits at once
    inp.addEventListener('paste', e => {
      e.preventDefault();
      const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/[^0-9]/g,'');
      pasted.split('').forEach((ch, j) => {
        if (digits[i+j]) {
          digits[i+j].value = ch;
          digits[i+j].classList.add('filled');
        }
      });
      const nextEmpty = digits.findIndex(d => !d.value);
      (digits[nextEmpty] || digits[digits.length-1]).focus();
      if (digits.every(d => d.value)) checkPin();
    });
  });

  function checkPin() {
    const entered = digits.map(d => d.value).join('');
    if (entered === SECRET) {
      sessionStorage.setItem('pp_unlocked', '1');
      overlay.classList.add('unlocking');
      setTimeout(() => overlay.remove(), 520);
    } else {
      errEl.textContent = 'Incorrect code — try again';
      digits.forEach(d => { d.classList.add('error'); d.classList.remove('filled'); });
      setTimeout(() => {
        digits.forEach(d => { d.classList.remove('error'); d.value = ''; });
        errEl.textContent = '';
        digits[0].focus();
      }, 900);
    }
  }
})();

// ══════════════════════════════════════════════════════════
//  DATA MODEL
// ══════════════════════════════════════════════════════════
const DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

const SUPPLIERS = {
  food: ['Bidfood','Moco','Sunny Providore','Fussy Fruit','Visco','Shawparth','Cookers Oil','M & J','Petty Cash - Food'],
  beverage: ['Paramount Beverages','Coke','Bacchus Wine','Le Cake','Joval','JDE – Coffee','Petty Cash - Beverage'],
  other: ['Hanleys Cleaning','Alsco Linen','Supagas']
};

const UPSELL_ITEMS = ['Water Sold','Brownie Sold'];

const FORECAST = [2000,1700,3200,4100,8000,7000,3900];

let state = {
  weekEnding: '',
  days: DAYS.map((d,i) => ({
    day: d,
    forecast: FORECAST[i],
    takings: '',
    labour: '',
    suppliers: {},
    manager: '',
    headChef: ''
  })),
  upsell: { 'Water Sold': Array(7).fill(''), 'Brownie Sold': Array(7).fill('') }
};

let activeDay = 0;

// ══════════════════════════════════════════════════════════
//  STORAGE
// ══════════════════════════════════════════════════════════
function storageKey() {
  return 'proper_pizza_' + (state.weekEnding || 'default');
}

function saveAll() {
  try { localStorage.setItem(storageKey(), JSON.stringify(state)); showToast('✅ Data saved!'); }
  catch(e) { showToast('⚠️ Save failed'); }
}

function loadWeek(ending) {
  const raw = localStorage.getItem('proper_pizza_' + ending);
  if (raw) {
    state = JSON.parse(raw);
    showToast('📂 Loaded week ' + ending);
  } else {
    state.weekEnding = ending;
    state.days = DAYS.map((d,i) => ({
      day: d, forecast: FORECAST[i],
      takings: '', labour: '', suppliers: {}, manager: '', headChef: ''
    }));
    state.upsell = { 'Water Sold': Array(7).fill(''), 'Brownie Sold': Array(7).fill('') };
  }
  renderAll();
}

// ══════════════════════════════════════════════════════════
//  CALCULATIONS
// ══════════════════════════════════════════════════════════
function gst(t) { return t / 11; }
function nett(t) { return t - gst(t); }
function cogsTotal(d) {
  return Object.values(d.suppliers).reduce((s,v)=>s+(parseFloat(v)||0),0);
}

function wtdUpTo(idx, fn) {
  let total = 0;
  for (let i=0; i<=idx; i++) total += fn(state.days[i]);
  return total;
}

function wtdNett(idx) {
  return wtdUpTo(idx, d => nett(parseFloat(d.takings)||0));
}

function wtdLabour(idx) {
  return wtdUpTo(idx, d => parseFloat(d.labour)||0);
}

function wtdCogs(idx) {
  return wtdUpTo(idx, d => cogsTotal(d));
}

function labourPct(labourWtd, salesWtd) {
  if (!salesWtd) return null;
  return (labourWtd / salesWtd) * 100;
}

function cogsPct(cogsWtd, salesWtd) {
  if (!salesWtd) return null;
  return (cogsWtd / salesWtd) * 100;
}

// ══════════════════════════════════════════════════════════
//  FORMATTING
// ══════════════════════════════════════════════════════════
const $ = s => document.getElementById(s);
const fmt = (n, digits=0) => '$'+Math.abs(n).toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtPct = n => n === null ? '—' : n.toFixed(1)+'%';
const fmtSign = n => (n >= 0 ? '+$' : '-$') + Math.abs(n).toLocaleString('en-AU',{minimumFractionDigits:0});

function statusClass(actual, budget, higherIsBad=true) {
  if (actual === null) return 'neutral';
  if (higherIsBad) {
    if (actual <= budget * 0.95) return 'ok';
    if (actual <= budget * 1.05) return 'warn';
    return 'danger';
  } else {
    if (actual >= budget * 1.05) return 'ok';
    if (actual >= budget * 0.95) return 'warn';
    return 'danger';
  }
}

// ══════════════════════════════════════════════════════════
//  TABS
// ══════════════════════════════════════════════════════════
function showTab(name) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  $('panel-'+name).classList.add('active');
  document.querySelector('[data-tab="'+name+'"]').classList.add('active');
  if (name==='dashboard') renderDashboard();
  if (name==='summary') renderSummary();
  if (name==='export') renderExport();
}

// ══════════════════════════════════════════════════════════
//  DAILY ENTRY
// ══════════════════════════════════════════════════════════
function buildDaySelector() {
  const c = $('daySelectorBtns');
  c.innerHTML = '';
  DAYS.forEach((d,i) => {
    const btn = document.createElement('button');
    btn.className = 'day-pill' + (i===activeDay?' active':'');
    const dd = state.days[i];
    const hasData = (parseFloat(dd.takings)||0) > 0;
    if (hasData) btn.classList.add('has-data');
    btn.textContent = d;
    btn.onclick = () => { activeDay = i; loadDayEntry(); buildDaySelector(); };
    c.appendChild(btn);
  });
}

function buildSupplierGrid() {
  const g = $('suppliersGrid');
  g.innerHTML = '';
  ['food','beverage','other'].forEach(cat => {
    const label = document.createElement('div');
    label.className = 'section-cat-label';
    label.style.gridColumn = '1 / -1';
    label.textContent = cat === 'food' ? '🥗 Food' : cat === 'beverage' ? '🍷 Beverage' : '🧹 Other';
    g.appendChild(label);
    SUPPLIERS[cat].forEach(sup => {
      const row = document.createElement('div');
      row.className = 'supplier-row';
      const name = document.createElement('span');
      name.className = 'supplier-name';
      name.textContent = sup;
      name.title = sup;
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.className = 'supplier-input';
      inp.placeholder = '0.00';
      inp.id = 'sup-' + sup.replace(/[^a-z0-9]/gi,'_');
      inp.oninput = () => {
        state.days[activeDay].suppliers[sup] = inp.value;
        calcDay();
      };
      row.appendChild(name);
      row.appendChild(inp);
      g.appendChild(row);
    });
  });
}

function loadDayEntry() {
  const d = state.days[activeDay];
  $('inp-takings').value = d.takings || '';
  $('inp-labour').value = d.labour || '';
  [...SUPPLIERS.food, ...SUPPLIERS.beverage, ...SUPPLIERS.other].forEach(sup => {
    const el = $('sup-' + sup.replace(/[^a-z0-9]/gi,'_'));
    if (el) el.value = d.suppliers[sup] || '';
  });
  calcDay();
}

function calcDay() {
  const d = state.days[activeDay];
  d.takings = $('inp-takings').value;
  d.labour = $('inp-labour').value;

  const takings = parseFloat(d.takings) || 0;
  const labourToday = parseFloat(d.labour) || 0;
  const gstAmt = gst(takings);
  const nettSales = nett(takings);
  const variance = nettSales - d.forecast;

  const idx = activeDay;
  const salesWTD = wtdNett(idx);
  const labourWTD = wtdLabour(idx);
  const cogsWTD = wtdCogs(idx);
  const cogsToday = cogsTotal(d);
  const labourBudget = d.forecast * 0.30;

  $('calc-gst').textContent = fmt(gstAmt);
  $('calc-nett').textContent = fmt(nettSales);

  const varEl = $('calc-variance');
  varEl.textContent = fmtSign(variance);
  varEl.className = 'calc-value' + (variance >= 0 ? ' val-ok' : ' neg');

  $('calc-wtd-sales').textContent = fmt(salesWTD);
  $('calc-labour-budget').textContent = fmt(labourBudget);
  $('calc-labour-wtd').textContent = fmt(labourWTD);

  const lPct = labourPct(labourWTD, salesWTD);
  const lEl = $('calc-labour-pct');
  lEl.textContent = fmtPct(lPct);
  lEl.className = 'calc-value' + (lPct !== null && lPct > 30 ? ' neg' : lPct !== null ? ' val-ok' : '');

  $('calc-cogs-today').textContent = fmt(cogsToday);
  $('calc-cogs-wtd').textContent = fmt(cogsWTD);

  const cPct = cogsPct(cogsWTD, salesWTD);
  const cEl = $('calc-cogs-pct');
  cEl.textContent = fmtPct(cPct);
  cEl.className = 'calc-value' + (cPct !== null && cPct > 28 ? ' neg' : cPct !== null ? ' val-ok' : '');

  buildDaySelector();
}

// ══════════════════════════════════════════════════════════
//  DASHBOARD
// ══════════════════════════════════════════════════════════
function renderDashboard() {
  const forecastTotal = state.days.reduce((s,d)=>s+d.forecast,0);
  const salesWTD = wtdNett(6);
  const labourWTD = wtdLabour(6);
  const cogsWTD = wtdCogs(6);
  const labourBudgetTotal = forecastTotal * 0.30;
  const cogsBudgetTotal = forecastTotal * 0.28;

  $('dashWeekTitle').textContent = state.weekEnding
    ? 'Week Ending ' + new Date(state.weekEnding+'T12:00:00').toLocaleDateString('en-AU',{day:'2-digit',month:'short',year:'numeric'})
    : 'Set week ending date ↑';
  $('dashForecastTotal').textContent = fmt(forecastTotal);

  const hasSales = salesWTD > 0;
  const lPct = labourPct(labourWTD, salesWTD);
  const cPct = cogsPct(cogsWTD, salesWTD);
  const variance = salesWTD - forecastTotal;

  $('kpiSales').textContent = fmt(salesWTD);
  $('kpiSalesForecast').textContent = fmt(forecastTotal);
  const salesStatus = hasSales ? statusClass(salesWTD, forecastTotal * 0.9, false) : 'neutral';
  setKpiStatus('kpi-sales', 'kpiSalesBadge', salesStatus,
    hasSales ? (salesWTD >= forecastTotal ? '🎉 On Track' : '⚠️ Below Forecast') : 'No data');

  $('kpiLabour').textContent = fmtPct(lPct);
  const labourStatus = lPct === null ? 'neutral' : statusClass(lPct, 30);
  setKpiStatus('kpi-labour', 'kpiLabourBadge', labourStatus,
    lPct === null ? 'No data' : lPct <= 30 ? '✅ Within Budget' : '🚨 Over Budget');

  $('kpiCogs').textContent = fmtPct(cPct);
  const cogsStatus = cPct === null ? 'neutral' : statusClass(cPct, 28);
  setKpiStatus('kpi-cogs', 'kpiCogsBadge', cogsStatus,
    cPct === null ? 'No data' : cPct <= 28 ? '✅ Within Budget' : '🚨 Over Budget');

  $('kpiVariance').textContent = fmtSign(variance);
  const varStatus = hasSales ? (variance >= 0 ? 'ok' : variance >= -forecastTotal*0.1 ? 'warn' : 'danger') : 'neutral';
  setKpiStatus('kpi-variance', 'kpiVarianceBadge', varStatus,
    hasSales ? (variance >= 0 ? '📈 Above Forecast' : '📉 Below Forecast') : 'No data');

  $('kpiLabourSpend').textContent = fmt(labourWTD);
  $('kpiLabourBudget').textContent = fmt(labourBudgetTotal);
  const lsStatus = hasSales ? statusClass(labourWTD, labourBudgetTotal) : 'neutral';
  setKpiStatus('kpi-labour-spend','kpiLabourSpendBadge', lsStatus,
    lsStatus==='ok' ? '✅ Under Budget' : lsStatus==='warn' ? '⚠️ Near Limit' : lsStatus==='danger' ? '🚨 Over Budget' : 'No data');

  $('kpiCogsSpend').textContent = fmt(cogsWTD);
  $('kpiCogsBudget').textContent = fmt(cogsBudgetTotal);
  const csStatus = hasSales ? statusClass(cogsWTD, cogsBudgetTotal) : 'neutral';
  setKpiStatus('kpi-cogs-spend','kpiCogsSpendBadge', csStatus,
    csStatus==='ok' ? '✅ Under Budget' : csStatus==='warn' ? '⚠️ Near Limit' : csStatus==='danger' ? '🚨 Over Budget' : 'No data');

  renderSalesChart();
  renderPctChart(lPct, cPct);
  renderAlerts(lPct, cPct, variance, hasSales);
}

function setKpiStatus(cardId, badgeId, status, text) {
  const card = $(cardId);
  card.className = 'kpi-card ' + (status !== 'neutral' ? status : '');
  const badge = $(badgeId);
  badge.textContent = text;
  badge.className = 'kpi-badge badge-' + status;
}

function renderSalesChart() {
  const c = $('salesBarChart');
  c.innerHTML = '';
  const maxVal = Math.max(...state.days.map(d => Math.max(d.forecast, nett(parseFloat(d.takings)||0))));
  if (!maxVal) { c.innerHTML = '<div class="no-data" style="width:100%">Enter sales data to see chart</div>'; return; }
  state.days.forEach((d,i) => {
    const actualNett = nett(parseFloat(d.takings)||0);
    const fH = Math.round((d.forecast/maxVal)*110);
    const aH = Math.round((actualNett/maxVal)*110);
    const wrap = document.createElement('div');
    wrap.className = 'bar-wrap';
    const pair = document.createElement('div');
    pair.className = 'bar-pair';
    const fb = document.createElement('div'); fb.className='bar forecast'; fb.style.height=fH+'px';
    const ab = document.createElement('div'); ab.className='bar actual'+(actualNett>d.forecast?' over':'');
    ab.style.height=Math.max(aH,2)+'px';
    pair.appendChild(fb); pair.appendChild(ab);
    const lbl = document.createElement('div'); lbl.className='bar-label'; lbl.textContent=d.day;
    wrap.appendChild(pair); wrap.appendChild(lbl);
    c.appendChild(wrap);
  });
}

function renderPctChart() {
  const svg = $('pctChart');
  const W=300, H=100;
  let paths = '';
  const maxPct = 60;

  const y30 = H - (30/maxPct*H);
  const y28 = H - (28/maxPct*H);
  paths += `<line x1="0" y1="${y30}" x2="${W}" y2="${y30}" stroke="var(--red-light)" stroke-width="1" stroke-dasharray="4,3" opacity="0.5"/>`;
  paths += `<line x1="0" y1="${y28}" x2="${W}" y2="${y28}" stroke="var(--gold-dark)" stroke-width="1" stroke-dasharray="4,3" opacity="0.5"/>`;

  let lPoints = '', cPoints = '';
  let lHasData = false, cHasData = false;
  state.days.forEach((d,i) => {
    const x = (i / 6) * W;
    const labourWTD = wtdLabour(i);
    const salesWTD = wtdNett(i);
    const cogsWTD = wtdCogs(i);
    const lP = labourPct(labourWTD, salesWTD);
    const cP = cogsPct(cogsWTD, salesWTD);
    if (lP !== null && salesWTD > 0) {
      const y = H - Math.min((lP/maxPct)*H, H);
      lPoints += (lHasData?'L':'M')+`${x},${y} `;
      lHasData = true;
    }
    if (cP !== null && salesWTD > 0) {
      const y = H - Math.min((cP/maxPct)*H, H);
      cPoints += (cHasData?'L':'M')+`${x},${y} `;
      cHasData = true;
    }
  });
  if (lHasData) paths += `<path d="${lPoints}" fill="none" stroke="var(--green)" stroke-width="2.5" stroke-linecap="round"/>`;
  if (cHasData) paths += `<path d="${cPoints}" fill="none" stroke="var(--gold-dark)" stroke-width="2.5" stroke-linecap="round"/>`;

  paths += `<text x="2" y="${y30-3}" font-size="8" fill="var(--red-light)" opacity="0.8">30%</text>`;
  paths += `<text x="2" y="${y28-3}" font-size="8" fill="var(--gold-dark)" opacity="0.8">28%</text>`;

  svg.innerHTML = paths || '<text x="50%" y="50%" text-anchor="middle" font-size="10" fill="#ccc">Enter data to see chart</text>';
}

function renderAlerts(lPct, cPct, variance, hasSales) {
  const section = $('alertsSection');
  const alerts = [];

  if (!hasSales) {
    alerts.push({ cls: 'warn', icon: '📋', text: '<strong>No sales data entered yet.</strong> Head to Daily Entry to start recording your week.' });
  } else {
    if (variance < 0) {
      alerts.push({ cls: 'warn', icon: '📉', text: `<strong>Sales are ${fmt(Math.abs(variance))} below forecast</strong> for the week so far. Keep pushing!` });
    } else {
      alerts.push({ cls: 'ok', icon: '🎉', text: `<strong>Great work!</strong> Sales are <strong>${fmtSign(variance)}</strong> ahead of forecast this week.` });
    }
    if (lPct !== null && lPct > 30) {
      alerts.push({ cls: 'danger', icon: '🚨', text: `<strong>Labour is over budget at ${fmtPct(lPct)}</strong> (target: 30%). Review rostering to reduce spend.` });
    } else if (lPct !== null) {
      alerts.push({ cls: 'ok', icon: '✅', text: `Labour is on track at <strong>${fmtPct(lPct)}</strong> against the 30% budget.` });
    }
    if (cPct !== null && cPct > 28) {
      alerts.push({ cls: 'danger', icon: '🚨', text: `<strong>CoGS is over budget at ${fmtPct(cPct)}</strong> (target: 28%). Review supplier invoices.` });
    } else if (cPct !== null) {
      alerts.push({ cls: 'ok', icon: '✅', text: `CoGS is on track at <strong>${fmtPct(cPct)}</strong> against the 28% budget.` });
    }
  }

  section.innerHTML = alerts.map(a =>
    `<div class="alert-card ${a.cls}"><span class="alert-icon">${a.icon}</span><span class="alert-text">${a.text}</span></div>`
  ).join('');
}

// ══════════════════════════════════════════════════════════
//  SUMMARY TABLE
// ══════════════════════════════════════════════════════════
function renderSummary() {
  const body = $('summaryBody');
  const rows = [
    { label: '📅 Forecast ($)', fn: (d,i) => fmt(d.forecast), total: (ds) => fmt(ds.reduce((s,d)=>s+d.forecast,0)) },
    { label: '💰 Takings Received ($)', fn: (d) => d.takings ? fmt(parseFloat(d.takings)) : '—', total: (ds) => { const t=ds.reduce((s,d)=>s+(parseFloat(d.takings)||0),0); return t>0?fmt(t):'—'; } },
    { label: '   ÷11 GST', fn: (d) => d.takings ? fmt(gst(parseFloat(d.takings))) : '—', total: (ds) => { const t=ds.reduce((s,d)=>s+(parseFloat(d.takings)||0),0); return t>0?fmt(gst(t)):'—'; } },
    { label: '   = Nett Sales ($)', fn: (d) => d.takings ? fmt(nett(parseFloat(d.takings))) : '—', total: (ds) => { const t=ds.reduce((s,d)=>s+nett(parseFloat(d.takings)||0),0); return t>0?fmt(t):'—'; }, totalClass: 'val-ok' },
    { label: '   Variance to Forecast', fn: (d,i) => { const v=nett(parseFloat(d.takings)||0)-d.forecast; return d.takings?`<span class="${v>=0?'val-ok':'val-danger'}">${fmtSign(v)}</span>`:'—'; }, total: (ds) => { const v=ds.reduce((s,d)=>s+nett(parseFloat(d.takings)||0)-d.forecast,0); return `<span class="${v>=0?'val-ok':'val-danger'}">${fmtSign(v)}</span>`; }, raw: true },
    { label: '👷 Labour Spend ($)', fn: (d) => d.labour ? fmt(parseFloat(d.labour)) : '—', total: (ds) => { const t=ds.reduce((s,d)=>s+(parseFloat(d.labour)||0),0); return t>0?fmt(t):'—'; } },
    { label: '   Labour Budget (30%)', fn: (d) => fmt(d.forecast*0.30), total: (ds) => fmt(ds.reduce((s,d)=>s+d.forecast*0.30,0)) },
    { label: '🧾 CoGS Spend ($)', fn: (d) => { const t=cogsTotal(d); return t>0?fmt(t):'—'; }, total: (ds) => { const t=ds.reduce((s,d)=>s+cogsTotal(d),0); return t>0?fmt(t):'—'; } },
    { label: '   CoGS Budget (28%)', fn: (d) => fmt(d.forecast*0.28), total: (ds) => fmt(ds.reduce((s,d)=>s+d.forecast*0.28,0)) },
  ];

  body.innerHTML = rows.map(r => {
    const cells = state.days.map((d,i) => {
      const val = r.fn(d,i);
      return `<td>${r.raw ? val : val}</td>`;
    }).join('');
    const totVal = r.total(state.days);
    return `<tr><td>${r.label}</td>${cells}<td class="val-ok">${r.raw ? totVal : totVal}</td></tr>`;
  }).join('');
}

// ══════════════════════════════════════════════════════════
//  UPSELL
// ══════════════════════════════════════════════════════════
function buildUpsell() {
  const grid = $('upsellGrid');
  grid.innerHTML = '';
  UPSELL_ITEMS.forEach(item => {
    const card = document.createElement('div');
    card.className = 'upsell-card';
    const title = document.createElement('div');
    title.className = 'upsell-title';
    title.textContent = (item === 'Water Sold' ? '💧 ' : '🍫 ') + item;
    card.appendChild(title);

    const dayLabelsRow = document.createElement('div');
    dayLabelsRow.className = 'upsell-days';
    DAYS.forEach(d => {
      const lbl = document.createElement('div');
      lbl.className = 'upsell-day-label';
      lbl.textContent = d;
      dayLabelsRow.appendChild(lbl);
    });
    card.appendChild(dayLabelsRow);

    const inputsRow = document.createElement('div');
    inputsRow.className = 'upsell-days';
    DAYS.forEach((d,i) => {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.className = 'upsell-input';
      inp.placeholder = '0';
      inp.id = 'upsell-' + item.replace(/[^a-z0-9]/gi,'_') + '-' + i;
      inp.value = state.upsell[item][i] || '';
      inp.oninput = () => {
        state.upsell[item][i] = inp.value;
        updateUpsellStats(item, card);
      };
      inputsRow.appendChild(inp);
    });
    card.appendChild(inputsRow);

    const totals = document.createElement('div');
    totals.className = 'upsell-totals';
    totals.id = 'upsell-totals-' + item.replace(/[^a-z0-9]/gi,'_');
    card.appendChild(totals);
    grid.appendChild(card);
    updateUpsellStats(item, card);
  });
}

function updateUpsellStats(item, card) {
  const vals = state.upsell[item].map(v => parseInt(v)||0);
  const total = vals.reduce((s,v)=>s+v,0);
  const days = vals.filter(v=>v>0).length;
  const avg = days ? (total/days).toFixed(1) : '0';
  const totalsEl = card.querySelector('.upsell-totals');
  totalsEl.innerHTML = `
    <div class="upsell-stat"><div class="upsell-stat-label">WTD Total</div><div class="upsell-stat-value">${total}</div></div>
    <div class="upsell-stat"><div class="upsell-stat-label">Active Days</div><div class="upsell-stat-value">${days}</div></div>
    <div class="upsell-stat"><div class="upsell-stat-label">Daily Avg</div><div class="upsell-stat-value">${avg}</div></div>
  `;
}

// ══════════════════════════════════════════════════════════
//  DUTY ROSTER
// ══════════════════════════════════════════════════════════
function buildDutyRoster() {
  const body = $('dutyBody');
  ['Manager on Duty','Head Chef on Duty'].forEach(role => {
    const tr = document.createElement('tr');
    const td0 = document.createElement('td');
    td0.textContent = role;
    td0.style.fontWeight = '600';
    tr.appendChild(td0);
    DAYS.forEach((d,i) => {
      const td = document.createElement('td');
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'text-input';
      inp.placeholder = '—';
      inp.style.minWidth = '80px';
      inp.id = 'duty-'+role.replace(/[^a-z0-9]/gi,'_')+'-'+i;
      const key = role === 'Manager on Duty' ? 'manager' : 'headChef';
      inp.value = state.days[i][key] || '';
      inp.oninput = () => { state.days[i][key] = inp.value; };
      td.appendChild(inp);
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

// ══════════════════════════════════════════════════════════
//  EXPORT
// ══════════════════════════════════════════════════════════
function renderExport() {
  const forecastTotal = state.days.reduce((s,d)=>s+d.forecast,0);
  const salesWTD = wtdNett(6);
  const labourWTD = wtdLabour(6);
  const cogsWTD = wtdCogs(6);
  const lPct = labourPct(labourWTD, salesWTD);
  const cPct = cogsPct(cogsWTD, salesWTD);
  const variance = salesWTD - forecastTotal;

  const lines = [
    '═══════════════════════════════════════════════',
    '   PROPER PIZZA CAFÉ & BAR — VICTORIA POINT',
    '         WEEKLY MANAGEMENT REPORT',
    '═══════════════════════════════════════════════',
    state.weekEnding ? `   Week Ending: ${state.weekEnding}` : '   Week Ending: (not set)',
    '───────────────────────────────────────────────',
    '  FORECAST & BUDGET',
    `  Weekly Forecast Total:    ${fmt(forecastTotal).padStart(12)}`,
    `  Labour Budget (30%):      ${fmt(forecastTotal*0.3).padStart(12)}`,
    `  CoGS Budget (28%):        ${fmt(forecastTotal*0.28).padStart(12)}`,
    '',
    '  DAILY FORECAST',
    '  ' + DAYS.join('   '),
    '  ' + state.days.map(d => fmt(d.forecast).padEnd(8)).join(''),
    '───────────────────────────────────────────────',
    '  ACTUAL RESULTS (Week to Date)',
    `  WTD Nett Sales:           ${fmt(salesWTD).padStart(12)}`,
    `  Variance to Forecast:     ${fmtSign(variance).padStart(12)}`,
    `  Labour Spend WTD:         ${fmt(labourWTD).padStart(12)}`,
    `  Labour WTD %:             ${fmtPct(lPct).padStart(12)}`,
    `  CoGS Spend WTD:           ${fmt(cogsWTD).padStart(12)}`,
    `  CoGS WTD %:               ${fmtPct(cPct).padStart(12)}`,
    '───────────────────────────────────────────────',
    '  DAILY BREAKDOWN',
    '  ' + 'Day   Forecast   Nett Sales  Variance   Labour$  CoGS$',
  ];
  state.days.forEach((d,i) => {
    const nettSales = nett(parseFloat(d.takings)||0);
    const v = nettSales - d.forecast;
    lines.push(`  ${d.day}   ${fmt(d.forecast).padEnd(11)}${d.takings?fmt(nettSales):'—'.padEnd(10)}   ${d.takings?fmtSign(v):'—'.padEnd(9)}  ${d.labour?fmt(parseFloat(d.labour)):'—'.padEnd(8)}  ${cogsTotal(d)>0?fmt(cogsTotal(d)):'—'}`);
  });
  lines.push('───────────────────────────────────────────────');
  lines.push('  UPSELL TRACKER');
  UPSELL_ITEMS.forEach(item => {
    const total = state.upsell[item].reduce((s,v)=>s+(parseInt(v)||0),0);
    lines.push(`  ${item.padEnd(20)}: ${total} units`);
  });
  lines.push('───────────────────────────────────────────────');
  lines.push('  DUTY ROSTER');
  DAYS.forEach((d,i) => {
    const day = state.days[i];
    lines.push(`  ${d}: Manager — ${day.manager||'—'} | Head Chef — ${day.headChef||'—'}`);
  });
  lines.push('═══════════════════════════════════════════════');
  $('exportPreview').textContent = lines.join('\n');
}

function copyReport() {
  const text = $('exportPreview').textContent;
  navigator.clipboard.writeText(text).then(() => showToast('📋 Report copied!')).catch(() => showToast('⚠️ Copy failed'));
}

// ══════════════════════════════════════════════════════════
//  WEEK ENDING
// ══════════════════════════════════════════════════════════
function getNextSunday() {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? 0 : 7 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().split('T')[0];
}

// ══════════════════════════════════════════════════════════
//  TOAST
// ══════════════════════════════════════════════════════════
function showToast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}

// ══════════════════════════════════════════════════════════
//  INIT
// ══════════════════════════════════════════════════════════
function renderAll() {
  buildDaySelector();
  buildSupplierGrid();
  loadDayEntry();
  buildUpsell();
  buildDutyRoster();
  renderDashboard();

  DAYS.forEach((d,i) => {
    const m = $('duty-Manager_on_Duty-'+i); if(m) m.value = state.days[i].manager || '';
    const h = $('duty-Head_Chef_on_Duty-'+i); if(h) h.value = state.days[i].headChef || '';
  });
  UPSELL_ITEMS.forEach(item => {
    DAYS.forEach((d,i) => {
      const el = $('upsell-'+item.replace(/[^a-z0-9]/gi,'_')+'-'+i);
      if (el) el.value = state.upsell[item][i] || '';
    });
  });
}

const defaultWeek = getNextSunday();
const weekInput = $('weekEndingInput');
weekInput.value = defaultWeek;
state.weekEnding = defaultWeek;

weekInput.addEventListener('change', () => {
  state.weekEnding = weekInput.value;
  loadWeek(weekInput.value);
});

const savedRaw = localStorage.getItem(storageKey());
if (savedRaw) {
  state = JSON.parse(savedRaw);
  weekInput.value = state.weekEnding || defaultWeek;
}

renderAll();

setInterval(saveAll, 30000);

// ══════════════════════════════════════════════════════════
//  DATA MIGRATION — export / import
// ══════════════════════════════════════════════════════════
function exportAllData() {
  const dump = {};
  for (let k in localStorage) {
    if (k.startsWith('proper_pizza_')) dump[k] = localStorage.getItem(k);
  }
  if (!Object.keys(dump).length) {
    showToast('⚠️ No saved weeks found');
    return;
  }
  const json = JSON.stringify(dump, null, 2);
  navigator.clipboard.writeText(json)
    .then(() => showToast('📋 All weeks copied to clipboard!'))
    .catch(() => {
      const ta = $('migrateArea');
      ta.value = json;
      ta.select();
      showToast('📋 JSON placed in textarea — copy manually');
    });
}

function importAllData() {
  const raw = ($('migrateArea').value || '').trim();
  if (!raw) { showToast('⚠️ Paste JSON first'); return; }
  try {
    const dump = JSON.parse(raw);
    let count = 0;
    for (const [k, v] of Object.entries(dump)) {
      if (k.startsWith('proper_pizza_')) {
        localStorage.setItem(k, v);
        count++;
      }
    }
    $('migrateArea').value = '';
    showToast('✅ Imported ' + count + ' week' + (count !== 1 ? 's' : '') + ' successfully!');
    // Reload current week view
    loadWeek(state.weekEnding);
  } catch(e) {
    showToast('⚠️ Invalid JSON — check and try again');
  }
}

// ══════════════════════════════════════════════════════════
//  PROPPY MASCOT
// ══════════════════════════════════════════════════════════

const PROPPY_TIPS = [
  "Labour at or under 30% of net sales keeps you profitable. If you're running over, check whether peak hours are overstaffed.",
  "CoGS creeping up? Audit your waste log weekly. Even small amounts of thrown product add up fast over a month.",
  "The best upsell moment is at the order point — a confident 'Would you like garlic bread with that?' converts 1 in 4 customers.",
  "Check your daily variance before close. A slow start to the week is a great time to push team training and prep efficiency.",
  "Your forecast exists for a reason. If you're 10%+ below it by Wednesday, adjust the roster for the back half of the week now.",
  "Temperature checks on all fridges at open and close. One failed fridge can cost more than a whole week's CoGS.",
  "A clean store sells more. Schedule your deep clean on the slowest shift so it never eats into peak service time.",
  "Rotate stock properly — FIFO (First In, First Out) reduces waste and keeps your CoGS percentage honest.",
  "Staff morale is a KPI. A motivated team moves faster, wastes less, and upsells more naturally than a tired one.",
  "Follow up on every supplier invoice immediately. Catching a pricing error early saves real money over the year.",
  "Brief the team on today's forecast before each service. People perform better when they know the target.",
  "If labour % is trending high mid-week, look at cut times before cutting total hours. Staggered finishes often solve it.",
  "The last 30 minutes before close are a coaching opportunity. Review the day with your crew while you clean.",
  "Strong opening procedures set the tone for the whole day. If the store is set right before the door opens, service flows.",
  "Track your best upsell performers each week. Recognition costs nothing and consistently drives better results.",
  "When sales are soft, look at average transaction value before assuming it's a traffic problem — it's often a menu mix issue.",
  "Nett sales = takings ÷ 1.1. Always work from nett when calculating labour % and CoGS %. Don't accidentally inflate your ratios.",
  "Plan your heaviest stock deliveries early in the week when storage space is at its lowest. It keeps CoGS timing clean.",
  "If you're consistently hitting CoGS under 25%, double-check your portioning — you may be under-portioning and hurting quality.",
  "The duty roster isn't just admin — it's your plan to hit the labour budget. Build it around the forecast, not habits.",
];

const PROPPY_JOKES = [
  "Why did the pizza chef go to therapy? He had too many toppings going on in his head.",
  "What do you call a sleeping pizza? A piZZZa.",
  "Why doesn't pizza ever get lonely? Because it's always in good company — extra cheese included.",
  "I tried to come up with a pizza pun but I couldn't think of one. I guess my topping game is a bit thin.",
  "What's a pizza maker's favourite movie? Slice, Slice Baby.",
  "Why did the pizza cross the road? To get to the other slice.",
  "How do you fix a broken pizza? With tomato paste.",
  "What do you call it when someone steals your pizza? A real food crime. Very saucy behaviour.",
  "Why are pizza chefs always calm under pressure? Because they know how to keep their cool — even when the oven's at 300.",
  "What did the pizza say to the delivery driver? You really delivered today.",
  "I told my team to be more like pizza — always delivering and never half-baked.",
  "Why did the pizza chef get promoted? Because he knew how to raise the stakes and lower the labour percentage.",
  "What's a manager's favourite type of pizza? One with everything under control and CoGS under 28%.",
  "Why don't pizza chefs ever get lost? Because they always follow the recipe — just like their SOPs.",
  "My team asked for a raise. I said I'd think about it. Then I thought: they should work for the love of the dough.",
  "What do you call a pizza that tells jokes? A pun-zerella.",
  "Why was the margherita pizza so good at time management? It knew how to work with a tight crust.",
  "What's the difference between a pizza and a great manager? The pizza can actually be cut in 8 equal pieces.",
  "I asked the new staff member to make me a Neapolitan. They looked at me and said, 'I thought this was proper pizza.' They're learning.",
  "Why did the restaurant manager bring a pencil to work? In case they needed to draw up the roster. And also to write down CoGS. Mostly CoGS.",
];

let proppyMode = 'tip';
let proppyTipIdx = 0;
let proppyJokeIdx = 0;
let proppyOpen = false;

function proppyToggle() {
  if (proppyOpen) {
    proppyClose();
  } else {
    proppyOpen = true;
    proppyMode = 'tip';
    proppyShow(PROPPY_TIPS[proppyTipIdx]);
    $('proppyBadge').textContent = 'TIP';
    $('proppyBadge').classList.remove('joke');
    $('proppyBubble').classList.add('visible');
    proppyBounce();
  }
}

function proppyClose() {
  proppyOpen = false;
  $('proppyBubble').classList.remove('visible');
}

function proppyNext() {
  if (proppyMode === 'tip') {
    proppyTipIdx = (proppyTipIdx + 1) % PROPPY_TIPS.length;
    proppyShow(PROPPY_TIPS[proppyTipIdx]);
    $('proppyBadge').textContent = 'TIP';
    $('proppyBadge').classList.remove('joke');
  } else {
    proppyJokeIdx = (proppyJokeIdx + 1) % PROPPY_JOKES.length;
    proppyShow(PROPPY_JOKES[proppyJokeIdx]);
    $('proppyBadge').textContent = 'JOKE';
    $('proppyBadge').classList.add('joke');
  }
  proppyBounce();
}

function proppyJoke() {
  proppyMode = 'joke';
  proppyJokeIdx = (proppyJokeIdx + 1) % PROPPY_JOKES.length;
  proppyShow(PROPPY_JOKES[proppyJokeIdx]);
  $('proppyBadge').textContent = 'JOKE';
  $('proppyBadge').classList.add('joke');
  $('proppyBubble').classList.add('visible');
  proppyOpen = true;
  proppyBounce();
}

function proppyShow(text) {
  const el = $('proppyText');
  el.style.opacity = '0';
  setTimeout(() => {
    el.textContent = text;
    el.style.transition = 'opacity 0.3s';
    el.style.opacity = '1';
  }, 120);
}

function proppyBounce() {
  const img = $('proppyImg');
  img.classList.remove('bounce');
  void img.offsetWidth;
  img.classList.add('bounce');
  img.addEventListener('animationend', () => img.classList.remove('bounce'), { once: true });
}

// Periodic nudge every 90s if bubble is closed
setInterval(() => {
  if (!proppyOpen) proppyBounce();
}, 90000);
