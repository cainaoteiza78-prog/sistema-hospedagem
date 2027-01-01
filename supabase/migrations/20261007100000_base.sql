begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

create function public.today_br() returns date language sql stable security definer set search_path=public as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function public.so_digitos(p text) returns text language sql immutable set search_path=public as $$ select regexp_replace(coalesce(p,''),'[^0-9]','','g') $$;
create function public.cpf_valido(p text) returns boolean language plpgsql immutable set search_path=public as $$
declare d text:=so_digitos(p); s int; r int; i int; j int;
begin
 if length(d)<>11 or d=repeat(substr(d,1,1),11) then return false; end if;
 for j in 10..11 loop
  s:=0; for i in 1..j-1 loop s:=s+substr(d,i,1)::int*(j+1-i); end loop;
  r:=(s*10)%11; if r=10 then r:=0; end if;
  if r<>substr(d,j,1)::int then return false; end if;
 end loop; return true;
end $$;
create function public.cnpj_valido(p text) returns boolean language plpgsql immutable set search_path=public as $$
declare d text:=so_digitos(p); s int; r int; i int; j int; w int;
begin
 if length(d)<>14 or d=repeat(substr(d,1,1),14) then return false; end if;
 for j in 13..14 loop
  s:=0; w:=2;
  for i in reverse j-1..1 loop s:=s+substr(d,i,1)::int*w; w:=case when w=9 then 2 else w+1 end; end loop;
  r:=s%11; r:=case when r<2 then 0 else 11-r end;
  if r<>substr(d,j,1)::int then return false; end if;
 end loop; return true;
end $$;
create function public.gerar_codigo(n int) returns text language plpgsql volatile security definer set search_path=public as $$
declare b bytea; t text:=''; a constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
 if n<1 or n>128 then raise exception 'Tamanho de código inválido.' using errcode='P0001'; end if;
 b:=extensions.gen_random_bytes(n);
 for i in 0..n-1 loop t:=t||substr(a,(get_byte(b,i)&31)+1,1); end loop;
 return t;
end $$;
create table public.auditoria(
 id bigint generated always as identity primary key, em timestamptz not null default now(),
 autor_id uuid, papel text, origem text not null default 'APP' check(origem in('APP','HOSPEDE','SERVIDOR')),
 acao text not null default '', tabela text not null default '', registro_id text not null default '',
 hospede_id uuid, ip_hash text, detalhe jsonb not null default '{}', criado_em timestamptz not null default now()
);
alter table public.auditoria enable row level security;
create index auditoria_registro on public.auditoria(tabela,registro_id);
create index auditoria_em on public.auditoria(em desc);
create function public.auditar() returns trigger language plpgsql security definer set search_path=public as $$
declare a jsonb:=case when tg_op='INSERT' then '{}'::jsonb else to_jsonb(old) end;
 b jsonb:=case when tg_op='DELETE' then '{}'::jsonb else to_jsonb(new) end; d jsonb; p text;
begin
 select papel into p from public.perfis where id=auth.uid() and ativo;
 if tg_table_name='hospedes' then
  select jsonb_build_object('campos',coalesce(jsonb_agg(k),'[]'::jsonb)) into d
   from (select jsonb_object_keys(a||b) k) x where a->k is distinct from b->k;
 else
  select coalesce(jsonb_object_agg(k,jsonb_build_array(a->k,b->k)),'{}'::jsonb) into d
   from (select jsonb_object_keys(a||b) k) x where a->k is distinct from b->k;
 end if;
 insert into auditoria(autor_id,papel,acao,tabela,registro_id,hospede_id,detalhe)
 values(auth.uid(),p,tg_op,tg_table_name,coalesce(b->>'id',a->>'id',b->>'empresa_id',a->>'empresa_id',''),
 case when tg_table_name='hospedes' then coalesce(b->>'id',a->>'id')::uuid end,d);
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
commit;
