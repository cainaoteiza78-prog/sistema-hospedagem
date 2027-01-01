begin;
alter table public.postos add column ativo boolean not null default false,
 add column criado_por uuid references public.perfis(id),
 add column autorizado_em timestamptz, add column revogado_em timestamptz,
 add column requisitos_confirmados_em timestamptz, add column segredo_hash bytea;
-- Linhas antigas ficam inativas pelo default, sem apagar sinal nem cadastro.
revoke select on public.postos from authenticated;
grant select(id,nome,ultimo_sinal_em,criado_em,ativo,criado_por,autorizado_em,revogado_em,requisitos_confirmados_em) on public.postos to authenticated;
create schema contingencia_privada;
revoke all on schema contingencia_privada from public,anon,authenticated,service_role;
create function contingencia_privada.exigir_posto(p_posto uuid,p_segredo text) returns void language plpgsql security definer set search_path=public as $$begin
 perform exigir_equipe();
 if not exists(select 1 from postos where id=p_posto and ativo and revogado_em is null and requisitos_confirmados_em is not null and segredo_hash=extensions.digest(coalesce(p_segredo,''),'sha256')) then raise exception 'Posto não autorizado. Peça ao gerente para autorizar este computador.' using errcode='42501',hint='POSTO_NAO_AUTORIZADO';end if;
end$$;
create function public.autorizar_posto(p_posto uuid,p_nome text,p_requisitos boolean) returns jsonb language plpgsql security definer set search_path=public as $$
declare p uuid:=coalesce(p_posto,gen_random_uuid());segredo text;begin
 if not e_gerente() then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 if p_requisitos is distinct from true or length(trim(coalesce(p_nome,''))) not between 3 and 100 then raise exception 'Informe o nome e confirme senha do Windows e criptografia de disco.' using errcode='P0001',hint='REQUISITOS_POSTO';end if;
 segredo:=encode(extensions.gen_random_bytes(32),'hex');
 insert into postos(id,nome,ativo,criado_por,autorizado_em,requisitos_confirmados_em,segredo_hash) values(p,trim(p_nome),true,auth.uid(),now(),now(),extensions.digest(segredo,'sha256')) on conflict(id) do update set nome=excluded.nome,ativo=true,autorizado_em=now(),requisitos_confirmados_em=now(),revogado_em=null,segredo_hash=excluded.segredo_hash;
 perform evento('POSTO_AUTORIZADO','postos',p::text,jsonb_build_object('requisitos_confirmados',true));
 return jsonb_build_object('id',p,'segredo',segredo);
end$$;
create function public.revogar_posto(p_posto uuid) returns void language plpgsql security definer set search_path=public as $$begin
 if not e_gerente() then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 update postos set ativo=false,revogado_em=now() where id=p_posto;
 if not found then raise exception 'Posto não encontrado.' using errcode='P0001',hint='POSTO_NAO_AUTORIZADO';end if;
 perform evento('POSTO_REVOGADO','postos',p_posto::text,'{}');
