import type {DB} from '../types'
import {dbVazio,enderecoVazio} from '../vazio'
import {empresaVazia} from '../vazios'
import {hojeISO} from '../../lib/br'
import {montarDiretorio,pessoaDoDiretorio} from './diretorio'
import {emAbertoEmpresa} from '../regras'

export function copiaMinima(db:DB,maisIds:string[]=[]):DB {
  const hoje=hojeISO(),amanha=hojeISO(1)
  const estadias=db.estadias.filter(e=>e.status==='HOSPEDADO'||e.status==='RESERVADA'&&e.entrada<=amanha&&e.saida>hoje)
  const ids=new Set([...estadias.flatMap(e=>e.hospedeIds),...maisIds]),min=dbVazio()
  min.hotel={...min.hotel,nomeFantasia:db.hotel.nomeFantasia,horarioCheckin:db.hotel.horarioCheckin,horarioCheckout:db.hotel.horarioCheckout}
  min.acomodacoes=structuredClone(db.acomodacoes)
  min.estadias=structuredClone(estadias)
  min.hospedes=db.hospedes.filter(h=>ids.has(h.id)).map(h=>({...structuredClone(h),tokenFicha:'',rg:'',rgOrgao:'',profissao:'',veiculoPlaca:'',veiculoModelo:'',observacoes:'',telefone:'',email:'',endereco:{...h.endereco,complemento:''},ultimaProcedencia:'',proximoDestino:''}))
  min.empresas=db.empresas.filter(e=>e.status==='ATIVA'||estadias.some(s=>s.empresaId===e.id)).map(e=>({...empresaVazia(),id:e.id,nomeFantasia:e.nomeFantasia,razaoSocial:e.razaoSocial,status:e.status,tarifas:{...e.tarifas},limiteCredito:e.limiteCredito,contratoInicio:e.contratoInicio,contratoFim:e.contratoFim,exigePedidoCompra:e.exigePedidoCompra}))
  min.vinculos=db.vinculos.filter(v=>ids.has(v.hospedeId)&&v.ativo).map(v=>({...v,matricula:'',cargo:'',centroCusto:''}))
  // Somente saldo/IDs: nunca congelar snapshot fiscal ou dados de cobrança no posto.
  min.notas=db.notas.filter(n=>n.empresaId&&n.status!=='CANCELADA').map(n=>({...structuredClone(n),numero:'',chave:'',tomadorNome:'',tomadorDoc:'',tomadorEmail:'',tomadorIm:'',tomadorTelefone:'',tomadorEndereco:enderecoVazio(),descricao:'',infoComplementar:'',pedidoCompra:'',motivoCancelamento:'',xmlDps:'',snapshot:{...n.snapshot,prestador:{...n.snapshot.prestador,razao_social:'',nome_fantasia:'',cnpj:'',inscricao_municipal:'',telefone:'',email:'',endereco:{cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',cidade_ibge:'',uf:''}},tomador:{...n.snapshot.tomador,documento:'',nome:'',email:'',telefone:'',inscricao_estadual:'',inscricao_municipal:'',endereco:{cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',cidade_ibge:'',uf:''}},servico:{...n.snapshot.servico,descricao:'',linhas:[],pedido_compra:'',info_complementar:'',observacoes_nota:''},cobranca:{forma:'',vencimento:'',banco:'',agencia:'',conta:'',chave_pix:''}}}))
  const sids=new Set(estadias.map(e=>e.id)),nids=new Set(min.notas.map(n=>n.id))
  min.pagamentos=db.pagamentos.filter(p=>sids.has(p.estadiaId??'')||nids.has(p.notaId??'')).map(p=>({...p,observacao:'',motivoEstorno:''}))
  min.limitesOffline={credito:{},diarias:{}}
  for(const e of min.empresas)min.limitesOffline.credito[e.id]=emAbertoEmpresa(db,e.id)-emAbertoEmpresa(min,e.id)
  for(const e of db.estadias.filter(e=>e.status!=='CANCELADA'&&!sids.has(e.id)&&e.empresaId)) {
    for(let d=new Date(e.entrada+'T12:00:00Z');d.toISOString().slice(0,10)<e.saida;d.setUTCDate(d.getUTCDate()+1)) {
      const mes=d.toISOString().slice(0,7)
      for(const h of e.hospedeIds.filter(h=>ids.has(h))) {const k=`${e.empresaId}:${h}:${mes}`;min.limitesOffline.diarias[k]=(min.limitesOffline.diarias[k]??0)+1}
    }
  }
  return min
}

export async function copiaComDiretorio(db:DB,material:string):Promise<DB> {
 const {diretorio,camposFaltantes,camposVaziosCondicionais}=await montarDiretorio(db,material)
 const min=copiaMinima(db,diretorio.map(h=>h.id)),ativos=new Set(min.estadias.flatMap(e=>e.hospedeIds))
 min.hospedes=min.hospedes.filter(h=>ativos.has(h.id))
 for(const r of diretorio)if(!min.hospedes.some(h=>h.id===r.id))min.hospedes.push(pessoaDoDiretorio(r))
 min.diretorio=diretorio;min.camposFaltantes=camposFaltantes;min.camposVaziosCondicionais=camposVaziosCondicionais
 return min
}
