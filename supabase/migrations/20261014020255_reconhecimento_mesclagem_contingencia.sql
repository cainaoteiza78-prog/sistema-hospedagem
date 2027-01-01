begin;
create table public.contingencia_conferir (
 id uuid primary key default gen_random_uuid(), hospede_id uuid not null references public.hospedes(id),
 op_id uuid not null, campo text not null, ocorrido_em timestamptz not null, conferido_em timestamptz,
 conferido_por uuid references public.perfis(id), unique(op_id,campo)
);
create index conferir_hospede on public.contingencia_conferir(hospede_id);
create index conferir_por on public.contingencia_conferir(conferido_por);
alter table public.contingencia_conferir enable row level security;
revoke all on public.contingencia_conferir from public,anon,authenticated,service_role;
grant select on public.contingencia_conferir to authenticated;
create policy conferir_ler on public.contingencia_conferir for select to authenticated using ((select e_equipe()));
create function public.listar_contingencia_conferir() returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 perform exigir_equipe();
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'hospedeId',c.hospede_id,'nome',h.nome,'campo',c.campo,'ocorridoEm',c.ocorrido_em,'conferidoEm',c.conferido_em) order by c.ocorrido_em,c.id) from contingencia_conferir c join hospedes h on h.id=c.hospede_id where c.conferido_em is null),'[]');
end$$;
create function public.conferir_contingencia(p_id uuid) returns void language plpgsql security definer set search_path=public as $$begin
 perform exigir_equipe();
 update contingencia_conferir set conferido_em=now(),conferido_por=auth.uid() where id=p_id and conferido_em is null;
 if found then perform evento('CONTINGENCIA_CAMPO_CONFERIDO','contingencia_conferir',p_id::text,'{}');end if;
end$$;
create function contingencia_privada.hospede_resolvido(p_id uuid,p_posto uuid) returns uuid language sql stable security definer set search_path=public as $$
 select coalesce((select (resultado->>'id')::uuid from operacoes_cliente where usuario_id=auth.uid() and rpc='sincronizar_contingencia' and resultado->>'idOffline'=p_id::text and resultado->>'postoId'=p_posto::text order by recebida_em desc limit 1),p_id)
$$;
create function contingencia_privada.campos_ficha() returns text[] language sql immutable set search_path=public as $$select ARRAY['nome','nome_social','nacionalidade','genero','data_nascimento','raca','deficiencia','tipo_deficiencia','tipo_documento','numero_documento','email','telefone','pais_residencia','responsavel_tipo_doc','responsavel_documento','responsavel_nome','motivo_viagem','meio_transporte','consentimento_em','consentimento_versao','end_cep','end_logradouro','end_numero','end_complemento','end_bairro','end_cidade','end_cidade_ibge','end_uf']::text[]$$;
create function contingencia_privada.mesclar_ficha(p_id uuid,p_novo jsonb,p_op uuid,p_hora timestamptz) returns hospedes language plpgsql security definer set search_path=public as $$
declare h hospedes;v_campo text;antigo jsonb;novo jsonb;patch jsonb:='{}';begin
 select * into h from hospedes where id=p_id for update;
 if not found then raise exception 'Hóspede não encontrado.' using errcode='P0001',hint='HOSPEDE_NAO_ENCONTRADO';end if;
 if coalesce(p_novo->>'numero_documento','')<>'' then p_novo:=jsonb_set(p_novo,'{numero_documento}',to_jsonb(case when coalesce(p_novo->>'tipo_documento',h.tipo_documento)='CPF' then regexp_replace(p_novo->>'numero_documento','\D','','g') else upper(trim(p_novo->>'numero_documento')) end));end if;
 foreach v_campo in array contingencia_privada.campos_ficha() loop
  novo:=p_novo->v_campo;antigo:=to_jsonb(h)->v_campo;
  if novo is null or novo='null'::jsonb or novo='""'::jsonb then continue;end if;
  if antigo is null or antigo='null'::jsonb or antigo='""'::jsonb then patch:=patch||jsonb_build_object(v_campo,novo);
  elsif antigo<>novo then insert into contingencia_conferir(hospede_id,op_id,campo,ocorrido_em) values(p_id,p_op,v_campo,p_hora) on conflict(op_id,campo) do nothing;
  end if;
 end loop;
 h:=jsonb_populate_record(h,patch);
 update hospedes set nome=h.nome,nome_social=h.nome_social,nacionalidade=h.nacionalidade,genero=h.genero,data_nascimento=h.data_nascimento,raca=h.raca,deficiencia=h.deficiencia,tipo_deficiencia=h.tipo_deficiencia,tipo_documento=h.tipo_documento,numero_documento=h.numero_documento,email=h.email,telefone=h.telefone,pais_residencia=h.pais_residencia,responsavel_tipo_doc=h.responsavel_tipo_doc,responsavel_documento=h.responsavel_documento,responsavel_nome=h.responsavel_nome,motivo_viagem=h.motivo_viagem,meio_transporte=h.meio_transporte,consentimento_em=h.consentimento_em,consentimento_versao=h.consentimento_versao,end_cep=h.end_cep,end_logradouro=h.end_logradouro,end_numero=h.end_numero,end_complemento=h.end_complemento,end_bairro=h.end_bairro,end_cidade=h.end_cidade,end_cidade_ibge=h.end_cidade_ibge,end_uf=h.end_uf where id=p_id returning * into h;
 return h;
