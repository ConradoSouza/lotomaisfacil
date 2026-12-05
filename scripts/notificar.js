#!/usr/bin/env node
/* Avisos de push:
   - Resultado novo -> notifica TODOS os inscritos (lê scripts/_novos.json do atualizar.js).
   - Falha na atualização -> alerta os ADMINS (lê scripts/_status.json + tabela admins).
   Secrets (env): SUPABASE_URL, SUPABASE_SERVICE_ROLE, VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT. */
'use strict';
const fs = require('fs');
const path = require('path');
let webpush;
try { webpush = require('web-push'); } catch (e) { console.log('web-push não instalado; pulei os avisos.'); process.exit(0); }

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE, VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT } = process.env;
const APP_URL = 'https://lotomaisfacil.criarsolucoesia.com/app.html';

function ler(nome, fb) { try { return JSON.parse(fs.readFileSync(path.join(__dirname, nome), 'utf8')); } catch (e) { return fb; } }

(async () => {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE || !VAPID_PUBLIC || !VAPID_PRIVATE) {
    console.log('Segredos de push ausentes (VAPID/Supabase). Pulei o envio.'); return;
  }
  webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:contato@lotomaisfacil.app', VAPID_PUBLIC, VAPID_PRIVATE);
  const base = SUPABASE_URL.replace(/\/$/, '');
  const headers = { apikey: SUPABASE_SERVICE_ROLE, Authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE };

  async function rest(pathq) { const r = await fetch(base + '/rest/v1/' + pathq, { headers }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
  async function apagarEndpoint(ep) { try { await fetch(base + '/rest/v1/push_subs?endpoint=eq.' + encodeURIComponent(ep), { method: 'DELETE', headers }); } catch (e) {} }
  async function enviar(subs, payload, rotulo) {
    if (!subs.length) { console.log(rotulo + ': nenhum destinatário.'); return; }
    let ok = 0, mortas = 0, falhas = 0;
    await Promise.all(subs.map(async s => {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); ok++; }
      catch (err) { const c = err && err.statusCode; if (c === 404 || c === 410) { mortas++; await apagarEndpoint(s.endpoint); } else falhas++; }
    }));
    console.log(`${rotulo}: ${ok} enviado(s), ${mortas} morta(s), ${falhas} falha(s).`);
  }

  // Diagnóstico: quantas inscrições existem no banco
  let todas = [];
  try { todas = await rest('push_subs?select=endpoint,p256dh,auth'); } catch (e) { console.log('Erro lendo push_subs: ' + e.message); }
  console.log('Inscrições no banco: ' + todas.length);

  // Modo teste (workflow_dispatch com teste=true): manda um push agora pra todos
  if (process.env.TESTE === '1' || process.env.TESTE === 'true') {
    const payload = JSON.stringify({ title: '🔔 Teste de notificação', body: 'Se você recebeu isto, os avisos estão funcionando! 🍀', url: APP_URL, tag: 'teste' });
    await enviar(todas, payload, 'Teste');
    return;
  }

  // 1) Resultado novo -> todos os inscritos
  const novos = ler('_novos.json', []);
  if (Array.isArray(novos) && novos.length) {
    const lista = novos.map(n => `${n.nome} #${n.concurso}`).join(', ');
    const payload = JSON.stringify({ title: '🍀 Saiu o resultado!', body: lista + '. Veja se você ganhou!', url: APP_URL, tag: 'resultado' });
    await enviar(todas, payload, 'Resultado (' + lista + ')');
  } else {
    console.log('Sem resultados novos para notificar.');
  }

  // 1b) Alertas por JOGO JOGADO -> só quem ligou o 🔔 naquele bolão (tabela jogos_alerta)
  const FAIXAS = { lotofacil: [15, 14, 13, 12, 11], megasena: [6, 5, 4], quina: [5, 4, 3, 2], lotomania: [20, 19, 18, 17, 16, 15, 0], duplasena: [6, 5, 4, 3], diadesorte: [7, 6, 5, 4] };
  if (Array.isArray(novos) && novos.length) {
    for (const n of novos) {
      let alertas = [];
      try {
        alertas = await rest('jogos_alerta?loteria=eq.' + n.key + '&or=(recorrente.eq.true,concurso_alvo.lte.' + n.concurso + ')&select=id,endpoint,jogos,mes,nome,recorrente');
      } catch (e) { console.log('Erro lendo jogos_alerta (' + n.key + '): ' + e.message); continue; }
      if (!alertas.length) continue;
      const pts = n.key === 'lotofacil' ? 'pontos' : 'acertos';
      const sorteadas = (n.dezenas || []).map(a => a.map(Number)); // array de arrays (dupla sena = 2)
      const faixas = FAIXAS[n.key] || [];
      for (const a of alertas) {
        let best = 0;
        try {
          for (const jogo of (a.jogos || [])) { const set = new Set(jogo.map(Number)); for (const dz of sorteadas) { const h = dz.filter(x => set.has(x)).length; if (h > best) best = h; } }
        } catch (e) {}
        const ganhou = faixas.includes(best);
        const quem = a.nome ? ('"' + a.nome + '": ') : '';
        const corpo = ganhou ? (quem + 'você fez ' + best + ' ' + pts + ' e ganhou! 🏆') : (quem + 'seu melhor jogo fez ' + best + ' ' + pts + '.');
        let sub = null;
        try { const r = await rest('push_subs?endpoint=eq.' + encodeURIComponent(a.endpoint) + '&select=endpoint,p256dh,auth'); sub = r[0]; } catch (e) {}
        if (sub) await enviar([sub], JSON.stringify({ title: '🎯 ' + n.nome + ' #' + n.concurso, body: corpo, url: APP_URL, tag: 'alerta-' + a.id }), 'Alerta jogo');
        if (!a.recorrente) { try { await fetch(base + '/rest/v1/jogos_alerta?id=eq.' + a.id, { method: 'DELETE', headers }); } catch (e) {} }
      }
    }
  }

  // 2) Falha na atualização -> alerta os admins
  const status = ler('_status.json', { falha: false });
  if (status && status.falha) {
    let adminIds = [];
    try { adminIds = (await rest('admins?select=user_id')).map(a => a.user_id).filter(Boolean); } catch (e) {}
    if (adminIds.length) {
      let subs = [];
      try { subs = await rest('push_subs?select=endpoint,p256dh,auth,user_id&user_id=in.(' + adminIds.join(',') + ')'); } catch (e) {}
      const payload = JSON.stringify({ title: '⚠️ Loto+Facil: atualização falhou', body: 'Uma fonte de resultados ficou indisponível. Confira as APIs/robô.', url: APP_URL, tag: 'admin-alerta' });
      await enviar(subs, payload, 'Alerta admin');
    } else {
      console.log('Falha detectada, mas nenhum admin cadastrado para alertar.');
    }
  }
})();
