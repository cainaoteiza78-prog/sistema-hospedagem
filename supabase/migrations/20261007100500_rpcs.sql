begin;
create function public.verificar_limites(p_empresa uuid,p_hospedes uuid[],p_entrada date,p_saida date,p_tarifa numeric) returns text[] language plpgsql stable security definer set search_path=public as $$
declare emp empresas; v vinculos; p text[]:='{}'; m record; n int;begin
 if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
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
end$$;
create function public.criar_estadia(p_acomodacao uuid,p_hospedes uuid[],p_empresa uuid,p_entrada date,p_saida date,p_tarifa numeric,p_observacoes text,p_justificativa text,p_status text,p_id uuid,p_hora timestamptz) returns estadias language plpgsql security definer set search_path=public as $$
declare a acomodacoes; emp empresas; hs uuid; h hospedes; e estadias; tarifa numeric; viol text[]; conflito record; tent int;begin
 if not e_equipe() and papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 if p_status='HOSPEDADO' then perform exigir_equipe();end if;
 if papel_atual()='EMPRESA' then p_empresa:=empresa_atual();p_tarifa:=null;p_justificativa:='';end if;
 if p_saida is null or p_entrada is null or p_saida<=p_entrada then raise exception 'A saída precisa ser depois da entrada.' using errcode='P0001';end if;
 if p_status='RESERVADA' and p_entrada<today_br() then raise exception 'A entrada não pode ser no passado.' using errcode='P0001';end if;
 select * into a from acomodacoes where id=p_acomodacao for update;
 if not found or not a.ativo then raise exception 'Quarto não disponível.' using errcode='P0001';end if;
 if cardinality(p_hospedes) is null or cardinality(p_hospedes)<1 or cardinality(p_hospedes)>a.capacidade or cardinality(p_hospedes)<>(select count(distinct x) from unnest(p_hospedes) x) then raise exception 'O quarto % comporta % pessoa(s).',a.numero,a.capacidade using errcode='P0001';end if;
 if p_status='HOSPEDADO' and a.status<>'DISPONIVEL' then raise exception 'Quarto % está em %.',a.numero,case when a.status='LIMPEZA' then 'limpeza' else 'manutenção' end using errcode='P0001';end if;
 if p_status='HOSPEDADO' and exists(select 1 from estadias where acomodacao_id=a.id and status='HOSPEDADO') then raise exception 'Faça o check-out da estadia anterior primeiro.' using errcode='P0001';end if;
 if p_empresa is not null then
  select * into emp from empresas where id=p_empresa for update;
  if not found then raise exception 'Empresa não encontrada.' using errcode='P0001';end if;
  if emp.status='BLOQUEADA' then raise exception 'Empresa bloqueada. Fale com o gerente.' using errcode='P0001';end if;
 end if;
 for hs in select x from unnest(p_hospedes) x order by x loop
  select * into h from hospedes where id=hs for update;
  if not found then raise exception 'Hóspede não encontrado.' using errcode='P0001';end if;
  if p_empresa is not null and not exists(select 1 from vinculos where empresa_id=p_empresa and hospede_id=hs and ativo) then raise exception 'Hóspede sem vínculo ativo com a empresa.' using errcode='P0001';end if;
  select s.id,a2.numero into conflito from estadias s join estadia_hospedes eh on eh.estadia_id=s.id join acomodacoes a2 on a2.id=s.acomodacao_id where eh.hospede_id=hs and s.status in('RESERVADA','HOSPEDADO') and daterange(s.entrada,s.saida,'[)') && daterange(p_entrada,p_saida,'[)') limit 1;
  if found then raise exception '% já tem estadia no quarto % nessas datas.',h.nome,conflito.numero using errcode='P0001';end if;
 end loop;
 tarifa:=coalesce(p_tarifa,tarifa_para(a.id,p_empresa));
 if tarifa is null or tarifa<0 then raise exception 'Tarifa inválida.' using errcode='P0001';end if;
 if p_status='HOSPEDADO' then perform exigir_fichas(p_hospedes);end if;
 if p_empresa is not null then
  viol:=verificar_limites(p_empresa,p_hospedes,p_entrada,p_saida,tarifa);
  if cardinality(viol)>0 then
   if not e_equipe() or length(trim(coalesce(p_justificativa,'')))<10 then raise exception 'Limite da empresa: %. Informe uma justificativa para seguir.',array_to_string(viol,', ') using errcode='P0001';end if;
   perform evento('LIMITE_SOBREPOSTO','empresas',p_empresa::text,jsonb_build_object('violacoes',viol,'justificativa',p_justificativa));
  end if;
 end if;
 if p_id is not null and exists(select 1 from estadias where id=p_id) then raise exception 'Id já existente com outra operação.' using errcode='P0001';end if;
 for tent in 1..5 loop
  begin
   insert into estadias(id,codigo,acomodacao_id,empresa_id,tarifa,entrada,saida,saida_prevista,status,checkin_em,observacoes,criado_por,registrado_offline,aguardando_confirmacao)
   values(coalesce(p_id,gen_random_uuid()),gerar_codigo(6),a.id,p_empresa,tarifa,p_entrada,p_saida,p_saida,p_status,case when p_status='HOSPEDADO' then p_hora end,coalesce(p_observacoes,''),auth.uid(),p_status='HOSPEDADO' and abs(extract(epoch from now()-p_hora))>300,papel_atual()='EMPRESA' and p_entrada<=today_br()+1 and not hotel_online()) returning * into e;exit;
  exception when exclusion_violation then raise exception 'O quarto % já está reservado nessas datas.',a.numero using errcode='P0001';
   when unique_violation then if tent=5 then raise exception 'Não foi possível gerar um código de chegada.' using errcode='P0001';end if;
  end;
 end loop;
 insert into estadia_hospedes(estadia_id,hospede_id,ordem) select e.id,x,(ord-1)::smallint from unnest(p_hospedes) with ordinality hs(x,ord);
 if p_status='HOSPEDADO' then insert into fnrh_envios(estadia_id,evento,status,enviado_em) values(e.id,'CHECKIN','SIMULADO',now());end if;
 return e;
