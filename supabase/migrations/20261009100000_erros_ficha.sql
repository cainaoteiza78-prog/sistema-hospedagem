begin;
create or replace function public.acesso_ficha(p_token text) returns hospede_acessos language plpgsql security definer set search_path=public as $$
declare a hospede_acessos; begin
 select * into a from hospede_acessos where token_hash=extensions.digest(coalesce(p_token,''),'sha256') and revogado_em is null and expira_em>now() and (estadia_id is null or exists(select 1 from estadias s where s.id=hospede_acessos.estadia_id and s.status in('RESERVADA','HOSPEDADO'))) for update;
 if not found then raise exception 'Não encontramos uma reserva com esses dados. Confira ou peça o link à recepção.' using errcode='P0002'; end if;
 return a;
end$$;
create or replace function public.ficha_abrir_cpf(p_cpf text,p_codigo text,p_nascimento date) returns jsonb language plpgsql security definer set search_path=public as $$
declare h hospedes; e estadias; t text; begin
 perform extensions.digest(coalesce(p_cpf,'')||coalesce(p_codigo,''),'sha256');
 select hp.* into h from hospedes hp join estadia_hospedes eh on eh.hospede_id=hp.id join estadias s on s.id=eh.estadia_id where hp.tipo_documento='CPF' and hp.numero_documento=so_digitos(p_cpf) and s.codigo=upper(p_codigo) and s.status='RESERVADA' and s.entrada between today_br()-1 and today_br()+60 and (hp.data_nascimento is null or hp.data_nascimento=p_nascimento) limit 1;
 if h.id is null then raise exception 'Não encontramos uma reserva com esses dados. Confira ou peça o link à recepção.' using errcode='P0002';end if;
 select s.* into e from estadias s join estadia_hospedes eh on eh.estadia_id=s.id where eh.hospede_id=h.id and s.codigo=upper(p_codigo) and s.status='RESERVADA' limit 1;
 t:=token_ficha(h.id,interval '2 hours',e.id,h.data_nascimento is null);
 return ficha_ler(t);
end$$;
commit;