end$$;
create function public.listar_postos() returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 if not e_gerente() then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'nome',nome,'ativo',ativo,'ultimoSinalEm',ultimo_sinal_em,'autorizadoEm',autorizado_em,'revogadoEm',revogado_em) order by nome) from postos),'[]');
end$$;
create function public.validar_posto(p_posto uuid,p_segredo text) returns boolean language plpgsql stable security definer set search_path=public as $$begin perform contingencia_privada.exigir_posto(p_posto,p_segredo);return true;end$$;
create or replace function public.hotel_online() returns boolean language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() is null and current_setting('role',true)<>'service_role' then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 return exists(select 1 from postos where ativo and revogado_em is null and ultimo_sinal_em>=now()-interval '5 minutes');
end$$;
create or replace function public.sinal_de_vida(p_posto uuid,p_nome text) returns void language plpgsql security definer set search_path=public as $$begin perform exigir_equipe();raise exception 'Posto não autorizado: segredo obrigatório.' using errcode='42501',hint='POSTO_NAO_AUTORIZADO';end$$;
create function public.sinal_de_vida(p_posto uuid,p_nome text,p_segredo text) returns void language plpgsql security definer set search_path=public as $$begin perform contingencia_privada.exigir_posto(p_posto,p_segredo);update postos set ultimo_sinal_em=now() where id=p_posto;end$$;
create function contingencia_privada.sincronizar_contingencia(p_posto uuid,p_rpc text,p_params jsonb,p_ocorrido_em timestamptz,p_op_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r jsonb;args jsonb:=jsonb_build_array(p_posto,p_rpc,p_params,p_ocorrido_em);h hospedes;n jsonb;hs uuid[];begin
 perform exigir_equipe();
 if p_posto is null or not exists(select 1 from postos where id=p_posto) then raise exception 'Posto não registrado.' using errcode='42501';end if;
 if p_op_id is null or jsonb_typeof(p_params) is distinct from 'array' then raise exception 'Operação offline inválida.' using errcode='P0001';end if;
 -- Um ID diferente dos das RPCs internas mantém o replay integral, inclusive a flag offline.
 r:=op_registrada(p_op_id,'sincronizar_contingencia',args);if r is not null then return r;end if;
 perform hora_operacao(p_ocorrido_em);
 n:=p_params->0;
 if p_rpc in('criarReserva','fazerCheckin') then
  hs:=array(select value::uuid from jsonb_array_elements_text(n->'hospedeIds'));
 end if;
 case p_rpc
 when 'auditarLeitura' then
  if p_params->>0 not in('BUSCA_CHEGADA','HOSPEDE_ABERTO','NOTA_ABERTA') then raise exception 'Leitura não permitida.' using errcode='42501';end if;
  perform evento(p_params->>0,'',coalesce(p_params->>1,''),jsonb_build_object('ocorrido_em',p_ocorrido_em,'registrado_em',now(),'registrado_offline',true),'APP');r:='{}'::jsonb;
 when 'salvarHospede' then
  if exists(select 1 from hospedes where id=(n->>'id')::uuid or (tipo_documento=n->>'tipo_documento' and numero_documento=n->>'numero_documento')) then raise exception 'Documento ou cadastro já existente. Confira a ficha online; nenhum dado foi sobrescrito.' using errcode='P0001';end if;
  h:=jsonb_populate_record(null::hospedes,n);
  if h.consentimento_em is null then raise exception 'Aceite LGPD obrigatório.' using errcode='P0001';end if;
  insert into hospedes(id,nome,nome_social,nacionalidade,genero,data_nascimento,raca,deficiencia,tipo_deficiencia,tipo_documento,numero_documento,email,telefone,pais_residencia,responsavel_tipo_doc,responsavel_documento,responsavel_nome,motivo_viagem,meio_transporte,consentimento_em,consentimento_versao,end_cep,end_logradouro,end_numero,end_bairro,end_cidade,end_cidade_ibge,end_uf,origem) values(h.id,h.nome,h.nome_social,h.nacionalidade,h.genero,h.data_nascimento,h.raca,h.deficiencia,h.tipo_deficiencia,h.tipo_documento,h.numero_documento,h.email,h.telefone,h.pais_residencia,h.responsavel_tipo_doc,h.responsavel_documento,h.responsavel_nome,h.motivo_viagem,h.meio_transporte,h.consentimento_em,h.consentimento_versao,h.end_cep,h.end_logradouro,h.end_numero,h.end_bairro,h.end_cidade,h.end_cidade_ibge,h.end_uf,'RECEPCAO') returning * into h;
  perform exigir_fichas(array[h.id]);
  r:=to_jsonb(h);
 when 'criarReserva' then
  r:=to_jsonb(criar_reserva((n->>'acomodacaoId')::uuid,hs,(n->>'empresaId')::uuid,(n->>'entrada')::date,(n->>'saida')::date,(n->>'tarifa')::numeric,coalesce(n->>'observacoes',''),coalesce(n->>'justificativa',''),(n->>'id')::uuid,null));
 when 'fazerCheckin' then
  r:=to_jsonb(fazer_checkin((n->>'acomodacaoId')::uuid,hs,(n->>'empresaId')::uuid,(n->>'saida')::date,(n->>'tarifa')::numeric,coalesce(n->>'observacoes',''),coalesce(n->>'justificativa',''),(n->>'id')::uuid,p_ocorrido_em,null));
 when 'confirmarChegada' then r:=to_jsonb(confirmar_chegada((p_params->>0)::uuid,p_ocorrido_em,null));
 when 'fazerCheckout' then r:=to_jsonb(fazer_checkout((p_params->>0)::uuid,p_ocorrido_em,null));
 when 'registrarPagamento' then
  r:=to_jsonb(registrar_pagamento((n->>'estadiaId')::uuid,(n->>'notaId')::uuid,(n->>'valor')::numeric,n->>'forma',(n->>'recebidoEm')::date,coalesce(n->>'observacao',''),(n->>'id')::uuid,p_ocorrido_em,null));
 when 'cancelarReserva' then r:=to_jsonb(cancelar_reserva((p_params->>0)::uuid,p_params->>1,null));
 when 'definirStatusQuarto' then r:=to_jsonb(definir_status_quarto((p_params->>0)::uuid,p_params->>1,null));
 when 'solicitarNotaEmpresa' then r:=to_jsonb(solicitar_nota_empresa((p_params->>0)::uuid,(p_params->>1)::date,p_params->>2,p_params->>3,null));
 when 'solicitarNotaAvulsa' then r:=to_jsonb(solicitar_nota_avulsa((p_params->>0)::uuid,p_params->>1,null));
 else raise exception 'Ação não permitida na contingência.' using errcode='42501';
 end case;
 if p_rpc in('criarReserva','fazerCheckin','confirmarChegada','fazerCheckout','cancelarReserva') then
  update estadias set registrado_offline=true,cancelada_em=case when p_rpc='cancelarReserva' then p_ocorrido_em else cancelada_em end where id=(r->>'id')::uuid returning to_jsonb(estadias.*) into r;
 elsif p_rpc='registrarPagamento' then
  update pagamentos set registrado_offline=true where id=(r->>'id')::uuid returning to_jsonb(pagamentos.*) into r;
 end if;
 perform evento('CONTINGENCIA_SINCRONIZADA','operacoes_cliente',p_op_id::text,jsonb_build_object('rpc',p_rpc,'posto_id',p_posto,'ocorrido_em',p_ocorrido_em,'registrado_em',now()));
 perform op_gravar(p_op_id,'sincronizar_contingencia',args,r);
 return r;
end$$;
create function contingencia_privada.resolver_pendencia_contingencia(p_posto uuid,p_op_id uuid,p_rpc text,p_motivo text)
returns void language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_posto,p_rpc,p_motivo);r jsonb;begin
 perform exigir_equipe();
 if p_posto is null or not exists(select 1 from postos where id=p_posto) then raise exception 'Posto não registrado.' using errcode='42501';end if;
 if p_op_id is null or length(trim(coalesce(p_motivo,'')))<10 or length(p_motivo)>2000 then raise exception 'Registre como a pendência foi resolvida (10 a 2000 caracteres).' using errcode='P0001';end if;
 r:=op_registrada(p_op_id,'pendencia_encerrada',args);if r is not null then return;end if;
 perform evento('CONTINGENCIA_RESOLVIDA_MANUALMENTE','operacoes_cliente',p_op_id::text,jsonb_build_object('rpc',p_rpc,'posto_id',p_posto,'motivo',p_motivo));
 perform op_gravar(p_op_id,'pendencia_encerrada',args,jsonb_build_object('resolvida_manualmente',true));
