begin;
create function public.salvar_empresa_cadastro(p_empresa jsonb,p_tarifas jsonb) returns empresas language plpgsql security invoker set search_path=public as $$
declare e empresas; item record;begin
 if not e_gerente() then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 e:=jsonb_populate_record(null::empresas,p_empresa);
 if not cnpj_valido(e.cnpj) then raise exception 'CNPJ inválido.' using errcode='P0001';end if;
 insert into empresas(id,cnpj,razao_social,nome_fantasia,inscricao_estadual,ie_isento,inscricao_municipal,telefone,email_nfe,retem_iss,exige_pedido_compra,observacoes_nota,financeiro_nome,financeiro_email,financeiro_telefone,solicitante_nome,solicitante_email,solicitante_telefone,forma_cobranca,ciclo,dia_fechamento,prazo_vencimento_dias,limite_credito,cafe_incluso,contrato_inicio,contrato_fim,status,end_cep,end_logradouro,end_numero,end_complemento,end_bairro,end_cidade,end_cidade_ibge,end_uf) select e.id,e.cnpj,e.razao_social,e.nome_fantasia,e.inscricao_estadual,e.ie_isento,e.inscricao_municipal,e.telefone,e.email_nfe,e.retem_iss,e.exige_pedido_compra,e.observacoes_nota,e.financeiro_nome,e.financeiro_email,e.financeiro_telefone,e.solicitante_nome,e.solicitante_email,e.solicitante_telefone,e.forma_cobranca,e.ciclo,e.dia_fechamento,e.prazo_vencimento_dias,e.limite_credito,e.cafe_incluso,e.contrato_inicio,e.contrato_fim,e.status,e.end_cep,e.end_logradouro,e.end_numero,e.end_complemento,e.end_bairro,e.end_cidade,e.end_cidade_ibge,e.end_uf on conflict(id) do update set
 cnpj=excluded.cnpj,
 razao_social=excluded.razao_social,
 nome_fantasia=excluded.nome_fantasia,
 inscricao_estadual=excluded.inscricao_estadual,
 ie_isento=excluded.ie_isento,
 inscricao_municipal=excluded.inscricao_municipal,
 telefone=excluded.telefone,
 email_nfe=excluded.email_nfe,
 retem_iss=excluded.retem_iss,
 exige_pedido_compra=excluded.exige_pedido_compra,
 observacoes_nota=excluded.observacoes_nota,
 financeiro_nome=excluded.financeiro_nome,
 financeiro_email=excluded.financeiro_email,
 financeiro_telefone=excluded.financeiro_telefone,
 solicitante_nome=excluded.solicitante_nome,
 solicitante_email=excluded.solicitante_email,
 solicitante_telefone=excluded.solicitante_telefone,
 forma_cobranca=excluded.forma_cobranca,
 ciclo=excluded.ciclo,
 dia_fechamento=excluded.dia_fechamento,
 prazo_vencimento_dias=excluded.prazo_vencimento_dias,
 limite_credito=excluded.limite_credito,
 cafe_incluso=excluded.cafe_incluso,
 contrato_inicio=excluded.contrato_inicio,
 contrato_fim=excluded.contrato_fim,
 status=excluded.status,
 end_cep=excluded.end_cep,
 end_logradouro=excluded.end_logradouro,
 end_numero=excluded.end_numero,
 end_complemento=excluded.end_complemento,
 end_bairro=excluded.end_bairro,
 end_cidade=excluded.end_cidade,
 end_cidade_ibge=excluded.end_cidade_ibge,
 end_uf=excluded.end_uf returning * into e;
 delete from empresa_tarifas where empresa_id=e.id;
 for item in select key,value from jsonb_each_text(p_tarifas) loop
  insert into empresa_tarifas(empresa_id,tipo,valor) values(e.id,item.key,item.value::numeric);
 end loop;
 return e;
end$$;
revoke execute on function salvar_empresa_cadastro(jsonb,jsonb) from public,anon;
grant execute on function salvar_empresa_cadastro(jsonb,jsonb) to authenticated;
do $$declare f text;begin
 f:=pg_get_functiondef('public.criar_estadia(uuid,uuid[],uuid,date,date,numeric,text,text,text,uuid,timestamp with time zone)'::regprocedure);
 f:=replace(f,'if found then raise exception ''% já tem estadia no quarto % nessas datas.'',h.nome,conflito.numero using errcode=''P0001'';end if;',
 'if found then if papel_atual()=''EMPRESA'' then raise exception ''Funcionário já tem hospedagem ou reserva nessas datas.'' using errcode=''P0001'';else raise exception ''% já tem estadia no quarto % nessas datas.'',h.nome,conflito.numero using errcode=''P0001'';end if;end if;');
 execute f;
end$$;
commit;
