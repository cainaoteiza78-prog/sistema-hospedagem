begin;

create function public.mfa_gerente_ok() returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce(auth.jwt()->>'aal'='aal2',false)
   or not exists(select 1 from auth.mfa_factors where user_id=auth.uid() and factor_type='totp' and status='verified')
$$;
revoke all on function public.mfa_gerente_ok() from public,anon;
grant execute on function public.mfa_gerente_ok() to authenticated;

create or replace function public.papel_atual() returns text
language sql stable security definer set search_path=public as $$
 select papel from perfis where id=auth.uid() and ativo
   and (papel<>'GERENTE' or mfa_gerente_ok())
$$;

commit;