end$$;
create function public.criar_reserva(p_acomodacao uuid,p_hospedes uuid[],p_empresa uuid,p_entrada date,p_saida date,p_tarifa numeric,p_observacoes text,p_justificativa text,p_id uuid default null,p_op_id uuid default null) returns estadias language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_acomodacao,p_hospedes,p_empresa,p_entrada,p_saida,p_tarifa,p_observacoes,p_justificativa,p_id); j jsonb; e estadias;begin
 j:=op_registrada(p_op_id,'criar_reserva',args);if j is not null then return jsonb_populate_record(null::estadias,j);end if;
 e:=criar_estadia(p_acomodacao,p_hospedes,p_empresa,p_entrada,p_saida,p_tarifa,p_observacoes,p_justificativa,'RESERVADA',p_id,now());
 perform evento('RESERVA_CRIADA','estadias',e.id::text);perform op_gravar(p_op_id,'criar_reserva',args,to_jsonb(e));return e;
end$$;
create function public.fazer_checkin(p_acomodacao uuid,p_hospedes uuid[],p_empresa uuid,p_saida date,p_tarifa numeric,p_observacoes text,p_justificativa text,p_id uuid default null,p_ocorrido_em timestamptz default null,p_op_id uuid default null) returns estadias language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_acomodacao,p_hospedes,p_empresa,p_saida,p_tarifa,p_observacoes,p_justificativa,p_id,p_ocorrido_em);j jsonb;e estadias;h timestamptz;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'fazer_checkin',args);if j is not null then return jsonb_populate_record(null::estadias,j);end if;
 h:=hora_operacao(p_ocorrido_em);e:=criar_estadia(p_acomodacao,p_hospedes,p_empresa,(h at time zone 'America/Sao_Paulo')::date,p_saida,p_tarifa,p_observacoes,p_justificativa,'HOSPEDADO',p_id,h);
 perform evento('CHECKIN','estadias',e.id::text,jsonb_build_object('ocorrido_em',h,'registrado_em',now()));perform op_gravar(p_op_id,'fazer_checkin',args,to_jsonb(e));return e;
