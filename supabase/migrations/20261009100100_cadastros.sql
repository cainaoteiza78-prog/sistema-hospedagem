begin;

alter table public.acomodacoes add constraint acomodacoes_camas_capacidade check(camas_casal*2+camas_solteiro>=capacidade);
alter table public.acomodacoes add constraint acomodacoes_tarifa_positiva check(tarifa_balcao>0);
alter table public.acomodacoes add constraint acomodacoes_numero_preenchido check(length(trim(numero))>0 and numero=trim(numero));
alter table public.hotel add column cadastro_conferido_em timestamptz;

create function public.acomodacoes_em_lote(p_op_id uuid,p_dados jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_dados);resultado jsonb;item jsonb;a acomodacoes;begin
 if not e_gerente() then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 resultado:=op_registrada(p_op_id,'acomodacoes_em_lote',args);
 if resultado is not null then return resultado;end if;
 if jsonb_typeof(p_dados) is distinct from 'array' or jsonb_array_length(p_dados)=0 or jsonb_array_length(p_dados)>100 then raise exception 'Informe pelo menos um quarto para cadastrar.' using errcode='P0001';end if;
 resultado:='[]'::jsonb;
 for item in select value from jsonb_array_elements(p_dados) loop
  if jsonb_typeof(item) is distinct from 'object' then raise exception 'Confira os dados dos quartos.' using errcode='P0001';end if;
  begin
   a:=jsonb_populate_record(null::acomodacoes,jsonb_build_object('id',gen_random_uuid(),'bloco','','camas_casal',0,'camas_solteiro',0,'comodidades','[]'::jsonb,'observacoes','','ativo',true)||item);
  exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'Confira os números, camas e tarifa dos quartos.' using errcode='P0001';end;
  a.numero:=trim(a.numero);
  if a.numero is null or a.numero='' then raise exception 'Informe o número do quarto.' using errcode='P0001';end if;
  if a.capacidade is null or a.capacidade<1 or a.capacidade>20 then raise exception 'A capacidade precisa ser de 1 a 20 pessoas.' using errcode='P0001';end if;
  if a.camas_casal is null or a.camas_solteiro is null or a.camas_casal<0 or a.camas_solteiro<0 or a.camas_casal*2+a.camas_solteiro<a.capacidade then raise exception 'As camas precisam comportar a capacidade do quarto.' using errcode='P0001';end if;
  if a.tarifa_balcao is null or a.tarifa_balcao<=0 then raise exception 'A tarifa precisa ser maior que zero.' using errcode='P0001';end if;
  if exists(select 1 from acomodacoes where numero=a.numero) then raise exception 'O quarto % já está cadastrado. Nenhum quarto foi salvo.',a.numero using errcode='P0001';end if;
  begin
   insert into acomodacoes(id,numero,bloco,tipo,capacidade,camas_casal,camas_solteiro,comodidades,tarifa_balcao,observacoes,ativo)
   values(coalesce(a.id,gen_random_uuid()),a.numero,a.bloco,a.tipo,a.capacidade,a.camas_casal,a.camas_solteiro,a.comodidades,a.tarifa_balcao,a.observacoes,a.ativo) returning * into a;
  exception when unique_violation then raise exception 'Número de quarto ou identificador já cadastrado. Nenhum quarto foi salvo.' using errcode='P0001';
   when check_violation or not_null_violation then raise exception 'Confira o tipo e os dados do quarto %.',a.numero using errcode='P0001';
  end;
  resultado:=resultado||jsonb_build_array(to_jsonb(a));
 end loop;
 perform evento('ACOMODACOES_CADASTRADAS','acomodacoes','',jsonb_build_object('quantidade',jsonb_array_length(resultado)));
 perform op_gravar(p_op_id,'acomodacoes_em_lote',args,resultado);
 return resultado;
end$$;

