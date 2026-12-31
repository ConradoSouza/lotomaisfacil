/* Loto+Facil — app multi-loteria (Fase 4)
   Dados: window.LOTO_DB[loteria] = [[concurso, "dd/mm/aaaa", [dezenas]], ...] */
'use strict';

/* ================= Configuração das loterias ================= */
const LOTERIAS = {
  lotofacil: { nome: 'Lotofácil', total: 25, sorteados: 15, apostaMin: 15, apostaMax: 20, premios: [15, 14, 13, 12, 11], cols: 6, fechMax: 20, cor: '#6d3bef', cor2: '#9a6cff' },
  megasena: { nome: 'Mega-Sena', total: 60, sorteados: 6, apostaMin: 6, apostaMax: 15, premios: [6, 5, 4], cols: 6, fechMax: 14, cor: '#1f9d57', cor2: '#4cc98a' },
  quina: { nome: 'Quina', total: 80, sorteados: 5, apostaMin: 5, apostaMax: 15, premios: [5, 4, 3, 2], cols: 6, fechMax: 12, cor: '#6a3ad1', cor2: '#9a6cff' },
  lotomania: { nome: 'Lotomania', total: 100, min: 0, sorteados: 20, apostaMin: 50, apostaMax: 50, premios: [20, 19, 18, 17, 16, 15, 0], cols: 6, fechamento: false, cor: '#f07c00', cor2: '#ff9e33' },
  duplasena: { nome: 'Dupla Sena', total: 50, sorteados: 6, apostaMin: 6, apostaMax: 15, premios: [6, 5, 4, 3], cols: 6, fechMax: 14, cor: '#b3123a', cor2: '#e04e6e' },
  diadesorte: { nome: 'Dia de Sorte', total: 31, sorteados: 7, apostaMin: 7, apostaMax: 15, premios: [7, 6, 5, 4], cols: 6, fechMax: 14, mes: true, cor: '#c58a1a', cor2: '#e6b23f' },
};

/* ================= Estado (recalculado por loteria) ================= */
let L, KEY, DRAWS, N, NUMS, K, EVENS;
let freqAll, atraso, maxAtraso, repHist, repCount, repMean, parHist, somas, somaMin, somaMax, somaAvg, somaSd;
let faixaDefs, faixaTot, co, afinStrength, score, lastDraw, lastSet, premiosRef;
function money(v) { return (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function uniAc() { return (typeof L !== 'undefined' && L && L.total <= 25) ? 'pontos' : 'acertos'; } // Lotofácil usa "pontos", as demais "acertos"
function moneyShort(v) { v = v || 0; if (v >= 1e6) return 'R$ ' + (v / 1e6).toFixed(1).replace('.', ',') + ' mi'; if (v >= 1e3) return 'R$ ' + (v / 1e3).toFixed(1).replace('.', ',') + ' mil'; return money(v); }
function premioDe(hits) { return premiosRef && premiosRef.premios && premiosRef.premios[hits]; } // [valor, ganhadores] ou undefined
function ganhou(hits) { return L.premios.includes(hits); } // faixa premiada? (Lotomania: 0 ou 15-20)

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');

/* ===== Caixas de diálogo no visual do app (nunca usar alert/confirm/prompt nativos) =====
   avisar(msg[,titulo]) → Promise  | confirmar(msg,{okLabel,cancelLabel,perigo,titulo}) → Promise<bool>
   perguntar(msg,valor[,{titulo}]) → Promise<string|null>  | caixaProcesso(msg,titulo) → {msg,sucesso,fechar} */
(function injetarEstiloDialogo() {
  if (document.getElementById('dlgEstilo')) return;
  const s = document.createElement('style'); s.id = 'dlgEstilo';
  s.textContent =
    '.dlg-ov{position:fixed;inset:0;z-index:1000;background:rgba(10,6,25,.55);display:flex;align-items:center;justify-content:center;padding:18px;animation:dlgFade .15s ease;}' +
    '@keyframes dlgFade{from{opacity:0}to{opacity:1}}' +
    '.dlg-card{background:var(--surface);border:1px solid var(--line);border-radius:18px;width:100%;max-width:380px;box-shadow:0 18px 50px rgba(10,6,25,.4);padding:22px 20px 18px;animation:dlgUp .18s ease;}' +
    '@keyframes dlgUp{from{transform:translateY(12px);opacity:.5}to{transform:translateY(0);opacity:1}}' +
    '.dlg-card h3{margin:0 0 8px;font-size:17px;}' +
    '.dlg-card p{margin:0;font-size:14px;color:var(--muted);line-height:1.5;white-space:pre-wrap;}' +
    '.dlg-card input{width:100%;margin-top:14px;padding:12px 13px;border:1px solid var(--line);border-radius:12px;background:var(--surface-2);color:var(--ink);font-size:15px;font-family:inherit;box-sizing:border-box;}' +
    '.dlg-card input:focus{outline:none;border-color:var(--violet);}' +
    '.dlg-acts{display:flex;gap:10px;margin-top:18px;}' +
    '.dlg-acts .btn{flex:1;}' +
    '.dlg-acts .btn.danger{background:#e03b53;box-shadow:0 3px 10px rgba(224,59,83,.3);}' +
    '.dlg-spin{width:34px;height:34px;margin:4px auto 2px;border:3px solid var(--surface-3);border-top-color:var(--violet);border-radius:50%;animation:dlgSpin .8s linear infinite;}' +
    '@keyframes dlgSpin{to{transform:rotate(360deg)}}';
  (document.head || document.documentElement).appendChild(s);
})();
function _dlgBase(render) {
  return new Promise(resolve => {
    const ov = document.createElement('div'); ov.className = 'dlg-ov';
    const card = document.createElement('div'); card.className = 'dlg-card'; ov.appendChild(card);
    let done = false;
    const ctx = { escVal: false, enterOk: null, card };
    const fechar = v => { if (done) return; done = true; document.removeEventListener('keydown', onKey); ov.remove(); resolve(v); };
    ctx.fechar = fechar;
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); fechar(ctx.escVal); }
      else if (e.key === 'Enter' && ctx.enterOk) { e.preventDefault(); ctx.enterOk(); }
    }
    render(ctx);
    ov.addEventListener('mousedown', e => { if (e.target === ov) fechar(ctx.escVal); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(ov);
    if (ctx.focar) setTimeout(ctx.focar, 30);
  });
}
function avisar(msg, titulo) {
  return _dlgBase(ctx => {
    ctx.card.innerHTML = (titulo ? '<h3></h3>' : '') + '<p></p><div class="dlg-acts"><button class="btn" data-ok>OK</button></div>';
    if (titulo) ctx.card.querySelector('h3').textContent = titulo;
    ctx.card.querySelector('p').textContent = msg;
    const ok = () => ctx.fechar(true); ctx.card.querySelector('[data-ok]').addEventListener('click', ok);
    ctx.enterOk = ok; ctx.escVal = true; ctx.focar = () => ctx.card.querySelector('[data-ok]').focus();
  });
}
function confirmar(msg, opts) {
  opts = opts || {};
  return _dlgBase(ctx => {
    ctx.card.innerHTML = (opts.titulo ? '<h3></h3>' : '') + '<p></p><div class="dlg-acts"><button class="btn sec" data-no></button><button class="btn" data-yes></button></div>';
    if (opts.titulo) ctx.card.querySelector('h3').textContent = opts.titulo;
    ctx.card.querySelector('p').textContent = msg;
    const yesBtn = ctx.card.querySelector('[data-yes]'), noBtn = ctx.card.querySelector('[data-no]');
    yesBtn.textContent = opts.okLabel || 'Confirmar'; noBtn.textContent = opts.cancelLabel || 'Cancelar';
    if (opts.perigo) yesBtn.classList.add('danger');
    const yes = () => ctx.fechar(true); yesBtn.addEventListener('click', yes);
    noBtn.addEventListener('click', () => ctx.fechar(false));
    ctx.enterOk = yes; ctx.escVal = false; ctx.focar = () => yesBtn.focus();
  });
}
function perguntar(msg, valor, opts) {
  opts = opts || {};
  return _dlgBase(ctx => {
    ctx.card.innerHTML = (opts.titulo ? '<h3></h3>' : '') + '<p></p><input type="text"><div class="dlg-acts"><button class="btn sec" data-no>Cancelar</button><button class="btn" data-yes>OK</button></div>';
    if (opts.titulo) ctx.card.querySelector('h3').textContent = opts.titulo;
    ctx.card.querySelector('p').textContent = msg;
    const inp = ctx.card.querySelector('input'); inp.value = valor != null ? valor : '';
    const yes = () => ctx.fechar(inp.value); ctx.card.querySelector('[data-yes]').addEventListener('click', yes);
    ctx.card.querySelector('[data-no]').addEventListener('click', () => ctx.fechar(null));
    ctx.enterOk = yes; ctx.escVal = null; ctx.focar = () => { inp.focus(); inp.select(); };
  });
}
function caixaProcesso(msg, titulo) {
  const ov = document.createElement('div'); ov.className = 'dlg-ov';
  const card = document.createElement('div'); card.className = 'dlg-card';
  card.innerHTML = (titulo ? '<h3 style="text-align:center;"></h3>' : '') + '<div class="dlg-spin"></div><p style="text-align:center;margin-top:12px;"></p><div class="dlg-acts" style="display:none;"><button class="btn" data-ok>OK</button></div>';
  if (titulo) card.querySelector('h3').textContent = titulo;
  card.querySelector('p').textContent = msg;
  ov.appendChild(card); document.body.appendChild(ov);
  return {
    msg(t) { card.querySelector('p').textContent = t; },
    sucesso(t, tit) {
      const sp = card.querySelector('.dlg-spin'); if (sp) sp.remove();
      if (tit) { let h = card.querySelector('h3'); if (!h) { h = document.createElement('h3'); h.style.textAlign = 'center'; card.prepend(h); } h.textContent = tit; }
      card.querySelector('p').textContent = t;
      const acts = card.querySelector('.dlg-acts'); acts.style.display = 'flex';
      return new Promise(res => card.querySelector('[data-ok]').addEventListener('click', () => { ov.remove(); res(); }));
    },
    fechar() { ov.remove(); },
  };
}
function ball(n, cls = '') { return `<div class="ball ${cls}">${pad(n)}</div>`; }
function bar(label, val, max, cls = '', suffix = '') {
  const p = max ? (val / max * 100) : 0;
  return `<div class="barline"><div class="bl">${label}</div><div class="bt"><div class="bf ${cls}" style="width:${p}%"></div></div><div class="bv">${val}${suffix}</div></div>`;
}
function options(values, sel, labelFn) {
  return values.map(v => `<option value="${v}"${v == sel ? ' selected' : ''}>${labelFn ? labelFn(v) : v}</option>`).join('');
}

/* ================= Cálculo das estatísticas ================= */
function makeFaixas(min, total) {
  const gs = total <= 25 ? 5 : 10, defs = [], end = min + total - 1;
  for (let a = min; a <= end; a += gs) defs.push([a, Math.min(a + gs - 1, end)]);
  return defs;
}
function freqWindow(w) {
  const f = {}; NUMS.forEach(n => f[n] = 0);
  const start = w > 0 ? Math.max(0, N - w) : 0;
  for (let i = start; i < N; i++) DRAWS[i][2].forEach(n => f[n]++);
  return { f, draws: N - start };
}
function minmax(obj) {
  const vals = NUMS.map(n => obj[n]);
  const lo = Math.min(...vals), hi = Math.max(...vals), out = {};
  NUMS.forEach(n => out[n] = hi === lo ? 50 : ((obj[n] - lo) / (hi - lo)) * 100);
  return out;
}
const WEIGHTS = { curta: .20, media: .15, hist: .15, atraso: .20, rep: .10, afin: .10, tend: .10 };
function scoreFrom(sig, w) {
  const nc = minmax(sig.curta), nm = minmax(sig.media), nh = minmax(sig.hist),
    na = minmax(sig.atraso), nr = minmax(sig.repRate), nf = minmax(sig.afin), nt = minmax(sig.tend);
  const den = (w.curta + w.media + w.hist + w.atraso + w.rep + w.afin + w.tend) || 1, s = {};
  NUMS.forEach(n => s[n] = (w.curta * nc[n] + w.media * nm[n] + w.hist * nh[n] + w.atraso * na[n] + w.rep * nr[n] + w.afin * nf[n] + w.tend * nt[n]) / den);
  return s;
}
function computeStats() {
  freqAll = {}; NUMS.forEach(n => freqAll[n] = 0);
  DRAWS.forEach(d => d[2].forEach(n => freqAll[n]++));

  const lastSeen = {}; NUMS.forEach(n => lastSeen[n] = -1);
  DRAWS.forEach((d, i) => d[2].forEach(n => lastSeen[n] = i));
  atraso = {}; NUMS.forEach(n => atraso[n] = (N - 1) - lastSeen[n]);

  maxAtraso = {}; NUMS.forEach(n => maxAtraso[n] = 0);
  { const li = {}; NUMS.forEach(n => li[n] = -1);
    DRAWS.forEach((d, i) => d[2].forEach(n => { const g = i - li[n] - 1; if (g > maxAtraso[n]) maxAtraso[n] = g; li[n] = i; }));
    NUMS.forEach(n => { const g = (N - 1) - li[n]; if (g > maxAtraso[n]) maxAtraso[n] = g; }); }

  repHist = Array(K + 1).fill(0); repCount = {}; NUMS.forEach(n => repCount[n] = 0);
  for (let i = 1; i < N; i++) {
    const prev = new Set(DRAWS[i - 1][2]); let r = 0;
    DRAWS[i][2].forEach(n => { if (prev.has(n)) { r++; repCount[n]++; } });
    repHist[r]++;
  }
  repMean = repHist.reduce((s, v, i) => s + v * i, 0) / Math.max(1, N - 1);

  parHist = Array(K + 1).fill(0);
  DRAWS.forEach(d => parHist[d[2].filter(n => n % 2 === 0).length]++);

  somas = DRAWS.map(d => d[2].reduce((a, b) => a + b, 0));
  somaMin = Math.min(...somas); somaMax = Math.max(...somas);
  somaAvg = somas.reduce((a, b) => a + b, 0) / N;
  somaSd = Math.sqrt(somas.reduce((a, b) => a + (b - somaAvg) ** 2, 0) / N);

  faixaDefs = makeFaixas(NUMS[0], L.total);
  faixaTot = faixaDefs.map(([a, b]) => { let c = 0; for (let n = a; n <= b; n++) c += freqAll[n]; return c; });

  const size = NUMS[NUMS.length - 1] + 1;
  co = Array.from({ length: size }, () => new Array(size).fill(0));
  DRAWS.forEach(d => { const a = d[2]; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { co[a[i]][a[j]]++; co[a[j]][a[i]]++; } });
  afinStrength = {}; NUMS.forEach(n => afinStrength[n] = co[n].reduce((a, b) => a + b, 0));

  const w20 = freqWindow(20), w50 = freqWindow(50), w100 = freqWindow(100);
  const tend = {}, repRate = {};
  NUMS.forEach(n => { tend[n] = w20.f[n] / w20.draws - w100.f[n] / w100.draws; repRate[n] = freqAll[n] ? repCount[n] / freqAll[n] : 0; });
  score = scoreFrom({ curta: w20.f, media: w50.f, hist: freqAll, atraso, repRate, afin: afinStrength, tend }, WEIGHTS);

  lastDraw = DRAWS[N - 1][2].slice(); lastSet = new Set(lastDraw);
}
function scoreColor(v) { return v >= 66 ? 'var(--green)' : v >= 40 ? 'var(--amber)' : 'var(--muted)'; }

/* ================= Painel ================= */
function renderPainel() {
  const first = DRAWS[0], last = DRAWS[N - 1];
  $('painelSub').textContent = `${L.nome} · concursos ${first[0]}–${last[0]} · ${N} sorteios · até ${last[1]}`;
  $('footN').textContent = last[0];
  const cards = [
    { k: 'Concursos', v: N, s: `${first[1]} — ${last[1]}` },
    { k: 'Último', v: '#' + last[0], s: last[1] },
    { k: 'Soma média', v: somaAvg.toFixed(0), s: `min ${somaMin} · máx ${somaMax}` },
    { k: 'Pares / sorteio', v: (parHist.reduce((s, v, i) => s + v * i, 0) / N).toFixed(1), s: `de ${K} dezenas` },
  ];
  $('painelCards').innerHTML = cards.map(c => `<div class="stat"><div class="k">${c.k}</div><div class="v">${c.v}</div><div class="s">${c.s}</div></div>`).join('');
  $('lastInfo').textContent = `#${last[0]} · ${last[1]}`;
  $('lastBalls').innerHTML = last[2].map(n => ball(n)).join('');
  $('lastMes').innerHTML = (L.mes && last[3]) ? `<div style="margin-top:12px;"><span class="tagm" style="background:color-mix(in srgb,var(--gold) 20%,transparent);color:var(--amber);border-color:transparent;font-size:13.5px;padding:6px 13px;">🗓️ Mês da Sorte: <b>${last[3]}</b></span></div>` : '';

  // prêmios do último concurso
  if (premiosRef && premiosRef.premios && Object.keys(premiosRef.premios).length) {
    $('premiosBlock').style.display = '';
    $('painelPremios').innerHTML = L.premios.map(h => {
      const p = premiosRef.premios[h]; if (!p) return '';
      const venceu = p[1] > 0;
      return `<div class="result-line"><span class="k">${h} ${uniAc()}</span><span class="v">${venceu ? money(p[0]) + ' <span style="color:var(--muted);font-weight:400;">· ' + p[1].toLocaleString('pt-BR') + ' ganhador(es)</span>' : '<span style="color:var(--amber);">Acumulou</span>'}</span></div>`;
    }).join('');
  } else { $('premiosBlock').style.display = 'none'; }

  const hot = [...NUMS].sort((a, b) => freqAll[b] - freqAll[a]).slice(0, 10);
  $('hotList').innerHTML = hot.map(n => bar(pad(n), freqAll[n], freqAll[hot[0]], 'hot')).join('');
  const cold = [...NUMS].sort((a, b) => atraso[b] - atraso[a]).slice(0, 10);
  $('coldList').innerHTML = cold.map(n => bar(pad(n), atraso[n], atraso[cold[0]] || 1, 'cold')).join('');

  renderAutoConf();
  renderRaioX();
}

// Raio-X: como o último resultado se compara ao padrão histórico
function renderRaioX() {
  const last = DRAWS[N - 1][2], soma = last.reduce((a, b) => a + b, 0), pares = last.filter(n => n % 2 === 0).length;
  const modePar = parHist.indexOf(Math.max(...parHist));
  const rep = N > 1 ? last.filter(n => DRAWS[N - 2][2].includes(n)).length : 0;
  const fc = faixaDefs.map(([a, b]) => last.filter(n => n >= a && n <= b).length);
  const sorted = last.slice().sort((a, b) => a - b); let run = 1, maxRun = 1;
  for (let i = 1; i < sorted.length; i++) { if (sorted[i] === sorted[i - 1] + 1) { run++; if (run > maxRun) maxRun = run; } else run = 1; }
  const tag = (txt, warn) => `<span class="tagm" style="color:${warn ? 'var(--amber)' : 'var(--green)'};border-color:transparent;background:color-mix(in srgb,${warn ? 'var(--amber)' : 'var(--green)'} 14%,transparent);">${txt}</span>`;
  const somaV = soma < somaAvg - somaSd ? tag('baixa', true) : soma > somaAvg + somaSd ? tag('alta', true) : tag('típica', false);
  const lines = [
    `<div class="result-line"><span class="k">Soma</span><span class="v">${soma} ${somaV} <span style="color:var(--muted);font-weight:400;">média ${somaAvg.toFixed(0)}</span></span></div>`,
    `<div class="result-line"><span class="k">Pares / Ímpares</span><span class="v">${pares}P / ${K - pares}Í ${tag('+ comum: ' + modePar + 'P', Math.abs(pares - modePar) >= 2)}</span></div>`,
  ];
  if (N > 1) lines.push(`<div class="result-line"><span class="k">Repetiu do anterior</span><span class="v">${rep} dezena(s) <span style="color:var(--muted);font-weight:400;">média ${repMean.toFixed(1)}</span></span></div>`);
  lines.push(`<div class="result-line"><span class="k">Faixas</span><span class="v">${fc.join('-')}</span></div>`);
  lines.push(`<div class="result-line"><span class="k">Maior sequência</span><span class="v">${maxRun} dezena(s) seguida(s)</span></div>`);
  $('raioX').innerHTML = lines.join('');
}

// Conferência automática: como os jogos salvos se saíram no último concurso
function renderAutoConf() {
  const box = $('autoConf');
  if (!meusJogos.length) { box.innerHTML = ''; return; }
  const last = DRAWS[N - 1], lastS = new Set(last[2]);
  let best = 0, wins = 0, bestPremio = 0;
  meusJogos.forEach(j => {
    const h = j.nums.filter(n => lastS.has(n)).length;
    if (h > best) best = h;
    if (ganhou(h)) { wins++; const pr = premioDe(h); if (pr && pr[0] > bestPremio) bestPremio = pr[0]; }
  });
  let stored; try { stored = parseInt(localStorage.getItem('lotomais-visto-' + KEY)); } catch (e) {}
  const isNew = stored && last[0] > stored, win = wins > 0;
  const badge = isNew ? '<span class="badge-new">novo</span>' : '';
  const txt = win
    ? `${badge}<b>🎉 Você ganhou!</b> No concurso <b>#${last[0]}</b>, ${wins} jogo(s) premiado(s) — melhor: <b>${best} ${uniAc()}</b>${bestPremio > 0 ? ' (~' + moneyShort(bestPremio) + ')' : ''}.`
    : `${badge}No concurso <b>#${last[0]}</b>, seu melhor jogo fez <b>${best} acerto(s)</b>. Boa sorte no próximo! 🍀`;
  box.innerHTML = `<div class="banner ${win ? 'win' : ''}"><span class="bi">${win ? '🏆' : '🍀'}</span><span class="bt">${txt}</span><button class="bx" title="Fechar">✕</button></div>`;
  box.querySelector('.bx').addEventListener('click', () => { box.innerHTML = ''; });
  try { localStorage.setItem('lotomais-visto-' + KEY, last[0]); } catch (e) {}
}

/* ================= Dezenas (Score) ================= */
let janela = 100, dezSort = { k: 'score', dir: -1 };
function renderDezenas() {
  const { f, draws } = freqWindow(janela);
  const rows = NUMS.map(n => ({ n, score: score[n], freq: f[n], pct: f[n] / draws * 100, atraso: atraso[n], maxAtraso: maxAtraso[n] }));
  rows.sort((a, b) => (a[dezSort.k] - b[dezSort.k]) * dezSort.dir);
  $('dezTable').querySelector('tbody').innerHTML = rows.map(r => `
    <tr><td><strong>${pad(r.n)}</strong></td>
      <td><span class="scorechip" style="background:${scoreColor(r.score)}">${r.score.toFixed(0)}</span></td>
      <td>${r.freq}</td><td>${r.pct.toFixed(0)}%</td><td>${r.atraso}</td><td>${r.maxAtraso}</td></tr>`).join('');
  $('dezTable').querySelectorAll('th').forEach(th => th.classList.toggle('act', th.dataset.k === dezSort.k));
}

/* ================= Padrões ================= */
function barsRanked(items) {
  const max = Math.max(...items.map(i => i.val));
  return items.map(i => {
    let tone = 'strong'; if (i.val === max) tone = 'peak'; else if (i.val < max * 0.20) tone = 'low';
    const p = max ? (i.val / max * 100) : 0;
    const badge = tone === 'peak' ? '<span class="peaktag">+ sai</span>' : '';
    return `<div class="barline ${tone === 'peak' ? 'peak' : ''}"><div class="bl">${i.label}</div><div class="bt"><div class="bf ${tone}" style="width:${p}%"></div></div><div class="bv">${i.suffix || i.val}${badge}</div></div>`;
  }).join('');
}
function renderPadroes() {
  const parItems = [];
  parHist.forEach((v, pares) => { if (v > 0) parItems.push({ label: `${pares}P / ${K - pares}Í`, val: v, suffix: `${v} (${(v / N * 100).toFixed(0)}%)` }); });
  $('parChart').innerHTML = barsRanked(parItems);

  $('somaHint').textContent = `média ${somaAvg.toFixed(0)}`;
  const step = L.total <= 25 ? 10 : Math.max(10, Math.round((somaMax - somaMin) / 14 / 10) * 10);
  const bucket = {}; somas.forEach(s => { const b = Math.floor(s / step) * step; bucket[b] = (bucket[b] || 0) + 1; });
  const keys = Object.keys(bucket).map(Number).sort((a, b) => a - b);
  $('somaChart').innerHTML = barsRanked(keys.map(k => ({ label: k + '–' + (k + step - 1), val: bucket[k], suffix: String(bucket[k]) })));

  $('faixaChart').innerHTML = barsRanked(faixaDefs.map(([a, b], i) => ({ label: a + '-' + b, val: faixaTot[i], suffix: String(faixaTot[i]) })));

  const repItems = [];
  repHist.forEach((v, r) => { if (v > 0) repItems.push({ label: `${r} nºs`, val: v, suffix: `${v} (${(v / (N - 1) * 100).toFixed(0)}%)` }); });
  $('repChart').innerHTML = barsRanked(repItems);

  const pairs = [];
  for (let ia = 0; ia < NUMS.length; ia++) for (let ib = ia + 1; ib < NUMS.length; ib++) { const a = NUMS[ia], b = NUMS[ib]; if (co[a][b]) pairs.push([a, b, co[a][b]]); }
  pairs.sort((x, y) => y[2] - x[2]);
  const top = pairs.slice(0, 10), maxPair = top.length ? top[0][2] : 1;
  $('afinList').innerHTML = top.map(([a, b, c], i) => {
    const peak = i === 0, badge = peak ? '<span class="peaktag">+ junta</span>' : '';
    return `<div class="barline ${peak ? 'peak' : ''}"><div class="bl" style="display:flex;gap:4px">${ball(a, 'sm')}${ball(b, 'sm')}</div><div class="bt"><div class="bf ${peak ? 'peak' : 'strong'}" style="width:${c / maxPair * 100}%"></div></div><div class="bv">${c}×${badge}</div></div>`;
  }).join('');

  renderEvo();
  renderMeses();
}
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
function renderMeses() {
  if (!L.mes) { $('mesBlock').style.display = 'none'; return; }
  $('mesBlock').style.display = '';
  const cont = {}; MESES.forEach(m => cont[m] = 0);
  DRAWS.forEach(d => { if (d[3] != null && cont[d[3]] != null) cont[d[3]]++; });
  $('mesChart').innerHTML = barsRanked(MESES.map(m => ({ label: m, val: cont[m], suffix: String(cont[m]) })));
}
function renderEvo() {
  const n = parseInt($('evoSel').value) || NUMS[0];
  // tamanho de bloco "redondo" que gere ~12-16 barras
  const size = [50, 100, 200, 250, 500, 1000, 2000].find(s => Math.ceil(N / s) <= 16) || Math.ceil(N / 16);
  const items = [];
  for (let start = 0; start < N; start += size) {
    const end = Math.min(N, start + size); let c = 0;
    for (let i = start; i < end; i++) if (DRAWS[i][2].indexOf(n) !== -1) c++;
    items.push({ label: DRAWS[start][0] + '–' + DRAWS[end - 1][0], val: c, suffix: c + '×' });
  }
  $('evoDesc').innerHTML = `Cada barra é um bloco de <b>${size} concursos</b>. À esquerda, a faixa de concursos; à direita, quantas vezes a dezena <b>${pad(n)}</b> saiu ali (a mais alta em dourado).`;
  $('evoChart').innerHTML = barsRanked(items);
}

/* ================= Gerador ================= */
let weightMode = 'score';
const PRESETS = {
  equilibrada: { mode: 'score', rep: 1, par: 1, soma: 1, faixa: 1, score: 1 },
  repeticao: { mode: 'score', rep: 1, par: 1, soma: 1, faixa: 0, score: 1 },
  quentes: { mode: 'freq', rep: 0, par: 1, soma: 1, faixa: 1, score: 0 },
  frias: { mode: 'atraso', rep: 0, par: 1, soma: 0, faixa: 1, score: 0 },
  afinidade: { mode: 'afinidade', rep: 1, par: 0, soma: 0, faixa: 1, score: 0 },
  aleatorio: { mode: 'uniform', rep: 0, par: 0, soma: 0, faixa: 0, score: 0 },
};
function applyPreset(name) {
  const p = PRESETS[name]; if (!p) return;
  weightMode = p.mode;
  $('fRep').checked = !!p.rep; $('fPar').checked = !!p.par; $('fSoma').checked = !!p.soma; $('fFaixa').checked = !!p.faixa; $('fScore').checked = !!p.score;
}
function baseWeight(n) {
  let w;
  if (weightMode === 'freq') w = freqAll[n]; else if (weightMode === 'atraso') w = atraso[n] + 1;
  else if (weightMode === 'afinidade') w = afinStrength[n]; else if (weightMode === 'uniform') w = 1; else w = score[n];
  w = Math.max(w, 0.001);
  if ($('fScore').checked) w *= (score[n] / 100 + 0.15);
  return w;
}
function sampleWeighted(pool, weights, count) {
  const p = pool.slice(), chosen = [];
  for (let k = 0; k < count && p.length; k++) {
    let total = 0; p.forEach(n => total += weights[n]);
    let r = Math.random() * total, idx = 0;
    for (; idx < p.length; idx++) { r -= weights[p[idx]]; if (r <= 0) break; }
    idx = Math.min(idx, p.length - 1); chosen.push(p[idx]); p.splice(idx, 1);
  }
  return chosen;
}
function buildCandidate(cfg) {
  const allowed = NUMS.filter(n => !excluidas.has(n));
  const fx = [...fixadas].filter(n => !excluidas.has(n)).slice(0, cfg.qtd);
  const fxSet = new Set(fx);
  const w = {}; allowed.forEach(n => w[n] = baseWeight(n));
  const need = cfg.qtd - fx.length;
  let rest = [];
  if (need > 0) {
    if (cfg.rep) {
      const lastPool = lastDraw.filter(n => !excluidas.has(n) && !fxSet.has(n));
      const nonLast = allowed.filter(n => !lastSet.has(n) && !fxSet.has(n));
      const fixedReps = fx.filter(n => lastSet.has(n)).length;
      const target = Math.round(repMean), lo = Math.max(0, target - 1), hi = Math.min(K, target + 1, lastDraw.length);
      let repN = (lo + Math.floor(Math.random() * (hi - lo + 1))) - fixedReps;
      repN = Math.max(0, Math.min(repN, lastPool.length, need));
      const a = sampleWeighted(lastPool, w, repN), aSet = new Set(a);
      const b = sampleWeighted(nonLast.filter(n => !aSet.has(n)), w, need - a.length);
      rest = a.concat(b);
    } else {
      rest = sampleWeighted(allowed.filter(n => !fxSet.has(n)), w, need);
    }
  }
  return fx.concat(rest).sort((a, b) => a - b);
}
function fitScore(game, cfg) {
  let active = 0, ok = 0;
  const pares = game.filter(n => n % 2 === 0).length, soma = game.reduce((a, b) => a + b, 0);
  if (cfg.par) { active++; const t = Math.round(cfg.qtd * EVENS / L.total); if (Math.abs(pares - t) <= 1) ok++; }
  if (cfg.soma) { active++; const scale = cfg.qtd / K; if (soma >= (somaAvg - somaSd) * scale && soma <= (somaAvg + somaSd) * scale) ok++; }
  if (cfg.faixa) { active++; const fc = faixaDefs.map(([a, b]) => game.filter(n => n >= a && n <= b).length); if (Math.max(...fc) - Math.min(...fc) <= 2) ok++; }
  return { active, ok };
}
function generateOne(cfg) {
  let best = null, bestOk = -1;
  for (let t = 0; t < 300; t++) { const g = buildCandidate(cfg); const { active, ok } = fitScore(g, cfg); if (ok > bestOk) { bestOk = ok; best = g; } if (ok === active) return g; }
  return best;
}
// Geração rápida (surpresinha / por data)
function hashStr(s) { let h = 1779033703 ^ s.length; for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; } return h >>> 0; }
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function quickPick(count, seedStr) {
  const rnd = seedStr ? mulberry32(hashStr(seedStr)) : Math.random;
  const pool = NUMS.slice(), g = [];
  for (let k = 0; k < count && pool.length; k++) g.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return g.sort((a, b) => a - b);
}
function renderOneGame(game, titulo) {
  const m = gameMeta(game);
  $('genResults').innerHTML = `<div class="game"><div class="ghead"><span class="gtitle">${titulo}</span><span class="tagm">Score médio <b>${m.avgScore.toFixed(0)}</b></span></div>
    <div class="balls">${game.map(n => ball(n, 'sm')).join('')}</div>
    <div class="gmeta"><span class="tagm">Soma <b>${m.soma}</b></span><span class="tagm">${m.pares}P / ${m.impares}I</span><span class="tagm">Faixas ${m.fc.join('-')}</span></div></div>`;
  $('genResults').appendChild(exportBar(titulo + ' — ' + L.nome, [game], KEY + '-jogo', true));
}
function gameMeta(game) {
  const pares = game.filter(n => n % 2 === 0).length;
  return { pares, impares: game.length - pares, soma: game.reduce((a, b) => a + b, 0), rep: game.filter(n => lastSet.has(n)).length, fc: faixaDefs.map(([a, b]) => game.filter(n => n >= a && n <= b).length), avgScore: game.reduce((a, n) => a + score[n], 0) / game.length };
}