end$$;
create function public.confirmar_chegada(p_estadia uuid,p_ocorrido_em timestamptz default null,p_op_id uuid default null) returns estadias language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_estadia,p_ocorrido_em);j jsonb;e estadias;h timestamptz;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'confirmar_chegada',args);if j is not null then return jsonb_populate_record(null::estadias,j);end if;
 h:=hora_operacao(p_ocorrido_em);select * into e from estadias where id=p_estadia for update;
 if not found or e.status<>'RESERVADA' then raise exception 'Só reserva ainda não iniciada pode ser confirmada.' using errcode='P0001';end if;
 if e.entrada>(h at time zone 'America/Sao_Paulo')::date then raise exception 'A reserva é para %.',to_char(e.entrada,'DD/MM') using errcode='P0001';end if;
 perform 1 from acomodacoes where id=e.acomodacao_id for update;
 if (select status from acomodacoes where id=e.acomodacao_id)<>'DISPONIVEL' then raise exception 'Quarto está em limpeza ou manutenção.' using errcode='P0001';end if;
 if exists(select 1 from estadias where acomodacao_id=e.acomodacao_id and id<>e.id and status='HOSPEDADO') then raise exception 'Faça o check-out da estadia anterior primeiro.' using errcode='P0001';end if;
 perform exigir_fichas(array(select hospede_id from estadia_hospedes where estadia_id=e.id));
 update estadias set status='HOSPEDADO',checkin_em=h,registrado_offline=abs(extract(epoch from now()-h))>300,aguardando_confirmacao=false where id=e.id returning * into e;
 insert into fnrh_envios(estadia_id,evento,status,enviado_em) values(e.id,'CHECKIN','SIMULADO',now());
 perform evento('CHECKIN','estadias',e.id::text,jsonb_build_object('ocorrido_em',h,'registrado_em',now()));perform op_gravar(p_op_id,'confirmar_chegada',args,to_jsonb(e));return e;
end$$;
create function public.fazer_checkout(p_estadia uuid,p_ocorrido_em timestamptz default null,p_op_id uuid default null) returns estadias language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_estadia,p_ocorrido_em);j jsonb;e estadias;h timestamptz;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'fazer_checkout',args);if j is not null then return jsonb_populate_record(null::estadias,j);end if;
 h:=hora_operacao(p_ocorrido_em);select * into e from estadias where id=p_estadia for update;
 if not found or e.status<>'HOSPEDADO' then raise exception 'Só dá para fazer check-out de quem está hospedado.' using errcode='P0001';end if;
 if h<e.checkin_em then raise exception 'O check-out não pode ser anterior ao check-in.' using errcode='P0001';end if;
 update estadias set status='FINALIZADA',checkout_em=h,saida=greatest((h at time zone 'America/Sao_Paulo')::date,entrada+1),registrado_offline=registrado_offline or abs(extract(epoch from now()-h))>300 where id=e.id returning * into e;
 update acomodacoes set status='LIMPEZA' where id=e.acomodacao_id;
 insert into fnrh_envios(estadia_id,evento,status,enviado_em) values(e.id,'CHECKOUT','SIMULADO',now());
 update hospede_acessos set revogado_em=now() where estadia_id=e.id and revogado_em is null;
 perform evento('CHECKOUT','estadias',e.id::text,jsonb_build_object('ocorrido_em',h,'registrado_em',now()));perform op_gravar(p_op_id,'fazer_checkout',args,to_jsonb(e));return e;
end$$;
create function public.cancelar_reserva(p_estadia uuid,p_motivo text,p_op_id uuid default null) returns estadias language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_estadia,p_motivo);j jsonb;e estadias;begin
 if not e_equipe() and papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 j:=op_registrada(p_op_id,'cancelar_reserva',args);if j is not null then return jsonb_populate_record(null::estadias,j);end if;
 select * into e from estadias where id=p_estadia for update;
 if not found or (not e_equipe() and e.empresa_id is distinct from empresa_atual()) then raise exception 'Reserva não encontrada.' using errcode='42501';end if;
 if e.status<>'RESERVADA' then raise exception 'Só reserva ainda não iniciada pode ser cancelada.' using errcode='P0001';end if;
 if length(trim(coalesce(p_motivo,'')))<10 then raise exception 'Informe um motivo com pelo menos 10 caracteres.' using errcode='P0001';end if;
 update estadias set status='CANCELADA',cancelada_em=now(),cancelada_por=auth.uid(),motivo_cancelamento=p_motivo,aguardando_confirmacao=false where id=e.id returning * into e;
 update hospede_acessos set revogado_em=now() where estadia_id=e.id and revogado_em is null;
 perform evento('RESERVA_CANCELADA','estadias',e.id::text,jsonb_build_object('motivo',p_motivo));perform op_gravar(p_op_id,'cancelar_reserva',args,to_jsonb(e));return e;
