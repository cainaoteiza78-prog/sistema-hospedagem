begin;
create table public.notas(
 id uuid primary key default gen_random_uuid(), empresa_id uuid references empresas on delete restrict,
 tomador_tipo text not null check(tomador_tipo in('PF','PJ')), tomador_nome text not null default '', tomador_doc text not null default '',
 valor numeric(10,2) not null check(valor>0), iss_retido boolean not null default false, competencia date not null, vencimento date,
 pedido_compra text not null default '', info_complementar text not null default '', snapshot jsonb not null,
 status text not null default 'SOLICITADA' check(status in('SOLICITADA','EMITIDA','CANCELADA')),
 numero_nota text not null default '', numero_dps bigint, solicitada_por uuid not null, solicitada_em timestamptz not null default now(),
 emitida_por uuid, emitida_em timestamptz, cancelada_por uuid, cancelada_em timestamptz, motivo_cancelamento text not null default '', criado_em timestamptz not null default now(),
 check((status<>'SOLICITADA' or (emitida_em is null and cancelada_em is null)) and (status<>'EMITIDA' or (emitida_em is not null and cancelada_em is null)) and (status<>'CANCELADA' or (cancelada_em is not null and length(trim(motivo_cancelamento))>=10)))
);
create index notas_status on notas(status,solicitada_em);
create index notas_empresa on notas(empresa_id);
create table public.nota_estadias(
 nota_id uuid not null references notas on delete cascade, estadia_id uuid not null references estadias on delete restrict,
 ativa boolean not null default true, criado_em timestamptz not null default now(), primary key(nota_id,estadia_id)
);
create unique index nota_estadias_uma_ativa on nota_estadias(estadia_id) where ativa;
create table public.pagamentos(
 id uuid primary key default gen_random_uuid(), estadia_id uuid references estadias on delete restrict, nota_id uuid references notas on delete restrict, empresa_id uuid references empresas on delete restrict,
 valor numeric(10,2) not null check(valor>0), forma text not null check(forma in('DINHEIRO','PIX','CARTAO_CREDITO','CARTAO_DEBITO','BOLETO','TRANSFERENCIA')),
 recebido_em timestamptz not null, observacao text not null default '', registrado_por uuid not null, registrado_em timestamptz not null default now(),
 estornado_em timestamptz, estornado_por uuid, motivo_estorno text not null default '', criado_em timestamptz not null default now(),
 check(num_nonnulls(estadia_id,nota_id)=1)
);
create index pagamentos_estadia on pagamentos(estadia_id);
create index pagamentos_nota on pagamentos(nota_id);
create index pagamentos_empresa on pagamentos(empresa_id);
create table public.dps_sequencia(serie text primary key,proximo bigint not null check(proximo>0),criado_em timestamptz not null default now());
create function public.notas_congeladas() returns trigger language plpgsql security definer set search_path=public as $$begin
 if (new.snapshot,new.valor,new.empresa_id,new.tomador_tipo,new.tomador_nome,new.tomador_doc,new.competencia,new.iss_retido,new.vencimento,new.pedido_compra,new.info_complementar) is distinct from (old.snapshot,old.valor,old.empresa_id,old.tomador_tipo,old.tomador_nome,old.tomador_doc,old.competencia,old.iss_retido,old.vencimento,old.pedido_compra,old.info_complementar) then raise exception 'O pedido de nota é congelado; cancele e peça outro.' using errcode='P0001'; end if; return new; end$$;
create trigger notas_congeladas before update on notas for each row execute function notas_congeladas();
create function public.empresa_em_aberto(p_empresa uuid) returns numeric language sql stable security definer set search_path=public as $$
 select coalesce((select sum(valor_total) from estadias where empresa_id=p_empresa and status<>'CANCELADA'),0)-coalesce((select sum(p.valor) from pagamentos p join notas n on n.id=p.nota_id where n.empresa_id=p_empresa and n.status<>'CANCELADA' and p.estornado_em is null),0)
$$;
create function public.reservar_numero_dps(p_serie text) returns bigint language plpgsql security definer set search_path=public as $$declare n bigint;begin update dps_sequencia set proximo=proximo+1 where serie=p_serie returning proximo-1 into n; if n is null then raise exception 'Série DPS inexistente.' using errcode='P0001'; end if; return n;end$$;
alter table notas enable row level security;
alter table nota_estadias enable row level security;
alter table pagamentos enable row level security;
alter table dps_sequencia enable row level security;
commit;