end$$;
create or replace function public.sincronizar_contingencia(p_posto uuid,p_rpc text,p_params jsonb,p_ocorrido_em timestamptz,p_op_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$begin perform exigir_equipe();raise exception 'Posto não autorizado: segredo obrigatório.' using errcode='42501',hint='POSTO_NAO_AUTORIZADO';end$$;
create function public.sincronizar_contingencia(p_posto uuid,p_rpc text,p_params jsonb,p_ocorrido_em timestamptz,p_op_id uuid,p_segredo text) returns jsonb language plpgsql security definer set search_path=public as $$begin
 perform contingencia_privada.exigir_posto(p_posto,p_segredo);
 return contingencia_privada.sincronizar_contingencia(p_posto,p_rpc,p_params,p_ocorrido_em,p_op_id);
end$$;
create or replace function public.resolver_pendencia_contingencia(p_posto uuid,p_op_id uuid,p_rpc text,p_motivo text) returns void language plpgsql security definer set search_path=public as $$begin perform exigir_equipe();raise exception 'Posto não autorizado: segredo obrigatório.' using errcode='42501',hint='POSTO_NAO_AUTORIZADO';end$$;
create function public.resolver_pendencia_contingencia(p_posto uuid,p_op_id uuid,p_rpc text,p_motivo text,p_segredo text) returns void language plpgsql security definer set search_path=public as $$begin
 perform contingencia_privada.exigir_posto(p_posto,p_segredo);
 perform contingencia_privada.resolver_pendencia_contingencia(p_posto,p_op_id,p_rpc,p_motivo);
end$$;
revoke all on all functions in schema contingencia_privada from public,anon,authenticated,service_role;
revoke all on function public.autorizar_posto(uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.autorizar_posto(uuid,text,boolean) to authenticated;
revoke all on function public.revogar_posto(uuid) from public,anon,authenticated,service_role;
grant execute on function public.revogar_posto(uuid) to authenticated;
revoke all on function public.listar_postos() from public,anon,authenticated,service_role;
grant execute on function public.listar_postos() to authenticated;
revoke all on function public.validar_posto(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.validar_posto(uuid,text) to authenticated;
revoke all on function public.sinal_de_vida(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.sinal_de_vida(uuid,text,text) to authenticated;
revoke all on function public.sincronizar_contingencia(uuid,text,jsonb,timestamptz,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.sincronizar_contingencia(uuid,text,jsonb,timestamptz,uuid,text) to authenticated;
revoke all on function public.resolver_pendencia_contingencia(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.resolver_pendencia_contingencia(uuid,uuid,text,text,text) to authenticated;
commit;