create function public.equipe_cadastrar_funcionario(p_op_id uuid,p_empresa uuid,p_tipo text,p_documento text,p_nome text,p_telefone text,p_email text,p_vinculo jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_empresa,p_tipo,p_documento,p_nome,p_telefone,p_email,p_vinculo);resultado jsonb;doc text;h uuid;v vinculos;begin
 perform exigir_equipe();
 resultado:=op_registrada(p_op_id,'equipe_cadastrar_funcionario',args);
 if resultado is not null then return (resultado->>'vinculo_id')::uuid;end if;
 if not exists(select 1 from empresas where id=p_empresa) then raise exception 'Empresa não encontrada.' using errcode='P0001';end if;
 doc:=case when p_tipo='CPF' then so_digitos(p_documento) else upper(trim(p_documento)) end;
 if p_tipo is null or p_tipo not in('CPF','PASSAPORTE') or (p_tipo='CPF' and not cpf_valido(doc)) or (p_tipo='PASSAPORTE' and (doc is null or length(doc)<5)) then raise exception 'Documento inválido.' using errcode='P0001';end if;
 if trim(coalesce(p_nome,''))='' then raise exception 'Informe o nome do funcionário.' using errcode='P0001';end if;
 if jsonb_typeof(p_vinculo) is distinct from 'object' then raise exception 'Confira os dados do vínculo.' using errcode='P0001';end if;
 begin
  v:=jsonb_populate_record(null::vinculos,jsonb_build_object('matricula','','cargo','','centro_custo','','pode_reservar_sozinho',false,'teto_diaria',0,'teto_diarias_mes',0,'ativo',true)||p_vinculo);
 exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'Confira os limites do funcionário.' using errcode='P0001';end;
 if v.teto_diaria is null or v.teto_diaria<0 or v.teto_diarias_mes is null or v.teto_diarias_mes<0 then raise exception 'Os limites do funcionário não podem ser negativos.' using errcode='P0001';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tipo||':'||doc,0));
 select id into h from hospedes where tipo_documento=p_tipo and numero_documento=doc;
 if h is null then
  insert into hospedes(nome,tipo_documento,numero_documento,telefone,email,origem)
  values(trim(p_nome),p_tipo,doc,so_digitos(p_telefone),coalesce(p_email,''),'RECEPCAO') returning id into h;
 end if;
 insert into vinculos(hospede_id,empresa_id,nome_informado,matricula,cargo,centro_custo,pode_reservar_sozinho,teto_diaria,teto_diarias_mes,ativo)
 values(h,p_empresa,trim(p_nome),v.matricula,v.cargo,v.centro_custo,v.pode_reservar_sozinho,v.teto_diaria,v.teto_diarias_mes,v.ativo)
 on conflict(hospede_id,empresa_id) do update set nome_informado=excluded.nome_informado,matricula=excluded.matricula,cargo=excluded.cargo,centro_custo=excluded.centro_custo,pode_reservar_sozinho=excluded.pode_reservar_sozinho,teto_diaria=excluded.teto_diaria,teto_diarias_mes=excluded.teto_diarias_mes,ativo=excluded.ativo returning * into v;
 perform evento('FUNCIONARIO_VINCULADO','vinculos',v.id::text);
 perform op_gravar(p_op_id,'equipe_cadastrar_funcionario',args,jsonb_build_object('vinculo_id',v.id));
 return v.id;
end$$;

create function public.confirmar_hotel_cadastro() returns hotel language plpgsql security definer set search_path=public as $$declare h hotel;begin
 if not e_gerente() then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 update hotel set cadastro_conferido_em=coalesce(cadastro_conferido_em,now()) returning * into h;
 if not found then raise exception 'Dados do hotel não encontrados.' using errcode='P0001';end if;
 return h;
end$$;

do $$declare f text;begin
 f:=pg_get_functiondef('public.salvar_empresa_cadastro(jsonb,jsonb)'::regprocedure);
 f:=replace(f,'if not e_gerente() then','if not e_equipe() then');
 execute f;
end$$;

revoke execute on function acomodacoes_em_lote(uuid,jsonb),equipe_cadastrar_funcionario(uuid,uuid,text,text,text,text,text,jsonb),confirmar_hotel_cadastro() from public,anon,authenticated;
grant execute on function acomodacoes_em_lote(uuid,jsonb),equipe_cadastrar_funcionario(uuid,uuid,text,text,text,text,text,jsonb),confirmar_hotel_cadastro() to authenticated,service_role;
commit;
