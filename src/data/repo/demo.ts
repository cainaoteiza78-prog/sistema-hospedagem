import {dbInicial} from '../seed'
import type {Sessao,OpcoesOperacao} from './contrato'
import type {Hospede} from '../types'
import {carregarLocal,criarRepoLocal,DB_KEY,type Armazenamento} from './motor'
import {registrarPonte} from '../offline/ponte'
import {camposMescla,valorCampo,escreverCampo} from '../offline/mesclagem'
import {digits} from '../../lib/br'
export {DB_KEY,type Armazenamento} from './motor'
export const carregarDemo=(storage:Armazenamento)=>carregarLocal(storage,dbInicial)
export function criarRepoDemo(storage:Armazenamento,contexto:()=>Sessao|null=()=>null) {
 const r=criarRepoLocal(storage,contexto,dbInicial)
 registrarPonte(r,{chaves:async()=>null,async enviar(op){
  const h=op.params[0] as Hospede
  if(op.rpc==='salvarHospede'){
   const db=carregarDemo(storage),doc=(h.tipoDocumento==='CPF'?digits(h.numeroDocumento):h.numeroDocumento.trim().toUpperCase())
   const existente=db.hospedes.find(x=>x.id!==h.id&&x.tipoDocumento===h.tipoDocumento&&(x.tipoDocumento==='CPF'?digits(x.numeroDocumento):x.numeroDocumento.trim().toUpperCase())===doc)
   if(existente){
    db.conferencias??=[]
    for(const campo of camposMescla){const novo=valorCampo(h,campo),antigo=valorCampo(existente,campo);if(!novo)continue;if(!antigo)escreverCampo(existente,campo,novo);else if(novo!==antigo&&!db.conferencias.some(c=>c.id===op.opId+':'+campo))db.conferencias.push({id:op.opId+':'+campo,hospedeId:existente.id,nome:existente.nome,campo,ocorridoEm:op.ocorridoEm,conferidoEm:null})}
    storage.setItem(DB_KEY,JSON.stringify(db));return {id:existente.id,idOffline:h.id,mesclado:true}
   }
  }
  return (r[op.rpc as keyof typeof r] as (...p:unknown[])=>Promise<unknown>)(...op.params,{opId:op.opId,ocorridoEm:op.ocorridoEm} satisfies OpcoesOperacao)
 }})
 return r
}
