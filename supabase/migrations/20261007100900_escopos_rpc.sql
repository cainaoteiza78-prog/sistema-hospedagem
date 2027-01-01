begin;
revoke insert,update,delete on perfis from authenticated;
drop policy perfis_inserir on perfis;
drop policy perfis_atualizar on perfis;
drop policy perfis_excluir on perfis;
revoke insert,delete on hotel from authenticated;
drop policy hotel_gravar on hotel;
create policy hotel_atualizar on hotel for update to authenticated using((select e_gerente())) with check((select e_gerente()));
drop policy acomodacoes_gravar on acomodacoes;
create policy acomodacoes_inserir on acomodacoes for insert to authenticated with check((select e_gerente()));
create policy acomodacoes_atualizar on acomodacoes for update to authenticated using((select e_gerente())) with check((select e_gerente()));
create policy acomodacoes_excluir on acomodacoes for delete to authenticated using((select e_gerente()));
drop policy acomodacoes_ler on acomodacoes;
create policy acomodacoes_ler on acomodacoes for select to authenticated using((select e_equipe()));
drop policy tarifas_gravar on empresa_tarifas;
create policy tarifas_inserir on empresa_tarifas for insert to authenticated with check((select e_equipe()));
create policy tarifas_atualizar on empresa_tarifas for update to authenticated using((select e_equipe())) with check((select e_equipe()));
create policy tarifas_excluir on empresa_tarifas for delete to authenticated using((select e_equipe()));
drop policy notas_ler on notas;
create policy notas_ler on notas for select to authenticated using((select e_equipe()) or empresa_id=(select empresa_atual()) or (select papel_atual())='EMISSOR');

create function public.portal_acomodacoes() returns table(id uuid,numero text,tipo text,capacidade int,tarifa_balcao numeric,ativo boolean) language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return query select a.id,a.numero,a.tipo,a.capacidade,tarifa_para(a.id,empresa_atual()),a.ativo from acomodacoes a where a.ativo;
end$$;
revoke execute on function portal_acomodacoes() from public,anon,authenticated;
grant execute on function portal_acomodacoes() to authenticated,service_role;

create or replace function public.op_registrada(p_op_id uuid,p_rpc text,p_parametros jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare o operacoes_cliente;pap text:=papel_atual();begin
 if auth.uid() is null or pap is null then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 if p_rpc='estornar_pagamento' and pap<>'GERENTE'
  or p_rpc='marcar_nota_emitida' and pap not in('GERENTE','EMISSOR')
  or p_rpc='empresa_cadastrar_funcionario' and pap<>'EMPRESA'
  or p_rpc in('criar_reserva','cancelar_reserva') and pap not in('GERENTE','RECEPCAO','EMPRESA')
  or p_rpc not in('criar_reserva','cancelar_reserva','empresa_cadastrar_funcionario','marcar_nota_emitida','estornar_pagamento') and pap not in('GERENTE','RECEPCAO') then
  raise exception 'Você não tem permissão para isso.' using errcode='42501';
 end if;
 if p_op_id is null then return null;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_op_id::text,0));select * into o from operacoes_cliente where op_id=p_op_id;
 if not found then return null;end if;
 if o.usuario_id<>auth.uid() or o.rpc<>p_rpc or o.parametros_hash<>extensions.digest(p_parametros::text,'sha256') then raise exception 'Operação repetida com dados diferentes.' using errcode='P0001';end if;
 if pap='EMPRESA' and p_rpc in('criar_reserva','cancelar_reserva') and (o.resultado->>'empresa_id')::uuid is distinct from empresa_atual() then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 if pap='EMPRESA' and p_rpc='empresa_cadastrar_funcionario' and not exists(select 1 from vinculos where id=(o.resultado->>'vinculo_id')::uuid and empresa_id=empresa_atual()) then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 if p_rpc='cancelar_nota' and pap='RECEPCAO' and exists(select 1 from notas where id=(o.resultado->>'id')::uuid and emitida_em is not null) then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return o.resultado;
end$$;
do $$declare f text;begin
 f:=pg_get_functiondef('public.criar_estadia(uuid,uuid[],uuid,date,date,numeric,text,text,text,uuid,timestamptz)'::regprocedure);
 f:=replace(f,'perform evento(''LIMITE_SOBREPOSTO'',''empresas'',p_empresa::text,jsonb_build_object(''violacoes'',viol,''justificativa'',p_justificativa));','null;');
 f:=replace(f,'return e;','if cardinality(viol)>0 then perform evento(''LIMITE_SOBREPOSTO'',''estadias'',e.id::text,jsonb_build_object(''violacoes'',viol,''justificativa'',p_justificativa));end if; return e;');
 execute f;
end$$;
commit;
