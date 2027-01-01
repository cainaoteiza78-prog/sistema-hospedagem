begin;
create or replace function public.auditar() returns trigger language plpgsql security definer set search_path=public as $$
declare a jsonb:=case when tg_op='INSERT' then '{}'::jsonb else to_jsonb(old) end;b jsonb:=case when tg_op='DELETE' then '{}'::jsonb else to_jsonb(new) end;d jsonb;begin
 select jsonb_build_object('campos',coalesce(jsonb_agg(k order by k),'[]'::jsonb)) into d from (select jsonb_object_keys(a||b) k) x where a->k is distinct from b->k;
 insert into auditoria(autor_id,papel,acao,tabela,registro_id,hospede_id,detalhe) values(auth.uid(),papel_atual(),tg_op,tg_table_name,coalesce(b->>'id',a->>'id',b->>'empresa_id',a->>'empresa_id',''),case when tg_table_name='hospedes' then coalesce(b->>'id',a->>'id')::uuid end,d);
 if tg_op='DELETE' then return old;else return new;end if;
end$$;
create or replace function public.proteger_perfil() returns trigger language plpgsql security definer set search_path=public as $$begin
 perform pg_advisory_xact_lock(771001);
 if tg_op in('UPDATE','DELETE') and old.papel='GERENTE' and old.ativo and (tg_op='DELETE' or not new.ativo or new.papel<>'GERENTE') and not exists(select 1 from perfis where id<>old.id and papel='GERENTE' and ativo) then raise exception 'Não dá para remover o último gerente.' using errcode='P0001';end if;
 if tg_op='UPDATE' and old.id=auth.uid() and old.ativo and not new.ativo then raise exception 'Você não pode desativar a si mesmo.' using errcode='P0001';end if;
 if tg_op='DELETE' then return old;end if;
 if new.ativo and new.papel='EMPRESA' and (select count(*) from perfis where id<>new.id and empresa_id=new.empresa_id and ativo)>=10 then raise exception 'A empresa já tem 10 usuários ativos.' using errcode='P0001';end if;
 return new;
end$$;
create function public.rate_limite(p_chave text,p_acao text,p_limite int,p_janela_segundos int,p_bloqueio_segundos int) returns jsonb language plpgsql security definer set search_path=public as $$
declare a tentativas_acesso;begin
 if p_chave !~ '^[a-z0-9_-]+:[a-f0-9]{64}$' or p_limite<1 or p_janela_segundos<1 or p_bloqueio_segundos<1 or p_acao not in('consultar','falha','sucesso') then raise exception 'Política de limite inválida.' using errcode='P0001';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_chave,0));
 insert into tentativas_acesso(chave) values(p_chave) on conflict do nothing;
 select * into a from tentativas_acesso where chave=p_chave for update;
 if a.bloqueado_ate>now() then return jsonb_build_object('bloqueado',true,'falhas',a.falhas,'bloqueado_ate',a.bloqueado_ate);end if;
 if p_acao='sucesso' then
  update tentativas_acesso set falhas=0,janela_inicio=now(),bloqueado_ate=null,atualizado_em=now() where chave=p_chave returning * into a;
 elsif p_acao='falha' then
  if a.janela_inicio<now()-make_interval(secs=>p_janela_segundos) then a.falhas:=0;a.janela_inicio:=now();end if;
  a.falhas:=a.falhas+1;
  update tentativas_acesso set falhas=a.falhas,janela_inicio=a.janela_inicio,bloqueado_ate=case when a.falhas>=p_limite then now()+make_interval(secs=>p_bloqueio_segundos) else null end,atualizado_em=now() where chave=p_chave returning * into a;
  if a.bloqueado_ate>now() then perform evento('RATE_LIMIT_BLOQUEADO','tentativas_acesso','',jsonb_build_object('tipo',split_part(p_chave,':',1)),'SERVIDOR');end if;
 end if;
 return jsonb_build_object('bloqueado',coalesce(a.bloqueado_ate>now(),false),'falhas',a.falhas,'bloqueado_ate',a.bloqueado_ate);
