begin;
-- Intl.NumberFormat pt-BR usa espaço inseparável entre R$ e o valor.
do $$declare f text;begin
 f:=pg_get_functiondef('public.snapshot_nota(uuid[],text,text)'::regprocedure);
 f:=replace(f,'de R$ %s','de R$'||chr(160)||'%s');
 execute f;
end$$;
commit;
