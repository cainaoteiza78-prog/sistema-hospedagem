begin;
alter table public.tentativas_acesso add column verificacoes jsonb not null default '{}';
create function public.limite_reservar(p_chave text,p_id uuid,p_limite int,p_janela_segundos int) returns boolean language plpgsql security definer set search_path=public as $$
declare a tentativas_acesso; v jsonb;begin
 if p_chave !~ '^[a-z0-9_-]+:[a-f0-9]{64}$' or p_id is null or p_limite<1 or p_janela_segundos<1 then raise exception 'Política de limite inválida.' using errcode='P0001';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_chave,0));
 insert into tentativas_acesso(chave) values(p_chave) on conflict do nothing;
 select * into a from tentativas_acesso where chave=p_chave for update;
 if a.bloqueado_ate>now() then return false;end if;
 if a.janela_inicio<now()-make_interval(secs=>p_janela_segundos) then a.falhas:=0;a.janela_inicio:=now();end if;
 select coalesce(jsonb_object_agg(key,value),'{}') into v from jsonb_each(a.verificacoes) where (value#>>'{}')::timestamptz>now();
 if v ? p_id::text then return true;end if;
 if a.falhas+(select count(*) from jsonb_object_keys(v))>=p_limite then return false;end if;
 update tentativas_acesso set falhas=a.falhas,janela_inicio=a.janela_inicio,verificacoes=v||jsonb_build_object(p_id::text,now()+interval '120 seconds'),atualizado_em=now() where chave=p_chave;
 return true;
end$$;
create function public.limite_liberar(p_chave text,p_id uuid) returns void language plpgsql security definer set search_path=public as $$begin
 perform pg_advisory_xact_lock(hashtextextended(p_chave,0));
 update tentativas_acesso set verificacoes=verificacoes-p_id::text,atualizado_em=now() where chave=p_chave;
end$$;
revoke execute on function limite_reservar(text,uuid,int,int),limite_liberar(text,uuid) from public,anon,authenticated;
grant execute on function limite_reservar(text,uuid,int,int),limite_liberar(text,uuid) to service_role;
create or replace function public.rate_limite(p_chave text,p_acao text,p_limite int,p_janela_segundos int,p_bloqueio_segundos int) returns jsonb language plpgsql security definer set search_path=public as $$
declare a tentativas_acesso;begin
 if p_chave !~ '^[a-z0-9_-]+:[a-f0-9]{64}$' or p_limite<1 or p_janela_segundos<1 or p_bloqueio_segundos<1 or p_acao not in('consultar','falha','sucesso') then raise exception 'Política de limite inválida.' using errcode='P0001';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_chave,0));
 insert into tentativas_acesso(chave) values(p_chave) on conflict do nothing;
 select * into a from tentativas_acesso where chave=p_chave for update;
 if a.bloqueado_ate>now() then return jsonb_build_object('bloqueado',true,'falhas',a.falhas,'bloqueado_ate',a.bloqueado_ate,'contabilizada',false);end if;
 if a.janela_inicio<now()-make_interval(secs=>p_janela_segundos) then
  update tentativas_acesso set falhas=0,janela_inicio=now(),bloqueado_ate=null,atualizado_em=now() where chave=p_chave returning * into a;
 end if;
 if p_acao='sucesso' then
  update tentativas_acesso set falhas=0,janela_inicio=now(),bloqueado_ate=null,atualizado_em=now() where chave=p_chave returning * into a;
 elsif p_acao='falha' then
  if a.janela_inicio<now()-make_interval(secs=>p_janela_segundos) then a.falhas:=0;a.janela_inicio:=now();end if;
  a.falhas:=a.falhas+1;
  update tentativas_acesso set falhas=a.falhas,janela_inicio=a.janela_inicio,bloqueado_ate=case when a.falhas>=p_limite then now()+make_interval(secs=>p_bloqueio_segundos) else null end,atualizado_em=now() where chave=p_chave returning * into a;
  if a.bloqueado_ate>now() then perform evento('RATE_LIMIT_BLOQUEADO','tentativas_acesso','',jsonb_build_object('tipo',split_part(p_chave,':',1)),'SERVIDOR');end if;
 end if;
 return jsonb_build_object('bloqueado',coalesce(a.bloqueado_ate>now(),false),'falhas',a.falhas,'bloqueado_ate',a.bloqueado_ate,'contabilizada',p_acao='falha');
end$$;
commit;
