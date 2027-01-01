-- 26/11/2026, pedido do dono: empresa e funcionário ganham login automaticamente.
-- Empresa entra com o CNPJ; funcionário com o CPF (ou passaporte). O funcionário vê as próprias reservas,
-- completa a própria ficha e reserva para si quando a empresa marcou "pode reservar sozinho" — com os mesmos
-- limites (teto de diária, diárias no mês, crédito) da reserva feita pela empresa.
begin;

alter table public.perfis drop constraint perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check check(papel in('GERENTE','RECEPCAO','EMPRESA','EMISSOR','FUNCIONARIO'));
alter table public.perfis add column hospede_id uuid references public.hospedes(id) on delete cascade;
alter table public.perfis add constraint perfis_funcionario_hospede check((papel='FUNCIONARIO')=(hospede_id is not null));
create unique index perfis_hospede_unico on public.perfis(hospede_id) where hospede_id is not null;

create function public.hospede_atual() returns uuid language sql stable security definer set search_path=public as
$$select hospede_id from perfis where id=auth.uid() and ativo and papel='FUNCIONARIO'$$;
create function public.funcionario_reserva_permitida(p_empresa uuid) returns boolean language sql stable security definer set search_path=public as
$$select exists(select 1 from vinculos v join empresas e on e.id=v.empresa_id where v.empresa_id=p_empresa and v.hospede_id=hospede_atual() and v.ativo and v.pode_reservar_sozinho and e.status<>'BLOQUEADA')$$;

