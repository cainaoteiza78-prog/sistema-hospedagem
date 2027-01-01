begin;

CREATE OR REPLACE FUNCTION contingencia_privada.resolver_pendencia_contingencia(p_posto uuid, p_op_id uuid, p_rpc text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare args jsonb:=jsonb_build_array(p_posto,p_rpc,p_motivo);r jsonb;begin
 perform exigir_equipe();
 if p_posto is null or not exists(select 1 from postos where id=p_posto) then raise exception 'Posto não registrado.' using errcode='42501',hint='POSTO_NAO_AUTORIZADO';end if;
 if p_op_id is null or length(trim(coalesce(p_motivo,'')))<10 or length(p_motivo)>2000 then raise exception 'Registre como a pendência foi resolvida (10 a 2000 caracteres).' using errcode='P0001',hint='MOTIVO_INVALIDO';end if;
 r:=op_registrada(p_op_id,'pendencia_encerrada',args);if r is not null then return;end if;
 perform evento('CONTINGENCIA_RESOLVIDA_MANUALMENTE','operacoes_cliente',p_op_id::text,jsonb_build_object('rpc',p_rpc,'posto_id',p_posto,'motivo',p_motivo));
 perform op_gravar(p_op_id,'pendencia_encerrada',args,jsonb_build_object('resolvida_manualmente',true));
end$function$
;

CREATE OR REPLACE FUNCTION contingencia_privada.sincronizar_contingencia(p_posto uuid, p_rpc text, p_params jsonb, p_ocorrido_em timestamp with time zone, p_op_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb;args jsonb:=jsonb_build_array(p_posto,p_rpc,p_params,p_ocorrido_em);h hospedes;n jsonb;hs uuid[];existente uuid;documento text;begin
 perform exigir_equipe();
 if p_posto is null or not exists(select 1 from postos where id=p_posto) then raise exception 'Posto não registrado.' using errcode='42501',hint='POSTO_NAO_AUTORIZADO';end if;
 if p_op_id is null or jsonb_typeof(p_params) is distinct from 'array' then raise exception 'Operação offline inválida.' using errcode='P0001',hint='OPERACAO_INVALIDA';end if;
 -- Um ID diferente dos das RPCs internas mantém o replay integral, inclusive a flag offline.
 r:=op_registrada(p_op_id,'sincronizar_contingencia',args);if r is not null then return r;end if;
 perform hora_operacao(p_ocorrido_em);
 n:=p_params->0;
 if p_rpc in('criarReserva','fazerCheckin') then
  hs:=array(select contingencia_privada.hospede_resolvido(value::uuid,p_posto) from jsonb_array_elements_text(n->'hospedeIds'));
 end if;
 case p_rpc
 when 'auditarLeitura' then
  if p_params->>0 not in('BUSCA_CHEGADA','HOSPEDE_ABERTO','NOTA_ABERTA') then raise exception 'Leitura não permitida.' using errcode='42501',hint='SEM_PERMISSAO';end if;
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
  if h.consentimento_em is null then raise exception 'Aceite LGPD obrigatório.' using errcode='P0001',hint='CONSENTIMENTO_OBRIGATORIO';end if;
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
 else raise exception 'Ação não permitida na contingência.' using errcode='42501',hint='SEM_PERMISSAO';
 end case;
 if p_rpc in('criarReserva','fazerCheckin','confirmarChegada','fazerCheckout','cancelarReserva') then
  update estadias set registrado_offline=true,cancelada_em=case when p_rpc='cancelarReserva' then p_ocorrido_em else cancelada_em end where id=(r->>'id')::uuid returning to_jsonb(estadias.*) into r;
 elsif p_rpc='registrarPagamento' then
  update pagamentos set registrado_offline=true where id=(r->>'id')::uuid returning to_jsonb(pagamentos.*) into r;
 end if;
 perform evento('CONTINGENCIA_SINCRONIZADA','operacoes_cliente',p_op_id::text,jsonb_build_object('rpc',p_rpc,'posto_id',p_posto,'ocorrido_em',p_ocorrido_em,'registrado_em',now()));
 perform op_gravar(p_op_id,'sincronizar_contingencia',args,r);
 return r;
end$function$
;

CREATE OR REPLACE FUNCTION public.cancelar_reserva(p_estadia uuid, p_motivo text, p_op_id uuid DEFAULT NULL::uuid)
 RETURNS estadias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare args jsonb:=jsonb_build_array(p_estadia,p_motivo);j jsonb;e estadias;begin
 if not e_equipe() and papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 j:=op_registrada(p_op_id,'cancelar_reserva',args);if j is not null then return jsonb_populate_record(null::estadias,j);end if;
 select * into e from estadias where id=p_estadia for update;
 if not found or (not e_equipe() and e.empresa_id is distinct from empresa_atual()) then raise exception 'Reserva não encontrada.' using errcode='42501',hint='RESERVA_NAO_ENCONTRADA';end if;
 if e.status<>'RESERVADA' then raise exception 'Só reserva ainda não iniciada pode ser cancelada.' using errcode='P0001',hint='RESERVA_JA_INICIADA';end if;
 if length(trim(coalesce(p_motivo,'')))<10 then raise exception 'Informe um motivo com pelo menos 10 caracteres.' using errcode='P0001',hint='MOTIVO_INVALIDO';end if;
 update estadias set status='CANCELADA',cancelada_em=now(),cancelada_por=auth.uid(),motivo_cancelamento=p_motivo,aguardando_confirmacao=false where id=e.id returning * into e;
 update hospede_acessos set revogado_em=now() where estadia_id=e.id and revogado_em is null;
 perform evento('RESERVA_CANCELADA','estadias',e.id::text,jsonb_build_object('motivo',p_motivo));perform op_gravar(p_op_id,'cancelar_reserva',args,to_jsonb(e));return e;
end$function$
;

CREATE OR REPLACE FUNCTION public.confirmar_chegada(p_estadia uuid, p_ocorrido_em timestamp with time zone DEFAULT NULL::timestamp with time zone, p_op_id uuid DEFAULT NULL::uuid)
 RETURNS estadias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare args jsonb:=jsonb_build_array(p_estadia,p_ocorrido_em);j jsonb;e estadias;h timestamptz;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'confirmar_chegada',args);if j is not null then return jsonb_populate_record(null::estadias,j);end if;
 h:=hora_operacao(p_ocorrido_em);select * into e from estadias where id=p_estadia for update;
 if not found or e.status<>'RESERVADA' then raise exception 'Só reserva ainda não iniciada pode ser confirmada.' using errcode='P0001',hint='RESERVA_NAO_CONFIRMAVEL';end if;
 if e.entrada>(h at time zone 'America/Sao_Paulo')::date then raise exception 'A reserva é para %.',to_char(e.entrada,'DD/MM') using errcode='P0001',hint='RESERVA_FUTURA';end if;
 perform 1 from acomodacoes where id=e.acomodacao_id for update;
 if (select status from acomodacoes where id=e.acomodacao_id)<>'DISPONIVEL' then raise exception 'Quarto está em limpeza ou manutenção.' using errcode='P0001',hint='QUARTO_INDISPONIVEL';end if;
 if exists(select 1 from estadias where acomodacao_id=e.acomodacao_id and id<>e.id and status='HOSPEDADO') then raise exception 'Faça o check-out da estadia anterior primeiro.' using errcode='P0001',hint='QUARTO_OCUPADO';end if;
 perform exigir_fichas(array(select hospede_id from estadia_hospedes where estadia_id=e.id));
 update estadias set status='HOSPEDADO',checkin_em=h,registrado_offline=abs(extract(epoch from now()-h))>300,aguardando_confirmacao=false where id=e.id returning * into e;
 insert into fnrh_envios(estadia_id,evento,status,enviado_em) values(e.id,'CHECKIN','SIMULADO',now());
 perform evento('CHECKIN','estadias',e.id::text,jsonb_build_object('ocorrido_em',h,'registrado_em',now()));perform op_gravar(p_op_id,'confirmar_chegada',args,to_jsonb(e));return e;
end$function$
;

CREATE OR REPLACE FUNCTION public.criar_estadia(p_acomodacao uuid, p_hospedes uuid[], p_empresa uuid, p_entrada date, p_saida date, p_tarifa numeric, p_observacoes text, p_justificativa text, p_status text, p_id uuid, p_hora timestamp with time zone)
 RETURNS estadias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a acomodacoes; emp empresas; hs uuid; h hospedes; e estadias; tarifa numeric; viol text[]; conflito record; tent int;begin
 if not e_equipe() and papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 if p_status='HOSPEDADO' then perform exigir_equipe();end if;
 if papel_atual()='EMPRESA' then p_empresa:=empresa_atual();p_tarifa:=null;p_justificativa:='';end if;
 if p_saida is null or p_entrada is null or p_saida<=p_entrada then raise exception 'A saída precisa ser depois da entrada.' using errcode='P0001',hint='DATAS_INVALIDAS';end if;
 if p_status='RESERVADA' and p_entrada<today_br() then raise exception 'A entrada não pode ser no passado.' using errcode='P0001',hint='ENTRADA_PASSADA';end if;
 select * into a from acomodacoes where id=p_acomodacao for update;
 if not found or not a.ativo then raise exception 'Quarto não disponível.' using errcode='P0001',hint='QUARTO_INATIVO';end if;
 if cardinality(p_hospedes) is null or cardinality(p_hospedes)<1 or cardinality(p_hospedes)>a.capacidade or cardinality(p_hospedes)<>(select count(distinct x) from unnest(p_hospedes) x) then raise exception 'O quarto % comporta % pessoa(s).',a.numero,a.capacidade using errcode='P0001',hint='CAPACIDADE_QUARTO';end if;
 if p_status='HOSPEDADO' and a.status<>'DISPONIVEL' then raise exception 'Quarto % está em %.',a.numero,case when a.status='LIMPEZA' then 'limpeza' else 'manutenção' end using errcode='P0001',hint='QUARTO_INDISPONIVEL';end if;
 if p_status='HOSPEDADO' and exists(select 1 from estadias where acomodacao_id=a.id and status='HOSPEDADO') then raise exception 'Faça o check-out da estadia anterior primeiro.' using errcode='P0001',hint='QUARTO_OCUPADO';end if;
 if p_empresa is not null then
  select * into emp from empresas where id=p_empresa for update;
  if not found then raise exception 'Empresa não encontrada.' using errcode='P0001',hint='EMPRESA_NAO_ENCONTRADA';end if;
  if emp.status='BLOQUEADA' then raise exception 'Empresa bloqueada. Fale com o gerente.' using errcode='P0001',hint='EMPRESA_INATIVA';end if;
 end if;
 for hs in select x from unnest(p_hospedes) x order by x loop
  select * into h from hospedes where id=hs for update;
  if not found then raise exception 'Hóspede não encontrado.' using errcode='P0001',hint='HOSPEDE_NAO_ENCONTRADO';end if;
  if p_empresa is not null and not exists(select 1 from vinculos where empresa_id=p_empresa and hospede_id=hs and ativo) then raise exception 'Hóspede sem vínculo ativo com a empresa.' using errcode='P0001',hint='VINCULO_INATIVO';end if;
  select s.id,a2.numero into conflito from estadias s join estadia_hospedes eh on eh.estadia_id=s.id join acomodacoes a2 on a2.id=s.acomodacao_id where eh.hospede_id=hs and s.status in('RESERVADA','HOSPEDADO') and daterange(s.entrada,s.saida,'[)') && daterange(p_entrada,p_saida,'[)') limit 1;
  if found then if papel_atual()='EMPRESA' then raise exception 'Funcionário já tem hospedagem ou reserva nessas datas.' using errcode='P0001',hint='HOSPEDE_COM_ESTADIA';else raise exception '% já tem estadia no quarto % nessas datas.',h.nome,conflito.numero using errcode='P0001',hint='HOSPEDE_COM_ESTADIA';end if;end if;
 end loop;
 tarifa:=coalesce(p_tarifa,tarifa_para(a.id,p_empresa));
 if tarifa is null or tarifa<0 then raise exception 'Tarifa inválida.' using errcode='P0001',hint='TARIFA_INVALIDA';end if;
 if p_status='HOSPEDADO' then perform exigir_fichas(p_hospedes);end if;
 if p_empresa is not null then
  viol:=verificar_limites(p_empresa,p_hospedes,p_entrada,p_saida,tarifa);
  if cardinality(viol)>0 then
   if not e_equipe() or length(trim(coalesce(p_justificativa,'')))<10 then raise exception 'Limite da empresa: %. Informe uma justificativa para seguir.',array_to_string(viol,', ') using errcode='P0001',hint=case when 'Contrato fora da vigência'=any(viol) then 'CONTRATO_FORA_DO_PRAZO' when 'Limite de crédito'=any(viol) then 'LIMITE_CREDITO' when 'Teto de diária'=any(viol) then 'LIMITE_VALOR_DIARIA' else 'LIMITE_DIARIAS' end;end if;
   null;
  end if;
 end if;
 if p_id is not null and exists(select 1 from estadias where id=p_id) then raise exception 'Id já existente com outra operação.' using errcode='P0001',hint='ID_JA_UTILIZADO';end if;
 for tent in 1..5 loop
  begin
   insert into estadias(id,codigo,acomodacao_id,empresa_id,tarifa,entrada,saida,saida_prevista,status,checkin_em,observacoes,criado_por,registrado_offline,aguardando_confirmacao)
   values(coalesce(p_id,gen_random_uuid()),gerar_codigo(6),a.id,p_empresa,tarifa,p_entrada,p_saida,p_saida,p_status,case when p_status='HOSPEDADO' then p_hora end,coalesce(p_observacoes,''),auth.uid(),p_status='HOSPEDADO' and abs(extract(epoch from now()-p_hora))>300,papel_atual()='EMPRESA' and p_entrada<=today_br()+1 and not hotel_online()) returning * into e;exit;
  exception when exclusion_violation then raise exception 'O quarto % já está reservado nessas datas.',a.numero using errcode='P0001',hint='QUARTO_RESERVADO';
   when unique_violation then if tent=5 then raise exception 'Não foi possível gerar um código de chegada.' using errcode='P0001',hint='CODIGO_INDISPONIVEL';end if;
  end;
 end loop;
 insert into estadia_hospedes(estadia_id,hospede_id,ordem) select e.id,x,(ord-1)::smallint from unnest(p_hospedes) with ordinality hs(x,ord);
 if p_status='HOSPEDADO' then insert into fnrh_envios(estadia_id,evento,status,enviado_em) values(e.id,'CHECKIN','SIMULADO',now());end if;
 if cardinality(viol)>0 then perform evento('LIMITE_SOBREPOSTO','estadias',e.id::text,jsonb_build_object('violacoes',viol,'justificativa',p_justificativa));end if; return e;
end$function$
;

CREATE OR REPLACE FUNCTION public.definir_status_quarto(p_acomodacao uuid, p_status text, p_op_id uuid DEFAULT NULL::uuid)
 RETURNS acomodacoes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare args jsonb:=jsonb_build_array(p_acomodacao,p_status);j jsonb;a acomodacoes;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'definir_status_quarto',args);if j is not null then return jsonb_populate_record(null::acomodacoes,j);end if;
 if p_status not in('DISPONIVEL','LIMPEZA','MANUTENCAO') or p_status is null then raise exception 'Status de quarto inválido.' using errcode='P0001',hint='STATUS_QUARTO_INVALIDO';end if;
 update acomodacoes set status=p_status where id=p_acomodacao returning * into a;if not found then raise exception 'Quarto não encontrado.' using errcode='P0001',hint='QUARTO_NAO_ENCONTRADO';end if;
 perform evento('STATUS_QUARTO','acomodacoes',a.id::text,jsonb_build_object('status',p_status));perform op_gravar(p_op_id,'definir_status_quarto',args,to_jsonb(a));return a;
