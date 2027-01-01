begin;
create table public.operacoes_cliente(op_id uuid primary key,usuario_id uuid not null,rpc text not null,parametros_hash bytea not null,resultado jsonb not null,recebida_em timestamptz not null default now());
create table public.postos(id uuid primary key,nome text not null default '',ultimo_sinal_em timestamptz not null default now(),criado_em timestamptz not null default now());
alter table operacoes_cliente enable row level security;
alter table postos enable row level security;
alter table estadias add column registrado_offline boolean not null default false;
alter table estadias add column aguardando_confirmacao boolean not null default false;
alter table pagamentos add column registrado_offline boolean not null default false;
create function public.hotel_online() returns boolean language sql stable security definer set search_path=public as $$select not exists(select 1 from postos) or exists(select 1 from postos where ultimo_sinal_em>=now()-interval '5 minutes')$$;
create function public.sinal_de_vida(p_posto uuid,p_nome text) returns void language plpgsql security definer set search_path=public as $$begin perform exigir_equipe();insert into postos(id,nome,ultimo_sinal_em) values(p_posto,p_nome,now()) on conflict(id) do update set nome=excluded.nome,ultimo_sinal_em=excluded.ultimo_sinal_em;end$$;
create function public.op_registrada(p_op_id uuid,p_rpc text,p_parametros jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare o operacoes_cliente; begin
 if p_op_id is null then return null; end if;
 if auth.uid() is null or papel_atual() is null then raise exception 'Você não tem permissão para isso.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_op_id::text,0));
 select * into o from operacoes_cliente where op_id=p_op_id;
 if not found then return null; end if;
 if o.usuario_id<>auth.uid() or o.rpc<>p_rpc or o.parametros_hash<>extensions.digest(p_parametros::text,'sha256') then raise exception 'Operação repetida com dados diferentes.' using errcode='P0001'; end if;
 return o.resultado;
end$$;
create function public.op_gravar(p_op_id uuid,p_rpc text,p_parametros jsonb,p_resultado jsonb) returns void language plpgsql security definer set search_path=public as $$begin if p_op_id is not null then insert into operacoes_cliente(op_id,usuario_id,rpc,parametros_hash,resultado) values(p_op_id,auth.uid(),p_rpc,extensions.digest(p_parametros::text,'sha256'),p_resultado);end if;end$$;
create function public.hora_operacao(p_ocorrido_em timestamptz) returns timestamptz language plpgsql security definer set search_path=public as $$begin
 if not e_equipe() or p_ocorrido_em is null then return now(); end if;
 if p_ocorrido_em>now()+interval '2 minutes' or p_ocorrido_em<now()-interval '72 hours' then raise exception 'Horário fora do permitido para registro atrasado.' using errcode='P0001'; end if;
 return p_ocorrido_em;
end$$;
commit;
