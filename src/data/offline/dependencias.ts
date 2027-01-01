import type {DB} from '../types'
import {aSolicitarNota,dataFechamento} from '../regras'
import type {Operacao} from './ponte'
export function dependencias(db:DB,rpc:string,params:unknown[]):string[] {
 const ids=new Set<string>(),n=params[0] as Record<string,unknown>|undefined
 const hospede=(id:unknown)=>{if(id)ids.add('h:'+id)}
 const quarto=(id:unknown)=>{if(id)ids.add('q:'+id)}
 const estadia=(id:unknown)=>{if(!id)return;ids.add('e:'+id);const e=db.estadias.find(e=>e.id===id);if(e){quarto(e.acomodacaoId);e.hospedeIds.forEach(hospede)}}
 if(['salvarHospede','completarFicha'].includes(rpc))hospede(n?.id)
 else if(['criarReserva','fazerCheckin'].includes(rpc)){estadia(n?.id);quarto(n?.acomodacaoId);(n?.hospedeIds as string[]??[]).forEach(hospede)}
 else if(['confirmarChegada','fazerCheckout','cancelarReserva','solicitarNotaAvulsa'].includes(rpc))estadia(params[0])
 else if(rpc==='definirStatusQuarto')quarto(params[0])
 else if(rpc==='registrarPagamento'){estadia(n?.estadiaId);db.notas.find(x=>x.id===n?.notaId)?.estadiaIds.forEach(estadia)}
 else if(rpc==='solicitarNotaEmpresa')aSolicitarNota(db).filter(e=>e.empresaId===params[0]&&dataFechamento(e)<=String(params[1])).forEach(e=>estadia(e.id))
 else if(rpc==='auditarLeitura'&&params[0]==='HOSPEDE_ABERTO')hospede(params[1])
 return [...ids]
}
export function bloqueios(fila:Operacao[]):Map<string,string> {
 const bloqueados=new Map<string,string>(),resultado=new Map<string,string>()
 for(const op of fila){const causa=(op.dependencias??[]).map(id=>bloqueados.get(id)).find(Boolean);if(causa)resultado.set(op.opId,causa);if(op.erro||causa)for(const id of op.dependencias??[])bloqueados.set(id,causa??op.opId)}
 return resultado
}
export function trocarHospede(db:DB,fila:Operacao[],antigo:string,novo:string) {
 if(antigo===novo)return
 for(const op of fila){
  const n=op.params[0] as Record<string,unknown>|undefined
  if(['criarReserva','fazerCheckin'].includes(op.rpc)&&n)n.hospedeIds=(n.hospedeIds as string[]).map(id=>id===antigo?novo:id)
  if(['salvarHospede','completarFicha'].includes(op.rpc)&&n?.id===antigo)n.id=novo
  if(op.rpc==='auditarLeitura'&&op.params[0]==='HOSPEDE_ABERTO'&&op.params[1]===antigo)op.params[1]=novo
  op.dependencias=op.dependencias?.map(id=>id==='h:'+antigo?'h:'+novo:id)
 }
 for(const e of db.estadias)e.hospedeIds=e.hospedeIds.map(id=>id===antigo?novo:id)
 for(const v of db.vinculos)if(v.hospedeId===antigo)v.hospedeId=novo
 const h=db.hospedes.find(h=>h.id===antigo);if(h&&!db.hospedes.some(h=>h.id===novo))h.id=novo
 db.hospedes=db.hospedes.filter(h=>h.id!==antigo)
 const r=db.diretorio?.find(r=>r.id===antigo);if(r&&!db.diretorio?.some(r=>r.id===novo))r.id=novo
 if(db.diretorio)db.diretorio=db.diretorio.filter(r=>r.id!==antigo)
 if(db.camposVaziosCondicionais?.[antigo]){db.camposVaziosCondicionais[novo]??=db.camposVaziosCondicionais[antigo];delete db.camposVaziosCondicionais[antigo]}
 if(db.camposFaltantes?.[antigo]){db.camposFaltantes[novo]??=db.camposFaltantes[antigo];delete db.camposFaltantes[antigo]}
}
