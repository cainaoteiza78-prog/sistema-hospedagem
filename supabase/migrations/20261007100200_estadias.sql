begin;
create table public.estadias(
 id uuid primary key default gen_random_uuid(), codigo text not null check(codigo ~ '^[A-HJ-NP-Z2-9]{6}$'),
 acomodacao_id uuid not null references acomodacoes on delete restrict, empresa_id uuid references empresas on delete restrict,
 tarifa numeric(10,2) not null default 0 check(tarifa>=0), entrada date not null, saida date not null check(saida>entrada), saida_prevista date not null,
 valor_total numeric(10,2) generated always as(tarifa*(saida-entrada)) stored,
 status text not null check(status in('RESERVADA','HOSPEDADO','FINALIZADA','CANCELADA')),
 checkin_em timestamptz, checkout_em timestamptz, cancelada_em timestamptz, cancelada_por uuid,
 motivo_cancelamento text not null default '', observacoes text not null default '', criado_por uuid, criado_em timestamptz not null default now(),
 check((status in('HOSPEDADO','FINALIZADA'))=(checkin_em is not null)),
 check((status='FINALIZADA')=(checkout_em is not null)), check((status='CANCELADA')=(cancelada_em is not null))
);
create unique index estadias_codigo_ativo on estadias(codigo) where status in('RESERVADA','HOSPEDADO');
set local search_path=public,extensions;
alter table public.estadias add constraint estadias_sem_sobreposicao exclude using gist(acomodacao_id with =,daterange(entrada,saida,'[)') with &&) where(status in('RESERVADA','HOSPEDADO'));
set local search_path=public;
create index estadias_empresa_status on estadias(empresa_id,status);
create index estadias_status_entrada on estadias(status,entrada);
create table public.estadia_hospedes(
 estadia_id uuid not null references estadias on delete cascade, hospede_id uuid not null references hospedes on delete restrict,
 ordem smallint not null check(ordem>=0), criado_em timestamptz not null default now(), primary key(estadia_id,hospede_id),unique(estadia_id,ordem)
);
create index estadia_hospedes_hospede on estadia_hospedes(hospede_id);
create table public.fnrh_envios(
 id uuid primary key default gen_random_uuid(), estadia_id uuid not null references estadias on delete cascade,
 evento text not null check(evento in('CHECKIN','CHECKOUT')), status text not null default 'SIMULADO' check(status in('SIMULADO','PENDENTE','ENVIADO','ERRO')),
 payload jsonb, tentativas int not null default 0 check(tentativas>=0), ultimo_erro text not null default '', protocolo text not null default '', enviado_em timestamptz,
 criado_em timestamptz not null default now(), unique(estadia_id,evento)
);
create function public.pendencias_fnrh(h hospedes) returns text[] language plpgsql stable security definer set search_path=public as $$
declare p text[]:='{}'; begin
 if trim(h.nome)='' or array_length(regexp_split_to_array(trim(h.nome),'\s+'),1)<2 then p:=array_append(p,'Nome completo'); end if;
 if h.nacionalidade='' then p:=array_append(p,'Nacionalidade'); end if;
 if h.genero='' then p:=array_append(p,'Gênero'); end if;
 if h.data_nascimento is null then p:=array_append(p,'Data de nascimento'); end if;
 if h.raca='' then p:=array_append(p,'Raça/cor'); end if;
 if h.deficiencia='' then p:=array_append(p,'Possui deficiência?'); end if;
 if h.deficiencia='SIM' and h.tipo_deficiencia='' then p:=array_append(p,'Tipo de deficiência'); end if;
 if h.tipo_documento='CPF' and not cpf_valido(h.numero_documento) then p:=array_append(p,'CPF válido'); end if;
 if h.tipo_documento='PASSAPORTE' and length(trim(h.numero_documento))<5 then p:=array_append(p,'Número do passaporte'); end if;
 if h.pais_residencia='' then p:=array_append(p,'País de residência'); end if;
 if h.pais_residencia='BR' then
  if h.end_uf='' then p:=array_append(p,'UF de residência'); end if;
  if h.end_cidade_ibge !~ '^[0-9]{7}$' then p:=array_append(p,'Cidade de residência (código IBGE)'); end if;
 end if;
 if so_digitos(h.end_cep)<>'' then
  if trim(h.end_logradouro)='' then p:=array_append(p,'Logradouro'); end if;
  if trim(h.end_numero)='' then p:=array_append(p,'Número do endereço'); end if;
  if trim(h.end_bairro)='' then p:=array_append(p,'Bairro'); end if;
 end if;
 if h.data_nascimento is not null and extract(year from age(today_br(),h.data_nascimento))<18 and (h.responsavel_tipo_doc='' or trim(h.responsavel_documento)='') then p:=array_append(p,'Documento do responsável (menor de 18)'); end if;
 if h.motivo_viagem='' then p:=array_append(p,'Motivo da viagem'); end if;
 if h.meio_transporte='' then p:=array_append(p,'Meio de transporte'); end if;
 return p;
end $$;
create function public.exigir_fichas(p_hospedes uuid[]) returns void language plpgsql security definer set search_path=public as $$
declare h hospedes; p text[]; begin
 for h in select * from hospedes where id=any(p_hospedes) loop
  p:=pendencias_fnrh(h);
  if cardinality(p)>0 then raise exception 'Ficha incompleta — %: %.',h.nome,array_to_string(p,', ') using errcode='P0001'; end if;
  if h.consentimento_em is null then raise exception 'Ficha incompleta — %: Consentimento LGPD.',h.nome using errcode='P0001'; end if;
 end loop;
end $$;
create function public.estadia_previsao_imutavel() returns trigger language plpgsql security definer set search_path=public as $$begin if new.saida_prevista<>old.saida_prevista then raise exception 'A saída prevista original não pode ser alterada.' using errcode='P0001'; end if; return new; end$$;
create trigger estadia_previsao_imutavel before update on estadias for each row execute function estadia_previsao_imutavel();
alter table estadias enable row level security;
alter table estadia_hospedes enable row level security;
alter table fnrh_envios enable row level security;
commit;
