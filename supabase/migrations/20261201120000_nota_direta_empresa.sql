begin;
-- Nota direta cadastra o tomador como empresa quando o CNPJ ainda não existe.
-- Empresa já cadastrada não é alterada (o cadastro do hotel prevalece); a nota
-- fica ligada a ela para pagamento e histórico. Empresa nova entra com limite
-- de crédito 0 e condições padrão, para o hotel completar em Cadastros.
create or replace function public.solicitar_nota_direta(p_tomador jsonb,p_linhas jsonb,p_pedido_compra text,p_info text,p_iss_retido boolean,p_op_id uuid default null)
returns notas language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_tomador,p_linhas,p_pedido_compra,p_info,p_iss_retido);j jsonb;s jsonb;n notas;emp uuid;t jsonb;e jsonb;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'solicitar_nota_direta',args);if j is not null then return jsonb_populate_record(null::notas,j);end if;
 s:=snapshot_nota_direta(p_tomador,p_linhas,p_pedido_compra,p_info,p_iss_retido);t:=s->'tomador';e:=t->'endereco';
 -- Trava por CNPJ: dois pedidos simultâneos da mesma empresa nao criam dois cadastros.
 perform pg_advisory_xact_lock(hashtextextended('empresa:'||(t->>'documento'),0));
 select id into emp from empresas where cnpj=t->>'documento';
 if emp is null then
  insert into empresas(cnpj,razao_social,nome_fantasia,inscricao_municipal,telefone,email_nfe,retem_iss,exige_pedido_compra,limite_credito,end_cep,end_logradouro,end_numero,end_complemento,end_bairro,end_cidade,end_cidade_ibge,end_uf)
  values(t->>'documento',t->>'nome',left(trim(coalesce(p_tomador->>'nome_fantasia','')),150),t->>'inscricao_municipal',t->>'telefone',t->>'email',coalesce(p_iss_retido,false),false,0,e->>'cep',e->>'logradouro',e->>'numero',e->>'complemento',e->>'bairro',e->>'cidade',e->>'cidade_ibge',e->>'uf')
  on conflict(cnpj) do nothing returning id into emp;
  if emp is null then select id into emp from empresas where cnpj=t->>'documento';end if;
 end if;
 insert into notas(empresa_id,tomador_tipo,tomador_nome,tomador_doc,valor,iss_retido,competencia,vencimento,pedido_compra,info_complementar,snapshot,solicitada_por)
 values(emp,'PJ',t->>'nome',t->>'documento',(s#>>'{servico,valor_total}')::numeric,(s#>>'{servico,iss_retido}')::boolean,(s#>>'{servico,competencia}')::date,null,s#>>'{servico,pedido_compra}',s#>>'{servico,info_complementar}',s,auth.uid()) returning * into n;
 perform evento('NOTA_SOLICITADA','notas',n.id::text);
 perform op_gravar(p_op_id,'solicitar_nota_direta',args,to_jsonb(n));return n;
end$$;
revoke all on function public.solicitar_nota_direta(jsonb,jsonb,text,text,boolean,uuid) from public,anon;
grant execute on function public.solicitar_nota_direta(jsonb,jsonb,text,text,boolean,uuid) to authenticated;
commit;