end$$;
create function public.definir_status_quarto(p_acomodacao uuid,p_status text,p_op_id uuid default null) returns acomodacoes language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_acomodacao,p_status);j jsonb;a acomodacoes;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'definir_status_quarto',args);if j is not null then return jsonb_populate_record(null::acomodacoes,j);end if;
 if p_status not in('DISPONIVEL','LIMPEZA','MANUTENCAO') or p_status is null then raise exception 'Status de quarto inválido.' using errcode='P0001';end if;
 update acomodacoes set status=p_status where id=p_acomodacao returning * into a;if not found then raise exception 'Quarto não encontrado.' using errcode='P0001';end if;
 perform evento('STATUS_QUARTO','acomodacoes',a.id::text,jsonb_build_object('status',p_status));perform op_gravar(p_op_id,'definir_status_quarto',args,to_jsonb(a));return a;
end$$;
create function public.confirmar_reserva_pendente(p_estadia uuid,p_op_id uuid default null) returns estadias language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_estadia);j jsonb;e estadias;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'confirmar_reserva_pendente',args);if j is not null then return jsonb_populate_record(null::estadias,j);end if;
 update estadias set aguardando_confirmacao=false where id=p_estadia and status='RESERVADA' returning * into e;
 if not found then raise exception 'Reserva não encontrada.' using errcode='P0001';end if;
 perform evento('RESERVA_PENDENTE_CONFIRMADA','estadias',e.id::text);perform op_gravar(p_op_id,'confirmar_reserva_pendente',args,to_jsonb(e));return e;
end$$;
create function public.registrar_pagamento(p_estadia uuid,p_nota uuid,p_valor numeric,p_forma text,p_recebido_em date,p_observacao text,p_id uuid default null,p_ocorrido_em timestamptz default null,p_op_id uuid default null) returns pagamentos language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_estadia,p_nota,p_valor,p_forma,p_recebido_em,p_observacao,p_id,p_ocorrido_em);j jsonb;p pagamentos;e estadias;n notas;total numeric;pago numeric;h timestamptz;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'registrar_pagamento',args);if j is not null then return jsonb_populate_record(null::pagamentos,j);end if;
 h:=hora_operacao(p_ocorrido_em);
 if num_nonnulls(p_estadia,p_nota)<>1 then raise exception 'Informe uma estadia ou uma nota para o pagamento.' using errcode='P0001';end if;
 if p_valor is null or p_valor<=0 then raise exception 'Valor de pagamento inválido.' using errcode='P0001';end if;
 if p_estadia is not null then
  select * into e from estadias where id=p_estadia for update;
  if not found or e.status='CANCELADA' then raise exception 'Estadia não encontrada.' using errcode='P0001';end if;
  if e.empresa_id is not null then raise exception 'Estadia de empresa é paga pela nota.' using errcode='P0001';end if;
  total:=e.valor_total;select coalesce(sum(valor),0) into pago from pagamentos where estadia_id=e.id and estornado_em is null;
 else
  select * into n from notas where id=p_nota for update;
  if not found or n.status='CANCELADA' or n.empresa_id is null then raise exception 'Informe uma nota de empresa não cancelada.' using errcode='P0001';end if;
  total:=n.valor;select coalesce(sum(valor),0) into pago from pagamentos where nota_id=n.id and estornado_em is null;
 end if;
 if pago+p_valor>total then raise exception 'Pagamento maior que o saldo de R$ %.',replace(to_char(total-pago,'FM999999990.00'),'.',',') using errcode='P0001';end if;
 if p_id is not null and exists(select 1 from pagamentos where id=p_id) then raise exception 'Id já existente com outra operação.' using errcode='P0001';end if;
 insert into pagamentos(id,estadia_id,nota_id,empresa_id,valor,forma,recebido_em,observacao,registrado_por,registrado_offline)
 values(coalesce(p_id,gen_random_uuid()),p_estadia,p_nota,n.empresa_id,p_valor,p_forma,case when p_ocorrido_em is not null then h else coalesce(p_recebido_em,today_br())::timestamp at time zone 'America/Sao_Paulo' end,coalesce(p_observacao,''),auth.uid(),p_ocorrido_em is not null and abs(extract(epoch from now()-h))>300) returning * into p;
 perform evento('PAGAMENTO_REGISTRADO','pagamentos',p.id::text,jsonb_build_object('ocorrido_em',p.recebido_em,'registrado_em',now()));perform op_gravar(p_op_id,'registrar_pagamento',args,to_jsonb(p));return p;