/* ================= Exportar ================= */
function gamesToCSV(games) {
  const mx = Math.max(...games.map(g => g.length));
  const head = 'Jogo,' + Array.from({ length: mx }, (_, i) => 'D' + (i + 1)).join(',');
  return head + '\n' + games.map((g, i) => ['Jogo ' + (i + 1), ...g.map(pad)].join(',')).join('\n');
}
function downloadCSV(name, csv) {
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function printGames(title, games) {
  const w = window.open('', '_blank');
  if (!w) { avisar('Seu navegador bloqueou a janela do PDF. Permita pop-ups para este site e tente de novo.', 'Pop-up bloqueado'); return; }
  const rows = games.map((g, i) => `<tr><td>${i + 1}</td><td>${g.map(pad).join(' &nbsp; ')}</td></tr>`).join('');
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title><style>
    body{font-family:Arial,sans-serif;padding:26px;color:#161022;}h1{font-size:19px;margin:0 0 2px;color:${L.cor};}
    .meta{color:#666;font-size:13px;margin:0 0 16px;}table{border-collapse:collapse;width:100%;font-size:14px;}
    td{border:1px solid #ddd;padding:7px 10px;letter-spacing:.5px;}td:first-child{width:44px;color:#888;text-align:center;font-weight:bold;}
    .foot{margin-top:18px;color:#888;font-size:11px;}button{margin-top:18px;padding:10px 18px;font-size:14px;background:${L.cor};color:#fff;border:none;border-radius:8px;cursor:pointer;}
    @media print{button{display:none;}}</style></head><body>
    <h1>${title}</h1><p class="meta">Loto+Facil · ${L.nome} · ${games.length} jogos · ${new Date().toLocaleDateString('pt-BR')}</p>
    <table>${rows}</table><p class="foot">Ferramenta estatística e educativa — não garante resultado.</p>
    <button onclick="window.print()">Imprimir / Salvar PDF</button></body></html>`);
  w.document.close();
}
const APP_URL = 'https://lotomaisfacil.criarsolucoesia.com/';
// leva as dezenas dos jogos gerados para o modo Fechamento (bolão = união das dezenas)
function copyToFechamento(games) {
  $('gerToggle').querySelector('[data-mode="fechamento"]').click();
  const flat = games.reduce((a, g) => a.concat(g), []);
  const uni = [...new Set(flat)];
  let pool;
  if (uni.length > L.fechMax) {
    const freq = {}; flat.forEach(n => freq[n] = (freq[n] || 0) + 1);
    pool = uni.sort((a, b) => (freq[b] - freq[a]) || (a - b)).slice(0, L.fechMax).sort((a, b) => a - b);
  } else pool = uni.sort((a, b) => a - b);
  selFech.clear(); selFechFix.clear();
  const cells = $('fechPicker').children;
  Array.from(cells).forEach(c => c.classList.remove('sel', 'fixg'));
  pool.forEach(n => { const idx = NUMS.indexOf(n); if (idx >= 0 && cells[idx]) { selFech.add(n); cells[idx].classList.add('sel'); } });
  fechMsg();
  let aviso;
  if (uni.length > L.fechMax) aviso = `Peguei as <b>${L.fechMax}</b> dezenas mais presentes nos jogos (o bolão do fechamento vai até ${L.fechMax}).`;
  else if (pool.length < K + 1) aviso = `Bolão de <b>${pool.length}</b> dezenas — adicione mais ${K + 1 - pool.length} (mínimo ${K + 1}) para poder fechar.`;
  else aviso = `Bolão de <b>${pool.length}</b> dezenas pronto! Escolha a garantia e toque em "Gerar fechamento".`;
  $('fechResult').innerHTML = `<div class="note">${aviso}</div>`;
  $('fechMode').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function waText(title, games) {
  const linhas = games.map((g, i) => (games.length > 1 ? 'Jogo ' + (i + 1) + ': ' : '') + g.map(pad).join(' '));
  return `🍀 ${title}\n\n${linhas.join('\n')}\n\nGerado no Loto+Facil:\n${APP_URL}`;
}
// Compartilhar: usa a folha nativa do aparelho (navigator.share) quando houver
// (manda pra qualquer app), senão cai pro WhatsApp. Mantém a mesma mensagem.
function compartilhar(mensagem) {
  if (navigator.share) { navigator.share({ text: mensagem }).catch(() => {}); return; }
  window.open('https://wa.me/?text=' + encodeURIComponent(mensagem), '_blank');
}
function shareWhatsApp(title, games) {
  compartilhar(waText(title, games));
}
function exportBar(title, games, baseName, fechavel) {
  const bar = document.createElement('div'); bar.className = 'chips'; bar.style.marginTop = '12px';
  const mk = (txt, fn) => { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = txt; b.addEventListener('click', () => fn(b)); return b; };
  if (fechavel && L.fechamento !== false) bar.append(mk('🎯 Montar fechamento', () => {
    const picks = $('genResults').querySelectorAll('.fechpick');
    let escolhidos = games;
    if (picks.length) { // vários jogos gerados: usa só os marcados
      escolhidos = [];
      picks.forEach(cb => { if (cb.checked) { const i = +cb.dataset.i; if (games[i]) escolhidos.push(games[i]); } });
      if (!escolhidos.length) {
        const h = $('fechPickHint');
        if (h) { h.innerHTML = '⚠️ Marque pelo menos <b>um jogo</b> para enviar ao fechamento.'; h.style.color = 'var(--red)'; h.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        return;
      }
    }
    copyToFechamento(escolhidos);
  }));
  const salvar = mk('⭐ Salvar em Meus jogos', () => {
    if (bar.querySelector('.saveform') || salvar.disabled) return;
    const form = document.createElement('div'); form.className = 'saveform';
    form.style.cssText = 'display:flex;gap:6px;margin-top:8px;flex-basis:100%;width:100%;';
    const inp = document.createElement('input'); inp.type = 'text'; inp.maxLength = 40;
    inp.placeholder = games.length > 1 ? 'nome do carrinho (opcional)' : 'nome do jogo (opcional)';
    inp.style.cssText = 'flex:1;margin-top:0;';
    const ok = document.createElement('button'); ok.className = 'btn'; ok.type = 'button'; ok.textContent = 'Salvar'; ok.style.cssText = 'width:auto;padding:8px 14px;flex:none;';
    const doSave = () => { addMeusGames(games.map(g => g.slice()), inp.value.trim()); salvar.textContent = '✓ Salvos'; salvar.disabled = true; form.remove(); };
    ok.addEventListener('click', doSave);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') doSave(); });
    form.append(inp, ok); bar.appendChild(form); inp.focus();
  });
  bar.append(
    mk('📲 Modo apostar', () => abrirModoApostar(games, title)),
    mk('📱 WhatsApp', () => shareWhatsApp(title, games)),
    mk('⬇ Baixar CSV', () => downloadCSV(baseName + '.csv', gamesToCSV(games))),
    mk('🖨 PDF / Imprimir', () => printGames(title, games)),
    salvar
  );
  return bar;
}
/* ================= Modo apostar (um jogo por vez) ================= */
let apostarJogos = [], apostarIdx = 0, apostarFeitos = new Set(), apostarKey = '';
function abrirModoApostar(games, titulo) {
  if (!games || !games.length) return;
  apostarJogos = games.map(g => g.slice().sort((a, b) => a - b));
  apostarKey = 'lotomais-apostar-' + hashStr(KEY + '|' + apostarJogos.map(g => g.join('-')).join('|'));
  apostarFeitos = new Set();
  try { JSON.parse(localStorage.getItem(apostarKey) || '[]').forEach(i => apostarFeitos.add(i)); } catch (e) {}
  apostarIdx = apostarJogos.findIndex((_, i) => !apostarFeitos.has(i)); if (apostarIdx < 0) apostarIdx = 0;
  $('apostarTitulo').textContent = '📲 ' + (titulo || 'Modo apostar');
  renderApostar();
  $('apostarModal').style.display = 'flex'; document.body.style.overflow = 'hidden';
}
function salvarApostarFeitos() { try { localStorage.setItem(apostarKey, JSON.stringify([...apostarFeitos])); } catch (e) {} }
function renderApostar() {
  const body = $('apostarBody'); if (!body) return;
  const N = apostarJogos.length, g = apostarJogos[apostarIdx], feito = apostarFeitos.has(apostarIdx), feitos = apostarFeitos.size, set = new Set(g);
  const grid = NUMS.map(n => `<div class="pcell${set.has(n) ? ' sel' : ''}" style="cursor:default;pointer-events:none;">${pad(n)}</div>`).join('');
  body.innerHTML = `
    <div style="text-align:center;margin:8px 0 2px;">
      <div style="font-weight:800;font-size:18px;">Jogo ${apostarIdx + 1} <span style="color:var(--muted);font-weight:600;">de ${N}</span> ${feito ? '<span style="color:var(--green);">✓</span>' : ''}</div>
      <div class="sub" style="margin-top:2px;">${feitos} de ${N} já apostados</div>
    </div>
    <div class="picker" style="grid-template-columns:repeat(${L.cols},1fr);max-width:${L.cols > 5 ? '380' : '300'}px;margin:14px auto 10px;">${grid}</div>
    <div style="text-align:center;font-weight:800;letter-spacing:1px;font-size:16px;margin-bottom:4px;">${g.map(pad).join('  ')}</div>
    <div class="sub" style="text-align:center;margin-bottom:16px;">Marque estas dezenas no app da Caixa e confirme a aposta.</div>
    <button class="btn" id="apFeito"${feito ? ' style="background:var(--surface-2);color:var(--ink-soft);"' : ''}>${feito ? '↩ Desmarcar' : '✓ Já apostei este'}</button>
    <div style="display:flex;gap:8px;margin-top:10px;">
      <button class="btn sec" id="apPrev" style="flex:1;"${apostarIdx === 0 ? ' disabled' : ''}>⬅ Anterior</button>
      <button class="btn sec" id="apNext" style="flex:1;"${apostarIdx === N - 1 ? ' disabled' : ''}>Próximo ➡</button>
    </div>
    ${feitos === N ? '<div class="note" style="margin-top:14px;border-color:var(--green);color:var(--green);text-align:center;">🎉 Todos os jogos apostados! Boa sorte!</div>' : ''}`;
  $('apFeito').addEventListener('click', () => {
    if (apostarFeitos.has(apostarIdx)) apostarFeitos.delete(apostarIdx);
    else { apostarFeitos.add(apostarIdx); if (apostarIdx < N - 1) apostarIdx++; }
    salvarApostarFeitos(); renderApostar();
  });
  $('apPrev').addEventListener('click', () => { if (apostarIdx > 0) { apostarIdx--; renderApostar(); } });
  $('apNext').addEventListener('click', () => { if (apostarIdx < N - 1) { apostarIdx++; renderApostar(); } });
}
function fecharApostar() { $('apostarModal').style.display = 'none'; document.body.style.overflow = ''; }

/* ================= Fechamento ================= */
function combosIdx(m, k) {
  const res = [], idx = Array.from({ length: k }, (_, i) => i);
  if (k > m) return res;
  while (true) {
    res.push(idx.slice());
    let i = k - 1; while (i >= 0 && idx[i] === m - k + i) i--;
    if (i < 0) break;
    idx[i]++; for (let j = i + 1; j < k; j++) idx[j] = idx[j - 1] + 1;
  }
  return res;
}
function maskOf(pos) { let mk = 0; pos.forEach(p => mk |= (1 << p)); return mk; }
function popcount(x) { let c = 0; while (x) { x &= x - 1; c++; } return c; }
function binom(n, k) { if (k < 0 || k > n) return 0; k = Math.min(k, n - k); let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return Math.round(r); }
// Fechamento genérico: bolão "pool", jogos de tamanho "kSub", garantindo "P" pontos.
function fecharPool(pool, kSub, P) {
  const m = pool.length, gamesPos = combosIdx(m, kSub), masks = gamesPos.map(maskOf), U = masks.length;
  if (P >= kSub) return { games: gamesPos, total: U };
  const maxDiff = kSub - P, idxOf = new Map(); masks.forEach((mk, i) => idxOf.set(mk, i));
  const cover = new Array(U);
  for (let g = 0; g < U; g++) {
    const inBits = [], outBits = [];
    for (let p = 0; p < m; p++) ((masks[g] >> p) & 1 ? inBits : outBits).push(p);
    const covered = new Set([g]);
    for (let d = 1; d <= maxDiff; d++) {
      const remC = combosIdx(kSub, d), addC = combosIdx(outBits.length, d);
      remC.forEach(rc => addC.forEach(ac => { let mk = masks[g]; rc.forEach(r => mk &= ~(1 << inBits[r])); ac.forEach(a => mk |= (1 << outBits[a])); const wi = idxOf.get(mk); if (wi !== undefined) covered.add(wi); }));
    }
    cover[g] = Array.from(covered);
  }
  const uncovered = new Uint8Array(U).fill(1); let remaining = U; const sol = [];
  while (remaining > 0) {
    let bestG = -1, bestC = -1;
    for (let g = 0; g < U; g++) { let c = 0; const cl = cover[g]; for (let x = 0; x < cl.length; x++) if (uncovered[cl[x]]) c++; if (c > bestC) { bestC = c; bestG = g; } }
    const cl = cover[bestG]; for (let x = 0; x < cl.length; x++) if (uncovered[cl[x]]) { uncovered[cl[x]] = 0; remaining--; }
    sol.push(bestG);
  }
  return { games: sol.map(g => gamesPos[g]), total: U };
}
function fechamento(pool, P) { return fecharPool(pool, K, P); }
// Fechamento com dezenas fixas: fecha só o pool variável e prende as fixas em todos os jogos.
function calcularFech(pool, fixas, P) {
  const fixSet = new Set(fixas), V = pool.filter(n => !fixSet.has(n)), F = fixas.length, kSub = K - F;
  const pSub = Math.max(0, Math.min(kSub, P - F));
  const r = fecharPool(V, kSub, pSub);
  const gamesNums = r.games.map(pos => fixas.concat(pos.map(p => V[p])).sort((a, b) => a - b));
  const ok = pSub >= kSub ? true : verifyGuarantee(r.games.map(maskOf), combosIdx(V.length, kSub).map(maskOf), pSub);
  return { gamesNums, ok, F, V, kSub, pSub };
}
function fechPesado(mv, kSub, pSub) {
  if (pSub >= kSub) return binom(mv, kSub) > 3e7;
  const maxDiff = kSub - pSub; let cov = 0; for (let d = 0; d <= maxDiff; d++) cov += binom(kSub, d) * binom(mv - kSub, d);
  return binom(mv, kSub) * cov > 3e7;
}
// #4 — jogo "equilibrado": pares/ímpares perto do meio e soma perto da média do histórico.
function equilibrado(g) {
  const pares = g.filter(n => n % 2 === 0).length, soma = g.reduce((a, b) => a + b, 0);
  const pOk = pares >= Math.floor(K / 2) - 1 && pares <= Math.ceil(K / 2) + 1;
  const sOk = !somaSd || Math.abs(soma - somaAvg) <= somaSd * 1.2;
  return pOk && sOk;
}
function verifyGuarantee(gm, allW, P) {
  for (let i = 0; i < allW.length; i++) { let ok = false; for (let j = 0; j < gm.length; j++) if (popcount(gm[j] & allW[i]) >= P) { ok = true; break; } if (!ok) return false; }
  return true;
}
function brl(v) { return 'R$ ' + v.toFixed(2).replace('.', ','); }

/* ================= Monte Carlo ================= */
function randomPick(count) {
  const pool = NUMS.slice(), g = [];
  for (let k = 0; k < count && pool.length; k++) g.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return g;
}

/* ================= Backtest ================= */
function runBacktest(weights, topK, range) {
  const minHist = 100, startTest = range > 0 ? Math.max(minHist, N - range) : minHist;
  const hist = {}, lastIdx = {}, repC = {}, afinStr = {};
  NUMS.forEach(n => { hist[n] = 0; lastIdx[n] = -1; repC[n] = 0; afinStr[n] = 0; });
  const win = { 20: {}, 50: {}, 100: {} }; [20, 50, 100].forEach(w => NUMS.forEach(n => win[w][n] = 0));
  const hits = Array(K + 1).fill(0); let sum = 0, tests = 0, maxHit = 0;
  for (let i = 0; i < N; i++) {
    if (i >= startTest) {
      const sig = { curta: {}, media: {}, hist: {}, atraso: {}, repRate: {}, afin: {}, tend: {} };
      const c20 = Math.min(20, i), c100 = Math.min(100, i);
      NUMS.forEach(n => { sig.curta[n] = win[20][n]; sig.media[n] = win[50][n]; sig.hist[n] = hist[n]; sig.atraso[n] = (i - 1) - lastIdx[n]; sig.repRate[n] = hist[n] ? repC[n] / hist[n] : 0; sig.afin[n] = afinStr[n]; sig.tend[n] = (win[20][n] / c20) - (win[100][n] / c100); });
      const s = scoreFrom(sig, weights), picks = new Set([...NUMS].sort((a, b) => s[b] - s[a]).slice(0, topK));
      const h = DRAWS[i][2].filter(n => picks.has(n)).length; hits[h]++; sum += h; tests++; if (h > maxHit) maxHit = h;
    }
    const d = DRAWS[i][2];
    if (i > 0) { const prev = new Set(DRAWS[i - 1][2]); d.forEach(n => { if (prev.has(n)) repC[n]++; }); }
    d.forEach(n => { hist[n]++; lastIdx[n] = i; });
    for (let a = 0; a < d.length; a++) for (let b = a + 1; b < d.length; b++) { afinStr[d[a]]++; afinStr[d[b]]++; }
    [20, 50, 100].forEach(w => { d.forEach(n => win[w][n]++); const out = i - w; if (out >= 0) DRAWS[out][2].forEach(n => win[w][n]--); });
  }
  return { tests, avg: tests ? sum / tests : 0, maxHit, hits };
}

/* ================= Pickers (rebuild por loteria) ================= */
const selConferir = new Set(), selMeus = new Set(), selFech = new Set(), selEstFix = new Set(), selFechFix = new Set();
function buildPicker(container, set, maxFn, onChange) {
  container.innerHTML = ''; set.clear();
  container.style.gridTemplateColumns = `repeat(${L.cols},1fr)`;
  container.style.maxWidth = L.cols > 5 ? '480px' : '320px';
  NUMS.forEach(n => {
    const c = document.createElement('div'); c.className = 'pcell'; c.textContent = pad(n);
    c.addEventListener('click', () => {
      if (set.has(n)) { set.delete(n); c.classList.remove('sel'); }
      else if (set.size < maxFn()) { set.add(n); c.classList.add('sel'); }
      onChange();
    });
    container.appendChild(c);
  });
  onChange();
}
function conferirMsg() { $('pickMsg').textContent = `${selConferir.size} dezena(s) · escolha de ${L.apostaMin} a ${L.apostaMax}`; }
function meusMsg() { $('meusPickMsg').textContent = `${selMeus.size} dezena(s) selecionada(s) · ${L.apostaMin} a ${L.apostaMax}`; }
function fechMsg() { $('fechMsg').innerHTML = `${selFech.size} dezena(s)${selFechFix.size ? ` · <b style="color:var(--gold);">${selFechFix.size} fixa(s)</b>` : ''} · escolha de ${K + 1} a ${L.fechMax}`; }
// Picker do fechamento com 3 estados: neutro → bolão (azul) → fixa (dourada, entra em todos os jogos).
function buildFechPicker() {
  const box = $('fechPicker'); box.innerHTML = ''; selFech.clear(); selFechFix.clear();
  box.style.gridTemplateColumns = `repeat(${L.cols},1fr)`;
  box.style.maxWidth = L.cols > 5 ? '480px' : '320px';
  NUMS.forEach(n => {
    const c = document.createElement('div'); c.className = 'pcell'; c.textContent = pad(n);
    c.addEventListener('click', () => {
      if (selFechFix.has(n)) { selFechFix.delete(n); selFech.delete(n); c.classList.remove('fixg', 'sel'); }        // fixa → neutro
      else if (selFech.has(n)) { selFechFix.add(n); c.classList.add('fixg'); c.classList.remove('sel'); }            // bolão → fixa
      else if (selFech.size < L.fechMax) { selFech.add(n); c.classList.add('sel'); }                                 // neutro → bolão
      fechMsg();
    });
    box.appendChild(c);
  });
  fechMsg();
}

/* ===== Estratégia por grupos (quentes × frias) + dezenas fixas ===== */
function pickN(arr, n) { const c = arr.slice(), r = []; for (let i = 0; i < n && c.length; i++) r.push(c.splice(Math.floor(Math.random() * c.length), 1)[0]); return r; }
function estFixMax() { return Math.max(0, Math.min(K - 1, 6)); }
function estFixMsg() { if ($('estFixMsg')) $('estFixMsg').textContent = `${selEstFix.size} fixa(s) · até ${estFixMax()}`; }
function estGrupos() {
  const w = parseInt($('estJanela').value) || 30;
  const { f } = freqWindow(w);
  const pool = NUMS.filter(n => !selEstFix.has(n));
  const ordenado = pool.slice().sort((a, b) => (f[b] - f[a]) || (a - b));
  const gtam = Math.min(9, Math.max(1, Math.floor(pool.length / 2)));
  return { f, A: ordenado.slice(0, gtam), B: ordenado.slice(pool.length - gtam), gtam, w };
}
function refreshEstComp() {
  if (!$('estCompMsg')) return;
  const nf = selEstFix.size, restante = K - nf, aA = parseInt($('estQtdA').value) || 0, aB = restante - aA;
  const ok = (aA + aB + nf === K) && aA >= 0 && aB >= 0;
  $('estCompMsg').innerHTML = `Cada jogo: 🔥 <b>${aA}</b> de A + ❄️ <b>${Math.max(0, aB)}</b> de B + 📌 <b>${nf}</b> fixa(s) = <b>${aA + Math.max(0, aB) + nf}</b> dezenas`
    + (ok ? '' : ` <span style="color:var(--red);">(precisa somar ${K})</span>`);
}
function refreshEst() {
  if (!$('estGrupos')) return;
  const { f, A, B, gtam, w } = estGrupos();
  const chip = (n, bg, cor) => `<span class="tagm" style="border-color:transparent;background:${bg};color:${cor};">${pad(n)}<b style="margin-left:5px;opacity:.8;">${f[n]}</b></span>`;
  $('estGrupos').innerHTML = `<div class="card">
    <div style="font-weight:800;margin-bottom:7px;">🔥 Grupo A — ${gtam} mais quentes <span class="hint">nº = vezes que saiu em ${w === 0 ? 'todos' : w} concursos</span></div>
    <div class="chips">${A.map(n => chip(n, 'color-mix(in srgb,var(--red) 13%,transparent)', 'var(--red)')).join('')}</div>
    <div style="font-weight:800;margin:13px 0 7px;">❄️ Grupo B — ${gtam} mais frias</div>
    <div class="chips">${B.map(n => chip(n, 'color-mix(in srgb,var(--violet) 13%,transparent)', 'var(--violet)')).join('')}</div>
  </div>`;
  const nf = selEstFix.size, restante = K - nf;
  const minA = Math.max(0, restante - gtam), maxA = Math.min(gtam, restante), vals = [];
  for (let a = minA; a <= maxA; a++) vals.push(a);
  const cur = parseInt($('estQtdA').value);
  const def = (cur >= minA && cur <= maxA) ? cur : Math.min(maxA, Math.ceil(restante / 2));
  $('estQtdA').innerHTML = vals.length ? options(vals, def) : '<option value="0">—</option>';
  refreshEstComp();
}
// Variante diversificada: cobre todas as dezenas, equilibra pares/ímpares e faixas, controla repetição entre vizinhos.
function gerarDiversificado(count) {
  const fix = [...selEstFix], pool = NUMS.filter(n => !selEstFix.has(n));
  const uso = {}; NUMS.forEach(n => uso[n] = 0);
  const perFaixa = K / faixaDefs.length, jogos = [];
  for (let i = 0; i < count; i++) {
    const jogo = new Set(fix), prev = i > 0 ? new Set(jogos[i - 1]) : null;
    const overlapAlvo = Math.round((K - fix.length) * 0.5);
    const faixaCount = faixaDefs.map(([a, b]) => [...jogo].filter(n => n >= a && n <= b).length);
    let pares = [...jogo].filter(n => n % 2 === 0).length, overlap = 0;
    while (jogo.size < K) {
      let best = null, bestScore = -Infinity;
      for (const n of pool) {
        if (jogo.has(n)) continue;
        const fi = faixaDefs.findIndex(([a, b]) => n >= a && n <= b), even = n % 2 === 0, impares = jogo.size - pares;
        let s = -uso[n] * 3;                                   // cobertura: prioriza as menos usadas
        if (faixaCount[fi] >= Math.ceil(perFaixa)) s -= 4;     // não estoura a faixa
        s += even ? (pares <= impares ? 1 : -1) : (impares <= pares ? 1 : -1); // equilíbrio par/ímpar
        if (prev && prev.has(n)) s += overlap < overlapAlvo ? 2 : -2;          // repetição controlada
        s += Math.random() * 1.5;                              // variedade
        if (s > bestScore) { bestScore = s; best = { n, fi }; }
      }
      if (!best) break;
      jogo.add(best.n); uso[best.n]++; faixaCount[best.fi]++;
      if (best.n % 2 === 0) pares++;
      if (prev && prev.has(best.n)) overlap++;
    }
    jogos.push([...jogo].sort((a, b) => a - b));
  }
  return jogos;
}
function renderEstJogos(out, resumo) {
  const html = out.map((g, i) => { const m = gameMeta(g); return `<div class="game"><div class="ghead"><span class="gtitle">Jogo ${i + 1}</span><span class="tagm">Score médio <b>${m.avgScore.toFixed(0)}</b></span></div>
    <div class="balls">${g.map(n => ball(n, selEstFix.has(n) ? 'sm gold' : 'sm')).join('')}</div>
    <div class="gmeta"><span class="tagm">Soma <b>${m.soma}</b></span><span class="tagm">${m.pares}P / ${m.impares}I</span><span class="tagm">Faixas ${m.fc.join('-')}</span></div></div>`; }).join('');
  $('estResult').innerHTML = resumo + html;
  const bar = exportBar('Jogos por grupos — ' + L.nome, out, KEY + '-grupos', false);
  if (L.fechamento !== false) {
    const mk = document.createElement('button'); mk.className = 'chip'; mk.type = 'button'; mk.textContent = '🎯 Montar fechamento com estes jogos';
    mk.addEventListener('click', () => copyToFechamento(out));
    bar.insertBefore(mk, bar.firstChild);
  }
  $('estResult').appendChild(bar);
}

// grid de dezenas fixas/excluídas do gerador (toque cicla: neutro -> fixa -> excluída)
const fixadas = new Set(), excluidas = new Set();
function buildFixGrid() {
  const box = $('fixPicker'); box.innerHTML = ''; fixadas.clear(); excluidas.clear();
  box.style.gridTemplateColumns = `repeat(${L.cols},1fr)`;
  box.style.maxWidth = L.cols > 5 ? '480px' : '320px';
  NUMS.forEach(n => {
    const c = document.createElement('div'); c.className = 'pcell'; c.textContent = pad(n);
    c.addEventListener('click', () => {
      if (fixadas.has(n)) { fixadas.delete(n); excluidas.add(n); c.classList.remove('fixa'); c.classList.add('excl'); }
      else if (excluidas.has(n)) { excluidas.delete(n); c.classList.remove('excl'); }
      else { fixadas.add(n); c.classList.add('fixa'); }
    });
    box.appendChild(c);
  });
}

/* ================= Meus jogos ================= */
let meusJogos = []; // apostas da loteria ATUAL (usado para adicionar/salvar)
function jogosKey(k) { return 'lotomais-jogos-' + k; }
function loadMeusFor(k) { try { return JSON.parse(localStorage.getItem(jogosKey(k)) || '[]'); } catch (e) { return []; } }
function saveMeusFor(k, arr) { try { localStorage.setItem(jogosKey(k), JSON.stringify(arr)); } catch (e) {} }
function loadMeus() { return loadMeusFor(KEY); }
function saveMeus() { saveMeusFor(KEY, meusJogos); }
function addMeusGames(arr, nome, mes) {
  const now = Date.now(), alvo = DRAWS[N - 1][0] + 1, cart = 'c' + now;
  const novos = arr.map((nums, i) => { const g = { id: now + '-' + i + '-' + Math.random().toString(36).slice(2, 6), nums, created: now, alvo, cart, nome: nome || '' }; if (mes) g.mes = mes; return g; });
  novos.forEach(j => meusJogos.push(j));
  saveMeus(); renderMeus();
  enviarJogosNuvem(KEY, novos);
}
function deleteCart(k, cartKey) {
  const arr = loadMeusFor(k), ids = arr.filter(j => (j.cart || j.id) === cartKey).map(j => j.id);
  saveMeusFor(k, arr.filter(j => (j.cart || j.id) !== cartKey)); if (k === KEY) meusJogos = loadMeus(); renderMeus();
  removerJogosNuvem(ids);
}
function shareCart(k, cartKey) {
  const grp = loadMeusFor(k).filter(j => (j.cart || j.id) === cartKey);
  const nome = (grp[0] && grp[0].nome) || 'Meus jogos';
  shareWhatsApp(nome + ' — ' + LOTERIAS[k].nome, grp.map(j => j.nums));
}
function deleteGame(k, id) { saveMeusFor(k, loadMeusFor(k).filter(j => j.id !== id)); if (k === KEY) meusJogos = loadMeus(); renderMeus(); removerJogosNuvem([id]); }
async function renameCart(k, cartKey) {
  const arr = loadMeusFor(k), cur = arr.find(j => (j.cart || j.id) === cartKey);
  const novo = await perguntar('Nome do carrinho:', (cur && cur.nome) || '', { titulo: 'Renomear carrinho' });
  if (novo === null) return;
  const ids = [];
  arr.forEach(j => { if ((j.cart || j.id) === cartKey) { j.nome = novo.trim(); ids.push(j.id); } });
  saveMeusFor(k, arr); if (k === KEY) meusJogos = loadMeus(); renderMeus();
  renomearNuvem(ids, novo.trim());
}
// contexto de qualquer loteria (para exibir jogos de todas)
function lotCtx(k) {
  const draws = (window.LOTO_DB && window.LOTO_DB[k] ? window.LOTO_DB[k] : []).slice().sort((a, b) => a[0] - b[0]);
  const last = draws[draws.length - 1];
  return { k, cfg: LOTERIAS[k], draws, last, lastSet: new Set(last ? last[2] : []), prem: (window.LOTO_PREMIOS && window.LOTO_PREMIOS[k]) || null };
}
function histPerfCtx(nums, ctx) {
  const s = new Set(nums); let best = 0, wins = 0; const D = ctx.draws;
  for (let i = 0; i < D.length; i++) { let h = 0; const d = D[i][2]; for (let x = 0; x < d.length; x++) if (s.has(d[x])) h++; if (h > best) best = h; if (ctx.cfg.premios.includes(h)) wins++; }
  return { best, wins, total: D.length };
}
/* ===== Alertas de resultado por jogo jogado (opt-in) ===== */
function alertasMap() { try { return JSON.parse(localStorage.getItem('lotomais-alertas') || '{}'); } catch (e) { return {}; } }
function saveAlertasMap(m) { try { localStorage.setItem('lotomais-alertas', JSON.stringify(m)); } catch (e) {} }
function alertaDe(gid) { return alertasMap()[gid] || null; }
async function pushEndpoint() { try { const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription(); return s ? s.endpoint : null; } catch (e) { return null; } }
async function ligarAlerta(gid, g, recorrente) {
  if (!pushSuportado()) { avisar('Para receber o aviso, primeiro ligue as notificações em 👤 Minha conta.', 'Avisos por notificação'); return; }
  let ep = await pushEndpoint();
  if (!ep) { await ativarPush(); ep = await pushEndpoint(); }
  if (!ep) { avisar('Não consegui ligar os avisos neste aparelho. Ative as notificações em 👤 Minha conta e tente de novo.', 'Avisos por notificação'); return; }
  const jogos = g.jogos.map(j => j.nums.slice());
  const nome = g.nome || (g.jogos.length > 1 ? 'Bolão' : 'Jogo salvo');
  const alvo = recorrente ? null : ((g.ctx.last && g.ctx.last[0] ? g.ctx.last[0] : 0) + 1);
  try {
    const { data, error } = await SB.rpc('salvar_alerta', { p_endpoint: ep, p_loteria: g.k, p_jogos: jogos, p_mes: (g.jogos[0].mes || null), p_nome: nome, p_recorrente: recorrente, p_concurso_alvo: alvo });
    if (error) throw error;
    const m = alertasMap(); m[gid] = { id: data, recorrente }; saveAlertasMap(m);
    renderMeus();
  } catch (e) { avisar('Não consegui ligar o aviso agora. Tente de novo em instantes.', 'Avisos por notificação'); }
}
async function desligarAlerta(gid) {
  const a = alertaDe(gid); if (!a) return;
  const ep = await pushEndpoint();
  try { await SB.rpc('remover_alerta', { p_id: a.id, p_endpoint: ep }); } catch (e) {}
  const m = alertasMap(); delete m[gid]; saveAlertasMap(m);
  renderMeus();
}
function toggleAlerta(gid, g, btn) {
  if (!g) return;
  if (alertaDe(gid)) { desligarAlerta(gid); return; }
  const card = btn.closest('.game'); if (!card) return;
  if (card.querySelector('.alertmenu')) { card.querySelector('.alertmenu').remove(); return; }
  const menu = document.createElement('div'); menu.className = 'alertmenu';
  menu.style.cssText = 'margin-top:8px;padding:10px;border:1px dashed var(--line);border-radius:10px;background:color-mix(in srgb,var(--violet) 6%,transparent);';
  menu.innerHTML = '<div class="sub" style="margin:0 0 8px;">🔔 Avisar quando sair o resultado — <b>marque só se você vai jogar</b> estas dezenas:</div>';
  const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
  const b1 = document.createElement('button'); b1.className = 'chip'; b1.type = 'button'; b1.textContent = '🔔 Só o próximo sorteio';
  const b2 = document.createElement('button'); b2.className = 'chip'; b2.type = 'button'; b2.textContent = '🔁 Sempre (teimosinha)';
  const bx = document.createElement('button'); bx.className = 'chip'; bx.type = 'button'; bx.textContent = 'cancelar';
  b1.addEventListener('click', () => { menu.remove(); ligarAlerta(gid, g, false); });
  b2.addEventListener('click', () => { menu.remove(); ligarAlerta(gid, g, true); });
  bx.addEventListener('click', () => menu.remove());
  row.append(b1, b2, bx); menu.appendChild(row); card.appendChild(menu);
}
function renderMeus() {
  const filtro = $('meusFiltro') ? $('meusFiltro').value : '';
  const ordem = $('meusOrdem') ? $('meusOrdem').value : 'rec';
  const showLot = filtro === 'todas';
  const keys = filtro === 'todas' ? Object.keys(LOTERIAS) : [filtro || KEY];
  // agrupar por carrinho
  const groups = {};
  keys.forEach(k => {
    const ctx = lotCtx(k); if (!ctx.last) return;
    loadMeusFor(k).forEach(j => {
      const gid = k + '|' + (j.cart || j.id);
      (groups[gid] = groups[gid] || { gid, k, ctx, nome: j.nome || '', created: j.created, jogos: [] }).jogos.push(j);
    });
  });
  const arr = Object.values(groups);
  const totalJogos = arr.reduce((s, g) => s + g.jogos.length, 0);
  $('meusCount').textContent = totalJogos ? `${totalJogos} jogo(s) · ${arr.length} carrinho(s)` : '';
  if (!arr.length) { $('meusList').innerHTML = `<div class="note">Nenhuma aposta ${filtro === 'todas' ? 'salva ainda' : 'para esta loteria'}. Adicione acima, ou use o botão ⭐ nos jogos gerados.</div>`; return; }
  arr.forEach(g => {
    g.bestLast = 0; g.winLast = false;
    g.jogos.forEach(j => { const h = j.nums.filter(n => g.ctx.lastSet.has(n)).length; j._hits = h; if (h > g.bestLast) g.bestLast = h; if (g.ctx.cfg.premios.includes(h)) g.winLast = true; });
    let bh = 0, wc = 0; g.jogos.forEach(j => { const p = histPerfCtx(j.nums, g.ctx); if (p.best > bh) bh = p.best; wc += p.wins; });
    g.bestHist = bh; g.winsHist = wc;
  });
  arr.sort(ordem === 'best' ? (a, b) => b.bestHist - a.bestHist || b.created - a.created : (a, b) => b.created - a.created);
  $('meusList').innerHTML = arr.map(g => {
    const dt = new Date(g.created).toLocaleDateString('pt-BR');
    const titulo = g.nome ? g.nome : (g.jogos.length > 1 ? 'Bolão' : 'Jogo salvo');
    const alvoTxt = g.jogos[0].alvo ? ` · 🎯 #${g.jogos[0].alvo}` : '';
    const lotLabel = showLot ? `<span class="tagm" style="background:color-mix(in srgb,var(--violet) 14%,transparent);color:var(--violet);border-color:transparent;margin-bottom:8px;display:inline-block;">${g.ctx.cfg.nome}</span>` : '';
    const multi = g.jogos.length > 1;
    const al = alertaDe(g.gid);
    const fechCapable = g.ctx.cfg.fechamento !== false;
    const jogosHtml = g.jogos.map((j, idx) => {
      const win = g.ctx.cfg.premios.includes(j._hits);
      const sep = multi && idx < g.jogos.length - 1 ? 'border-bottom:1px solid var(--line);padding-bottom:7px;margin-bottom:7px;' : 'margin-bottom:5px;';
      const fchk = (multi && fechCapable) ? `<input type="checkbox" class="fpick" data-gid="${g.gid}" data-id="${j.id}" title="Marcar para o fechamento" style="width:17px;height:17px;flex:none;margin:0;accent-color:var(--violet);cursor:pointer;">` : '';
      const num = multi ? `<span style="color:var(--muted);font-size:11px;font-weight:700;flex:none;min-width:14px;">${idx + 1}</span>` : '';
      const delG = multi ? `<button class="chip" data-delg="${g.k}|${j.id}" type="button" style="padding:2px 8px;font-size:11px;flex:none;" title="Excluir este jogo">✕</button>` : '';
      const mesOk = j.mes && g.ctx.last && g.ctx.last[3] === j.mes;
      const mesTag = j.mes ? `<span class="tagm" style="flex:none;${mesOk ? 'color:var(--green);border-color:transparent;background:color-mix(in srgb,var(--green) 16%,transparent);' : ''}" title="Mês da Sorte">🗓️ ${j.mes}${mesOk ? ' ✓' : ''}</span>` : '';
      return `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;${sep}">${fchk}${num}<div class="balls" style="flex:1;min-width:60%;">${j.nums.map(n => ball(n, g.ctx.lastSet.has(n) ? 'sm gold' : 'sm')).join('')}</div><span class="tagm" style="${win ? 'color:var(--green);border-color:transparent;background:color-mix(in srgb,var(--green) 16%,transparent);' : ''}">${j._hits}${win ? ' 🏆' : ''}</span>${mesTag}${delG}</div>`;
    }).join('');
    return `<div class="game">
      <div class="ghead"><span class="gtitle">${titulo} · ${g.jogos.length} jogo(s) · ${dt}${alvoTxt}</span><span style="display:flex;gap:6px;"><button class="chip" data-alerta="${g.gid}" type="button" style="padding:4px 10px;${al ? 'background:color-mix(in srgb,var(--green) 16%,transparent);color:var(--green);border-color:transparent;' : ''}" title="${al ? ('Aviso de resultado LIGADO · ' + (al.recorrente ? 'sempre' : 'só o próximo sorteio') + ' — clique para desligar') : 'Avisar do resultado (marque só se você for jogar)'}">🔔${al ? '✓' : ''}</button><button class="chip" data-rename="${g.gid}" type="button" style="padding:4px 10px;" title="Renomear carrinho">✏️</button><button class="chip" data-wac="${g.gid}" type="button" style="padding:4px 10px;" title="Compartilhar no WhatsApp">📱</button><button class="chip" data-delc="${g.gid}" type="button" style="padding:4px 11px;" title="Excluir carrinho">✕</button></span></div>
      ${lotLabel}${jogosHtml}
      <div class="gmeta"><span class="tagm" style="${g.winLast ? 'background:color-mix(in srgb,var(--green) 16%,transparent);color:var(--green);border-color:transparent;' : ''}">#${g.ctx.last[0]}: melhor <b>${g.bestLast}</b>${g.winLast ? ' 🏆' : ''}</span><span class="tagm">histórico: melhor <b>${g.bestHist}</b> · premiou <b>${g.winsHist}×</b></span></div>
      <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;"><button class="chip" data-apostar="${g.gid}" type="button" title="Apostar um jogo por vez">📲 Modo apostar</button>${fechCapable ? `<button class="chip" data-fech="${g.gid}" type="button" title="Enviar ${multi ? 'os jogos marcados' : 'este jogo'} para montar um fechamento">🎯 Montar fechamento${multi ? ' (marcados)' : ''}</button>` : ''}</div>
    </div>`;
  }).join('');
  $('meusList').querySelectorAll('[data-delc]').forEach(b => b.addEventListener('click', () => { const p = b.dataset.delc.split('|'); deleteCart(p[0], p[1]); }));
  $('meusList').querySelectorAll('[data-wac]').forEach(b => b.addEventListener('click', () => { const p = b.dataset.wac.split('|'); shareCart(p[0], p[1]); }));
  $('meusList').querySelectorAll('[data-rename]').forEach(b => b.addEventListener('click', () => { const p = b.dataset.rename.split('|'); renameCart(p[0], p[1]); }));
  $('meusList').querySelectorAll('[data-delg]').forEach(b => b.addEventListener('click', () => { const p = b.dataset.delg.split('|'); deleteGame(p[0], p[1]); }));
  const gmap = {}; arr.forEach(g => gmap[g.gid] = g);
  $('meusList').querySelectorAll('[data-alerta]').forEach(b => b.addEventListener('click', () => toggleAlerta(b.dataset.alerta, gmap[b.dataset.alerta], b)));
  $('meusList').querySelectorAll('[data-fech]').forEach(b => b.addEventListener('click', () => {
    const g = gmap[b.dataset.fech]; if (!g) return;
    const cbs = Array.from($('meusList').querySelectorAll('.fpick')).filter(c => c.dataset.gid === g.gid);
    let escolhidos;
    if (cbs.length) { // carrinho com vários jogos: usa só os marcados
      const ids = new Set(cbs.filter(c => c.checked).map(c => c.dataset.id));
      if (!ids.size) { avisar('Marque pelo menos um jogo deste carrinho para enviar ao fechamento.', 'Montar fechamento'); return; }
      escolhidos = g.jogos.filter(j => ids.has(String(j.id))).map(j => j.nums.slice());
    } else { // 1 jogo: vai direto
      escolhidos = g.jogos.map(j => j.nums.slice());
    }
    if (g.k !== KEY) { $('lotSel').value = g.k; buildLottery(g.k); try { localStorage.setItem('lotomais-loteria', g.k); } catch (e) {} } // fechamento é da loteria atual
    const tb = $('tabbar').querySelector('[data-tab="gerar"]'); if (tb) tb.click();
    copyToFechamento(escolhidos);
  }));
  $('meusList').querySelectorAll('[data-apostar]').forEach(b => b.addEventListener('click', () => {
    const g = gmap[b.dataset.apostar]; if (!g) return;
    if (g.k !== KEY) { $('lotSel').value = g.k; buildLottery(g.k); try { localStorage.setItem('lotomais-loteria', g.k); } catch (e) {} } // o grid usa a loteria atual
    abrirModoApostar(g.jogos.map(j => j.nums.slice()), g.nome || 'Apostar');
  }));
}
// Backup: exportar/importar todas as apostas
function exportBackup() {
  const data = {}; Object.keys(LOTERIAS).forEach(k => { const arr = loadMeusFor(k); if (arr.length) data[k] = arr; });
  const blob = new Blob([JSON.stringify({ app: 'loto+facil', v: 1, jogos: data }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = 'loto-mais-facil-backup.json'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function importBackup(ev) {
  const file = ev.target.files[0]; if (!file) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const jogos = (JSON.parse(rd.result) || {}).jogos || {}; let add = 0;
      Object.keys(jogos).forEach(k => {
        if (!LOTERIAS[k] || !Array.isArray(jogos[k])) return;
        const cur = loadMeusFor(k), ids = new Set(cur.map(j => j.id));
        jogos[k].forEach(j => { if (j && Array.isArray(j.nums) && !ids.has(j.id)) { cur.push(j); add++; } });
        saveMeusFor(k, cur);
      });
      meusJogos = loadMeus(); renderMeus(); enviarTudoNuvem();
      avisar(add ? add + ' aposta(s) importada(s) com sucesso!' : 'Esse backup não tinha nada novo para importar.', add ? '✅ Backup importado' : 'Importar backup');
    } catch (e) { avisar('Não consegui ler esse arquivo. Confira se é um backup exportado pelo Loto+Fácil (.json).', 'Arquivo inválido'); }
  };
  rd.readAsText(file); ev.target.value = '';
}

/* ================= Trocar de loteria ================= */
function buildLottery(key) {
  KEY = key; L = LOTERIAS[key];
  DRAWS = (window.LOTO_DB && window.LOTO_DB[key] ? window.LOTO_DB[key] : []).slice().sort((a, b) => a[0] - b[0]);
  N = DRAWS.length; K = L.sorteados;
  NUMS = Array.from({ length: L.total }, (_, i) => i + (L.min ?? 1));
  EVENS = NUMS.filter(n => n % 2 === 0).length;
  document.documentElement.style.setProperty('--violet', L.cor);
  document.documentElement.style.setProperty('--violet-2', L.cor2);
  premiosRef = (window.LOTO_PREMIOS && window.LOTO_PREMIOS[key]) || null;

  computeStats();

  // selects dinâmicos
  const qtdVals = []; for (let v = L.apostaMin; v <= L.apostaMax; v++) qtdVals.push(v);
  $('genQtd').innerHTML = options(qtdVals, K);
  $('labTopK').innerHTML = options(qtdVals, K);
  const garVals = L.premios.filter(p => p < K); garVals.push(K);
  $('fechGar').innerHTML = garVals.map(p => `<option value="${p}">${p === K ? 'Completo (todos os jogos)' : p + (L.total <= 25 ? ' pontos' : ' acertos')}</option>`).join('');
  const hottest = [...NUMS].sort((a, b) => freqAll[b] - freqAll[a])[0];
  $('evoSel').innerHTML = options(NUMS, hottest, pad);
  $('meusFiltro').innerHTML = `<option value="">Esta loteria (${L.nome})</option><option value="todas">Todas as loterias</option>` + Object.keys(LOTERIAS).map(k => `<option value="${k}">${LOTERIAS[k].nome}</option>`).join('');
  const mesOpts = MESES.map(m => `<option value="${m}">${m}</option>`).join('');
  $('conferirMes').innerHTML = mesOpts; $('meusMes').innerHTML = mesOpts;
  $('conferirMesWrap').style.display = L.mes ? '' : 'none';
  $('meusMesWrap').style.display = L.mes ? '' : 'none';

  // textos adaptados a cada loteria (evita números chumbados da Lotofácil)
  const uni = L.total <= 25 ? 'pts' : 'ac';
  const faixaDez = L.apostaMin === L.apostaMax ? `${L.apostaMin} dezenas` : `de ${L.apostaMin} a ${L.apostaMax} dezenas`;
  if ($('somaTit')) $('somaTit').textContent = K;
  if ($('padroesSub')) $('padroesSub').textContent = `Como os sorteios se comportam no histórico. Bom para entender o que é "normal" nesta loteria.`;
  if ($('parDesc')) { const a = Math.floor(K / 2), b = Math.ceil(K / 2); $('parDesc').textContent = a === b ? `prioriza ${a}/${b}` : `prioriza ${a}/${b} ou ${b}/${a}`; }
  if ($('conferirSub')) $('conferirSub').textContent = `Escolha ${faixaDez} e veja como esse jogo teria se saído em todos os concursos, e quanto acertaria no último.`;
  if ($('addApostaHint')) $('addApostaHint').textContent = L.apostaMin === L.apostaMax ? `${L.apostaMin} dezenas` : `${L.apostaMin} a ${L.apostaMax} dezenas`;
  const topPrem = L.premios.filter(p => p > 0).slice(0, 3);
  if ($('labTh1')) $('labTh1').textContent = (topPrem[0] != null ? topPrem[0] : K) + ' ' + uni;
  if ($('labTh2')) $('labTh2').textContent = (topPrem[1] != null ? topPrem[1] : '') + (topPrem[1] != null ? ' ' + uni : '');
  if ($('labTh3')) $('labTh3').textContent = (topPrem[2] != null ? topPrem[2] : '') + (topPrem[2] != null ? ' ' + uni : '');
  if ($('labComoLer')) { const fator = (K / L.total), ex = L.apostaMin; $('labComoLer').innerHTML = `<b>Como ler:</b> a "média de acertos esperada pelo acaso" é <b>dezenas × ${fator.toFixed(2).replace('.', ',')}</b> (${ex} dezenas → ${(ex * fator).toFixed(1).replace('.', ',')}). Você vai notar que, mudando os pesos, a média mal se move dela — porque o sorteio é aleatório e nenhuma estratégia prevê o resultado. O backtest serve para <b>estudar e comparar</b>, com honestidade.`; }

  // pickers
  buildPicker($('picker'), selConferir, () => L.apostaMax, conferirMsg);
  buildPicker($('meusPicker'), selMeus, () => L.apostaMax, meusMsg);
  buildFechPicker();
  if ($('fechPresets')) {
    const uni = L.total <= 25 ? 'pts' : 'ac';
    const combos = [[K + 1, K - 1], [K + 2, K - 2], [K + 3, K - 2], [K + 3, K - 1]]
      .filter(([n, p]) => n <= L.fechMax && n <= L.total && p >= K + 1 - n && L.premios.includes(p) && p < K);
    const vistos = new Set();
    const unicos = combos.filter(([n, p]) => { const k = n + '|' + p; if (vistos.has(k)) return false; vistos.add(k); return true; });
    $('fechPresets').innerHTML = unicos.map(([n, p]) => `<span class="chip fechpreset" data-n="${n}" data-p="${p}">${n} nº → ${p} ${uni}</span>`).join('');
    $('fechPresets').querySelectorAll('.fechpreset').forEach(ch => ch.addEventListener('click', () => {
      const n = +ch.dataset.n, p = +ch.dataset.p, uniF = L.total <= 25 ? 'pontos' : 'acertos';
      buildFechPicker();
      const top = [...NUMS].sort((a, b) => (score[b] - score[a]) || (a - b)).slice(0, n).sort((a, b) => a - b);
      const cells = $('fechPicker').children;
      top.forEach(x => { const idx = NUMS.indexOf(x); if (cells[idx]) { selFech.add(x); cells[idx].classList.add('sel'); } });
      fechMsg();
      $('fechGar').value = p;
      const price = parseFloat($('fechPrice').value) || 0;
      const jogos = fechPesado(n, K, p) ? null : calcularFech(top, [], p).gamesNums.length;
      $('fechResult').innerHTML = `<div class="note">⚡ Bolão de <b>${n}</b> dezenas (as ${n} melhores ranqueadas) garantindo <b>${p} ${uniF}</b> → ${jogos == null ? 'toque em <b>Gerar fechamento</b> para calcular' : `<b>${jogos}</b> jogos${price ? ' · ' + brl(jogos * price) : ''}`}. Ajuste as dezenas se quiser e toque em <b>Gerar fechamento</b>.</div>`;
      $('fechPicker').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  }
  buildFixGrid();

  // modo "Grupos": picker de fixas + período; some onde a aposta padrão não é K dezenas (ex.: Lotomania)
  const gruposOk = K >= L.apostaMin && K <= L.apostaMax;
  const gbtn = $('gerToggle').querySelector('[data-mode="grupos"]');
  if (gbtn) gbtn.style.display = gruposOk ? '' : 'none';
  if ($('estFix') && gruposOk) {
    $('estJanela').innerHTML = options([20, 30, 50, 100, 0], 30, v => v === 0 ? 'todos os concursos' : v + ' concursos');
    buildPicker($('estFix'), selEstFix, estFixMax, () => { estFixMsg(); refreshEst(); });
    if ($('estDiv')) { $('estDiv').checked = false; ['estStep1', 'estStep3', 'estStep4'].forEach(id => { const el = $(id); if (el) el.style.display = ''; }); $('estDivNote').style.display = 'none'; }
    refreshEst();
  }

  // fechamento (esconder onde não faz sentido, ex.: Lotomania)
  const fbtn = $('gerToggle').querySelector('[data-mode="fechamento"]');
  if (fbtn) fbtn.style.display = L.fechamento === false ? 'none' : '';
  $('gerToggle').querySelectorAll('button').forEach(b => b.classList.remove('on'));
  $('gerToggle').querySelector('[data-mode="estrategia"]').classList.add('on');
  $('genMode').style.display = ''; $('fechMode').style.display = 'none'; $('estMode').style.display = 'none';

  // reset áreas de resultado
  ['genResults', 'checkResults', 'fechResult', 'labResult', 'mcResult', 'estResult'].forEach(id => $(id).innerHTML = '');
  labRuns = []; $('labCompareWrap').style.display = 'none';
  $('presetChips').querySelectorAll('.chip').forEach((c, i) => c.classList.toggle('on', i === 0));
  applyPreset('equilibrada');
  setLabWeights(LAB_PRESETS.equilibrado);

  meusJogos = loadMeus();
  renderPainel(); renderDezenas(); renderPadroes(); renderMeus();
  if (typeof renderProximo === 'function') renderProximo(key);
  if (typeof aplicarGating === 'function') aplicarGating();
  window.scrollTo(0, 0);
}

/* ================= Laboratório ================= */
const COMPS = [['curta', 'Freq. curta (20)'], ['media', 'Freq. média (50)'], ['hist', 'Freq. histórica'], ['atraso', 'Atraso'], ['rep', 'Repetição'], ['afin', 'Afinidade'], ['tend', 'Tendência']];
const LAB_PRESETS = {
  equilibrado: { curta: 20, media: 15, hist: 15, atraso: 20, rep: 10, afin: 10, tend: 10 },
  frequencia: { curta: 30, media: 25, hist: 45, atraso: 0, rep: 0, afin: 0, tend: 0 },
  atraso: { curta: 10, media: 0, hist: 10, atraso: 80, rep: 0, afin: 0, tend: 0 },
  recencia: { curta: 40, media: 15, hist: 0, atraso: 5, rep: 0, afin: 0, tend: 40 },
};
$('weightBox').innerHTML = COMPS.map(([k, label]) => `<div class="wrow"><div class="wl"><span>${label}</span><span class="wp" id="wp-${k}">0%</span></div><input type="range" min="0" max="100" value="0" id="w-${k}"></div>`).join('');
function labWeights() { const w = {}; COMPS.forEach(([k]) => w[k] = parseInt($('w-' + k).value) || 0); return w; }
function refreshWeightLabels() { const w = labWeights(), sum = COMPS.reduce((s, [k]) => s + w[k], 0) || 1; COMPS.forEach(([k]) => $('wp-' + k).textContent = Math.round(w[k] / sum * 100) + '%'); $('wSum').textContent = 'distribuição relativa'; }
function setLabWeights(o) { COMPS.forEach(([k]) => $('w-' + k).value = o[k] ?? 0); refreshWeightLabels(); }
let labRuns = [];
function renderLabTable() {
  if (!labRuns.length) return;
  $('labCompareWrap').style.display = '';
  $('labTable').querySelector('tbody').innerHTML = labRuns.map(x => { const d = x.avg - x.exp; return `<tr><td><strong>${x.name}</strong></td><td>${x.avg.toFixed(2)}</td><td style="color:${Math.abs(d) < 0.15 ? 'var(--muted)' : (d > 0 ? 'var(--green)' : 'var(--red)')}">${d >= 0 ? '+' : ''}${d.toFixed(2)}</td><td>${x.hTop}</td><td>${x.hMid}</td><td>${x.hLow}</td></tr>`; }).join('');
}

/* ================= Eventos (uma vez) ================= */
$('lotSel').addEventListener('change', e => { buildLottery(e.target.value); catchUp(e.target.value); try { localStorage.setItem('lotomais-loteria', e.target.value); } catch (x) {} });

$('dezTable').querySelectorAll('th').forEach(th => th.addEventListener('click', () => { const k = th.dataset.k; dezSort.dir = dezSort.k === k ? -dezSort.dir : -1; dezSort.k = k; renderDezenas(); }));
$('janelaSeg').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { $('janelaSeg').querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); janela = parseInt(b.dataset.j); renderDezenas(); }));
$('evoSel').addEventListener('change', renderEvo);

$('presetChips').querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => { $('presetChips').querySelectorAll('.chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); applyPreset(c.dataset.preset); }));
$('genBtn').addEventListener('click', () => {
  const cfg = { qtd: parseInt($('genQtd').value), rep: $('fRep').checked, par: $('fPar').checked, soma: $('fSoma').checked, faixa: $('fFaixa').checked, score: $('fScore').checked };
  if (L.total - excluidas.size < cfg.qtd) { $('genResults').innerHTML = `<div class="note">Você excluiu dezenas demais — sobram ${L.total - excluidas.size}, mas o jogo precisa de ${cfg.qtd}.</div>`; return; }
  if (fixadas.size > cfg.qtd) { $('genResults').innerHTML = `<div class="note">Você fixou ${fixadas.size} dezenas, mas o jogo tem ${cfg.qtd}. Reduza as fixas ou aumente as dezenas por jogo.</div>`; return; }
  const count = Math.max(1, Math.min(isPro() ? 20 : 3, parseInt($('genCount').value) || 1));
  const multi = count > 1;
  let html = ''; const out = [];
  for (let i = 0; i < count; i++) {
    const g = generateOne(cfg); out.push(g); const m = gameMeta(g);
    const chk = multi ? `<label class="fechlab" title="Marque para enviar este jogo ao fechamento"><input type="checkbox" class="fechpick" data-i="${i}"><span class="gtitle">Jogo ${i + 1}</span></label>` : `<span class="gtitle">Jogo ${i + 1}</span>`;
    html += `<div class="game"><div class="ghead">${chk}<span class="tagm">Score médio <b>${m.avgScore.toFixed(0)}</b></span></div>
      <div class="balls">${g.map(n => ball(n, 'sm')).join('')}</div>
      <div class="gmeta"><span class="tagm">Soma <b>${m.soma}</b></span><span class="tagm">${m.pares}P / ${m.impares}I</span><span class="tagm">Repetiu <b>${m.rep}</b> do último</span><span class="tagm">Faixas ${m.fc.join('-')}</span></div></div>`;
  }
  if (multi) html += `<div class="note" id="fechPickHint">🎯 Para o fechamento: <b>marque os jogos</b> que você quer enviar (pode ser só 1). Depois toque em <b>"Montar fechamento"</b>.</div>`;
  $('genResults').innerHTML = html;
  $('genResults').appendChild(exportBar('Jogos gerados — ' + L.nome, out, KEY + '-jogos', true));
});

$('gerToggle').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  $('gerToggle').querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on');
  const m = b.dataset.mode;
  $('genMode').style.display = m === 'estrategia' ? '' : 'none';
  $('estMode').style.display = m === 'grupos' ? '' : 'none';
  $('fechMode').style.display = m === 'fechamento' ? '' : 'none';
  if (m === 'grupos') refreshEst();
}));

/* Modo Grupos (quentes × frias) */
$('estJanela').addEventListener('change', refreshEst);
$('estQtdA').addEventListener('change', refreshEstComp);
$('estFixHot').addEventListener('click', () => {
  if (selEstFix.size >= estFixMax()) return;
  const n = estGrupos().A[0]; // a mais quente do período ainda não fixada
  if (n == null) return;
  selEstFix.add(n);
  const idx = NUMS.indexOf(n), cells = $('estFix').children; if (cells[idx]) cells[idx].classList.add('sel');
  estFixMsg(); refreshEst();
});
$('estFixClear').addEventListener('click', () => {
  selEstFix.clear();
  Array.from($('estFix').children).forEach(c => c.classList.remove('sel'));
  estFixMsg(); refreshEst();
});
$('estDiv').addEventListener('change', () => {
  const on = $('estDiv').checked;
  ['estStep1', 'estStep3', 'estStep4'].forEach(id => { const el = $(id); if (el) el.style.display = on ? 'none' : ''; });
  $('estDivNote').style.display = on ? '' : 'none';
});
$('estBtn').addEventListener('click', () => {
  const count = Math.max(1, Math.min(isPro() ? 20 : 3, parseInt($('estCount').value) || 1));
  const nf = selEstFix.size;
  if (nf >= K) { $('estResult').innerHTML = `<div class="note">Você fixou ${nf} dezenas, mas o jogo tem ${K}. Reduza as fixas.</div>`; return; }
  // Variante diversificada
  if ($('estDiv') && $('estDiv').checked) {
    const out = gerarDiversificado(count);
    if (!out.length) { $('estResult').innerHTML = `<div class="note">Não consegui montar os jogos. Tente ajustar.</div>`; return; }
    const usadas = new Set(); out.forEach(j => j.forEach(n => usadas.add(n)));
    const overlaps = out.slice(1).map((j, i) => { const p = new Set(out[i]); return j.filter(n => p.has(n)).length; });
    const resumo = `<div class="note">✨ <b>${out.length}</b> jogo(s) diversificados · cobertura: <b>${usadas.size}</b> de ${NUMS.length} dezenas${overlaps.length ? ` · repetição entre vizinhos: <b>${overlaps.join('-')}</b>` : ''}. <span style="color:var(--muted);">(fixas em dourado)</span></div>`;
    renderEstJogos(out, resumo);
    return;
  }
  // Variante por grupos (quentes × frias)
  const { A, B, w } = estGrupos();
  const restante = K - nf, aA = parseInt($('estQtdA').value) || 0, aB = restante - aA;
  if (aA + aB + nf !== K || aA < 0 || aB < 0) { $('estResult').innerHTML = `<div class="note">A composição precisa somar <b>${K}</b> dezenas. Ajuste as fixas ou o Grupo A.</div>`; return; }
  if (aA > A.length || aB > B.length) { $('estResult').innerHTML = `<div class="note">Não há dezenas suficientes: Grupo A tem ${A.length} e Grupo B tem ${B.length}. Reduza as fixas ou a quantidade por grupo.</div>`; return; }
  const fix = [...selEstFix].sort((a, b) => a - b), out = [], vistos = new Set();
  for (let t = 0; out.length < count && t < count * 80; t++) {
    const g = fix.concat(pickN(A, aA), pickN(B, aB)).sort((a, b) => a - b);
    const key = g.join(',');
    if (g.length !== K || vistos.has(key)) continue;
    vistos.add(key); out.push(g);
  }
  if (!out.length) { $('estResult').innerHTML = `<div class="note">Não consegui montar jogos com essa composição. Tente ajustar.</div>`; return; }
  const resumo = `<div class="note">📊 <b>${out.length}</b> jogo(s) · 🔥 ${aA} de A + ❄️ ${aB} de B + 📌 ${nf} fixa(s) · análise dos últimos ${w === 0 ? 'todos os' : w} concursos. <span style="color:var(--muted);">(as fixas aparecem em dourado)</span></div>`;
  renderEstJogos(out, resumo);
});
$('surpresinha').addEventListener('click', () => renderOneGame(quickPick(L.apostaMin, null), '🎲 Surpresinha'));
$('dataBtn').addEventListener('click', () => { const d = ($('dataSorte').value || '').trim(); if (!d) { $('genResults').innerHTML = '<div class="note">Digite uma data (ex.: 15/03/1990).</div>'; return; } renderOneGame(quickPick(L.apostaMin, KEY + '|' + d), '🍀 Números de ' + d); });
function teaserFechamento(gamesNums) {
  const amostra = gamesNums.slice(0, 3).map((g, i) => `<div class="game" style="padding:10px 12px;margin-bottom:8px;filter:blur(5px);opacity:.7;pointer-events:none;user-select:none;"><div class="ghead" style="margin-bottom:8px;"><span class="gtitle" style="font-size:13px;">Jogo ${i + 1}</span></div><div class="balls">${g.map(n => ball(n, 'sm')).join('')}</div></div>`).join('');
  return `<div style="position:relative;margin-top:12px;overflow:hidden;border-radius:14px;">
    <div>${amostra}</div>
    <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:linear-gradient(180deg,color-mix(in srgb,var(--surface) 55%,transparent),var(--surface) 78%);padding:16px;">
      <div style="font-size:30px;">🔒</div>
      <div style="font-weight:800;font-size:15px;margin:4px 0 2px;">Seu fechamento está pronto: ${gamesNums.length} jogo${gamesNums.length > 1 ? 's' : ''}</div>
      <div class="sub" style="margin:0 0 12px;max-width:320px;">Assine o <b>Pro</b> para <b>ver e baixar</b> todos os jogos (PDF, CSV, WhatsApp) e salvar como carrinho.</div>
      <button class="btn" id="fechUpgrade" style="width:auto;padding:11px 22px;">⭐ Ver plano Pro</button>
    </div>
  </div>`;
}
function fechValida() { // valida bolão + fixas; retorna {pool,fixas,F,mv,kSub} ou {erro}
  if (selFech.size < K + 1) return { erro: `Monte um bolão de ${K + 1} a ${L.fechMax} dezenas (toque uma vez).` };
  const pool = [...selFech].sort((a, b) => a - b), fixas = [...selFechFix].sort((a, b) => a - b), F = fixas.length;
  const mv = pool.length - F, kSub = K - F;
  if (F >= K) return { erro: `Você fixou ${F} dezenas, mas o jogo tem ${K}. Reduza as fixas.` };
  if (mv < kSub) return { erro: `Faltam dezenas variáveis: com ${F} fixas, o bolão precisa de pelo menos ${F + kSub} dezenas.` };
  return { pool, fixas, F, mv, kSub };
}
$('fechBtn').addEventListener('click', () => {
  const v = fechValida(); if (v.erro) { $('fechResult').innerHTML = `<div class="note">${v.erro}</div>`; return; }
  const { pool, fixas, F, mv, kSub } = v, P = parseInt($('fechGar').value), price = parseFloat($('fechPrice').value) || 0;
  const pSub = Math.max(0, Math.min(kSub, P - F));
  if (fechPesado(mv, kSub, pSub)) { $('fechResult').innerHTML = `<div class="note">Esse fechamento é pesado demais para o navegador. Tente um <b>bolão menor</b>, mais <b>fixas</b> ou uma <b>garantia maior</b>.</div>`; return; }
  $('fechResult').innerHTML = `<div class="note">Calculando o fechamento…</div>`;
  setTimeout(() => {
    const calc = calcularFech(pool, fixas, P);
    let jogos = calc.gamesNums; const okBase = calc.ok;
    const unidade = L.total <= 25 ? 'pontos' : 'acertos';
    // #4 — filtro de equilíbrio (abre mão da garantia)
    let enxugado = false, aviso4 = '';
    if ($('fechEquil') && $('fechEquil').checked) {
      const antes = jogos.length, filt = jogos.filter(equilibrado);
      if (filt.length && filt.length < antes) { jogos = filt; enxugado = true; aviso4 = `<div class="note" style="border-color:var(--amber);color:var(--amber);margin-top:8px;">✂️ Enxugado: <b>${antes} → ${jogos.length}</b> jogos equilibrados. Ao remover jogos, a garantia mínima <b>deixa de valer</b> — é uma seleção mais barata, não um fechamento garantido.</div>`; }
    }
    const cond = F > 0 ? ` e as <b>${F} fixas</b> estiverem entre elas` : '';
    const gar = enxugado ? `Seleção equilibrada de <b>${jogos.length}</b> jogos do bolão — <b>sem</b> garantia mínima.`
      : (P >= K ? `Fecha <b>todos</b> os jogos possíveis do bolão.` : `Se as ${K} sorteadas estiverem no seu bolão de ${pool.length}${cond}, garante pelo menos <b>${P} ${unidade}</b> em algum jogo ${okBase ? '✅' : '⚠️'}.`);
    const fixTxt = F > 0 ? `<div class="result-line"><span class="k">Fixas (em todos)</span><span class="v" style="color:var(--gold);font-weight:700;">${fixas.map(pad).join(' ')}</span></div>` : '';
    const resumo = `<div class="card" style="margin-top:6px;">
      <div class="bignum"><span class="b">${jogos.length}</span><span class="bd">jogos<br>bolão de ${pool.length}${F ? ` · ${F} fixa(s)` : ''}</span></div>
      <div class="result-line"><span class="k">Garantia</span><span class="v" style="text-align:right;max-width:60%;">${gar}</span></div>
      ${fixTxt}
      <div class="result-line"><span class="k">Custo estimado</span><span class="v">${brl(jogos.length * price)}</span></div>
      <div class="result-line"><span class="k">Bolão</span><span class="v">${pool.map(pad).join(' ')}</span></div></div>${aviso4}`;
    if (!isPro()) {
      $('fechResult').innerHTML = resumo + teaserFechamento(jogos);
      if ($('fechUpgrade')) $('fechUpgrade').addEventListener('click', openConta);
      return;
    }
    const cap = 120, shown = jogos.slice(0, cap);
    let list = shown.map((g, i) => `<div class="game" style="padding:10px 12px;margin-bottom:8px;"><div class="ghead" style="margin-bottom:8px;"><span class="gtitle" style="font-size:13px;">Jogo ${i + 1}</span></div><div class="balls">${g.map(n => ball(n, selFechFix.has(n) ? 'sm gold' : 'sm')).join('')}</div></div>`).join('');
    if (jogos.length > cap) list += `<div class="note">Mostrando os primeiros ${cap} de ${jogos.length} jogos.</div>`;
    $('fechResult').innerHTML = resumo;
    $('fechResult').appendChild(exportBar('Fechamento — ' + L.nome, jogos, KEY + '-fechamento'));
    const listWrap = document.createElement('div'); listWrap.style.marginTop = '12px'; listWrap.innerHTML = list;
    $('fechResult').appendChild(listWrap);
  }, 30);
});
$('fechTabela').addEventListener('click', () => {
  const v = fechValida(); if (v.erro) { $('fechResult').innerHTML = `<div class="note">${v.erro}</div>`; return; }
  const { pool, fixas, F, mv, kSub } = v, price = parseFloat($('fechPrice').value) || 0;
  $('fechResult').innerHTML = `<div class="note">Calculando a tabela…</div>`;
  setTimeout(() => {
    const niveis = [...new Set(L.premios.filter(p => p <= K && p > F).concat(K))].sort((a, b) => a - b);
    const unidade = L.total <= 25 ? 'pontos' : 'acertos';
    const td = 'style="padding:7px 8px;border-bottom:1px solid var(--line);text-align:center;"';
    const tdL = 'style="padding:7px 8px;border-bottom:1px solid var(--line);text-align:left;font-weight:700;"';
    const rows = niveis.map(P => {
      const pSub = Math.max(0, Math.min(kSub, P - F));
      if (fechPesado(mv, kSub, pSub)) return `<tr><td ${tdL}>${P} ${unidade}</td><td ${td}>—</td><td ${td} >muito pesado</td></tr>`;
      const n = calcularFech(pool, fixas, P).gamesNums.length;
      return `<tr><td ${tdL}>${P} ${unidade}</td><td ${td}><b>${n}</b></td><td ${td}>${brl(n * price)}</td></tr>`;
    }).join('');
    $('fechResult').innerHTML = `<div class="card"><h3 style="margin:2px 0 8px;font-size:14px;">📊 Custo × garantia — bolão de ${pool.length}${F ? ` · ${F} fixa(s)` : ''}</h3>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <thead><tr><th style="text-align:left;padding:6px 8px;color:var(--muted);">Garantia</th><th style="padding:6px 8px;color:var(--muted);">Jogos</th><th style="padding:6px 8px;color:var(--muted);">Custo</th></tr></thead>
        <tbody>${rows}</tbody></table>
      <p class="sub" style="margin-top:10px;">Garantia = pontos mínimos se as ${K} saírem no seu bolão${F ? ' e as fixas saírem' : ''}. Escolha o equilíbrio e toque em <b>Gerar fechamento</b>.</p></div>`;
  }, 30);
});
$('fechOrcaBtn').addEventListener('click', () => {
  const v = fechValida(); if (v.erro) { $('fechResult').innerHTML = `<div class="note">${v.erro}</div>`; return; }
  const orca = parseFloat($('fechOrca').value) || 0, price = parseFloat($('fechPrice').value) || 0;
  if (orca <= 0) { $('fechResult').innerHTML = `<div class="note">Digite um orçamento (R$) maior que zero.</div>`; return; }
  if (price <= 0) { $('fechResult').innerHTML = `<div class="note">Defina o preço por jogo primeiro.</div>`; return; }
  const { pool, fixas, F, mv, kSub } = v, unidade = L.total <= 25 ? 'pontos' : 'acertos', maxJogos = Math.floor(orca / price);
  $('fechResult').innerHTML = `<div class="note">Procurando o melhor fechamento no orçamento…</div>`;
  setTimeout(() => {
    const niveis = [...new Set(L.premios.filter(p => p <= K && p > F).concat(K))].sort((a, b) => b - a); // maior garantia primeiro
    let escolha = null;
    for (const P of niveis) {
      const pSub = Math.max(0, Math.min(kSub, P - F));
      if (fechPesado(mv, kSub, pSub)) continue;
      const n = calcularFech(pool, fixas, P).gamesNums.length;
      if (n <= maxJogos) { escolha = { P, n }; break; }
    }
    if (!escolha) {
      const menor = niveis[niveis.length - 1], pSubm = Math.max(0, Math.min(kSub, menor - F));
      const nMin = fechPesado(mv, kSub, pSubm) ? null : calcularFech(pool, fixas, menor).gamesNums.length;
      $('fechResult').innerHTML = `<div class="note">Com <b>${brl(orca)}</b> (até ${maxJogos} jogos) não dá pra fechar esse bolão${nMin ? ` — a menor garantia (${menor} ${unidade}) já custa ${brl(nMin * price)} (${nMin} jogos)` : ''}. Aumente o orçamento, reduza o bolão ou fixe mais dezenas.</div>`;
      return;
    }
    $('fechGar').value = escolha.P;
    $('fechResult').innerHTML = `<div class="note">💰 Com <b>${brl(orca)}</b> dá pra garantir <b>${escolha.P} ${unidade}</b> (${escolha.n} jogos · ${brl(escolha.n * price)}). Gerando…</div>`;
    setTimeout(() => $('fechBtn').click(), 200);
  }, 30);
});

// Lab
COMPS.forEach(([k]) => $('w-' + k).addEventListener('input', () => { refreshWeightLabels(); $('labPresets').querySelectorAll('.chip').forEach(c => c.classList.remove('on')); }));
$('labPresets').querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => { $('labPresets').querySelectorAll('.chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); setLabWeights(LAB_PRESETS[c.dataset.lp]); }));
$('labRun').addEventListener('click', () => {
  const w = labWeights(); if (COMPS.reduce((s, [k]) => s + w[k], 0) === 0) { $('labResult').innerHTML = `<div class="note">Ajuste ao menos um peso acima de zero.</div>`; return; }
  const topK = parseInt($('labTopK').value), range = parseInt($('labRange').value);
  $('labResult').innerHTML = `<div class="note">Rodando backtest…</div>`;
  setTimeout(() => {
    const r = runBacktest(w, topK, range), exp = topK * K / L.total, diff = r.avg - exp;
    let grid = ''; L.premios.forEach(h => grid += `<div class="hitbox"><div class="hn">${r.hits[h] || 0}</div><div class="hl">${h} ${uniAc()}<br>${((r.hits[h] || 0) / r.tests * 100).toFixed(2)}%</div></div>`);
    $('labResult').innerHTML = `<div class="card">
      <div class="bignum"><span class="b">${r.avg.toFixed(2)}</span><span class="bd">${uniAc()} em média<br>por jogo de ${topK} dezenas</span></div>
      <div class="result-line"><span class="k">Esperado pelo acaso</span><span class="v">${exp.toFixed(2)} <span style="color:${Math.abs(diff) < 0.15 ? 'var(--muted)' : (diff > 0 ? 'var(--green)' : 'var(--red)')}">(${diff >= 0 ? '+' : ''}${diff.toFixed(2)})</span></span></div>
      <div class="result-line"><span class="k">Melhor jogo do teste</span><span class="v">${r.maxHit} ${uniAc()}</span></div>
      <div class="result-line"><span class="k">Concursos testados</span><span class="v">${r.tests}</span></div>
      <h3 style="margin:14px 0 4px;font-size:14px;">Quantas vezes teria feito</h3><div class="hitgrid">${grid}</div>
      <button class="btn sec" id="labSave" style="margin-top:14px;">Salvar para comparar</button></div>`;
    const on = $('labPresets').querySelector('.chip.on');
    $('labSave').addEventListener('click', () => { const P = L.premios; labRuns.push({ name: on ? on.textContent.trim() : 'Personalizada', avg: r.avg, exp, hTop: r.hits[P[0]] || 0, hMid: r.hits[P[1]] || 0, hLow: r.hits[P[2] ?? P[1]] || 0 }); renderLabTable(); });
  }, 30);
});
$('mcRun').addEventListener('click', () => {
  const X = Math.max(1, Math.min(200, parseInt($('mcGames').value) || 1)), T = parseInt($('mcTrials').value);
  $('mcResult').innerHTML = `<div class="note">Simulando ${T.toLocaleString('pt-BR')} concursos…</div>`;
  setTimeout(() => {
    const betSize = L.apostaMin;
    const games = Array.from({ length: X }, () => new Set(randomPick(betSize))), bestTier = Array(K + 1).fill(0); let sumBest = 0;
    for (let t = 0; t < T; t++) { const W = randomPick(K); let best = 0; for (const gs of games) { let h = 0; for (const n of W) if (gs.has(n)) h++; if (h > best) best = h; } bestTier[best]++; sumBest += best; }
    const atLeast = h => { let c = 0; for (let k = h; k <= K; k++) c += bestTier[k]; return c; };
    const pct = v => { const p = v / T * 100; return p >= 1 ? p.toFixed(1) + '%' : p >= 0.01 ? p.toFixed(2) + '%' : p > 0 ? p.toFixed(3) + '%' : '~0%'; };
    const oneIn = h => { const p = atLeast(h) / T; return p > 0 ? '1 em ' + Math.round(1 / p).toLocaleString('pt-BR') : '—'; };
    let grid = ''; L.premios.filter(h => h > 0).forEach(h => grid += `<div class="hitbox"><div class="hn" style="font-size:17px;">${pct(atLeast(h))}</div><div class="hl">≥ ${h} ${uniAc()}<br>${oneIn(h)}</div></div>`);
    $('mcResult').innerHTML = `<div class="card" style="margin-top:6px;">
      <div class="bignum"><span class="b">${(sumBest / T).toFixed(2)}</span><span class="bd">${uniAc()} no melhor jogo,<br>em média, jogando ${X} por concurso</span></div>
      <h3 style="margin:12px 0 4px;font-size:14px;">Chance de pelo menos um prêmio</h3><div class="hitgrid">${grid}</div>
      <p style="font-size:12px;color:var(--muted);margin:12px 0 0;">Jogar mais jogos aumenta a chance na mesma proporção do custo. As probabilidades <b>não dependem de quais dezenas</b> você escolhe.</p></div>`;
  }, 30);
});

// Conferir
$('checkBtn').addEventListener('click', () => {
  if (selConferir.size < L.apostaMin) { $('checkResults').innerHTML = `<div class="note">Selecione ao menos ${L.apostaMin} dezenas.</div>`; return; }
  const chosen = new Set(selConferir), hits = Array(K + 1).fill(0); let best = 0, bestDraw = null;
  DRAWS.forEach(d => { const h = d[2].filter(n => chosen.has(n)).length; hits[h]++; if (h > best) { best = h; bestDraw = d; } });
  const last = DRAWS[N - 1], lastHits = last[2].filter(n => chosen.has(n)).length;
  const arr = [...chosen].sort((a, b) => a - b), soma = arr.reduce((a, b) => a + b, 0), pares = arr.filter(n => n % 2 === 0).length;
  let grid = ''; L.premios.forEach(h => { const pr = premioDe(h); grid += `<div class="hitbox"><div class="hn">${hits[h] || 0}</div><div class="hl">${h} ${uniAc()}<br>${((hits[h] || 0) / N * 100).toFixed(2)}%${pr && pr[1] > 0 ? '<br><span style="color:var(--green);font-weight:700;">~' + moneyShort(pr[0]) + '</span>' : ''}</div></div>`; });
  const lp = premioDe(lastHits);
  // Mês da Sorte (Dia de Sorte)
  let mesLinhas = '';
  if (L.mes) {
    const mes = $('conferirMes').value;
    const mesAcertos = DRAWS.reduce((c, d) => c + (d[3] === mes ? 1 : 0), 0);
    const lastMesOk = last[3] === mes;
    mesLinhas = `<div class="result-line"><span class="k">🗓️ Mês da Sorte (${mes})</span><span class="v">acertou em ${mesAcertos} de ${N} (${(mesAcertos / N * 100).toFixed(1)}%)</span></div>
      <div class="result-line"><span class="k">Mês no último concurso</span><span class="v" style="${lastMesOk ? 'color:var(--green);' : ''}">${last[3]}${lastMesOk ? ' ✓ acertou!' : ' — não acertou'}</span></div>`;
  }
  $('checkResults').innerHTML = `<div class="card">
    <div class="result-line"><span class="k">Dezenas</span><span class="v">${arr.map(pad).join(' ')}</span></div>
    <div class="result-line"><span class="k">Soma / Pares</span><span class="v">${soma} · ${pares}P/${arr.length - pares}I</span></div>
    <div class="result-line"><span class="k">No último concurso (#${last[0]})</span><span class="v">${lastHits} ${uniAc()}${lp && lp[1] > 0 ? ' · pagaria ~' + moneyShort(lp[0]) : ''}</span></div>
    ${mesLinhas}
    <div class="result-line"><span class="k">Melhor da história</span><span class="v">${best} ${uniAc()} · #${bestDraw[0]} (${bestDraw[1]})</span></div>
    <h3 style="margin:14px 0 4px;font-size:14px;">Distribuição em ${N} concursos</h3><div class="hitgrid">${grid}</div></div>`;
});
$('clearBtn').addEventListener('click', () => { selConferir.clear(); $('picker').querySelectorAll('.pcell').forEach(c => c.classList.remove('sel')); conferirMsg(); $('checkResults').innerHTML = ''; });

// Meus jogos
$('meusClear').addEventListener('click', () => { selMeus.clear(); $('meusPicker').querySelectorAll('.pcell').forEach(c => c.classList.remove('sel')); meusMsg(); });
$('meusAdd').addEventListener('click', () => { if (selMeus.size < L.apostaMin || selMeus.size > L.apostaMax) { $('meusPickMsg').textContent = `Escolha de ${L.apostaMin} a ${L.apostaMax} dezenas.`; return; } addMeusGames([[...selMeus].sort((a, b) => a - b)], '', L.mes ? $('meusMes').value : undefined); selMeus.clear(); $('meusPicker').querySelectorAll('.pcell').forEach(c => c.classList.remove('sel')); meusMsg(); });
$('meusFiltro').addEventListener('change', renderMeus);
$('meusOrdem').addEventListener('change', renderMeus);
$('meusExport').addEventListener('click', exportBackup);
$('meusImport').addEventListener('click', () => $('meusImportFile').click());
$('meusImportFile').addEventListener('change', importBackup);

// Buscar concurso
function buscarConcurso() {
  const q = ($('buscaConc').value || '').trim();
  if (!q) { $('buscaResult').innerHTML = ''; return; }
  const porData = q.includes('/');
  const found = porData ? DRAWS.filter(d => d[1].includes(q)) : DRAWS.filter(d => d[0] === parseInt(q));
  if (!found.length) { $('buscaResult').innerHTML = `<div class="note">${porData ? 'Nenhum concurso na data "' + q + '"' : 'Concurso #' + q + ' não encontrado'}. A base vai de #${DRAWS[0][0]} (${DRAWS[0][1]}) a #${DRAWS[N - 1][0]} (${DRAWS[N - 1][1]}).</div>`; return; }
  if (found.length > 12) { $('buscaResult').innerHTML = `<div class="note">${found.length} concursos encontrados — refine a data (ex.: 27/07/2026).</div>`; return; }
  $('buscaResult').innerHTML = found.map((d, i) =>
    `<div style="margin-bottom:${found.length > 1 ? 10 : 0}px;"><p class="sub" style="margin:0 0 6px;">Concurso #${d[0]} · ${d[1]}${found.length > 1 ? ' · ' + (i + 1) + 'º sorteio' : ''}</p><div class="balls">${d[2].map(x => ball(x, 'sm')).join('')}</div>${L.mes && d[3] ? `<div style="margin-top:8px;font-size:13px;color:var(--ink-soft);">🗓️ Mês da Sorte: <b>${d[3]}</b></div>` : ''}</div>`
  ).join('');
}
$('buscaBtn').addEventListener('click', buscarConcurso);
$('buscaConc').addEventListener('keydown', e => { if (e.key === 'Enter') buscarConcurso(); });

// Aviso de nova versão do app (service worker)
function showUpdateBanner() {
  if (document.getElementById('updToast')) return;
  const t = document.createElement('div'); t.id = 'updToast';
  t.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(80px + env(safe-area-inset-bottom));z-index:300;background:var(--ink);color:var(--bg);padding:10px 14px;border-radius:12px;font-size:13px;font-weight:600;box-shadow:0 10px 34px rgba(0,0,0,.35);display:flex;align-items:center;gap:12px;';
  t.append('🔄 Nova versão disponível');
  const b = document.createElement('button'); b.textContent = 'Atualizar';
  b.style.cssText = 'background:var(--violet);color:#fff;border:none;border-radius:8px;padding:6px 13px;font-weight:700;cursor:pointer;font-family:inherit;';
  b.onclick = () => location.reload(); t.appendChild(b);
  document.body.appendChild(t);
}

// Abas
$('tabbar').querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
  $('tabbar').querySelectorAll('button').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active'); $('tab-' + btn.dataset.tab).classList.add('active'); window.scrollTo({ top: 0, behavior: 'smooth' });
}));

// Glossário / ajuda
function openHelp() { $('helpModal').style.display = 'flex'; document.body.style.overflow = 'hidden'; }
function closeHelp() { $('helpModal').style.display = 'none'; document.body.style.overflow = ''; }
$('helpBtn').addEventListener('click', openHelp);
$('helpClose').addEventListener('click', closeHelp);
$('helpModal').addEventListener('click', e => { if (e.target === $('helpModal')) closeHelp(); });
document.querySelectorAll('.openHelp').forEach(b => b.addEventListener('click', openHelp));

// Balãozinho de explicação por item (data-tip)
let curTip = null, curTrig = null;
function closeTip() { if (curTip) { curTip.remove(); curTip = null; } if (curTrig) { curTrig.classList.remove('on'); curTrig = null; } }
function showTip(el) {
  closeTip();
  const txt = el.getAttribute('data-tip'); if (!txt) return;
  const pop = document.createElement('div'); pop.className = 'tip-pop'; pop.innerHTML = txt;
  pop.addEventListener('click', e => e.stopPropagation());
  document.body.appendChild(pop);
  const r = el.getBoundingClientRect(), vw = document.documentElement.clientWidth;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = Math.min(r.left + window.scrollX, window.scrollX + vw - pw - 10);
  left = Math.max(window.scrollX + 8, left);
  let top = r.bottom + window.scrollY + 9;
  if (r.bottom + ph + 16 > window.innerHeight && r.top - ph - 12 > 0) { top = r.top + window.scrollY - ph - 9; pop.classList.add('above'); }
  pop.style.left = left + 'px'; pop.style.top = top + 'px';
  const arrow = (r.left + window.scrollX + r.width / 2) - left - 6;
  pop.style.setProperty('--arrow', Math.max(10, Math.min(pw - 22, arrow)) + 'px');
  curTip = pop; curTrig = el; el.classList.add('on');
}
document.querySelectorAll('[data-tip]').forEach(el => el.addEventListener('click', e => { e.stopPropagation(); if (curTrig === el) closeTip(); else showTip(el); }));
document.addEventListener('click', closeTip);
window.addEventListener('scroll', closeTip, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeHelp(); closeTip(); closeAbout(); fecharOnboard(); } });

// Instalar app (PWA)
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; showInstallBanner(); });
function showInstallBanner() {
  if (!deferredPrompt || matchMedia('(display-mode: standalone)').matches) return;
  $('installBox').innerHTML = `<div class="banner"><span class="bi">📲</span><span class="bt" style="flex:1;">Instale o <b>Loto+Facil</b> no celular — abre rápido e funciona offline.</span><button class="btn" id="installGo" style="width:auto;padding:8px 15px;flex:none;">Instalar</button><button class="bx" id="installNo" title="Agora não">✕</button></div>`;
  $('installGo').addEventListener('click', doInstall);
  $('installNo').addEventListener('click', () => { $('installBox').innerHTML = ''; });
}
async function doInstall() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  try { await deferredPrompt.userChoice; } catch (e) {}
  deferredPrompt = null; $('installBox').innerHTML = '';
}
window.addEventListener('appinstalled', () => { deferredPrompt = null; $('installBox').innerHTML = ''; });

