begin;
create or replace function public.tarifa_para(p_acomodacao uuid,p_empresa uuid) returns numeric language plpgsql stable security definer set search_path=public as $$begin
 if not e_equipe() and (papel_atual() is distinct from 'EMPRESA' or p_empresa is distinct from empresa_atual()) then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 return(select coalesce(t.valor,a.tarifa_balcao) from acomodacoes a left join empresa_tarifas t on t.empresa_id=p_empresa and t.tipo=a.tipo where a.id=p_acomodacao);
end$$;
create or replace function public.hotel_publico() returns jsonb language plpgsql stable security definer set search_path=public as $$declare h hotel;begin
 if not e_equipe() and papel_atual() is distinct from 'EMPRESA' then raise exception 'Você não tem permissão para isso.' using errcode='42501';end if;
 select * into h from hotel;return jsonb_build_object('nome_fantasia',h.nome_fantasia,'endereco',endereco_json(to_jsonb(h)),'telefone',h.telefone,'horario_checkin',h.horario_checkin,'horario_checkout',h.horario_checkout);
end$$;
do $$declare f text;begin
 f:=pg_get_functiondef('public.ficha_salvar(text,jsonb)'::regprocedure);
 f:=replace(f,'coalesce(so_digitos(ed->>''cep''),h.end_cep)','case when ed ? ''cep'' then so_digitos(ed->>''cep'') else h.end_cep end');
 execute f;
end$$;
commit;