end$$;
create function public.estornar_pagamento(p_id uuid,p_motivo text,p_op_id uuid default null) returns pagamentos language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_id,p_motivo);j jsonb;p pagamentos;begin
 if not e_gerente() then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 j:=op_registrada(p_op_id,'estornar_pagamento',args);if j is not null then return jsonb_populate_record(null::pagamentos,j);end if;
 if length(trim(coalesce(p_motivo,'')))<10 then raise exception 'Informe um motivo com pelo menos 10 caracteres.' using errcode='P0001';end if;
 update pagamentos set estornado_em=now(),estornado_por=auth.uid(),motivo_estorno=p_motivo where id=p_id and estornado_em is null returning * into p;
 if not found then raise exception 'Pagamento inexistente ou já estornado.' using errcode='P0001';end if;
 perform evento('PAGAMENTO_ESTORNADO','pagamentos',p.id::text,jsonb_build_object('motivo',p_motivo));perform op_gravar(p_op_id,'estornar_pagamento',args,to_jsonb(p));return p;
end$$;
create function public.snapshot_nota(p_ids uuid[],p_pedido_compra text,p_info text) returns jsonb language plpgsql security definer set search_path=public as $$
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
 if cardinality(p)>0 then raise exception 'Faltam dados para pedir a nota: %.',array_to_string(p,', ') using errcode='P0001';end if;
 foreach eh in array p_ids loop
  select * into e from estadias where id=eh;
  select numero into quarto from acomodacoes where id=e.acomodacao_id;
  select array_agg(h.nome order by sh.ordem) into nomes from estadia_hospedes sh join hospedes h on h.id=sh.hospede_id where sh.estadia_id=e.id;
  texto:=format('Hospedagem quarto %s, %s a %s (%s diária%s de R$ %s) - %s',quarto,to_char(e.entrada,'DD/MM/YYYY'),to_char(e.saida,'DD/MM/YYYY'),e.saida-e.entrada,case when e.saida-e.entrada>1 then 's' else '' end,translate(to_char(e.tarifa,'FM999,999,990.00'),'.,',',.'),array_to_string(nomes,', '));
  descricao:=descricao||case when descricao='' then '' else E'\n' end||texto;
  linhas:=linhas||jsonb_build_array(jsonb_build_object('estadia_id',e.id,'codigo',e.codigo,'quarto',quarto,'entrada',e.entrada,'saida',e.saida,'noites',e.saida-e.entrada,'tarifa',e.tarifa,'valor',e.valor_total,'hospedes',nomes));
  total:=total+e.valor_total;competencia:=greatest(competencia,e.saida);
 end loop;
 return jsonb_build_object('versao',1,
 'prestador',jsonb_build_object('razao_social',ht.razao_social,'nome_fantasia',ht.nome_fantasia,'cnpj',ht.cnpj,'inscricao_municipal',ht.inscricao_municipal,'regime',ht.regime,'endereco',endereco_json(to_jsonb(ht)),'telefone',ht.telefone,'email',ht.email),
 'tomador',tomador,
 'servico',jsonb_build_object('item_lc116',ht.item_lc116,'cod_tributacao_nacional',ht.cod_tributacao_nacional,'cod_nbs',ht.cod_nbs,'cnae',ht.cnae,'aliquota_iss',coalesce(ht.aliquota_iss::text,''),'municipio_ibge',ht.end_cidade_ibge,'competencia',competencia,'descricao',descricao,'linhas',linhas,'valor_total',total,'iss_retido',coalesce(emp.retem_iss,false),'pedido_compra',coalesce(p_pedido_compra,''),'info_complementar',coalesce(p_info,''),'observacoes_nota',coalesce(emp.observacoes_nota,'')),
 'cobranca',jsonb_build_object('forma',coalesce(emp.forma_cobranca,''),'vencimento',coalesce(venc::text,''),'banco',ht.banco,'agencia',ht.agencia,'conta',ht.conta,'chave_pix',ht.chave_pix));
