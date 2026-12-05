-- Gating no SERVIDOR do sync de jogos na nuvem (antes era só no cliente, burlável pelo console).
-- Regra: só quem é Pro (pago válido) OU está em teste (trial) pode GRAVAR jogos na nuvem.
-- Ler e apagar os próprios jogos continua liberado pra qualquer plano (pra não travar backup/limpeza).
-- PRÉ-REQUISITO: supabase-trial.sql já rodado (usa perfis.trial_ate). Rode esta DEPOIS dele.

create or replace function public.is_pro(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfis p
    where p.id = uid and (
      (p.plano = 'pro' and (p.pro_ate is null or p.pro_ate > now()))
      or (p.trial_ate is not null and p.trial_ate > now())
    )
  );
$$;

-- Troca a policy única "for all" por policies separadas por operação.
drop policy if exists "gerenciar os próprios jogos" on public.jogos;

drop policy if exists "ler os próprios jogos" on public.jogos;
create policy "ler os próprios jogos" on public.jogos
  for select using (auth.uid() = user_id);

drop policy if exists "salvar jogos (pro)" on public.jogos;
create policy "salvar jogos (pro)" on public.jogos
  for insert with check (auth.uid() = user_id and public.is_pro(auth.uid()));

drop policy if exists "atualizar jogos (pro)" on public.jogos;
create policy "atualizar jogos (pro)" on public.jogos
  for update using (auth.uid() = user_id and public.is_pro(auth.uid()))
  with check (auth.uid() = user_id and public.is_pro(auth.uid()));

drop policy if exists "apagar os próprios jogos" on public.jogos;
create policy "apagar os próprios jogos" on public.jogos
  for delete using (auth.uid() = user_id);
