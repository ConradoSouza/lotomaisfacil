#!/usr/bin/env node
/* Atualiza as bases das loterias com os concursos novos.
   Uso: node scripts/atualizar.js [loteria...]   (sem argumento = todas)
   Sem dependências — usa o fetch nativo do Node 18+. */
'use strict';
const fs = require('fs');
const path = require('path');

const LOTERIAS = ['lotofacil', 'megasena', 'quina', 'lotomania', 'duplasena', 'diadesorte'];
const NOMES = { lotofacil: 'Lotofácil', megasena: 'Mega-Sena', quina: 'Quina', lotomania: 'Lotomania', duplasena: 'Dupla Sena', diadesorte: 'Dia de Sorte' };
const alvos = process.argv.slice(2).length ? process.argv.slice(2) : LOTERIAS;
const DADOS = path.join(__dirname, '..', 'dados');
const NOVOS = []; // resultados novos desta execução (para o notificar.js)

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getJSON(url, tentativas = 3) {
  let ultErro;
  for (let i = 0; i < tentativas; i++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12000);
      try {
        const r = await fetch(url, { headers: { 'Accept': 'application/json', 'User-Agent': 'Loto+Facil' }, signal: ctrl.signal });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.json();
      } finally { clearTimeout(t); }
    } catch (e) { ultErro = e; if (i < tentativas - 1) await sleep(1500 * (i + 1)); }
  }
  throw ultErro;
}
let houveFalha = false; // marca quando havia concurso novo mas não deu pra buscar
function entriesFrom(key, j) {
  const c = j.concurso || j.numero, dt = j.data || j.dataApuracao;
  const dez = (j.dezenas || j.listaDezenas || []).map(Number);
  if (key === 'duplasena') {
    const seg = (j.listaDezenasSegundoSorteio || []).map(Number);
    if (seg.length) return [[c, dt, dez.slice().sort((a, b) => a - b)], [c, dt, seg.sort((a, b) => a - b)]];
    if (dez.length === 12) return [[c, dt, dez.slice(0, 6).sort((a, b) => a - b)], [c, dt, dez.slice(6, 12).sort((a, b) => a - b)]];
  }
  const entry = [c, dt, dez.slice().sort((a, b) => a - b)];
  if (key === 'diadesorte') entry.push(j.mesSorte || j.nomeTimeCoracaoMesSorte || ''); // Mês da Sorte
  return [entry];
}
function premiosFrom(j) {
  const premios = {}, lista = j.premiacoes || j.listaRateioPremio || [];
  lista.forEach(p => {
    const desc = p.descricao != null ? p.descricao : (p.descricaoFaixa != null ? p.descricaoFaixa : p.faixa);
    const h = parseInt(desc);
    if (isNaN(h)) return;
    const v = p.valorPremio || 0, g = (p.ganhadores != null ? p.ganhadores : p.numeroDeGanhadores) || 0;
    if (!premios[h] || v > premios[h][0]) premios[h] = [v, g];
  });
  return { concurso: j.concurso || j.numero, data: j.data || j.dataApuracao, premios };
}
const GUIDI = (key) => 'https://api.guidi.dev.br/loteria/' + key;              // espelho da Caixa, atualizado
const COMUNIT = (key) => 'https://loteriascaixa-api.herokuapp.com/api/' + key;  // fallback (às vezes trava)
const CAIXA = (key) => 'https://servicebus2.caixa.gov.br/portaldeloterias/api/' + key; // oficial (fallback)

async function latestNumber(key) {
  try { const j = await getJSON(GUIDI(key) + '/ultimo'); if (j && (j.numero || j.concurso)) return j.numero || j.concurso; } catch (e) { /* segue */ }
  try { const j = await getJSON(COMUNIT(key) + '/latest'); if (j && j.concurso) return j.concurso; } catch (e) { /* segue */ }
  const j = await getJSON(CAIXA(key)); return j.numero || j.concurso;
}
async function fetchRaw(key, n) {
  try { const j = await getJSON(GUIDI(key) + '/' + n); if (j && (j.numero || j.concurso)) return j; } catch (e) { /* segue */ }
  try { const j = await getJSON(COMUNIT(key) + '/' + n); if (j && (j.concurso || j.numero)) return j; } catch (e) { /* segue */ }
  return await getJSON(CAIXA(key) + '/' + n);
}

async function atualizar(key) {
  const file = path.join(DADOS, key + '.js');
  if (!fs.existsSync(file)) { console.log('[' + key + '] arquivo não existe, pulei (use semear.js).'); return; }
  const content = fs.readFileSync(file, 'utf8');
  const m = content.match(/window\.LOTO_DB\[["']?\w+["']?\]\s*=\s*(\[[\s\S]*\]);/);
  if (!m) { console.log('[' + key + '] formato inesperado, pulei.'); return; }
  const draws = JSON.parse(m[1]);
  const maxLocal = Math.max(...draws.map(d => d[0]));

  let latest;
  try { latest = await latestNumber(key); }
  catch (e) { console.log('[' + key + '] API indisponível: ' + e.message); houveFalha = true; return; }
  if (latest <= maxLocal) { console.log('[' + key + '] atualizado (#' + maxLocal + ').'); return; }

  const added = [];
  let lastJson = null;
  for (let n = maxLocal + 1; n <= latest; n++) {
    try {
      const j = await fetchRaw(key, n);
      const entries = entriesFrom(key, j);
      if (!entries[0][0] || !entries[0][2].length) { console.log('[' + key + '] #' + n + ' inválido, parando.'); break; }
      entries.forEach(e => draws.push(e)); added.push(n); lastJson = j;
    } catch (e) { console.log('[' + key + '] falha no #' + n + ': ' + e.message); break; }
  }
  if (added.length < (latest - maxLocal)) houveFalha = true; // ficou concurso novo pra trás
  if (!added.length) return;
  const maxConc = Math.max.apply(null, added);
  const rowsMax = draws.filter(d => d[0] === maxConc); // dupla sena tem 2 linhas por concurso
  NOVOS.push({ key, nome: NOMES[key] || key, concurso: maxConc, dezenas: rowsMax.map(r => r[2]), mes: (rowsMax[0] && rowsMax[0][3]) || null });
  draws.sort((a, b) => a[0] - b[0]);
  const prem = premiosFrom(lastJson);
  const header = '// Base ' + key + ' — atualização automática. Formato: [concurso, "dd/mm/aaaa", [dezenas]]';
  fs.writeFileSync(file,
    header + '\n' +
    'window.LOTO_DB=window.LOTO_DB||{};window.LOTO_DB["' + key + '"]=' + JSON.stringify(draws) + ';\n' +
    'window.LOTO_PREMIOS=window.LOTO_PREMIOS||{};window.LOTO_PREMIOS["' + key + '"]=' + JSON.stringify(prem) + ';\n', 'utf8');
  console.log('[' + key + '] +' + added.length + ' concurso(s). Total: ' + draws.length + ' (#' + draws[draws.length - 1][0] + ')');
}

(async () => {
  for (const key of alvos) await atualizar(key);
  try { fs.writeFileSync(path.join(__dirname, '_novos.json'), JSON.stringify(NOVOS), 'utf8'); } catch (e) {}
  try { fs.writeFileSync(path.join(__dirname, '_status.json'), JSON.stringify({ falha: houveFalha, quando: new Date().toISOString() }), 'utf8'); } catch (e) {}
  if (houveFalha) { console.error('ATENÇÃO: havia concurso novo que não pôde ser buscado — verifique as fontes.'); process.exitCode = 1; }
})();