end$$;
create function public.inserir_nota(p_ids uuid[],p_empresa uuid,p_pedido_compra text,p_info text) returns notas language plpgsql security definer set search_path=public as $$
declare s jsonb;n notas;begin
 s:=snapshot_nota(p_ids,p_pedido_compra,p_info);
 insert into notas(empresa_id,tomador_tipo,tomador_nome,tomador_doc,valor,iss_retido,competencia,vencimento,pedido_compra,info_complementar,snapshot,solicitada_por)
 values(p_empresa,s#>>'{tomador,tipo}',s#>>'{tomador,nome}',s#>>'{tomador,documento}',(s#>>'{servico,valor_total}')::numeric,(s#>>'{servico,iss_retido}')::boolean,(s#>>'{servico,competencia}')::date,nullif(s#>>'{cobranca,vencimento}','')::date,coalesce(p_pedido_compra,''),coalesce(p_info,''),s,auth.uid()) returning * into n;
 begin insert into nota_estadias(nota_id,estadia_id) select n.id,x from unnest(p_ids) x;exception when unique_violation then raise exception 'Estadia já está em outra nota.' using errcode='P0001';end;
 perform evento('NOTA_SOLICITADA','notas',n.id::text);return n;
end$$;
create function public.solicitar_nota_empresa(p_empresa uuid,p_ate date,p_pedido_compra text,p_info text,p_op_id uuid default null) returns notas language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_empresa,p_ate,p_pedido_compra,p_info);j jsonb;n notas;ids uuid[];begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'solicitar_nota_empresa',args);if j is not null then return jsonb_populate_record(null::notas,j);end if;
 perform 1 from empresas where id=p_empresa for update;
 perform 1 from estadias where empresa_id=p_empresa and status='FINALIZADA' and saida<=p_ate order by id for update;
 select array_agg(s.id order by s.saida,s.id) into ids from estadias s where s.empresa_id=p_empresa and s.status='FINALIZADA' and s.saida<=p_ate and not exists(select 1 from nota_estadias ne where ne.estadia_id=s.id and ne.ativa);
 if ids is null then raise exception 'Nenhuma estadia finalizada sem nota para esta empresa.' using errcode='P0001';end if;
 n:=inserir_nota(ids,p_empresa,p_pedido_compra,p_info);perform op_gravar(p_op_id,'solicitar_nota_empresa',args,to_jsonb(n));return n;
end$$;
create function public.solicitar_nota_avulsa(p_estadia uuid,p_info text,p_op_id uuid default null) returns notas language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_estadia,p_info);j jsonb;n notas;e estadias;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'solicitar_nota_avulsa',args);if j is not null then return jsonb_populate_record(null::notas,j);end if;
 select * into e from estadias where id=p_estadia for update;
 if not found or e.empresa_id is not null or e.status<>'FINALIZADA' then raise exception 'Selecione uma estadia avulsa finalizada.' using errcode='P0001';end if;
 if exists(select 1 from nota_estadias where estadia_id=e.id and ativa) then raise exception 'Estadia já está em outra nota.' using errcode='P0001';end if;
 n:=inserir_nota(array[e.id],null,'',p_info);perform op_gravar(p_op_id,'solicitar_nota_avulsa',args,to_jsonb(n));return n;