end$function$
;

CREATE OR REPLACE FUNCTION public.estadia_previsao_imutavel()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$begin if new.saida_prevista<>old.saida_prevista then raise exception 'A saída prevista original não pode ser alterada.' using errcode='P0001',hint='SAIDA_PREVISTA_IMUTAVEL'; end if; return new; end$function$
;

CREATE OR REPLACE FUNCTION public.exigir_equipe()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$begin if not e_equipe() then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint=case when not mfa_gerente_ok() then 'SESSAO_MFA' else 'SEM_PERMISSAO' end; end if; end$function$
;

CREATE OR REPLACE FUNCTION public.exigir_fichas(p_hospedes uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare h hospedes; p text[]; begin
 for h in select * from hospedes where id=any(p_hospedes) loop
  p:=pendencias_fnrh(h);
  if cardinality(p)>0 then raise exception 'Ficha incompleta — %: %.',h.nome,array_to_string(p,', ') using errcode='P0001',hint='FICHA_INCOMPLETA',detail=array_to_string(p,', '); end if;
  if h.consentimento_em is null then raise exception 'Ficha incompleta — %: Consentimento LGPD.',h.nome using errcode='P0001',hint='FICHA_INCOMPLETA'; end if;
 end loop;
end $function$
;

CREATE OR REPLACE FUNCTION public.fazer_checkout(p_estadia uuid, p_ocorrido_em timestamp with time zone DEFAULT NULL::timestamp with time zone, p_op_id uuid DEFAULT NULL::uuid)
 RETURNS estadias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare args jsonb:=jsonb_build_array(p_estadia,p_ocorrido_em);j jsonb;e estadias;h timestamptz;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'fazer_checkout',args);if j is not null then return jsonb_populate_record(null::estadias,j);end if;
 h:=hora_operacao(p_ocorrido_em);select * into e from estadias where id=p_estadia for update;
 if not found or e.status<>'HOSPEDADO' then raise exception 'Só dá para fazer check-out de quem está hospedado.' using errcode='P0001',hint='ESTADIA_NAO_HOSPEDADA';end if;
 if h<e.checkin_em then raise exception 'O check-out não pode ser anterior ao check-in.' using errcode='P0001',hint='CHECKOUT_ANTERIOR';end if;
 update estadias set status='FINALIZADA',checkout_em=h,saida=greatest((h at time zone 'America/Sao_Paulo')::date,entrada+1),registrado_offline=registrado_offline or abs(extract(epoch from now()-h))>300 where id=e.id returning * into e;
 update acomodacoes set status='LIMPEZA' where id=e.acomodacao_id;
 insert into fnrh_envios(estadia_id,evento,status,enviado_em) values(e.id,'CHECKOUT','SIMULADO',now());
 update hospede_acessos set revogado_em=now() where estadia_id=e.id and revogado_em is null;
 perform evento('CHECKOUT','estadias',e.id::text,jsonb_build_object('ocorrido_em',h,'registrado_em',now()));perform op_gravar(p_op_id,'fazer_checkout',args,to_jsonb(e));return e;
