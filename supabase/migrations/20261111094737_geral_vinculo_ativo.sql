create function public.funcionario_ja_vinculado(p_tipo text,p_documento text,p_empresa uuid) returns boolean
language plpgsql stable security definer set search_path=public as $$
declare emp uuid;doc text;
begin
 if papel_atual()='EMPRESA' then emp:=empresa_atual();else perform exigir_equipe();emp:=p_empresa;end if;
 doc:=case when p_tipo='CPF' then so_digitos(p_documento) else upper(trim(p_documento)) end;
 return exists(select 1 from hospedes h join vinculos v on v.hospede_id=h.id where v.empresa_id=emp and v.ativo and h.tipo_documento=p_tipo and h.numero_documento=doc);
end$$;
revoke all on function public.funcionario_ja_vinculado(text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.funcionario_ja_vinculado(text,text,uuid) to authenticated,service_role;

do $migration$
declare assinatura text;definicao text;alterada text;marcador text;guarda text;
begin
 foreach assinatura in array array[
  'public.empresa_cadastrar_funcionario(text,text,text,text,text,text,text,text,boolean,numeric,integer,uuid)',
  'public.equipe_cadastrar_funcionario(uuid,uuid,text,text,text,text,text,jsonb)'
 ] loop
  definicao:=pg_get_functiondef(assinatura::regprocedure);
  if assinatura like '%empresa_cadastrar%' then
   marcador:='select id into h from hospedes where tipo_documento=p_tipo_doc and numero_documento=doc;';
   guarda:='if exists(select 1 from vinculos where hospede_id=h and empresa_id=emp and ativo) then raise exception ''Já está na sua equipe.'' using errcode=''P0001'';end if;';
  else
   marcador:='select id into h from hospedes where tipo_documento=p_tipo and numero_documento=doc;';
   guarda:='if exists(select 1 from vinculos where hospede_id=h and empresa_id=p_empresa and ativo) then raise exception ''Já está na sua equipe.'' using errcode=''P0001'';end if;';
  end if;
  alterada:=replace(definicao,marcador,marcador||chr(10)||guarda);
  if alterada=definicao then raise exception 'Cadastro divergiu: %',assinatura;end if;
  execute alterada;
 end loop;
end $migration$;