end$$;
create function public.marcar_nota_emitida(p_nota uuid,p_numero_nota text,p_op_id uuid default null) returns notas language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_nota,p_numero_nota);j jsonb;n notas;begin
 if papel_atual() not in('GERENTE','EMISSOR') or papel_atual() is null then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 j:=op_registrada(p_op_id,'marcar_nota_emitida',args);if j is not null then return jsonb_populate_record(null::notas,j);end if;
 update notas set status='EMITIDA',numero_nota=coalesce(p_numero_nota,''),emitida_em=now(),emitida_por=auth.uid() where id=p_nota and status='SOLICITADA' returning * into n;
 if not found then raise exception 'Esta nota não está aguardando emissão.' using errcode='P0001';end if;
 perform evento('NOTA_EMITIDA','notas',n.id::text);perform op_gravar(p_op_id,'marcar_nota_emitida',args,to_jsonb(n));return n;
end$$;
create function public.cancelar_nota(p_nota uuid,p_motivo text,p_op_id uuid default null) returns notas language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_nota,p_motivo);j jsonb;n notas;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'cancelar_nota',args);if j is not null then return jsonb_populate_record(null::notas,j);end if;
 select * into n from notas where id=p_nota for update;
 if not found or n.status='CANCELADA' then raise exception 'Nota inexistente ou já cancelada.' using errcode='P0001';end if;
 if n.status='EMITIDA' and not e_gerente() then raise exception 'Só o gerente cancela nota emitida.' using errcode='42501';end if;
 if length(trim(coalesce(p_motivo,'')))<10 then raise exception 'Informe um motivo com pelo menos 10 caracteres.' using errcode='P0001';end if;
 if exists(select 1 from pagamentos where nota_id=n.id and estornado_em is null) then raise exception 'Estorne os pagamentos antes de cancelar.' using errcode='P0001';end if;
 update notas set status='CANCELADA',cancelada_em=now(),cancelada_por=auth.uid(),motivo_cancelamento=p_motivo where id=n.id returning * into n;
 update nota_estadias set ativa=false where nota_id=n.id;
 perform evento('NOTA_CANCELADA','notas',n.id::text,jsonb_build_object('motivo',p_motivo));perform op_gravar(p_op_id,'cancelar_nota',args,to_jsonb(n));return n;
end$$;
create function public.empresa_cadastrar_funcionario(p_tipo_doc text,p_documento text,p_nome text,p_telefone text,p_email text,p_matricula text,p_cargo text,p_centro_custo text,p_pode_reservar_sozinho boolean,p_teto_diaria numeric,p_teto_diarias_mes int,p_op_id uuid default null) returns uuid language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_tipo_doc,p_documento,p_nome,p_telefone,p_email,p_matricula,p_cargo,p_centro_custo,p_pode_reservar_sozinho,p_teto_diaria,p_teto_diarias_mes);j jsonb;h uuid;v uuid;emp uuid;doc text;begin
 if papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 j:=op_registrada(p_op_id,'empresa_cadastrar_funcionario',args);if j is not null then return (j->>'vinculo_id')::uuid;end if;
 emp:=empresa_atual();doc:=case when p_tipo_doc='CPF' then so_digitos(p_documento) else upper(trim(p_documento)) end;
 if (p_tipo_doc='CPF' and not cpf_valido(doc)) or (p_tipo_doc='PASSAPORTE' and length(doc)<5) or p_tipo_doc not in('CPF','PASSAPORTE') then raise exception 'Documento inválido.' using errcode='P0001';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tipo_doc||':'||doc,0));
 select id into h from hospedes where tipo_documento=p_tipo_doc and numero_documento=doc;
 if h is null then insert into hospedes(nome,tipo_documento,numero_documento,telefone,email,origem,criado_por_empresa_id) values(p_nome,p_tipo_doc,doc,so_digitos(p_telefone),p_email,'EMPRESA',emp) returning id into h;end if;
 insert into vinculos(hospede_id,empresa_id,nome_informado,matricula,cargo,centro_custo,pode_reservar_sozinho,teto_diaria,teto_diarias_mes)
 values(h,emp,p_nome,p_matricula,p_cargo,p_centro_custo,p_pode_reservar_sozinho,p_teto_diaria,p_teto_diarias_mes) on conflict(hospede_id,empresa_id) do update set nome_informado=excluded.nome_informado,matricula=excluded.matricula,cargo=excluded.cargo,centro_custo=excluded.centro_custo,pode_reservar_sozinho=excluded.pode_reservar_sozinho,teto_diaria=excluded.teto_diaria,teto_diarias_mes=excluded.teto_diarias_mes,ativo=true returning id into v;
 perform evento('FUNCIONARIO_VINCULADO','vinculos',v::text);perform op_gravar(p_op_id,'empresa_cadastrar_funcionario',args,jsonb_build_object('vinculo_id',v));return v;
