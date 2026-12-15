// Loto+Facil — cria um pagamento no Mercado Pago (Pro por 30 dias).
// Chamada pelo app (usuário logado). Requer o secret MP_ACCESS_TOKEN.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const APP_URL = 'https://lotomaisfacil.criarsolucoesia.com/';
// Planos (pagamento único; o anual sai mais barato por mês). Ajuste os preços à vontade.
const PLANOS: Record<string, { dias: number; preco: number; titulo: string }> = {
  mensal: { dias: 30, preco: 9.90, titulo: 'Loto+Facil Pro — 30 dias' },
  anual: { dias: 365, preco: 89.90, titulo: 'Loto+Facil Pro — 1 ano' },
};

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const json = (obj: unknown, status = 200) =>
    new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } },
    );
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ error: 'não autenticado' }, 401);

    let plano = 'mensal';
    try { const body = await req.json(); if (body && body.plano && PLANOS[body.plano]) plano = body.plano; } catch (_e) { /* sem corpo = mensal */ }
    const cfg = PLANOS[plano];

    const preferencia = {
      items: [{ title: cfg.titulo, quantity: 1, currency_id: 'BRL', unit_price: cfg.preco }],
      // dias vai junto no external_reference porque o metadata da preferência
      // nem sempre volta no pagamento; o external_reference volta sempre.
      external_reference: `${user.id}|${cfg.dias}`,
      metadata: { user_id: user.id, dias: cfg.dias },
      back_urls: {
        success: APP_URL + '?pro=ok',
        failure: APP_URL + '?pro=falhou',
        pending: APP_URL + '?pro=pendente',
      },
      auto_return: 'approved',
      notification_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/webhook-mp`,
    };

    const resp = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${Deno.env.get('MP_ACCESS_TOKEN')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(preferencia),
    });
    const data = await resp.json();
    if (!resp.ok) return json({ error: 'erro no Mercado Pago', detalhe: data }, 500);

    return json({ init_point: data.init_point, sandbox: data.sandbox_init_point });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
