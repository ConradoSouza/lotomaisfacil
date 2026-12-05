-- Alertas de resultado por JOGO JOGADO (opt-in do usuário).
-- A pessoa marca um bolão/jogo salvo com "🔔 avise do resultado"; o robô (notificar.js)
-- confere quando sai o concurso e manda push só pra quem pediu. Salvar != jogar, por isso é opt-in.
-- Funciona com avisos (push) ligados, mesmo sem login (amarrado ao endpoint do aparelho).

create table if not exists jogos_alerta (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null,                       -- inscrição de push do aparelho (liga ao push_subs)
  user_id uuid,                                 -- opcional (null = anônimo)
  loteria text not null,                        -- 'lotofacil', 'megasena', ...
  jogos jsonb not null,                         -- array de arrays de dezenas (um bolão pode ter vários jogos)
  mes text,                                     -- Mês da Sorte (só Dia de Sorte), opcional
  nome text,                                    -- nome do bolão/jogo (pra mensagem)
  recorrente boolean not null default false,    -- true = sempre (teimosinha); false = só o próximo sorteio
  concurso_alvo int,                            -- one-shot: confere quando o concurso >= este
  criado_at timestamptz default now()
);

alter table jogos_alerta enable row level security; -- sem policies: só service_role (robô) + RPCs abaixo
create index if not exists jogos_alerta_loteria_idx on jogos_alerta (loteria);
create index if not exists jogos_alerta_endpoint_idx on jogos_alerta (endpoint);

-- Ligar o alerta (o cliente chama via SB.rpc). Retorna o id p/ o cliente guardar e poder desligar.
create or replace function salvar_alerta(
  p_endpoint text, p_loteria text, p_jogos jsonb, p_mes text,
  p_nome text, p_recorrente boolean, p_concurso_alvo int
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into jogos_alerta (endpoint, user_id, loteria, jogos, mes, nome, recorrente, concurso_alvo)
  values (p_endpoint, auth.uid(), p_loteria, p_jogos, p_mes, p_nome, coalesce(p_recorrente, false), p_concurso_alvo)
  returning id into v_id;
  return v_id;
end $$;
grant execute on function salvar_alerta(text, text, jsonb, text, text, boolean, int) to anon, authenticated;

-- Desligar o alerta (confere o endpoint do próprio aparelho, que funciona como segredo).
create or replace function remover_alerta(p_id uuid, p_endpoint text)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from jogos_alerta where id = p_id and endpoint = p_endpoint;
end $$;
grant execute on function remover_alerta(uuid, text) to anon, authenticated;
