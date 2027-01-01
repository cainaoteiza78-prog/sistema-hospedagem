begin;
create table public.nfse_dps(
 nota_id uuid primary key references public.notas(id) on delete restrict,
 xml text not null, criado_em timestamptz not null default now()
);
alter table public.nfse_dps enable row level security;
revoke all on public.nfse_dps from public,anon,authenticated,service_role;
grant select,insert,update on public.nfse_dps to service_role;
create function public.nfse_congelar_dps(p_nota uuid,p_token uuid,p_xml text) returns text
language plpgsql security definer set search_path=public as $$declare n notas;v text;begin
 select * into n from notas where id=p_nota for update;
 if not found or n.status<>'ENVIANDO' or n.envio_token is distinct from p_token or p_token is null then
  raise exception 'Emissão já está sendo resolvida por outra chamada.' using errcode='P0001',hint='NFSE_EM_ANDAMENTO';
 end if;
 if length(p_xml)<20 or length(p_xml)>1048576 then raise exception 'DPS inválida.';end if;
 insert into nfse_dps(nota_id,xml) values(n.id,p_xml) on conflict(nota_id) do nothing;
 select xml into v from nfse_dps where nota_id=n.id;
 return v;
end$$;
revoke all on function public.nfse_congelar_dps(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.nfse_congelar_dps(uuid,uuid,text) to service_role;
commit;
