begin;
create table public.hospede_acessos(
 id uuid primary key default gen_random_uuid(), hospede_id uuid not null references hospedes on delete cascade,
 token_hash bytea unique not null, criado_por uuid, expira_em timestamptz not null, revogado_em timestamptz, ultimo_uso_em timestamptz,
 estadia_id uuid references estadias on delete cascade, leitura_reduzida boolean not null default false, criado_em timestamptz not null default now()
);
create unique index hospede_acessos_vivo on hospede_acessos(hospede_id) where revogado_em is null;
create table public.tentativas_acesso(chave text primary key,falhas int not null default 0 check(falhas>=0),janela_inicio timestamptz not null default now(),bloqueado_ate timestamptz,atualizado_em timestamptz not null default now());
alter table hospede_acessos enable row level security;
alter table tentativas_acesso enable row level security;
create function public.token_ficha(p_hospede uuid,p_duracao interval default null,p_estadia uuid default null,p_reduzida boolean default false) returns text language plpgsql security definer set search_path=public as $$
declare t text; e estadias; exp timestamptz; begin
 perform 1 from hospedes where id=p_hospede for update;
 if not found then raise exception 'Hóspede não encontrado.' using errcode='P0001'; end if;
 if p_estadia is null then select s.* into e from estadias s join estadia_hospedes eh on eh.estadia_id=s.id where eh.hospede_id=p_hospede and s.status in('RESERVADA','HOSPEDADO') order by s.entrada,s.id limit 1;else select * into e from estadias where id=p_estadia;end if;
 exp:=case when p_duracao is not null then now()+p_duracao when e.id is not null then least(((e.saida_prevista+2)::timestamp at time zone 'America/Sao_Paulo'),now()+interval '30 days') else now()+interval '7 days' end;
 update hospede_acessos set revogado_em=now() where hospede_id=p_hospede and revogado_em is null;
 t:=translate(rtrim(encode(extensions.gen_random_bytes(32),'base64'),'='),'+/','-_');
 insert into hospede_acessos(hospede_id,token_hash,criado_por,expira_em,estadia_id,leitura_reduzida) values(p_hospede,extensions.digest(t,'sha256'),auth.uid(),exp,e.id,p_reduzida);
 return t;
end$$;
create function public.gerar_link_ficha(p_hospede uuid) returns text language plpgsql security definer set search_path=public as $$
declare h hospedes; t text; begin
 select * into h from hospedes where id=p_hospede;
 if not e_equipe() and not(papel_atual()='EMPRESA' and h.criado_por_empresa_id=empresa_atual() and h.consentimento_em is null) then raise exception 'Peça o link da ficha à recepção do hotel.' using errcode='42501'; end if;
 t:=token_ficha(p_hospede);perform evento('LINK_FICHA_GERADO','hospedes',p_hospede::text,'{}','APP',p_hospede);return t;
end$$;
create function public.acesso_ficha(p_token text) returns hospede_acessos language plpgsql security definer set search_path=public as $$
declare a hospede_acessos; begin
 select * into a from hospede_acessos where token_hash=extensions.digest(coalesce(p_token,''),'sha256') and revogado_em is null and expira_em>now() and (estadia_id is null or exists(select 1 from estadias s where s.id=hospede_acessos.estadia_id and s.status in('RESERVADA','HOSPEDADO'))) for update;
 if not found then raise exception 'Não encontramos uma reserva com esses dados. Confira ou peça o link à recepção.' using errcode='P0001'; end if;
 return a;
end$$;
create function public.endereco_json(p jsonb) returns jsonb language sql immutable set search_path=public as $$select jsonb_build_object('cep',p->>'end_cep','logradouro',p->>'end_logradouro','numero',p->>'end_numero','complemento',p->>'end_complemento','bairro',p->>'end_bairro','cidade',p->>'end_cidade','cidade_ibge',p->>'end_cidade_ibge','uf',p->>'end_uf')$$;
create function public.ficha_ler(p_token text) returns jsonb language plpgsql security definer set search_path=public as $$
declare a hospede_acessos; h hospedes; e estadias; dados jsonb; hn text; en text; begin
 a:=acesso_ficha(p_token); select * into h from hospedes where id=a.hospede_id;
 select s.* into e from estadias s join estadia_hospedes eh on eh.estadia_id=s.id where eh.hospede_id=h.id and s.status in('RESERVADA','HOSPEDADO') order by s.entrada,s.id limit 1;
 select nome_fantasia into hn from hotel;select razao_social into en from empresas where id=e.empresa_id;
 if a.leitura_reduzida then dados:=jsonb_build_object('nome',h.nome);else
  select coalesce(jsonb_object_agg(key,value),'{}') into dados from jsonb_each(to_jsonb(h)) where key=any(array['nome','nome_social','nacionalidade','genero','data_nascimento','raca','deficiencia','tipo_deficiencia','tipo_documento','numero_documento','email','telefone','pais_residencia','responsavel_tipo_doc','responsavel_documento','responsavel_nome','motivo_viagem','meio_transporte','rg','rg_orgao','profissao','veiculo_placa','veiculo_modelo','ultima_procedencia','proximo_destino','consentimento_em','consentimento_versao']);
  dados:=dados||jsonb_build_object('endereco',endereco_json(to_jsonb(h)));
 end if;
 update hospede_acessos set ultimo_uso_em=now() where id=a.id;
 perform evento('FICHA_ABERTA','hospedes',h.id::text,'{}','HOSPEDE',h.id);
 return jsonb_build_object('token',p_token,'hospede',dados,'hotel_nome',hn,'empresa_nome',en,'proxima',case when e.id is null then null else jsonb_build_object('codigo',e.codigo,'entrada',e.entrada,'saida',e.saida_prevista,'horario_checkin',(select horario_checkin::text from hotel)) end);
