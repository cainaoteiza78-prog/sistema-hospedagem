begin;
-- Nota direta: o hotel informa tomador (CNPJ) e as linhas da planilha
-- (período, hóspedes, diária, dias) e o pedido vai para o mesmo fluxo de
-- emissão (DPS própria, Unimake, PDF, cancelamento). Não toca em estadias.
create or replace function public.snapshot_nota_direta(p_tomador jsonb,p_linhas jsonb,p_pedido_compra text,p_info text,p_iss_retido boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ht hotel;p text[]:='{}';l jsonb;linhas jsonb:='[]';descricao text:='';total numeric:=0;competencia date;de date;ate date;qtd int;dias int;diaria numeric;valor numeric;
 doc text:=regexp_replace(coalesce(p_tomador->>'cnpj',''),'\D','','g');en jsonb:=coalesce(p_tomador->'endereco','{}'::jsonb);
 brl text;begin
 select * into ht from hotel;
 if length(ht.cnpj)<>14 then p:=array_append(p,'CNPJ do hotel');end if;
 if ht.cod_tributacao_nacional='' then p:=array_append(p,'Código de tributação nacional');end if;
 if ht.end_cidade_ibge !~ '^[0-9]{7}$' then p:=array_append(p,'Município do hotel');end if;
 if not cnpj_valido(doc) then p:=array_append(p,'CNPJ do tomador');end if;
 if length(trim(coalesce(p_tomador->>'razao_social','')))<2 then p:=array_append(p,'Razão social');end if;
 if regexp_replace(coalesce(en->>'cep',''),'\D','','g')!~'^[0-9]{8}$' then p:=array_append(p,'CEP');end if;
 if trim(coalesce(en->>'logradouro',''))='' then p:=array_append(p,'Logradouro');end if;
 if trim(coalesce(en->>'numero',''))='' then p:=array_append(p,'Número');end if;
 if trim(coalesce(en->>'bairro',''))='' then p:=array_append(p,'Bairro');end if;
 if coalesce(en->>'cidade_ibge','')!~'^[0-9]{7}$' then p:=array_append(p,'Município IBGE');end if;
 if jsonb_typeof(p_linhas)<>'array' or jsonb_array_length(p_linhas)=0 or jsonb_array_length(p_linhas)>50 then p:=array_append(p,'Linhas da hospedagem (1 a 50)');end if;
 if cardinality(p)>0 then raise exception 'Faltam dados para pedir a nota: %.',array_to_string(p,', ') using errcode='P0001',hint='DADOS_FISCAIS_INCOMPLETOS';end if;
 for l in select * from jsonb_array_elements(p_linhas) loop
  begin
   de:=(l->>'de')::date;ate:=(l->>'ate')::date;qtd:=(l->>'hospedes')::int;dias:=(l->>'dias')::int;diaria:=round((l->>'diaria')::numeric,2);
  exception when others then raise exception 'Linha da hospedagem inválida.' using errcode='P0001',hint='DADOS_FISCAIS_INCOMPLETOS';end;
  if de is null or ate is null or ate<de or ate>today_br() or qtd is null or qtd<1 or qtd>999 or dias is null or dias<1 or dias>366 or diaria is null or diaria<=0 or diaria>100000 then
   raise exception 'Confira as linhas: período já encerrado, hóspedes, diária e dias maiores que zero.' using errcode='P0001',hint='DADOS_FISCAIS_INCOMPLETOS';end if;
  valor:=round(qtd*dias*diaria,2);total:=total+valor;competencia:=greatest(competencia,ate);
  brl:=translate(to_char(diaria,'FM999,999,990.00'),'.,',',.');
  descricao:=descricao||case when descricao='' then '' else E'\n' end||format('Hospedagem de %s a %s: %s hóspede%s x %s diária%s de R$ %s = R$ %s',to_char(de,'DD/MM/YYYY'),to_char(ate,'DD/MM/YYYY'),qtd,case when qtd>1 then 's' else '' end,dias,case when dias>1 then 's' else '' end,brl,translate(to_char(valor,'FM999,999,990.00'),'.,',',.'));
  linhas:=linhas||jsonb_build_array(jsonb_build_object('estadia_id','','codigo','','quarto','','entrada',de,'saida',ate,'noites',dias,'tarifa',diaria,'valor',valor,'hospedes','[]'::jsonb,'quantidade',qtd));
 end loop;
 if length(descricao)>2000 then raise exception 'Descrição longa demais; junte linhas iguais.' using errcode='P0001',hint='DADOS_FISCAIS_INCOMPLETOS';end if;
 return jsonb_build_object('fiscal',jsonb_build_object('serieDps',ht.serie_dps,'versao','1.01','opSimpNac','3','regApTribSN','1','regEspTrib','0','tribISSQN','4','cstPisCofins','00','tpRetPisCofins','0','pTotTribSN',to_char(ht.percentual_tributos_simples,'FM990.00')),'versao',1,'direta',true,
  'prestador',jsonb_build_object('razao_social',ht.razao_social,'nome_fantasia',ht.nome_fantasia,'cnpj',ht.cnpj,'inscricao_municipal',ht.inscricao_municipal,'regime',ht.regime,'endereco',endereco_json(to_jsonb(ht)),'telefone',ht.telefone,'email',ht.email),
  'tomador',jsonb_build_object('tipo','PJ','documento',doc,'nome',left(trim(p_tomador->>'razao_social'),150),'inscricao_municipal',left(trim(coalesce(p_tomador->>'inscricao_municipal','')),15),'inscricao_estadual','','email',left(trim(coalesce(p_tomador->>'email','')),80),'telefone',left(regexp_replace(coalesce(p_tomador->>'telefone',''),'\D','','g'),20),
   'endereco',jsonb_build_object('cep',regexp_replace(en->>'cep','\D','','g'),'logradouro',left(trim(en->>'logradouro'),255),'numero',left(trim(en->>'numero'),60),'complemento',left(trim(coalesce(en->>'complemento','')),156),'bairro',left(trim(en->>'bairro'),60),'cidade',trim(coalesce(en->>'cidade','')),'cidade_ibge',en->>'cidade_ibge','uf',upper(trim(coalesce(en->>'uf',''))))),
  'servico',jsonb_build_object('item_lc116',ht.item_lc116,'cod_tributacao_nacional',ht.cod_tributacao_nacional,'cod_nbs',ht.cod_nbs,'cnae',ht.cnae,'aliquota_iss',coalesce(ht.aliquota_iss::text,''),'municipio_ibge',ht.end_cidade_ibge,'competencia',competencia,'descricao',descricao,'linhas',linhas,'valor_total',total,'iss_retido',coalesce(p_iss_retido,false),'pedido_compra',left(trim(coalesce(p_pedido_compra,'')),60),'info_complementar',left(coalesce(p_info,''),2000),'observacoes_nota',''),
  'cobranca',jsonb_build_object('forma','','vencimento','','banco',ht.banco,'agencia',ht.agencia,'conta',ht.conta,'chave_pix',ht.chave_pix));
end$$;

create or replace function public.prever_nota_direta(p_tomador jsonb,p_linhas jsonb,p_pedido_compra text,p_info text,p_iss_retido boolean)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin perform exigir_equipe();return snapshot_nota_direta(p_tomador,p_linhas,p_pedido_compra,p_info,p_iss_retido);end$$;

create or replace function public.solicitar_nota_direta(p_tomador jsonb,p_linhas jsonb,p_pedido_compra text,p_info text,p_iss_retido boolean,p_op_id uuid default null)
returns notas language plpgsql security definer set search_path=public as $$
declare args jsonb:=jsonb_build_array(p_tomador,p_linhas,p_pedido_compra,p_info,p_iss_retido);j jsonb;s jsonb;n notas;begin
 perform exigir_equipe();j:=op_registrada(p_op_id,'solicitar_nota_direta',args);if j is not null then return jsonb_populate_record(null::notas,j);end if;
 s:=snapshot_nota_direta(p_tomador,p_linhas,p_pedido_compra,p_info,p_iss_retido);
 insert into notas(empresa_id,tomador_tipo,tomador_nome,tomador_doc,valor,iss_retido,competencia,vencimento,pedido_compra,info_complementar,snapshot,solicitada_por)
 values(null,'PJ',s#>>'{tomador,nome}',s#>>'{tomador,documento}',(s#>>'{servico,valor_total}')::numeric,(s#>>'{servico,iss_retido}')::boolean,(s#>>'{servico,competencia}')::date,null,s#>>'{servico,pedido_compra}',s#>>'{servico,info_complementar}',s,auth.uid()) returning * into n;
 perform evento('NOTA_SOLICITADA','notas',n.id::text);
 perform op_gravar(p_op_id,'solicitar_nota_direta',args,to_jsonb(n));return n;
end$$;

revoke all on function public.snapshot_nota_direta(jsonb,jsonb,text,text,boolean) from public,anon,authenticated;
revoke all on function public.prever_nota_direta(jsonb,jsonb,text,text,boolean) from public,anon;
revoke all on function public.solicitar_nota_direta(jsonb,jsonb,text,text,boolean,uuid) from public,anon;
grant execute on function public.prever_nota_direta(jsonb,jsonb,text,text,boolean),public.solicitar_nota_direta(jsonb,jsonb,text,text,boolean,uuid) to authenticated;
commit;
