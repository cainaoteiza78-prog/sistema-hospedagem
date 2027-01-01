begin;
revoke execute on function gerar_link_ficha(uuid) from public,anon,authenticated;
create function public.gerar_link_ficha_servidor(p_usuario uuid,p_hospede uuid) returns text language plpgsql security definer set search_path=public as $$
declare anterior text:=current_setting('request.jwt.claim.sub',true);t text;begin
 if current_setting('role',true)<>'service_role' or not exists(select 1 from perfis where id=p_usuario and ativo and papel in('GERENTE','RECEPCAO','EMPRESA')) then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 perform set_config('request.jwt.claim.sub',p_usuario::text,true);
 t:=gerar_link_ficha(p_hospede);
 perform set_config('request.jwt.claim.sub',coalesce(anterior,''),true);
 return t;
exception when others then
 perform set_config('request.jwt.claim.sub',coalesce(anterior,''),true);raise;
end$$;
revoke execute on function gerar_link_ficha_servidor(uuid,uuid) from public,anon,authenticated;
grant execute on function gerar_link_ficha_servidor(uuid,uuid) to service_role;
create or replace function public.hotel_online() returns boolean language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() is null and current_setting('role',true)<>'service_role' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return not exists(select 1 from postos) or exists(select 1 from postos where ultimo_sinal_em>=now()-interval '5 minutes');
end$$;
commit;
