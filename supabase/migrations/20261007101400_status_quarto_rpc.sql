begin;
revoke update on public.acomodacoes from authenticated;
grant update (id,numero,bloco,tipo,capacidade,camas_casal,camas_solteiro,comodidades,tarifa_balcao,observacoes,ativo) on public.acomodacoes to authenticated;
commit;