end$function$
;

CREATE OR REPLACE FUNCTION public.gerar_codigo(n integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b bytea; t text:=''; a constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
 if n<1 or n>128 then raise exception 'Tamanho de código inválido.' using errcode='P0001',hint='TAMANHO_CODIGO_INVALIDO'; end if;
 b:=extensions.gen_random_bytes(n);
 for i in 0..n-1 loop t:=t||substr(a,(get_byte(b,i)&31)+1,1); end loop;
 return t;
end $function$
;

CREATE OR REPLACE FUNCTION public.hora_operacao(p_ocorrido_em timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$begin
 if not e_equipe() or p_ocorrido_em is null then return now(); end if;
 if p_ocorrido_em>now()+interval '2 minutes' or p_ocorrido_em<now()-interval '72 hours' then raise exception 'Horário fora do permitido para registro atrasado.' using errcode='P0001',hint='PRAZO_72H'; end if;
 return p_ocorrido_em;
end$function$
;

CREATE OR REPLACE FUNCTION public.inserir_nota(p_ids uuid[], p_empresa uuid, p_pedido_compra text, p_info text)
 RETURNS notas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s jsonb;n notas;begin
 s:=snapshot_nota(p_ids,p_pedido_compra,p_info);
 insert into notas(empresa_id,tomador_tipo,tomador_nome,tomador_doc,valor,iss_retido,competencia,vencimento,pedido_compra,info_complementar,snapshot,solicitada_por)
 values(p_empresa,s#>>'{tomador,tipo}',s#>>'{tomador,nome}',s#>>'{tomador,documento}',(s#>>'{servico,valor_total}')::numeric,(s#>>'{servico,iss_retido}')::boolean,(s#>>'{servico,competencia}')::date,nullif(s#>>'{cobranca,vencimento}','')::date,coalesce(p_pedido_compra,''),coalesce(p_info,''),s,auth.uid()) returning * into n;
 begin insert into nota_estadias(nota_id,estadia_id) select n.id,x from unnest(p_ids) x;exception when unique_violation then raise exception 'Estadia já está em outra nota.' using errcode='P0001',hint='ESTADIA_COM_NOTA';end;
 perform evento('NOTA_SOLICITADA','notas',n.id::text);return n;
end$function$
;

CREATE OR REPLACE FUNCTION public.notas_congeladas()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$begin
 if (new.snapshot,new.valor,new.empresa_id,new.tomador_tipo,new.tomador_nome,new.tomador_doc,new.competencia,new.iss_retido,new.vencimento,new.pedido_compra,new.info_complementar) is distinct from (old.snapshot,old.valor,old.empresa_id,old.tomador_tipo,old.tomador_nome,old.tomador_doc,old.competencia,old.iss_retido,old.vencimento,old.pedido_compra,old.info_complementar) then raise exception 'O pedido de nota é congelado; cancele e peça outro.' using errcode='P0001',hint='SNAPSHOT_CONGELADO'; end if; return new; end$function$
;

CREATE OR REPLACE FUNCTION public.op_registrada(p_op_id uuid, p_rpc text, p_parametros jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o operacoes_cliente;pap text:=papel_atual();begin
 if auth.uid() is null or pap is null then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 if p_rpc='estornar_pagamento' and pap<>'GERENTE'
  or p_rpc='marcar_nota_emitida' and pap not in('GERENTE','EMISSOR')
  or p_rpc='empresa_cadastrar_funcionario' and pap<>'EMPRESA'
  or p_rpc in('criar_reserva','cancelar_reserva') and pap not in('GERENTE','RECEPCAO','EMPRESA')
  or p_rpc not in('criar_reserva','cancelar_reserva','empresa_cadastrar_funcionario','marcar_nota_emitida','estornar_pagamento') and pap not in('GERENTE','RECEPCAO') then
  raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';
 end if;
 if p_op_id is null then return null;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_op_id::text,0));select * into o from operacoes_cliente where op_id=p_op_id;
 if not found then return null;end if;
 if o.usuario_id<>auth.uid() or o.rpc<>p_rpc or o.parametros_hash<>extensions.digest(p_parametros::text,'sha256') then raise exception 'Operação repetida com dados diferentes.' using errcode='P0001',hint='OPERACAO_REPETIDA_DIFERENTE';end if;
 if pap='EMPRESA' and p_rpc in('criar_reserva','cancelar_reserva') and (o.resultado->>'empresa_id')::uuid is distinct from empresa_atual() then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 if pap='EMPRESA' and p_rpc='empresa_cadastrar_funcionario' and not exists(select 1 from vinculos where id=(o.resultado->>'vinculo_id')::uuid and empresa_id=empresa_atual()) then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 if p_rpc='cancelar_nota' and pap='RECEPCAO' and exists(select 1 from notas where id=(o.resultado->>'id')::uuid and emitida_em is not null) then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 return o.resultado;
end$function$
;

CREATE OR REPLACE FUNCTION public.registrar_pagamento(p_estadia uuid, p_nota uuid, p_valor numeric, p_forma text, p_recebido_em date, p_observacao text, p_id uuid DEFAULT NULL::uuid, p_ocorrido_em timestamp with time zone DEFAULT NULL::timestamp with time zone, p_op_id uuid DEFAULT NULL::uuid)
 RETURNS pagamentos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare args jsonb:=jsonb_build_array(p_estadia,p_nota,p_valor,p_forma,p_recebido_em,p_observacao,p_id,p_ocorrido_em);j jsonb;p pagamentos;e estadias;n notas;total numeric;pago numeric;h timestamptz;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'registrar_pagamento',args);if j is not null then return jsonb_populate_record(null::pagamentos,j);end if;
 h:=hora_operacao(p_ocorrido_em);
 if num_nonnulls(p_estadia,p_nota)<>1 then raise exception 'Informe uma estadia ou uma nota para o pagamento.' using errcode='P0001',hint='PAGAMENTO_DESTINO_INVALIDO';end if;
 if p_valor is null or p_valor<=0 then raise exception 'Valor de pagamento inválido.' using errcode='P0001',hint='PAGAMENTO_INVALIDO';end if;
 if p_estadia is not null then
  select * into e from estadias where id=p_estadia for update;
  if not found or e.status='CANCELADA' then raise exception 'Estadia não encontrada.' using errcode='P0001',hint='ESTADIA_NAO_ENCONTRADA';end if;
  if e.empresa_id is not null then raise exception 'Estadia de empresa é paga pela nota.' using errcode='P0001',hint='PAGAMENTO_PELA_NOTA';end if;
  total:=e.valor_total;select coalesce(sum(valor),0) into pago from pagamentos where estadia_id=e.id and estornado_em is null;
 else
  select * into n from notas where id=p_nota for update;
  if not found or n.status='CANCELADA' or n.empresa_id is null then raise exception 'Informe uma nota de empresa não cancelada.' using errcode='P0001',hint='NOTA_INVALIDA';end if;
  total:=n.valor;select coalesce(sum(valor),0) into pago from pagamentos where nota_id=n.id and estornado_em is null;
 end if;
 if pago+p_valor>total then raise exception 'Pagamento maior que o saldo de R$ %.',replace(to_char(total-pago,'FM999999990.00'),'.',',') using errcode='P0001',hint='PAGAMENTO_MAIOR_SALDO';end if;
 if p_id is not null and exists(select 1 from pagamentos where id=p_id) then raise exception 'Id já existente com outra operação.' using errcode='P0001',hint='ID_JA_UTILIZADO';end if;
 insert into pagamentos(id,estadia_id,nota_id,empresa_id,valor,forma,recebido_em,observacao,registrado_por,registrado_offline)
 values(coalesce(p_id,gen_random_uuid()),p_estadia,p_nota,n.empresa_id,p_valor,p_forma,case when p_ocorrido_em is not null then h else coalesce(p_recebido_em,today_br())::timestamp at time zone 'America/Sao_Paulo' end,coalesce(p_observacao,''),auth.uid(),p_ocorrido_em is not null and abs(extract(epoch from now()-h))>300) returning * into p;
 perform evento('PAGAMENTO_REGISTRADO','pagamentos',p.id::text,jsonb_build_object('ocorrido_em',p.recebido_em,'registrado_em',now()));perform op_gravar(p_op_id,'registrar_pagamento',args,to_jsonb(p));return p;
end$function$
;

CREATE OR REPLACE FUNCTION public.snapshot_nota(p_ids uuid[], p_pedido_compra text, p_info text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ht hotel;emp empresas;hp hospedes;e estadias;eh uuid;linhas jsonb:='[]';nomes text[];quarto text;descricao text:='';texto text;competencia date;venc date;total numeric:=0;tomador jsonb;p text[]:='{}';begin
 select * into ht from hotel;select * into e from estadias where id=p_ids[1];
 if length(ht.cnpj)<>14 then p:=array_append(p,'CNPJ do hotel');end if;
 if trim(ht.inscricao_municipal)='' then p:=array_append(p,'Inscrição municipal do hotel');end if;
 if ht.item_lc116='' then p:=array_append(p,'Item LC116');end if;
 if ht.cod_tributacao_nacional='' then p:=array_append(p,'Código de tributação nacional');end if;
 if ht.end_cidade_ibge !~ '^[0-9]{7}$' then p:=array_append(p,'Município do hotel');end if;
 if e.empresa_id is not null then
  select * into emp from empresas where id=e.empresa_id;
  if not cnpj_valido(emp.cnpj) then p:=array_append(p,'CNPJ da empresa');end if;
  if trim(emp.razao_social)='' then p:=array_append(p,'Razão social');end if;
  if trim(emp.email_nfe)='' then p:=array_append(p,'E-mail da nota');end if;
  if length(emp.end_cep)<>8 then p:=array_append(p,'CEP');end if;
  if trim(emp.end_logradouro)='' then p:=array_append(p,'Logradouro');end if;
  if trim(emp.end_numero)='' then p:=array_append(p,'Número');end if;
  if trim(emp.end_bairro)='' then p:=array_append(p,'Bairro');end if;
  if emp.end_cidade_ibge !~ '^[0-9]{7}$' then p:=array_append(p,'Município IBGE');end if;
  if emp.end_uf='' then p:=array_append(p,'UF');end if;
  if emp.exige_pedido_compra and trim(coalesce(p_pedido_compra,''))='' then p:=array_append(p,'Pedido de compra');end if;
  tomador:=jsonb_build_object('tipo','PJ','documento',emp.cnpj,'nome',emp.razao_social,'inscricao_municipal',emp.inscricao_municipal,'inscricao_estadual',emp.inscricao_estadual,'email',emp.email_nfe,'telefone',emp.telefone,'endereco',endereco_json(to_jsonb(emp)));
  venc:=today_br()+emp.prazo_vencimento_dias;
 else
  select h.* into hp from hospedes h join estadia_hospedes sh on sh.hospede_id=h.id where sh.estadia_id=e.id and sh.ordem=0;
  if trim(hp.nome)='' or array_length(regexp_split_to_array(trim(hp.nome),'\s+'),1)<2 then p:=array_append(p,'Nome completo');end if;
  if (hp.tipo_documento='CPF' and not cpf_valido(hp.numero_documento)) or (hp.tipo_documento='PASSAPORTE' and length(trim(hp.numero_documento))<5) then p:=array_append(p,'Documento do titular');end if;
  tomador:=jsonb_build_object('tipo','PF','documento',hp.numero_documento,'nome',hp.nome,'inscricao_municipal','','inscricao_estadual','','email',hp.email,'telefone','','endereco',endereco_json(to_jsonb(hp)));
 end if;
 if cardinality(p)>0 then raise exception 'Faltam dados para pedir a nota: %.',array_to_string(p,', ') using errcode='P0001',hint='DADOS_FISCAIS_INCOMPLETOS';end if;
 foreach eh in array p_ids loop
  select * into e from estadias where id=eh;
  select numero into quarto from acomodacoes where id=e.acomodacao_id;
  select array_agg(h.nome order by sh.ordem) into nomes from estadia_hospedes sh join hospedes h on h.id=sh.hospede_id where sh.estadia_id=e.id;
  texto:=format('Hospedagem quarto %s, %s a %s (%s diária%s de R$ %s) - %s',quarto,to_char(e.entrada,'DD/MM/YYYY'),to_char(e.saida,'DD/MM/YYYY'),e.saida-e.entrada,case when e.saida-e.entrada>1 then 's' else '' end,translate(to_char(e.tarifa,'FM999,999,990.00'),'.,',',.'),array_to_string(nomes,', '));
  descricao:=descricao||case when descricao='' then '' else E'\n' end||texto;
  linhas:=linhas||jsonb_build_array(jsonb_build_object('estadia_id',e.id,'codigo',e.codigo,'quarto',quarto,'entrada',e.entrada,'saida',e.saida,'noites',e.saida-e.entrada,'tarifa',e.tarifa,'valor',e.valor_total,'hospedes',nomes));
  total:=total+e.valor_total;competencia:=greatest(competencia,e.saida);
 end loop;
 return jsonb_build_object('versao',1,
 'prestador',jsonb_build_object('razao_social',ht.razao_social,'nome_fantasia',ht.nome_fantasia,'cnpj',ht.cnpj,'inscricao_municipal',ht.inscricao_municipal,'regime',ht.regime,'endereco',endereco_json(to_jsonb(ht)),'telefone',ht.telefone,'email',ht.email),
 'tomador',tomador,
 'servico',jsonb_build_object('item_lc116',ht.item_lc116,'cod_tributacao_nacional',ht.cod_tributacao_nacional,'cod_nbs',ht.cod_nbs,'cnae',ht.cnae,'aliquota_iss',coalesce(ht.aliquota_iss::text,''),'municipio_ibge',ht.end_cidade_ibge,'competencia',competencia,'descricao',descricao,'linhas',linhas,'valor_total',total,'iss_retido',coalesce(emp.retem_iss,false),'pedido_compra',coalesce(p_pedido_compra,''),'info_complementar',coalesce(p_info,''),'observacoes_nota',coalesce(emp.observacoes_nota,'')),
 'cobranca',jsonb_build_object('forma',coalesce(emp.forma_cobranca,''),'vencimento',coalesce(venc::text,''),'banco',ht.banco,'agencia',ht.agencia,'conta',ht.conta,'chave_pix',ht.chave_pix));
end$function$
;

CREATE OR REPLACE FUNCTION public.solicitar_nota_avulsa(p_estadia uuid, p_info text, p_op_id uuid DEFAULT NULL::uuid)
 RETURNS notas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare args jsonb:=jsonb_build_array(p_estadia,p_info);j jsonb;n notas;e estadias;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'solicitar_nota_avulsa',args);if j is not null then return jsonb_populate_record(null::notas,j);end if;
 select * into e from estadias where id=p_estadia for update;
 if not found or e.empresa_id is not null or e.status<>'FINALIZADA' then raise exception 'Selecione uma estadia avulsa finalizada.' using errcode='P0001',hint='ESTADIA_AVULSA_INVALIDA';end if;
 if exists(select 1 from nota_estadias where estadia_id=e.id and ativa) then raise exception 'Estadia já está em outra nota.' using errcode='P0001',hint='ESTADIA_COM_NOTA';end if;
 n:=inserir_nota(array[e.id],null,'',p_info);perform op_gravar(p_op_id,'solicitar_nota_avulsa',args,to_jsonb(n));return n;
end$function$
;

CREATE OR REPLACE FUNCTION public.solicitar_nota_empresa(p_empresa uuid, p_ate date, p_pedido_compra text, p_info text, p_op_id uuid DEFAULT NULL::uuid)
 RETURNS notas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare args jsonb:=jsonb_build_array(p_empresa,p_ate,p_pedido_compra,p_info);j jsonb;n notas;ids uuid[];begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'solicitar_nota_empresa',args);if j is not null then return jsonb_populate_record(null::notas,j);end if;
 perform 1 from empresas where id=p_empresa for update;
 perform 1 from estadias where empresa_id=p_empresa and status='FINALIZADA' and saida<=p_ate order by id for update;
 select array_agg(s.id order by s.saida,s.id) into ids from estadias s where s.empresa_id=p_empresa and s.status='FINALIZADA' and s.saida<=p_ate and not exists(select 1 from nota_estadias ne where ne.estadia_id=s.id and ne.ativa);
 if ids is null then raise exception 'Nenhuma estadia finalizada sem nota para esta empresa.' using errcode='P0001',hint='SEM_ESTADIAS_FATURAVEIS';end if;
 n:=inserir_nota(ids,p_empresa,p_pedido_compra,p_info);perform op_gravar(p_op_id,'solicitar_nota_empresa',args,to_jsonb(n));return n;
