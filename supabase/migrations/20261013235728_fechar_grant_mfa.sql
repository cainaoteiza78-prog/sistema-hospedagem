begin;
-- Supabase concede EXECUTE a service_role por padrão; o helper é usado pelo authenticated/definer.
revoke execute on function public.mfa_gerente_ok() from service_role;
commit;