-- Ajustes cirúrgicos nas funções existentes: cada trecho precisa existir exatamente, senão a migração para.
do $patch$
declare fonte text;
begin
 fonte:=pg_get_functiondef('public.criar_estadia(uuid,uuid[],uuid,date,date,numeric,text,text,text,uuid,timestamptz)'::regprocedure);
 if position($a$if not e_equipe() and papel_atual() is distinct from 'EMPRESA' then$a$ in fonte)=0
  or position($a$if papel_atual()='EMPRESA' then p_empresa:=empresa_atual();p_tarifa:=null;p_justificativa:='';end if;$a$ in fonte)=0
  or position($a$if found then if papel_atual()='EMPRESA' then raise$a$ in fonte)=0
  or position($a$papel_atual()='EMPRESA' and p_entrada<=today_br()+1$a$ in fonte)=0 then raise exception 'criar_estadia divergiu da base conferida';end if;
 fonte:=replace(fonte,$a$if not e_equipe() and papel_atual() is distinct from 'EMPRESA' then$a$,
  $a$if not e_equipe() and papel_atual() is distinct from 'EMPRESA' and not(coalesce(papel_atual()='FUNCIONARIO',false) and funcionario_reserva_permitida(p_empresa) and p_hospedes=array[hospede_atual()]) then$a$);
 fonte:=replace(fonte,$a$if papel_atual()='EMPRESA' then p_empresa:=empresa_atual();p_tarifa:=null;p_justificativa:='';end if;$a$,
  $a$if papel_atual()='EMPRESA' then p_empresa:=empresa_atual();p_tarifa:=null;p_justificativa:='';end if;
 if papel_atual()='FUNCIONARIO' then p_tarifa:=null;p_justificativa:='';end if;$a$);
 fonte:=replace(fonte,$a$if found then if papel_atual()='EMPRESA' then raise$a$,$a$if found then if papel_atual() in('EMPRESA','FUNCIONARIO') then raise$a$);
 fonte:=replace(fonte,$a$papel_atual()='EMPRESA' and p_entrada<=today_br()+1$a$,$a$papel_atual() in('EMPRESA','FUNCIONARIO') and p_entrada<=today_br()+1$a$);
 execute fonte;

 fonte:=pg_get_functiondef('public.verificar_limites(uuid,uuid[],date,date,numeric)'::regprocedure);
 if position($a$if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) then$a$ in fonte)=0 then raise exception 'verificar_limites divergiu da base conferida';end if;
 fonte:=replace(fonte,$a$if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) then$a$,
  $a$if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) and not(coalesce(papel_atual()='FUNCIONARIO',false) and funcionario_reserva_permitida(p_empresa) and p_hospedes=array[hospede_atual()]) then$a$);
 execute fonte;

 fonte:=pg_get_functiondef('public.tarifa_para(uuid,uuid)'::regprocedure);
 if position($a$if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) then$a$ in fonte)=0 then raise exception 'tarifa_para divergiu da base conferida';end if;
 fonte:=replace(fonte,$a$if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) then$a$,
  $a$if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) and not(coalesce(papel_atual()='FUNCIONARIO',false) and funcionario_reserva_permitida(p_empresa)) then$a$);
 execute fonte;

 fonte:=pg_get_functiondef('public.op_registrada(uuid,text,jsonb)'::regprocedure);
 if position($a$p_rpc in('criar_reserva','cancelar_reserva') and pap not in('GERENTE','RECEPCAO','EMPRESA')$a$ in fonte)=0 then raise exception 'op_registrada divergiu da base conferida';end if;
 fonte:=replace(fonte,$a$p_rpc in('criar_reserva','cancelar_reserva') and pap not in('GERENTE','RECEPCAO','EMPRESA')$a$,
  $a$p_rpc in('criar_reserva','cancelar_reserva') and pap not in('GERENTE','RECEPCAO','EMPRESA') and not(p_rpc='criar_reserva' and pap='FUNCIONARIO')$a$);
 execute fonte;

 fonte:=pg_get_functiondef('public.gerar_link_ficha(uuid)'::regprocedure);
 if position($a$if not e_equipe() and not(papel_atual()='EMPRESA'$a$ in fonte)=0 then raise exception 'gerar_link_ficha divergiu da base conferida';end if;
 fonte:=replace(fonte,$a$if not e_equipe() and not(papel_atual()='EMPRESA'$a$,$a$if not e_equipe() and not(coalesce(papel_atual()='FUNCIONARIO',false) and p_hospede=hospede_atual()) and not(papel_atual()='EMPRESA'$a$);
 execute fonte;

 fonte:=pg_get_functiondef('public.gerar_link_ficha_servidor(uuid,uuid)'::regprocedure);
 if position($a$papel in('GERENTE','RECEPCAO','EMPRESA')$a$ in fonte)=0 then raise exception 'gerar_link_ficha_servidor divergiu da base conferida';end if;
 fonte:=replace(fonte,$a$papel in('GERENTE','RECEPCAO','EMPRESA')$a$,$a$papel in('GERENTE','RECEPCAO','EMPRESA','FUNCIONARIO')$a$);
 execute fonte;

 fonte:=pg_get_functiondef('public.hotel_publico()'::regprocedure);
 if position($a$if not e_equipe() and papel_atual() is distinct from 'EMPRESA' then$a$ in fonte)=0 then raise exception 'hotel_publico divergiu da base conferida';end if;
 fonte:=replace(fonte,$a$if not e_equipe() and papel_atual() is distinct from 'EMPRESA' then$a$,$a$if not e_equipe() and coalesce(papel_atual(),'') not in('EMPRESA','FUNCIONARIO') then$a$);
 execute fonte;
end$patch$;

-- Área do funcionário: só os próprios dados.
create function public.funcionario_vinculos() returns table(empresa_id uuid,empresa text,pode_reservar boolean,teto_diaria numeric,teto_diarias_mes int)
language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() is distinct from 'FUNCIONARIO' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return query select e.id,coalesce(nullif(e.nome_fantasia,''),e.razao_social),v.pode_reservar_sozinho and e.status<>'BLOQUEADA',v.teto_diaria,v.teto_diarias_mes
  from vinculos v join empresas e on e.id=v.empresa_id where v.hospede_id=hospede_atual() and v.ativo order by 2;
end$$;
create function public.funcionario_estadias() returns table(id uuid,codigo text,status text,entrada date,saida date,quarto_numero text,quarto_nome text,quarto_tipo text,empresa text,aguardando_confirmacao boolean)
language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() is distinct from 'FUNCIONARIO' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return query select s.id,s.codigo,s.status,s.entrada,s.saida,a.numero,a.nome,a.tipo,coalesce(nullif(e.nome_fantasia,''),e.razao_social,'Avulso'),s.aguardando_confirmacao
  from estadias s join estadia_hospedes eh on eh.estadia_id=s.id join acomodacoes a on a.id=s.acomodacao_id left join empresas e on e.id=s.empresa_id
  where eh.hospede_id=hospede_atual() and s.status<>'CANCELADA' and s.saida>=today_br()-60 order by s.entrada desc limit 50;
end$$;
create function public.funcionario_acomodacoes(p_empresa uuid) returns table(id uuid,numero text,nome text,tipo text,capacidade integer,tarifa numeric)
language plpgsql stable security definer set search_path=public as $$begin
 if papel_atual() is distinct from 'FUNCIONARIO' or not funcionario_reserva_permitida(p_empresa) then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return query select a.id,a.numero,a.nome,a.tipo,a.capacidade,tarifa_para(a.id,p_empresa) from acomodacoes a where a.ativo order by a.numero;
end$$;

revoke all on function public.hospede_atual(),public.funcionario_reserva_permitida(uuid),public.funcionario_vinculos(),public.funcionario_estadias(),public.funcionario_acomodacoes(uuid) from public,anon;
grant execute on function public.hospede_atual(),public.funcionario_reserva_permitida(uuid),public.funcionario_vinculos(),public.funcionario_estadias(),public.funcionario_acomodacoes(uuid) to authenticated;

commit;