end$function$
;

CREATE OR REPLACE FUNCTION public.tarifa_para(p_acomodacao uuid, p_empresa uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$begin
 if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 return(select coalesce(t.valor,a.tarifa_balcao) from acomodacoes a left join empresa_tarifas t on t.empresa_id=p_empresa and t.tipo=a.tipo where a.id=p_acomodacao);
end$function$
;

CREATE OR REPLACE FUNCTION public.verificar_limites(p_empresa uuid, p_hospedes uuid[], p_entrada date, p_saida date, p_tarifa numeric)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare emp empresas; v vinculos; p text[]:='{}'; m record; n int;begin
 if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 select * into emp from empresas where id=p_empresa;
 if emp.id is null then return p;end if;
 if p_entrada<emp.contrato_inicio or p_saida>emp.contrato_fim then p:=array_append(p,'Contrato fora da vigência');end if;
 if emp.limite_credito>0 and empresa_em_aberto(emp.id)+p_tarifa*(p_saida-p_entrada)>emp.limite_credito then p:=array_append(p,'Limite de crédito');end if;
 for v in select * from vinculos where empresa_id=emp.id and hospede_id=any(p_hospedes) and ativo loop
  if v.teto_diaria>0 and p_tarifa>v.teto_diaria then p:=array_append(p,'Teto de diária');end if;
  if v.teto_diarias_mes>0 then
   for m in select date_trunc('month',d)::date mes,count(*) noites from generate_series(p_entrada::timestamp,(p_saida-1)::timestamp,interval '1 day') d group by 1 loop
    select count(*) into n from estadias s join estadia_hospedes eh on eh.estadia_id=s.id cross join lateral generate_series(s.entrada::timestamp,(s.saida-1)::timestamp,interval '1 day') d where s.empresa_id=emp.id and s.status<>'CANCELADA' and eh.hospede_id=v.hospede_id and date_trunc('month',d)::date=m.mes;
    if n+m.noites>v.teto_diarias_mes then p:=array_append(p,'Teto de diárias no mês');exit;end if;
   end loop;
  end if;
 end loop;
 return array(select distinct x from unnest(p) x);
end$function$
;

commit;