end$$;
create function public.portal_funcionarios() returns table(vinculo_id uuid,hospede_id uuid,nome_informado text,documento_mascarado text,ficha_completa boolean,matricula text,cargo text,centro_custo text,pode_reservar_sozinho boolean,teto_diaria numeric,teto_diarias_mes int,ativo boolean) language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return query select v.id,v.hospede_id,v.nome_informado,case when h.tipo_documento='CPF' then '***.'||substr(h.numero_documento,4,3)||'.'||substr(h.numero_documento,7,3)||'-**' else '*****'||right(h.numero_documento,2) end,cardinality(pendencias_fnrh(h))=0 and h.consentimento_em is not null,v.matricula,v.cargo,v.centro_custo,v.pode_reservar_sozinho,v.teto_diaria,v.teto_diarias_mes,v.ativo from vinculos v join hospedes h on h.id=v.hospede_id where v.empresa_id=empresa_atual();
end$$;
create function public.portal_estadias(p_de date,p_ate date) returns table(id uuid,codigo text,status text,entrada date,saida date,tarifa numeric,valor_total numeric,quarto_numero text,quarto_tipo text,hospedes text[],nota_status text,acomodacao_id uuid,hospede_ids uuid[],empresa_id uuid,saida_prevista date,aguardando_confirmacao boolean,registrado_offline boolean) language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return query select s.id,s.codigo,s.status,s.entrada,s.saida,s.tarifa,s.valor_total,a.numero,a.tipo,
 array(select v.nome_informado from estadia_hospedes sh join vinculos v on v.hospede_id=sh.hospede_id and v.empresa_id=s.empresa_id where sh.estadia_id=s.id order by sh.ordem),
 (select n.status from nota_estadias ne join notas n on n.id=ne.nota_id where ne.estadia_id=s.id and ne.ativa limit 1),s.acomodacao_id,
 array(select sh.hospede_id from estadia_hospedes sh where sh.estadia_id=s.id order by sh.ordem),s.empresa_id,s.saida_prevista,s.aguardando_confirmacao,s.registrado_offline
 from estadias s join acomodacoes a on a.id=s.acomodacao_id where s.empresa_id=empresa_atual() and s.entrada<=p_ate and s.saida>=p_de;
end$$;
create function public.portal_resumo(p_mes date) returns table(gasto_mes numeric,em_aberto numeric,limite_credito numeric) language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return query select coalesce((select sum(s.tarifa) from estadias s cross join lateral generate_series(s.entrada::timestamp,(s.saida-1)::timestamp,interval '1 day') d where s.empresa_id=empresa_atual() and s.status<>'CANCELADA' and date_trunc('month',d)=date_trunc('month',p_mes::timestamp)),0),empresa_em_aberto(empresa_atual()),e.limite_credito from empresas e where e.id=empresa_atual();
end$$;
create function public.hotel_publico() returns jsonb language plpgsql stable security definer set search_path=public as $$declare h hotel;begin
 if papel_atual() is null then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 select * into h from hotel;return jsonb_build_object('nome_fantasia',h.nome_fantasia,'endereco',endereco_json(to_jsonb(h)),'telefone',h.telefone,'horario_checkin',h.horario_checkin,'horario_checkout',h.horario_checkout);
end$$;
create function public.hotel_emissor() returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() not in('EMISSOR','GERENTE') or papel_atual() is null then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return(select jsonb_build_object('nome_fantasia',nome_fantasia,'razao_social',razao_social,'cnpj',cnpj) from hotel);
end$$;
commit;