end$$;
create function public.anonimizar_hospede(p_hospede uuid) returns void language plpgsql security definer set search_path=public as $$begin
 if not e_gerente() and current_setting('role',true)<>'service_role' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 perform 1 from hospedes where id=p_hospede for update;
 if not found then raise exception 'Hóspede não encontrado.' using errcode='P0001';end if;
 update hospedes set nome='Hóspede anonimizado',nome_social='',nacionalidade='',genero='',data_nascimento=null,raca='',deficiencia='',tipo_deficiencia='',numero_documento='',email='',telefone='',pais_residencia='',end_cep='',end_logradouro='',end_numero='',end_complemento='',end_bairro='',end_cidade='',end_cidade_ibge='',end_uf='',responsavel_tipo_doc='',responsavel_documento='',responsavel_nome='',motivo_viagem='',meio_transporte='',rg='',rg_orgao='',profissao='',veiculo_placa='',veiculo_modelo='',ultima_procedencia='',proximo_destino='',observacoes='',consentimento_em=null,consentimento_versao='',atualizado_em=now() where id=p_hospede;
 update vinculos set nome_informado='Hóspede anonimizado',ativo=false where hospede_id=p_hospede;
 update hospede_acessos set revogado_em=now() where hospede_id=p_hospede and revogado_em is null;
 perform evento('HOSPEDE_ANONIMIZADO','hospedes',p_hospede::text,'{}','SERVIDOR',p_hospede);
end$$;
create function public.aplicar_retencao(p_ativa boolean default false) returns jsonb language plpgsql security definer set search_path=public as $$
declare h uuid;n int:=0;acessos int:=0;auditorias int:=0;begin
 if not p_ativa then return jsonb_build_object('ativa',false,'hospedes',0,'acessos',0,'auditorias',0);end if;
 delete from hospede_acessos where expira_em<now()-interval '90 days';get diagnostics acessos=row_count;
 delete from auditoria where em<now()-interval '2 years';get diagnostics auditorias=row_count;
 for h in select hp.id from hospedes hp where hp.nome<>'Hóspede anonimizado' and hp.criado_em<now()-interval '5 years' and not exists(select 1 from estadia_hospedes eh join estadias s on s.id=eh.estadia_id where eh.hospede_id=hp.id and (s.saida>today_br()-interval '5 years' or s.status in('RESERVADA','HOSPEDADO'))) loop perform anonimizar_hospede(h);n:=n+1;end loop;
 return jsonb_build_object('ativa',true,'hospedes',n,'acessos',acessos,'auditorias',auditorias);
end$$;
create function public.auditar_leitura(p_acao text,p_registro uuid default null) returns void language plpgsql security definer set search_path=public as $$begin
 if papel_atual() is null then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 if p_acao in('BUSCA_CHEGADA','HOSPEDE_ABERTO') then perform exigir_equipe();
 elsif p_acao='NOTA_ABERTA' then if not e_equipe() and papel_atual()<>'EMISSOR' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 else raise exception 'Evento de leitura inválido.' using errcode='P0001';end if;
 perform evento(p_acao,case when p_acao='NOTA_ABERTA' then 'notas' else 'hospedes' end,coalesce(p_registro::text,''));
end$$;
revoke execute on function rate_limite(text,text,int,int,int),anonimizar_hospede(uuid),aplicar_retencao(boolean),auditar_leitura(text,uuid) from public,anon,authenticated;
grant execute on function rate_limite(text,text,int,int,int),anonimizar_hospede(uuid),aplicar_retencao(boolean),auditar_leitura(text,uuid) to service_role;
grant execute on function anonimizar_hospede(uuid),auditar_leitura(text,uuid) to authenticated;
commit;