end$$;
create function public.ficha_salvar(p_token text,p_dados jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare a hospede_acessos; h hospedes; novos hospedes; d jsonb; ed jsonb; begin
 a:=acesso_ficha(p_token);select * into h from hospedes where id=a.hospede_id for update;
 select coalesce(jsonb_object_agg(key,value),'{}') into d from jsonb_each(p_dados) where key=any(array['nome','nome_social','nacionalidade','genero','data_nascimento','raca','deficiencia','tipo_deficiencia','email','telefone','pais_residencia','responsavel_tipo_doc','responsavel_documento','responsavel_nome','motivo_viagem','meio_transporte','rg','rg_orgao','profissao','veiculo_placa','veiculo_modelo','ultima_procedencia','proximo_destino','consentimento_versao']);
 if d ? 'telefone' then d:=d||jsonb_build_object('telefone',so_digitos(d->>'telefone'));end if;
 ed:=p_dados->'endereco';
 if jsonb_typeof(ed)='object' then d:=d||jsonb_build_object('end_cep',coalesce(so_digitos(ed->>'cep'),h.end_cep),'end_logradouro',coalesce(ed->>'logradouro',h.end_logradouro),'end_numero',coalesce(ed->>'numero',h.end_numero),'end_complemento',coalesce(ed->>'complemento',h.end_complemento),'end_bairro',coalesce(ed->>'bairro',h.end_bairro),'end_cidade',coalesce(ed->>'cidade',h.end_cidade),'end_cidade_ibge',coalesce(ed->>'cidade_ibge',h.end_cidade_ibge),'end_uf',coalesce(ed->>'uf',h.end_uf));end if;
 novos:=jsonb_populate_record(h,d);
 update hospedes set nome=novos.nome,nome_social=novos.nome_social,nacionalidade=novos.nacionalidade,genero=novos.genero,data_nascimento=novos.data_nascimento,raca=novos.raca,deficiencia=novos.deficiencia,tipo_deficiencia=novos.tipo_deficiencia,email=novos.email,telefone=novos.telefone,pais_residencia=novos.pais_residencia,
 end_cep=novos.end_cep,end_logradouro=novos.end_logradouro,end_numero=novos.end_numero,end_complemento=novos.end_complemento,end_bairro=novos.end_bairro,end_cidade=novos.end_cidade,end_cidade_ibge=novos.end_cidade_ibge,end_uf=novos.end_uf,
 responsavel_tipo_doc=novos.responsavel_tipo_doc,responsavel_documento=novos.responsavel_documento,responsavel_nome=novos.responsavel_nome,motivo_viagem=novos.motivo_viagem,meio_transporte=novos.meio_transporte,rg=novos.rg,rg_orgao=novos.rg_orgao,profissao=novos.profissao,veiculo_placa=novos.veiculo_placa,veiculo_modelo=novos.veiculo_modelo,ultima_procedencia=novos.ultima_procedencia,proximo_destino=novos.proximo_destino,
 consentimento_em=case when coalesce(p_dados->>'consentimento_em','')<>'' then coalesce(h.consentimento_em,now()) else h.consentimento_em end,consentimento_versao=novos.consentimento_versao,atualizado_em=now() where id=h.id;
 update hospede_acessos set ultimo_uso_em=now() where id=a.id;
 perform evento('FICHA_SALVA','hospedes',h.id::text,jsonb_build_object('campos',(select jsonb_agg(key) from jsonb_each(d))),'HOSPEDE',h.id);
 return jsonb_build_object('salvo',true);
end$$;
create function public.ficha_abrir_cpf(p_cpf text,p_codigo text,p_nascimento date) returns jsonb language plpgsql security definer set search_path=public as $$
declare h hospedes; e estadias; t text; begin
 perform extensions.digest(coalesce(p_cpf,'')||coalesce(p_codigo,''),'sha256');
 select hp.* into h from hospedes hp join estadia_hospedes eh on eh.hospede_id=hp.id join estadias s on s.id=eh.estadia_id where hp.tipo_documento='CPF' and hp.numero_documento=so_digitos(p_cpf) and s.codigo=upper(p_codigo) and s.status='RESERVADA' and s.entrada between today_br()-1 and today_br()+60 and (hp.data_nascimento is null or hp.data_nascimento=p_nascimento) limit 1;
 if h.id is null then raise exception 'Não encontramos uma reserva com esses dados. Confira ou peça o link à recepção.' using errcode='P0001';end if;
 select s.* into e from estadias s join estadia_hospedes eh on eh.estadia_id=s.id where eh.hospede_id=h.id and s.codigo=upper(p_codigo) and s.status='RESERVADA' limit 1;
 t:=token_ficha(h.id,interval '2 hours',e.id,h.data_nascimento is null);
 return ficha_ler(t);
end$$;
commit;
