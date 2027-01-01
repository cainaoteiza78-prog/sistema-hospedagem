begin;
alter table public.notas
 add column cancelamento_id text not null default '',
 add column cancelamento_codigo text not null default '',
 add column cancelamento_justificativa text not null default '',
 add column cancelamento_em timestamptz,
 add column cancelamento_enviando_em timestamptz,
 add column cancelamento_token uuid,
 add column cancelamento_status text not null default '' check(cancelamento_status in('','ENVIANDO','PENDENTE','RECUSADO','CONFIRMADO')),
 add column cancelamento_erro_codigo text not null default '',
 add column cancelamento_erro_msg text not null default '';
alter table public.nfse_documentos add column evento_cancelamento text not null default '';

create function public.nfse_cancelamento_adquirir(p_nota uuid,p_autor uuid,p_codigo text,p_justificativa text) returns jsonb
language plpgsql security definer set search_path=public as $$declare n notas;t uuid;begin
 if not exists(select 1 from perfis where id=p_autor and ativo and papel='GERENTE') then raise exception 'Só o gerente cancela nota automática.' using errcode='42501',hint='SEM_PERMISSAO';end if;
 if p_codigo not in('1','2','9') or p_codigo is null or length(trim(coalesce(p_justificativa,''))) not between 15 and 255 then raise exception 'Informe motivo e justificativa de 15 a 255 caracteres.' using errcode='P0001',hint='NFSE_CANCELAMENTO_MOTIVO';end if;
 select * into n from notas where id=p_nota for update;
 if not found or not n.emitida_automaticamente or n.status not in('EMITIDA','CANCELADA') then raise exception 'Selecione uma nota automática emitida.' using errcode='P0001',hint='NFSE_CANCELAMENTO_INVALIDO';end if;
 if n.status='CANCELADA' then return jsonb_build_object('situacao','cancelada','nota',to_jsonb(n));end if;
 if n.cancelamento_status='ENVIANDO' and n.cancelamento_enviando_em>now()-interval '5 minutes' then return jsonb_build_object('situacao','ocupada','nota',to_jsonb(n));end if;
 if exists(select 1 from pagamentos where nota_id=n.id and estornado_em is null) then raise exception 'Estorne os pagamentos antes de cancelar.' using errcode='P0001',hint='NFSE_PAGAMENTO_NAO_ESTORNADO';end if;
 if n.cancelamento_id<>'' and (n.cancelamento_codigo<>p_codigo or n.cancelamento_justificativa<>trim(p_justificativa)) then raise exception 'Retome o mesmo motivo e justificativa do cancelamento iniciado.' using errcode='P0001',hint='NFSE_CANCELAMENTO_REPETIDO_DIFERENTE';end if;
 t:=gen_random_uuid();
 update notas set cancelamento_id='PRE'||chave_acesso||'101101',cancelamento_codigo=p_codigo,cancelamento_justificativa=trim(p_justificativa),cancelamento_em=coalesce(cancelamento_em,now()),cancelamento_enviando_em=now(),cancelamento_token=t,cancelamento_status='ENVIANDO',cancelamento_erro_codigo='',cancelamento_erro_msg='' where id=n.id returning * into n;
 return jsonb_build_object('situacao','enviar','nota',to_jsonb(n),'token',t);
end$$;

create function public.nfse_cancelamento_confirmar(p_nota uuid,p_autor uuid,p_evento text,p_xml text) returns void
language plpgsql security definer set search_path=public as $$declare n notas;begin
 select * into n from notas where id=p_nota for update;
 if not found or not n.emitida_automaticamente or n.cancelamento_id<>p_evento or length(p_xml)<20 then raise exception 'Retorno de cancelamento divergente.' using errcode='P0001',hint='NFSE_RETORNO_INVALIDO';end if;
 if n.status='CANCELADA' then return;end if;
 if exists(select 1 from pagamentos where nota_id=n.id and estornado_em is null) then raise exception 'Pagamento não estornado.' using errcode='P0001',hint='NFSE_PAGAMENTO_NAO_ESTORNADO';end if;
 update nfse_documentos set evento_cancelamento=p_xml,retencao_ate=greatest(retencao_ate,now()+interval '5 years') where nota_id=n.id;
 if not found then raise exception 'XML original não está preservado.' using errcode='P0001',hint='NFSE_XML_AUSENTE';end if;
 update notas set status='CANCELADA',cancelada_em=now(),cancelada_por=p_autor,motivo_cancelamento=cancelamento_justificativa,cancelamento_status='CONFIRMADO',cancelamento_token=null,cancelamento_erro_codigo='',cancelamento_erro_msg='' where id=n.id;
 update nota_estadias set ativa=false where nota_id=n.id;
 insert into auditoria(autor_id,papel,origem,acao,tabela,registro_id,detalhe) values(p_autor,'GERENTE','SERVIDOR','NOTA_CANCELADA','notas',n.id::text,jsonb_build_object('automatica',true,'codigo_motivo',n.cancelamento_codigo));
end$$;

create function public.nfse_cancelamento_erro(p_nota uuid,p_token uuid,p_codigo text,p_mensagem text,p_incerto boolean) returns void
language plpgsql security definer set search_path=public as $$begin
 update notas set cancelamento_status=case when p_incerto then 'PENDENTE' else 'RECUSADO' end,cancelamento_erro_codigo=left(p_codigo,80),cancelamento_erro_msg=left(p_mensagem,2000),cancelamento_token=null where id=p_nota and status='EMITIDA' and cancelamento_token=p_token;
end$$;

-- O lock da nota serializa pagamento × início do cancelamento. Estado incerto mantém o bloqueio.
do $pagamento$declare fonte text;begin
 fonte:=pg_get_functiondef('public.registrar_pagamento(uuid,uuid,numeric,text,date,text,uuid,timestamptz,uuid)'::regprocedure);
 if position('total:=n.valor;' in fonte)=0 then raise exception 'registrar_pagamento divergiu da base';end if;
 execute replace(fonte,'total:=n.valor;','if n.cancelamento_status in(''ENVIANDO'',''PENDENTE'') then raise exception ''O cancelamento da nota aguarda confirmação.'' using errcode=''P0001'',hint=''NFSE_CANCELAMENTO_EM_ANDAMENTO'';end if; total:=n.valor;');
end$pagamento$;

revoke all on function public.nfse_cancelamento_adquirir(uuid,uuid,text,text),public.nfse_cancelamento_confirmar(uuid,uuid,text,text),public.nfse_cancelamento_erro(uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.nfse_cancelamento_adquirir(uuid,uuid,text,text),public.nfse_cancelamento_confirmar(uuid,uuid,text,text),public.nfse_cancelamento_erro(uuid,uuid,text,text,boolean) to service_role;
commit;
