begin;
create function public.prever_nota(p_empresa uuid,p_estadia uuid,p_ate date,p_pedido_compra text,p_info text) returns jsonb
language plpgsql stable security definer set search_path=public as $$declare ids uuid[];begin
 perform exigir_equipe();
 if (p_empresa is null)=(p_estadia is null) then raise exception 'Selecione uma empresa ou estadia avulsa.' using errcode='P0001';end if;
 if p_empresa is not null then
  select array_agg(s.id order by s.saida,s.id) into ids from estadias s where s.empresa_id=p_empresa and s.status='FINALIZADA' and s.saida<=p_ate and not exists(select 1 from nota_estadias ne where ne.estadia_id=s.id and ne.ativa);
 else
  select array[s.id] into ids from estadias s where s.id=p_estadia and s.empresa_id is null and s.status='FINALIZADA' and not exists(select 1 from nota_estadias ne where ne.estadia_id=s.id and ne.ativa);
 end if;
 if ids is null then raise exception 'Nenhuma estadia finalizada sem nota para conferir.' using errcode='P0001';end if;
 return snapshot_nota(ids,case when p_empresa is null then '' else p_pedido_compra end,p_info);
end$$;
revoke all on function public.prever_nota(uuid,uuid,date,text,text) from public,anon,authenticated,service_role;
grant execute on function public.prever_nota(uuid,uuid,date,text,text) to authenticated;
commit;