end$$;
create function public.completar_ficha_contingencia(p_hospede uuid,p_campos jsonb,p_op_id uuid default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_hospede,p_campos);r jsonb;begin
 perform exigir_equipe();r:=op_registrada(p_op_id,'completar_ficha_contingencia',args);if r is not null then return r;end if;
 r:=to_jsonb(contingencia_privada.mesclar_ficha(p_hospede,p_campos,coalesce(p_op_id,gen_random_uuid()),now()));
 perform evento('CONTINGENCIA_FICHA_COMPLETADA','hospedes',p_hospede::text,jsonb_build_object('campos',array(select c from jsonb_object_keys(p_campos) c where c=any(contingencia_privada.campos_ficha()))));
 perform op_gravar(p_op_id,'completar_ficha_contingencia',args,r);return r;
end$$;
create or replace function contingencia_privada.sincronizar_contingencia(p_posto uuid,p_rpc text,p_params jsonb,p_ocorrido_em timestamptz,p_op_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r jsonb;args jsonb:=jsonb_build_array(p_posto,p_rpc,p_params,p_ocorrido_em);h hospedes;n jsonb;hs uuid[];existente uuid;documento text;begin
 perform exigir_equipe();
 if p_posto is null or not exists(select 1 from postos where id=p_posto) then raise exception 'Posto não registrado.' using errcode='42501';end if;
 if p_op_id is null or jsonb_typeof(p_params) is distinct from 'array' then raise exception 'Operação offline inválida.' using errcode='P0001';end if;
 -- Um ID diferente dos das RPCs internas mantém o replay integral, inclusive a flag offline.
 r:=op_registrada(p_op_id,'sincronizar_contingencia',args);if r is not null then return r;end if;
 perform hora_operacao(p_ocorrido_em);
 n:=p_params->0;
 if p_rpc in('criarReserva','fazerCheckin') then
  hs:=array(select contingencia_privada.hospede_resolvido(value::uuid,p_posto) from jsonb_array_elements_text(n->'hospedeIds'));
 end if;
 case p_rpc
 when 'auditarLeitura' then
  if p_params->>0 not in('BUSCA_CHEGADA','HOSPEDE_ABERTO','NOTA_ABERTA') then raise exception 'Leitura não permitida.' using errcode='42501';end if;
  perform evento(p_params->>0,'',coalesce(p_params->>1,''),jsonb_build_object('ocorrido_em',p_ocorrido_em,'registrado_em',now(),'registrado_offline',true),'APP');r:='{}'::jsonb;
 when 'completarFicha' then
  h:=contingencia_privada.mesclar_ficha(contingencia_privada.hospede_resolvido((n->>'id')::uuid,p_posto),n,p_op_id,p_ocorrido_em);r:=to_jsonb(h);
 when 'salvarHospede' then
  documento:=case when n->>'tipo_documento'='CPF' then regexp_replace(n->>'numero_documento','\D','','g') else upper(trim(n->>'numero_documento')) end;
  perform pg_advisory_xact_lock(hashtextextended((n->>'tipo_documento')||':'||documento,1));
  select id into existente from hospedes where tipo_documento=n->>'tipo_documento' and numero_documento=documento;
  if existente is not null then
   if exists(select 1 from hospedes where id=(n->>'id')::uuid and id<>existente) then raise exception 'ID já utilizado por outra operação.' using errcode='P0001',hint='ID_JA_UTILIZADO';end if;
   h:=contingencia_privada.mesclar_ficha(existente,n,p_op_id,p_ocorrido_em);
   r:=jsonb_build_object('id',h.id,'idOffline',n->>'id','mesclado',true,'postoId',p_posto);
   perform evento('CONTINGENCIA_CADASTRO_MESCLADO','hospedes',h.id::text,jsonb_build_object('id_offline',n->>'id','op_id',p_op_id));
  else
   if exists(select 1 from hospedes where id=(n->>'id')::uuid) then raise exception 'ID já utilizado por outra operação.' using errcode='P0001',hint='ID_JA_UTILIZADO';end if;
  h:=jsonb_populate_record(null::hospedes,n);
  if h.consentimento_em is null then raise exception 'Aceite LGPD obrigatório.' using errcode='P0001';end if;
  insert into hospedes(id,nome,nome_social,nacionalidade,genero,data_nascimento,raca,deficiencia,tipo_deficiencia,tipo_documento,numero_documento,email,telefone,pais_residencia,responsavel_tipo_doc,responsavel_documento,responsavel_nome,motivo_viagem,meio_transporte,consentimento_em,consentimento_versao,end_cep,end_logradouro,end_numero,end_bairro,end_cidade,end_cidade_ibge,end_uf,origem) values(h.id,h.nome,h.nome_social,h.nacionalidade,h.genero,h.data_nascimento,h.raca,h.deficiencia,h.tipo_deficiencia,h.tipo_documento,h.numero_documento,h.email,h.telefone,h.pais_residencia,h.responsavel_tipo_doc,h.responsavel_documento,h.responsavel_nome,h.motivo_viagem,h.meio_transporte,h.consentimento_em,h.consentimento_versao,h.end_cep,h.end_logradouro,h.end_numero,h.end_bairro,h.end_cidade,h.end_cidade_ibge,h.end_uf,'RECEPCAO') returning * into h;
  perform exigir_fichas(array[h.id]);
  r:=to_jsonb(h);
  end if;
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
revoke all on function public.listar_contingencia_conferir() from public,anon,authenticated,service_role;
grant execute on function public.listar_contingencia_conferir() to authenticated;
revoke all on function public.conferir_contingencia(uuid) from public,anon,authenticated,service_role;
grant execute on function public.conferir_contingencia(uuid) to authenticated;
revoke all on function public.completar_ficha_contingencia(uuid,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.completar_ficha_contingencia(uuid,jsonb,uuid) to authenticated;
revoke all on all functions in schema contingencia_privada from public,anon,authenticated,service_role;
commit;