// Modal Sobre
function openAbout() { $('aboutModal').style.display = 'flex'; document.body.style.overflow = 'hidden'; const ios = /iphone|ipad|ipod/i.test(navigator.userAgent); $('iosHint').style.display = (ios && !deferredPrompt) ? '' : 'none'; }
function closeAbout() { $('aboutModal').style.display = 'none'; document.body.style.overflow = ''; }
$('aboutBtn').addEventListener('click', openAbout);
$('aboutClose').addEventListener('click', closeAbout);
$('aboutModal').addEventListener('click', e => { if (e.target === $('aboutModal')) closeAbout(); });
// Onboarding (boas-vindas no 1º acesso)
function fecharOnboard() { const m = $('onboardModal'); if (m) m.style.display = 'none'; document.body.style.overflow = ''; try { localStorage.setItem('lotomais-onboarded', '1'); } catch (e) {} }
function maybeOnboard() { try { if (localStorage.getItem('lotomais-onboarded')) return; } catch (e) { return; } const m = $('onboardModal'); if (!m) return; m.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
if ($('onbClose')) $('onbClose').addEventListener('click', fecharOnboard);
if ($('onbStart')) $('onbStart').addEventListener('click', fecharOnboard);
if ($('onboardModal')) $('onboardModal').addEventListener('click', e => { if (e.target === $('onboardModal')) fecharOnboard(); });
$('apostarClose').addEventListener('click', fecharApostar);
$('apostarModal').addEventListener('click', e => { if (e.target === $('apostarModal')) fecharApostar(); });
$('installBtn2').addEventListener('click', () => { if (deferredPrompt) doInstall(); else $('iosHint').style.display = ''; });
$('shareApp').addEventListener('click', () => compartilhar('🍀 Loto+Facil — análise e gerador de jogos das loterias da Caixa:\n' + APP_URL));
// Indicar o app pra um amigo (card do Painel). Se logado, usa o link de indicação (ganha Pro); senão, o link normal.
function linkIndicacao() { return (typeof usuario !== 'undefined' && usuario) ? ('https://lotomaisfacil.criarsolucoesia.com/app.html?ref=' + usuario.id) : APP_URL; }
if ($('indicarBtn')) $('indicarBtn').addEventListener('click', () => compartilhar('🍀 Uso o *Loto+Facil* pra analisar e gerar jogos das loterias da Caixa. Testa aí:\n' + linkIndicacao()));
$('copyLink').addEventListener('click', e => { if (navigator.clipboard) navigator.clipboard.writeText(APP_URL).then(() => { e.target.textContent = '✓ Copiado'; setTimeout(() => e.target.textContent = '🔗 Copiar link', 1500); }).catch(() => {}); });

// Tema
function applyTheme(t) { document.documentElement.setAttribute('data-theme', t); try { localStorage.setItem('lotomais-theme', t); } catch (e) {} }
(function () { let t; try { t = localStorage.getItem('lotomais-theme'); } catch (e) {} if (t) applyTheme(t); })();
$('themeBtn').addEventListener('click', () => { const cur = document.documentElement.getAttribute('data-theme'); const dark = cur ? cur === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; applyTheme(dark ? 'light' : 'dark'); });

/* ================= Contas (Supabase) ================= */
const SB = (window.LOTO_CFG && window.LOTO_CFG.SUPABASE_URL && window.supabase)
  ? window.supabase.createClient(window.LOTO_CFG.SUPABASE_URL, window.LOTO_CFG.SUPABASE_ANON_KEY)
  : null;
let usuario = null, perfil = null, modoCadastro = false;
const VAPID_PUBLIC = (window.LOTO_CFG && window.LOTO_CFG.VAPID_PUBLIC) || '';
const APP_VER = 'v60';
const ADMIN_EMAIL = 'kalebsolucoes@gmail.com';
// Métrica simples e anônima (contador por tipo de evento). Nunca guarda quem foi.
function registrar(tipo) { try { if (SB) SB.rpc('registrar_evento', { p_tipo: tipo }); } catch (e) {} }
function registrarUmaVez(tipo) { try { const k = 'lotomais-ses-' + tipo; if (!sessionStorage.getItem(k)) { registrar(tipo); sessionStorage.setItem(k, '1'); } } catch (e) { registrar(tipo); } }

// Anúncios (AdSense) — só para usuário grátis; some para o Pro. Sem IDs no config, nada aparece.
const ADSENSE_CLIENT = (window.LOTO_CFG && window.LOTO_CFG.ADSENSE_CLIENT) || '';
const ADSENSE_SLOT = (window.LOTO_CFG && window.LOTO_CFG.ADSENSE_SLOT) || '';
let adsScriptCarregado = false;
function anunciosAtivos() { return !!(ADSENSE_CLIENT && ADSENSE_SLOT && !isPro()); }
function initAnuncios() {
  const box = $('adPainel'); if (!box) return;
  if (!anunciosAtivos()) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = '';
  if (!adsScriptCarregado) {
    const s = document.createElement('script');
    s.async = true; s.setAttribute('crossorigin', 'anonymous');
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + ADSENSE_CLIENT;
    document.head.appendChild(s);
    adsScriptCarregado = true;
  }
  if (!box.querySelector('.adsbygoogle')) {
    box.innerHTML = `<div class="sub" style="font-size:11px;color:var(--muted);margin-bottom:4px;">publicidade</div><ins class="adsbygoogle" style="display:block" data-ad-client="${ADSENSE_CLIENT}" data-ad-slot="${ADSENSE_SLOT}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
  }
}
function trialAtivo() { return !!(perfil && perfil.trial_ate && new Date(perfil.trial_ate) > new Date()); }
function isPro() { return !!(perfil && ((perfil.plano === 'pro' && (!perfil.pro_ate || new Date(perfil.pro_ate) > new Date())) || trialAtivo())); }
function nomeUsuario() { return (perfil && perfil.nome) || (usuario && usuario.email) || ''; }

async function carregarPerfil() {
  if (!SB || !usuario) { perfil = null; return; }
  try { const { data } = await SB.from('perfis').select('nome,plano,pro_ate,trial_ate,ref_by').eq('id', usuario.id).single(); perfil = data || { nome: '', plano: 'free' }; }
  catch (e) { perfil = { nome: '', plano: 'free' }; }
}
function atualizarContaBtn() {
  const b = $('contaBtn'); if (!b) return;
  if (usuario) { b.textContent = (nomeUsuario()[0] || '?').toUpperCase(); b.style.background = 'var(--violet)'; b.style.color = '#fff'; }
  else { b.textContent = '👤'; b.style.background = ''; b.style.color = ''; }
}
function traduzErro(m) {
  m = (m || '').toLowerCase();
  if (m.includes('invalid login') || m.includes('invalid credentials')) return 'Email ou senha incorretos.';
  if (m.includes('already registered') || m.includes('already been')) return 'Este email já tem conta. É só fazer login.';
  if (m.includes('at least 6') || (m.includes('password') && m.includes('6'))) return 'A senha precisa de pelo menos 6 caracteres.';
  if (m.includes('valid email') || m.includes('invalid email')) return 'Email inválido. Confira se digitou certo.';
  if (m.includes('email not confirmed') || m.includes('not confirmed')) return 'Confirme seu email antes de entrar (veja a caixa de entrada e o spam).';
  if (m.includes('rate limit') || m.includes('too many') || m.includes('for security purposes')) return 'Muitas tentativas. Espere um minutinho e tente de novo.';
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('load failed')) return 'Sem conexão. Verifique a internet e tente de novo.';
  return 'Não consegui agora. Tente de novo em instantes.';
}
function renderContaBody() {
  const body = $('contaBody'); if (!body) return;
  if (!SB) { body.innerHTML = `<div class="note">As contas ainda não estão configuradas.</div>`; return; }
  if (usuario) {
    const nome = nomeUsuario(), pro = isPro(), ini = (nome[0] || '?').toUpperCase();
    const emTrial = trialAtivo();
    const trialDisponivel = !!(perfil && !perfil.trial_ate);
    const diasTrial = emTrial ? Math.max(1, Math.ceil((new Date(perfil.trial_ate) - Date.now()) / 86400000)) : 0;
    const benef = `No <b>Pro</b> você libera: fechamentos, gerar muitos jogos de uma vez, sincronizar na nuvem e <b>navegar sem anúncios</b>.`;
    const planosBtns = `<button class="btn" id="btnUpgrade" style="margin-top:12px;">⭐ Assinar Pro — R$ 9,90 / 30 dias</button><button class="btn sec" id="btnUpgradeAno" style="margin-top:10px;">📅 Plano anual — R$ 89,90 / ano <span style="opacity:.75;font-weight:600;">(≈ R$ 7,49/mês)</span></button>`;
    let meio;
    if (pro && emTrial) meio = `<div class="note" style="margin-top:6px;border-color:var(--gold);">🎁 <b>Teste Pro ativo</b> — termina em ${diasTrial} dia(s). Para continuar depois, assine o Pro.</div>${planosBtns}`;
    else if (pro) meio = '';
    else if (trialDisponivel) meio = `<div class="note" style="margin-top:6px;">${benef}</div><button class="btn" id="btnTrial" style="margin-top:12px;">🎁 Ativar 7 dias grátis</button>${planosBtns}`;
    else meio = `<div class="note" style="margin-top:6px;">${benef}</div>${planosBtns}`;
    body.innerHTML = `<div style="text-align:center;padding:12px 0;">
        <div style="width:60px;height:60px;border-radius:50%;background:var(--violet);color:#fff;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800;margin:0 auto 10px;">${ini}</div>
        <div style="font-weight:800;font-size:17px;">${nome}</div>
        <div class="sub" style="margin:2px 0 0;">${usuario.email}</div>
        <div style="margin-top:12px;"><span class="tagm" style="border-color:transparent;font-size:13px;padding:5px 14px;${pro ? 'background:color-mix(in srgb,var(--gold) 22%,transparent);color:var(--amber);' : ''}">${pro ? (emTrial ? '⭐ Pro (teste)' : '⭐ Plano Pro') : 'Plano Grátis'}</span></div>
      </div>
      ${meio}
      ${refSectionHTML()}
      ${usuario.email === ADMIN_EMAIL ? '<button class="btn sec" id="btnMetricas" style="margin-top:14px;">📊 Métricas (admin)</button>' : ''}
      <button class="btn sec" id="btnSair" style="margin-top:${usuario.email === ADMIN_EMAIL ? '10' : '14'}px;">Sair</button>`;
    $('btnSair').addEventListener('click', sair);
    if ($('btnMetricas')) $('btnMetricas').addEventListener('click', verMetricas);
    if ($('btnUpgrade')) { $('btnUpgrade').addEventListener('click', () => assinarPro('mensal')); if (!pro) registrarUmaVez('viu_pro'); }
    if ($('btnUpgradeAno')) $('btnUpgradeAno').addEventListener('click', () => assinarPro('anual'));
    if ($('btnTrial')) $('btnTrial').addEventListener('click', ativarTrial);
    if ($('refCopy')) $('refCopy').addEventListener('click', () => { const i = $('refLink'); i.select(); if (navigator.clipboard) navigator.clipboard.writeText(i.value).then(() => { $('refCopy').textContent = '✓'; setTimeout(() => $('refCopy').textContent = 'Copiar', 1500); }).catch(() => {}); });
    if ($('refShare')) $('refShare').addEventListener('click', () => compartilhar('🍀 Uso o Loto+Facil pra analisar e gerar jogos das loterias. Testa aí:\n' + $('refLink').value));
  } else {
    body.innerHTML = `<p class="sub" style="margin:10px 0 14px;">${modoCadastro ? 'Crie sua conta para salvar e sincronizar seus jogos entre aparelhos.' : 'Entre para acessar seus jogos em qualquer aparelho.'}</p>
      ${modoCadastro ? `<label class="field">Nome<input type="text" id="acNome" autocomplete="name"></label>` : ''}
      <label class="field">Email<input type="email" id="acEmail" autocomplete="email"></label>
      <label class="field">Senha<input type="password" id="acSenha" autocomplete="${modoCadastro ? 'new-password' : 'current-password'}"></label>
      <div id="acErro" class="note" style="border-color:var(--red);color:var(--red);display:none;margin-bottom:10px;"></div>
      <button class="btn" id="acSubmit">${modoCadastro ? 'Cadastrar' : 'Entrar'}</button>
      ${modoCadastro ? '' : `<p style="text-align:center;margin:10px 0 0;"><button id="acEsqueci" type="button" style="background:none;border:none;color:var(--muted);font-size:13px;cursor:pointer;font-family:inherit;text-decoration:underline;">Esqueci minha senha</button></p>`}
      <div style="display:flex;align-items:center;gap:10px;margin:14px 0 2px;color:var(--muted);font-size:12px;"><span style="flex:1;height:1px;background:var(--line);"></span>ou<span style="flex:1;height:1px;background:var(--line);"></span></div>
      <button class="btn sec" id="acGoogle" style="width:100%;display:flex;align-items:center;justify-content:center;gap:8px;"><span style="font-weight:800;color:#4285F4;">G</span> Continuar com Google</button>
      <p class="sub" style="text-align:center;margin-top:14px;">${modoCadastro ? 'Já tem conta?' : 'Não tem conta?'} <button id="acToggle" type="button" style="background:none;border:none;color:var(--violet);font-weight:700;cursor:pointer;font-family:inherit;">${modoCadastro ? 'Entrar' : 'Criar conta'}</button></p>
      <div style="border-top:1px solid var(--line);margin:16px 0 0;padding-top:16px;text-align:center;">
        <button class="btn sec" id="acInstalar" style="width:100%;">📲 Instalar o app no celular</button>
        <div id="acIosHint" class="note" style="display:none;margin-top:10px;text-align:left;">No iPhone: toque em <b>Compartilhar</b> (o quadrado com a seta) e depois em <b>"Adicionar à Tela de Início"</b>.</div>
      </div>`;
    $('acToggle').addEventListener('click', () => { modoCadastro = !modoCadastro; renderContaBody(); });
    $('acSubmit').addEventListener('click', submitAuth);
    $('acSenha').addEventListener('keydown', e => { if (e.key === 'Enter') submitAuth(); });
    if ($('acGoogle')) $('acGoogle').addEventListener('click', entrarComGoogle);
    if ($('acEsqueci')) $('acEsqueci').addEventListener('click', esqueciSenha);
    $('acInstalar').addEventListener('click', () => { if (deferredPrompt) doInstall(); else $('acIosHint').style.display = ''; });
  }
  if (pushSuportado()) { body.insertAdjacentHTML('beforeend', pushSectionHTML()); wirePush(); }
}
async function verMetricas() {
  const body = $('contaBody'); if (!body) return;
  body.innerHTML = `<div class="note">Carregando métricas…</div>`;
  let dados = [];
  try { const { data, error } = await SB.rpc('ler_metricas'); if (!error && data) dados = data; } catch (e) {}
  const rotulos = { landing_view: 'Visitas na landing', app_open: 'Aberturas do app', signup: 'Cadastros', viu_pro: 'Viram a oferta Pro', clicou_assinar: 'Clicaram em Assinar', trial: 'Testes Pro ativados', pro: 'Pagamentos Pro', push_on: 'Avisos ativados' };
  const td = 'style="padding:7px 8px;border-bottom:1px solid var(--line);"', tdc = 'style="padding:7px 8px;border-bottom:1px solid var(--line);text-align:center;"';
  const rows = dados.length ? dados.map(d => `<tr><td ${td}>${rotulos[d.tipo] || d.tipo}</td><td ${tdc}><b>${d.total}</b></td><td ${tdc}>${d.hoje}</td></tr>`).join('')
    : `<tr><td colspan="3" ${td} style="color:var(--muted);">Ainda sem dados (confira se rodou o supabase-metricas.sql e o supabase-admin.sql).</td></tr>`;
  // Funil de conversão (free -> Pro)
  const tot = {}; dados.forEach(d => tot[d.tipo] = d.total || 0);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';
  const funilEtapas = [
    ['app_open', 'Abriram o app'], ['viu_pro', 'Viram a oferta Pro'],
    ['clicou_assinar', 'Clicaram em Assinar'], ['pro', 'Pagaram Pro']
  ];
  const base = tot.app_open || 0;
  const funilRows = funilEtapas.map((e, i) => {
    const v = tot[e[0]] || 0; const ant = i > 0 ? (tot[funilEtapas[i - 1][0]] || 0) : 0;
    const w = base ? Math.max(3, Math.round((v / base) * 100)) : 0;
    const passo = i > 0 ? ` <span style="color:var(--muted);">(${pct(v, ant)} da etapa anterior)</span>` : '';
    return `<div style="margin:6px 0;"><div style="font-size:12px;margin-bottom:2px;">${e[1]}: <b>${v}</b>${passo}</div><div style="height:10px;border-radius:6px;background:var(--line);overflow:hidden;"><div style="height:100%;width:${w}%;background:var(--violet);"></div></div></div>`;
  }).join('');
  const funilHtml = dados.length ? `<h3 style="margin:18px 0 6px;">🔻 Funil free → Pro</h3>${funilRows}<p class="sub" style="margin:6px 0 0;">Conversão geral: <b>${pct(tot.pro || 0, base)}</b> dos que abrem o app.</p>` : '';
  body.innerHTML = `<h2 style="margin:4px 0 2px;">📊 Métricas</h2><p class="sub" style="margin:0 0 12px;">Últimos 30 dias · sem dados pessoais.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <thead><tr><th style="text-align:left;padding:6px 8px;color:var(--muted);">Evento</th><th style="padding:6px 8px;color:var(--muted);">30 dias</th><th style="padding:6px 8px;color:var(--muted);">Hoje</th></tr></thead>
      <tbody>${rows}</tbody></table>
    ${funilHtml}
    <button class="btn sec" id="metBack" style="margin-top:16px;">← Voltar</button>`;
  $('metBack').addEventListener('click', renderContaBody);
}
async function submitAuth() {
  const email = ($('acEmail').value || '').trim(), senha = $('acSenha').value, erro = $('acErro');
  erro.style.display = 'none';
  if (!email || !senha) { erro.textContent = 'Preencha email e senha.'; erro.style.color = 'var(--red)'; erro.style.borderColor = 'var(--red)'; erro.style.display = ''; return; }
  const btn = $('acSubmit'), txt = btn.textContent; btn.disabled = true; btn.textContent = 'Aguarde…';
  try {
    if (modoCadastro) {
      const { data, error } = await SB.auth.signUp({ email, password: senha, options: { data: { nome: ($('acNome').value || '').trim() } } });
      if (error) throw error;
      registrar('signup');
      if (!data.session) { erro.style.color = 'var(--ink-soft)'; erro.style.borderColor = 'var(--line)'; erro.textContent = 'Conta criada! Confirme pelo email e depois entre.'; erro.style.display = ''; btn.disabled = false; btn.textContent = txt; return; }
    } else {
      const { error } = await SB.auth.signInWithPassword({ email, password: senha });
      if (error) throw error;
    }
    closeConta();
  } catch (e) { erro.textContent = traduzErro(e.message); erro.style.color = 'var(--red)'; erro.style.borderColor = 'var(--red)'; erro.style.display = ''; btn.disabled = false; btn.textContent = txt; }
}
async function entrarComGoogle() {
  if (!SB) return;
  try {
    const { error } = await SB.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/app.html' } });
    if (error) throw error;
  } catch (e) { avisar('Não consegui abrir o login com Google agora. Tente entrar com email e senha.', 'Entrar com Google'); }
}
/* ===== Esqueci minha senha (envia link por email) ===== */
async function esqueciSenha() {
  if (!SB) return;
  const email = ($('acEmail').value || '').trim(), erro = $('acErro');
  erro.style.display = 'none';
  if (!email) { erro.style.color = 'var(--red)'; erro.style.borderColor = 'var(--red)'; erro.textContent = 'Digite seu email acima para enviarmos o link.'; erro.style.display = ''; $('acEmail').focus(); return; }
  const btn = $('acEsqueci'), t = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Enviando…'; }
  try {
    const { error } = await SB.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/app.html' });
    if (error) throw error;
    erro.style.color = 'var(--ink-soft)'; erro.style.borderColor = 'var(--line)';
    erro.textContent = 'Enviamos um link para ' + email + '. Veja sua caixa de entrada (e o spam) e toque no link para criar uma nova senha.';
    erro.style.display = '';
  } catch (e) {
    erro.style.color = 'var(--red)'; erro.style.borderColor = 'var(--red)'; erro.textContent = traduzErro(e.message); erro.style.display = '';
  } finally { if (btn) { btn.disabled = false; btn.textContent = t; } }
}
/* Caixa de digitação de senha (igual perguntar, mas mascarada + mínimo 6) */
function perguntarSenha(msg, titulo) {
  return _dlgBase(ctx => {
    ctx.card.innerHTML = (titulo ? '<h3></h3>' : '') + '<p></p><input type="password" autocomplete="new-password"><div class="dlg-hint" style="display:none;font-size:12px;color:#e03b53;margin-top:6px;"></div><div class="dlg-acts"><button class="btn sec" data-no>Cancelar</button><button class="btn" data-yes>Salvar</button></div>';
    if (titulo) ctx.card.querySelector('h3').textContent = titulo;
    ctx.card.querySelector('p').textContent = msg;
    const inp = ctx.card.querySelector('input'), hint = ctx.card.querySelector('.dlg-hint');
    const yes = () => { if ((inp.value || '').length < 6) { hint.textContent = 'A senha precisa de pelo menos 6 caracteres.'; hint.style.display = ''; inp.focus(); return; } ctx.fechar(inp.value); };
    ctx.card.querySelector('[data-yes]').addEventListener('click', yes);
    ctx.card.querySelector('[data-no]').addEventListener('click', () => ctx.fechar(null));
    ctx.enterOk = yes; ctx.escVal = null; ctx.focar = () => inp.focus();
  });
}
/* Fluxo de criar nova senha, acionado quando o link do email abre o app (evento PASSWORD_RECOVERY) */
let _recoveryTratado = false;
async function fluxoNovaSenha() {
  if (!SB || _recoveryTratado) return;
  _recoveryTratado = true;
  const nova = await perguntarSenha('Escolha uma nova senha para sua conta (mínimo 6 caracteres).', '🔑 Criar nova senha');
  if (nova == null) { _recoveryTratado = false; return; }
  try {
    const { error } = await SB.auth.updateUser({ password: nova });
    if (error) throw error;
    await avisar('Senha alterada com sucesso! Você já está conectado.', '✅ Senha atualizada');
    atualizarContaBtn(); aplicarGating();
  } catch (e) { _recoveryTratado = false; avisar(traduzErro(e.message), 'Nova senha'); }
}
async function ativarTrial() {
  if (!SB || !usuario || !perfil) { openConta(); return; }
  if (perfil.trial_ate) return; // já usou o teste
  const btn = $('btnTrial'); if (btn) { btn.disabled = true; btn.textContent = 'Ativando…'; }
  try {
    const { data, error } = await SB.rpc('ativar_trial'); // função segura no banco (só o próprio trial_ate, 1× só)
    if (error) throw error;
    perfil.trial_ate = data || perfil.trial_ate; registrar('trial');
    renderContaBody();
    if (typeof aplicarGating === 'function') aplicarGating();
    if (typeof puxarJogosNuvem === 'function') puxarJogosNuvem();
    avisar('Aproveite os fechamentos, a geração em massa e a sincronização na nuvem.', '🎉 Pro liberado por 7 dias!');
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '🎁 Ativar 7 dias grátis'; }
    avisar('Não consegui ativar o teste agora. Tente de novo em instantes.', 'Teste grátis');
  }
}
async function sair() { if (SB) await SB.auth.signOut(); closeConta(); }
async function assinarPro(plano) {
  if (!SB || !usuario) { openConta(); return; }
  registrar('clicou_assinar');
  const btn = $(plano === 'anual' ? 'btnUpgradeAno' : 'btnUpgrade'); let txt0;
  if (btn) { txt0 = btn.innerHTML; btn.disabled = true; btn.textContent = 'Gerando pagamento…'; }
  try {
    const { data, error } = await SB.functions.invoke('criar-pagamento', { body: { plano: plano || 'mensal' } });
    const link = data && (data.init_point || data.sandbox);
    if (error || !link) throw (error || new Error('sem link'));
    window.location.href = link;
  } catch (e) {
    avisar('Não consegui iniciar o pagamento agora. Tente de novo em instantes.', 'Pagamento');
    if (btn) { btn.disabled = false; btn.innerHTML = txt0; }
  }
}
async function checarRetornoPagamento() {
  const pro = new URLSearchParams(location.search).get('pro');
  if (!pro) return;
  history.replaceState(null, '', location.pathname);
  if (pro === 'ok') {
    const cx = caixaProcesso('Confirmando seu pagamento com o Mercado Pago…', 'Quase lá');
    for (let i = 0; i < 8 && !isPro(); i++) { await carregarPerfil(); if (isPro()) break; await new Promise(r => setTimeout(r, 2000)); }
    atualizarContaBtn(); aplicarGating();
    if (isPro()) { registrar('pro'); await puxarJogosNuvem(); renderMeus(); await cx.sucesso('Seu Pro está ativo. Aproveite os fechamentos, a geração em massa e a sincronização na nuvem!', '🎉 Pagamento confirmado'); }
    else await cx.sucesso('Recebemos seu pagamento — pode levar alguns instantes para liberar o Pro. É só recarregar o app em breve.', 'Pagamento recebido');
  } else if (pro === 'falhou') avisar('O pagamento não foi concluído. Pode tentar de novo quando quiser.', 'Pagamento não concluído');
}
function openConta() { renderContaBody(); $('contaModal').style.display = 'flex'; document.body.style.overflow = 'hidden'; }
function closeConta() { $('contaModal').style.display = 'none'; document.body.style.overflow = ''; }
window.abrirConta = openConta;
$('contaBtn').addEventListener('click', openConta);
$('contaClose').addEventListener('click', closeConta);
$('contaModal').addEventListener('click', e => { if (e.target === $('contaModal')) closeConta(); });

/* --------- Gating do Pro --------- */
function proNote(recurso) { return `<div class="note" style="border-color:var(--gold);"><b>🔒 ${recurso} é um recurso Pro.</b><br>Entre na sua conta e assine o Pro para liberar. <button class="chip" type="button" onclick="abrirConta()" style="margin-top:8px;">Ver plano Pro</button></div>`; }
function aplicarGating() {
  const pro = isPro(), gc = $('genCount');
  if (gc) { gc.max = pro ? 20 : 3; if (!pro && (parseInt(gc.value) || 1) > 3) gc.value = 3; }
  const ft = $('gerToggle') && $('gerToggle').querySelector('[data-mode="fechamento"]');
  if (ft && typeof L !== 'undefined') ft.textContent = (!pro && L.fechamento !== false) ? 'Fechamento 🔒' : 'Fechamento';
  if (typeof initAnuncios === 'function') initAnuncios();
}

/* --------- Push (avisos de resultado) — opt-in --------- */
function pushSuportado() { return !!(VAPID_PUBLIC && SB && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window); }
function urlBase64ToUint8Array(base64) {
  const pad = '='.repeat((4 - base64.length % 4) % 4);
  const b64 = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64), arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}
function pushSectionHTML() {
  return `<div style="border-top:1px solid var(--line);margin-top:16px;padding-top:14px;">
    <label style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;cursor:pointer;">
      <span style="flex:1;"><b>🔔 Avisar quando sair o resultado</b><br><span class="sub">Receba uma notificação no aparelho quando um novo sorteio for publicado.</span></span>
      <input type="checkbox" id="pushToggle" style="width:22px;height:22px;flex:none;margin-top:2px;accent-color:var(--violet);cursor:pointer;">
    </label>
    <div id="pushMsg" class="sub" style="margin-top:8px;"></div>
    <div class="sub" style="margin-top:10px;text-align:right;opacity:.6;font-size:11px;">Loto+Facil ${APP_VER}</div>
  </div>`;
}
async function wirePush() {
  const cb = $('pushToggle'); if (!cb) return;
  const msg = $('pushMsg');
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
    cb.checked = false; cb.disabled = true;
    if (msg) msg.textContent = 'As notificações estão bloqueadas nas configurações do navegador.';
    return;
  }
  try { const reg = await navigator.serviceWorker.ready; cb.checked = !!(await reg.pushManager.getSubscription()); } catch (e) {}
  cb.addEventListener('change', async () => {
    cb.disabled = true; if (msg) { msg.textContent = 'Aguarde…'; msg.style.color = ''; }
    if (cb.checked) {
      const r = await ativarPush();
      cb.checked = (r === 'ok');
      if (msg) {
        const txt = {
          'ok': '✅ Avisos ativados neste aparelho.',
          'sem-suporte': 'Este navegador/aparelho não suporta notificações. No iPhone, instale o app na tela inicial primeiro.',
          'sem-permissao': 'Você precisa permitir as notificações para ativar.',
          'sem-inscricao': 'Não consegui criar a inscrição de push neste aparelho.'
        }[r] || ('Não consegui salvar a inscrição. ' + r);
        msg.textContent = txt; msg.style.color = (r === 'ok') ? '' : 'var(--red)';
      }
    } else { await desativarPush(); if (msg) { msg.textContent = 'Avisos desativados neste aparelho.'; msg.style.color = ''; } }
    cb.disabled = false;
  });
}
async function ativarPush() {
  if (!pushSuportado()) return 'sem-suporte';
  let perm;
  try { perm = await Notification.requestPermission(); } catch (e) { return 'sem-permissao'; }
  if (perm !== 'granted') return 'sem-permissao';
  let sub;
  try {
    const reg = await navigator.serviceWorker.ready;
    sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC) });
  } catch (e) { return 'sem-inscricao'; }
  try {
    const j = sub.toJSON();
    const { error } = await SB.rpc('salvar_push', { p_endpoint: sub.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) return 'banco: ' + (error.message || error.code || 'erro');
    registrar('push_on');
    return 'ok';
  } catch (e) { return 'banco: ' + (e.message || 'exceção'); }
}
async function desativarPush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { try { await SB.rpc('remover_push', { p_endpoint: sub.endpoint }); } catch (e) {} await sub.unsubscribe(); }
  } catch (e) {}
}
// Ao abrir o app: se já existe uma inscrição no navegador, garante que ela está no banco.
// Conserta quem se inscreveu numa versão antiga (inscrição no navegador, mas sem gravar no banco).
async function sincronizarPush() {
  try {
    if (!pushSuportado() || (typeof Notification !== 'undefined' && Notification.permission !== 'granted')) return;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    const j = sub.toJSON();
    await SB.rpc('salvar_push', { p_endpoint: sub.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  } catch (e) {}
}

/* --------- Sincronização dos jogos (Pro) --------- */
async function puxarJogosNuvem() {
  if (!SB || !usuario || !isPro()) return;
  try {
    const { data } = await SB.from('jogos').select('*').eq('user_id', usuario.id);
    if (!data) return;
    const porLot = {};
    data.forEach(r => { const o = { id: r.id, nums: r.nums, nome: r.nome || '', cart: r.cart, alvo: r.alvo, created: Number(r.created) }; if (r.mes) o.mes = r.mes; (porLot[r.loteria] = porLot[r.loteria] || []).push(o); });
    Object.keys(porLot).forEach(k => {
      if (!LOTERIAS[k]) return;
      const local = loadMeusFor(k), ids = new Set(local.map(j => j.id));
      porLot[k].forEach(j => { if (!ids.has(j.id)) local.push(j); });
      saveMeusFor(k, local);
    });
    meusJogos = loadMeus();
  } catch (e) {}
}
async function enviarJogosNuvem(k, jogos) {
  if (!SB || !usuario || !isPro() || !jogos.length) return;
  const rows = jogos.map(j => { const r = { id: j.id, user_id: usuario.id, loteria: k, nums: j.nums, nome: j.nome || '', cart: j.cart, alvo: j.alvo, created: j.created }; if (j.mes) r.mes = j.mes; return r; });
  try { await SB.from('jogos').upsert(rows); } catch (e) {}
}
async function removerJogosNuvem(ids) { if (!SB || !usuario || !isPro() || !ids.length) return; try { await SB.from('jogos').delete().in('id', ids); } catch (e) {} }
async function enviarTudoNuvem() { if (!isPro()) return; for (const k of Object.keys(LOTERIAS)) { const arr = loadMeusFor(k); if (arr.length) await enviarJogosNuvem(k, arr); } }
async function renomearNuvem(ids, nome) { if (!SB || !usuario || !isPro() || !ids.length) return; try { await SB.from('jogos').update({ nome }).in('id', ids); } catch (e) {} }

// Indique e ganhe: guarda o ?ref= da URL e registra o indicador quando o usuário loga.
try { const ref = new URLSearchParams(location.search).get('ref'); if (ref) localStorage.setItem('lotomais-ref', ref); } catch (e) {}
async function aplicarReferral() {
  if (!SB || !usuario || !perfil || perfil.ref_by) { try { if (perfil && perfil.ref_by) localStorage.removeItem('lotomais-ref'); } catch (e) {} return; }
  let ref; try { ref = localStorage.getItem('lotomais-ref'); } catch (e) {}
  if (!ref || ref === usuario.id) return;
  try { await SB.rpc('set_referral', { ref }); perfil.ref_by = ref; localStorage.removeItem('lotomais-ref'); } catch (e) {}
}
function refSectionHTML() {
  if (!usuario) return '';
  const link = 'https://lotomaisfacil.criarsolucoesia.com/app.html?ref=' + usuario.id;
  return `<div style="border-top:1px solid var(--line);margin-top:16px;padding-top:14px;">
    <b>🎁 Indique e ganhe</b>
    <div class="sub" style="margin:2px 0 10px;">Quando alguém <b>assinar o Pro</b> pelo seu link, você ganha <b>15 dias de Pro</b>.</div>
    <div style="display:flex;gap:6px;">
      <input type="text" id="refLink" readonly value="${link}" style="flex:1;margin-top:0;font-size:12px;" onclick="this.select()">
      <button class="chip" id="refCopy" type="button" style="flex:none;padding:8px 12px;">Copiar</button>
    </div>
    <button class="btn sec" id="refShare" style="margin-top:10px;">📱 Compartilhar no WhatsApp</button>
  </div>`;
}
async function initAuth() {
  if (!SB) { atualizarContaBtn(); return; }
  // O link de "esqueci a senha" abre o app com #...type=recovery (a lib limpa o hash ao processar) — guardo antes.
  const ehRecovery = /type=recovery/.test(location.hash || '');
  SB.auth.onAuthStateChange(async (ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') { fluxoNovaSenha(); return; }
    usuario = session ? session.user : null;
    await carregarPerfil();
    if (usuario) await aplicarReferral();
    atualizarContaBtn(); aplicarGating();
    if (usuario && isPro()) await puxarJogosNuvem();
    renderMeus();
    if ($('contaModal').style.display === 'flex') renderContaBody();
  });
  const { data } = await SB.auth.getSession();
  usuario = data.session ? data.session.user : null;
  if (usuario) { await carregarPerfil(); await aplicarReferral(); }
  atualizarContaBtn(); aplicarGating();
  if (usuario && isPro()) await puxarJogosNuvem();
  renderMeus();
  if (usuario) checarRetornoPagamento();
  if (ehRecovery) fluxoNovaSenha(); // reforço, caso o evento PASSWORD_RECOVERY tenha passado antes do listener
}

/* ================= Init ================= */
/* ===== Auto-atualização: busca resultados novos direto (via /api/resultados),
   sem depender do robô agendado. Se vier concurso novo, mescla e re-renderiza. ===== */
async function catchUp(key) {
  try {
    const base = (window.LOTO_DB && window.LOTO_DB[key]) ? window.LOTO_DB[key] : [];
    const maxLocal = base.length ? Math.max(...base.map(d => d[0])) : 0;
    const r = await fetch('/api/resultados?loteria=' + key + '&desde=' + maxLocal, { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    if (!j || !j.ok) return;
    // próximo concurso + prêmio estimado (guarda mesmo quando não há resultado novo)
    if (j.proximo) { window.LOTO_PROX = window.LOTO_PROX || {}; window.LOTO_PROX[key] = j.proximo; if (KEY === key) renderProximo(key); }
    if (!Array.isArray(j.entries) || !j.entries.length) return;

    window.LOTO_DB = window.LOTO_DB || {};
    const arr = (window.LOTO_DB[key] || []).slice();
    const vistos = new Set(arr.map(d => d[0] + '|' + (d[2] || []).join(',')));
    let add = 0;
    j.entries.forEach(e => {
      if (!e || !Array.isArray(e[2])) return;
      const id = e[0] + '|' + e[2].join(',');
      if (!vistos.has(id)) { arr.push(e); vistos.add(id); add++; }
    });
    if (!add) return;
    arr.sort((a, b) => a[0] - b[0]);
    window.LOTO_DB[key] = arr;
    if (j.premios && j.premios.concurso) { window.LOTO_PREMIOS = window.LOTO_PREMIOS || {}; window.LOTO_PREMIOS[key] = j.premios; }
    if (KEY === key) buildLottery(key); // só re-renderiza se o usuário ainda está nesta loteria
  } catch (e) { /* silencioso: mantém os dados que vieram no pacote */ }
}

/* ===== Próximo concurso + prêmio estimado + "sorteios de hoje" ===== */
const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
function parseBR(d) { if (!d) return null; const m = d.slice(0, 10).split('/'); if (m.length < 3) return null; return new Date(+m[2], +m[1] - 1, +m[0]); }
function hojeBR() { return new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }); } // dd/mm/aaaa
function ehHoje(d) { return !!d && d.slice(0, 10) === hojeBR(); }
function diaSemana(d) { const dt = parseBR(d); return dt ? DIAS_SEMANA[dt.getDay()] : ''; }
function estimDe(p) { return p ? (p.acumulado && p.acumuladoValor ? p.acumuladoValor : p.estimativa) : 0; }

function renderProximo(key) {
  const el = $('proxConc'); if (!el) return;
  const p = (window.LOTO_PROX || {})[key];
  if (!p || (!p.numero && !p.data)) { el.innerHTML = ''; return; }
  const cor = L.cor;
  const dataTxt = p.data ? diaSemana(p.data) + ', ' + p.data.slice(0, 5) : '';
  const estim = estimDe(p);
  const rotulo = p.acumulado ? '💥 Acumulado! Estimativa' : '🎁 Prêmio estimado';
  el.innerHTML = `<div class="card" style="border-left:4px solid ${cor};display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;">
    <div style="flex:1;min-width:170px;">
      <div style="font-weight:800;font-size:15px;">🎟️ Próximo: ${L.nome}${p.numero ? ' #' + p.numero : ''}</div>
      <div class="sub" style="margin:2px 0 0;">${dataTxt}${ehHoje(p.data) ? ' · <b style="color:var(--green);">é hoje!</b>' : ''}</div>
    </div>
    ${estim ? `<div style="text-align:right;"><div style="font-size:11px;color:var(--muted);font-weight:700;">${rotulo}</div><div style="font-weight:800;font-size:17px;color:${cor};">${money(estim)}</div></div>` : ''}
  </div>`;
}

async function carregarQuaisHoje() {
  const el = $('quaisHoje'); if (!el) return;
  try {
    const r = await fetch('/api/proximos', { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    if (!j || !j.ok || !j.loterias) return;
    const hoje = hojeBR();
    const doDia = Object.keys(j.loterias).map(k => ({ k, ...j.loterias[k] }))
      .filter(x => x.proximo && x.proximo.data && x.proximo.data.slice(0, 10) === hoje)
      .sort((a, b) => estimDe(b.proximo) - estimDe(a.proximo));
    if (!doDia.length) { el.innerHTML = ''; return; }
    const chips = doDia.map(x => {
      const cor = (LOTERIAS[x.k] || {}).cor || 'var(--violet)';
      const e = estimDe(x.proximo);
      return `<button class="chip qh" data-lot="${x.k}" type="button" style="display:flex;flex-direction:column;align-items:flex-start;gap:1px;border-left:3px solid ${cor};padding:8px 12px;text-align:left;">
        <span style="font-weight:800;">${x.nome}${x.proximo.numero ? ' #' + x.proximo.numero : ''}</span>
        <span style="font-size:11px;color:var(--muted);">${x.proximo.acumulado ? '💥 acumulado · ' : ''}${e ? '~' + moneyShort(e) : 'sorteio hoje'}</span>
      </button>`;
    }).join('');
    el.innerHTML = `<div class="card"><div style="font-weight:800;margin-bottom:8px;">🗓️ Sorteios de hoje <span class="hint">toque para abrir</span></div><div class="chips">${chips}</div></div>`;
    el.querySelectorAll('.qh').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.lot; $('lotSel').value = k; buildLottery(k); catchUp(k);
      try { localStorage.setItem('lotomais-loteria', k); } catch (e) {}
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
  } catch (e) { /* silencioso */ }
}

(function init() {
  let key = 'lotofacil'; try { const k = localStorage.getItem('lotomais-loteria'); if (k && LOTERIAS[k]) key = k; } catch (e) {}
  $('lotSel').value = key;
  buildLottery(key);
  catchUp(key);
  carregarQuaisHoje();
  initAuth();
  setTimeout(sincronizarPush, 3000); // regrava a inscrição de push no banco, se houver
  try { const k = 'lotomais-ev-' + new Date().toISOString().slice(0, 10); if (!localStorage.getItem(k)) { setTimeout(() => registrar('app_open'), 1500); localStorage.setItem(k, '1'); } } catch (e) {}
  setTimeout(maybeOnboard, 800); // boas-vindas no 1º acesso
})();

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateBanner(); });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
