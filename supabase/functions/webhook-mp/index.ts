// Loto+Facil — webhook do Mercado Pago. Quando um pagamento é APROVADO,
// libera o Pro por 30 dias no perfil do usuário (usando a service_role).
// IMPORTANTE: criar esta função com "Verify JWT" DESLIGADO (o MP chama sem token).
// Segurança: valida a assinatura x-signature do MP (secret MP_WEBHOOK_SECRET).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Valida a origem da notificação pelo header x-signature do Mercado Pago.
// Manifesto canônico: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" → HMAC-SHA256 hex == v1.
// Fail-open: se MP_WEBHOOK_SECRET ainda não estiver definido, não bloqueia (configure p/ ativar).
async function validarAssinaturaMP(req: Request, dataId: string): Promise<boolean> {
  const secret = Deno.env.get('MP_WEBHOOK_SECRET');
  if (!secret) return true; // ainda não configurado
  const xSig = req.headers.get('x-signature') || '';
  const xReqId = req.headers.get('x-request-id') || '';
  const parts: Record<string, string> = {};
  for (const p of xSig.split(',')) { const i = p.indexOf('='); if (i > 0) parts[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }
  const ts = parts['ts'], v1 = parts['v1'];
  if (!ts || !v1) return false;
  let id = dataId || '';
  if (/[a-zA-Z]/.test(id)) id = id.toLowerCase(); // MP normaliza data.id alfanumérico p/ minúsculas
  const manifest = `id:${id};request-id:${xReqId};ts:${ts};`;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(manifest));
  const esperado = [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
  if (esperado.length !== v1.length) return false;
  let diff = 0; // comparação em tempo constante (não vaza quanto acertou)
  for (let i = 0; i < esperado.length; i++) diff |= esperado.charCodeAt(i) ^ v1.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  try {
    const url = new URL(req.url);
    let tipo = url.searchParams.get('type') || url.searchParams.get('topic');
    let paymentId = url.searchParams.get('data.id') || url.searchParams.get('id');
    if (!paymentId || !tipo) {
      try {
        const body = await req.json();
        tipo = tipo || body.type;
        paymentId = paymentId || (body.data && body.data.id) || body.id;
      } catch (_e) { /* sem corpo */ }
    }
    // só nos interessa notificação de pagamento
    if (tipo !== 'payment' || !paymentId) return new Response('ignorado', { status: 200 });

    // valida a origem (x-signature) antes de gastar chamada na API do MP
    const dataIdQuery = url.searchParams.get('data.id') || url.searchParams.get('id') || String(paymentId);
    if (!(await validarAssinaturaMP(req, dataIdQuery))) return new Response('assinatura inválida', { status: 401 });

    // consulta o pagamento no Mercado Pago
    const mpResp = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { 'Authorization': `Bearer ${Deno.env.get('MP_ACCESS_TOKEN')}` },
    });
    const pay = await mpResp.json();
    if (pay.status !== 'approved') return new Response('não aprovado', { status: 200 });

    // external_reference = "<user_id>|<dias>" (dias é a reserva confiável do metadata)
    const ref = String(pay.external_reference || '');
    const [refUser, refDias] = ref.split('|');
    const userId = refUser || (pay.metadata && pay.metadata.user_id);
    if (!userId) return new Response('sem usuário', { status: 200 });

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // idempotência: não processa o mesmo pagamento duas vezes
    const { data: ja } = await admin.from('pagamentos').select('mp_id').eq('mp_id', String(paymentId)).maybeSingle();
    if (ja) return new Response('já processado', { status: 200 });

    // estende o Pro a partir do vencimento atual (ou de agora)
    const { data: perfil } = await admin.from('perfis').select('pro_ate').eq('id', userId).single();
    const agora = new Date();
    const base = perfil?.pro_ate && new Date(perfil.pro_ate) > agora ? new Date(perfil.pro_ate) : agora;
    const dias = Number(refDias) || Number(pay.metadata?.dias) || 30; // 30 (mensal) ou 365 (anual)
    const novo = new Date(base.getTime() + dias * 24 * 60 * 60 * 1000);

    await admin.from('perfis').update({ plano: 'pro', pro_ate: novo.toISOString() }).eq('id', userId);
    await admin.from('pagamentos').insert({ mp_id: String(paymentId), user_id: userId, valor: pay.transaction_amount, status: pay.status });

    return new Response('ok', { status: 200 });
  } catch (e) {
    // devolve 200 para o MP não ficar reenviando; o erro fica no log da função
    return new Response('erro: ' + String(e), { status: 200 });
  }
});
