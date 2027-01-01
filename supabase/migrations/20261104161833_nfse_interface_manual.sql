begin;
revoke execute on function public.marcar_nota_emitida(uuid,text,uuid) from authenticated;
create function public.marcar_nota_emitida(p_nota uuid,p_numero_nota text,p_chave_acesso text,p_op_id uuid default null) returns notas
language plpgsql security definer set search_path=public as $$
declare n notas;j jsonb;args jsonb:=jsonb_build_array(p_nota,p_numero_nota,p_chave_acesso);begin
 if papel_atual() is null or papel_atual() not in('GERENTE','EMISSOR') then raise exception 'Você não tem permissão para isso.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 j:=op_registrada(p_op_id,'marcar_nota_emitida',args);if j is not null then return jsonb_populate_record(null::notas,j);end if;
 select * into n from notas where id=p_nota for update;
 if not found or n.status not in('SOLICITADA','ERRO_EMISSAO') then raise exception 'Esta nota não está aguardando emissão.' using errcode='P0001',hint='NOTA_FORA_DE_ESTADO';end if;
 if n.numero_dps is not null and not(n.status='ERRO_EMISSAO' and n.ultimo_erro_codigo in('E0037','DADOS_FISCAIS_INCOMPLETOS','NFSE_CREDENCIAL','NFSE_SALDO')) then raise exception 'Consulte a mesma DPS antes de confirmar emissão manual.' using errcode='P0001',hint='NFSE_CONCILIAR_ANTES';end if;
 if length(trim(coalesce(p_numero_nota,''))) not between 1 and 100 or coalesce(p_chave_acesso,'') !~ '^[0-9]{50}$' then raise exception 'Informe número e chave de acesso de 50 dígitos.' using errcode='P0001',hint='NFSE_MANUAL_DADOS';end if;
 update notas set status='EMITIDA',numero_nota=trim(p_numero_nota),chave_acesso=p_chave_acesso,emitida_em=now(),emitida_por=auth.uid(),emitida_automaticamente=false,ambiente='producao',ultimo_erro_codigo='',ultimo_erro_msg='' where id=n.id returning * into n;
 perform evento('NOTA_EMITIDA','notas',n.id::text,jsonb_build_object('automatica',false));perform op_gravar(p_op_id,'marcar_nota_emitida',args,to_jsonb(n));return n;
end$$;
revoke all on function public.marcar_nota_emitida(uuid,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.marcar_nota_emitida(uuid,text,text,uuid) to authenticated;
do $manual$declare fonte text;begin
 fonte:=pg_get_functiondef('public.cancelar_nota(uuid,text,uuid)'::regprocedure);
 if position('if n.numero_dps is not null then' in fonte)=0 then raise exception 'cancelar_nota divergiu da N3';end if;
 fonte:=replace(fonte,'if n.numero_dps is not null then','if n.emitida_automaticamente or (n.numero_dps is not null and n.status<>''EMITIDA'' and not(n.status=''ERRO_EMISSAO'' and n.ultimo_erro_codigo in(''E0037'',''DADOS_FISCAIS_INCOMPLETOS'',''NFSE_CREDENCIAL'',''NFSE_SALDO''))) then');
 execute fonte;
end$manual$;
commit;
