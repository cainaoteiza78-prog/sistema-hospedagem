import type {NotaNfse} from './motor.js'
import {escapeXml,horarioBrasilia,horarioFiscal} from './dps.js'
import {FalhaNfse} from './erros.js'
import {lerXML,procurar,escalar} from './xml.js'
export interface NotaCancelamento extends NotaNfse {cancelamento_id:string;cancelamento_codigo:string;cancelamento_justificativa:string;cancelamento_em:string}
export interface CofreCancelamento {
 adquirir(id:string,autor:string,codigo:string,justificativa:string):Promise<{situacao:'enviar'|'ocupada'|'cancelada';nota:NotaCancelamento;token?:string}>
 confirmar(n:NotaCancelamento,autor:string,xml:string):Promise<void>
 erro(id:string,token:string,codigo:string,original:string,incerto:boolean):Promise<void>
}
export interface EmissorCancelamento {cancelar(cnpj:string,xml:string,ambiente:'sandbox'|'producao'):Promise<string>}
export interface ResultadoCancelamento {id:string;status:'CANCELADA'|'EMITIDA';codigo?:string;mensagem?:string}
export function montarCancelamento(n:NotaCancelamento){
 if(!/^\d{50}$/.test(n.chave_acesso)||n.cancelamento_id!=='PRE'+n.chave_acesso+'101101'||!['1','2','9'].includes(n.cancelamento_codigo)||n.cancelamento_justificativa.trim().length<15||n.cancelamento_justificativa.length>255||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(n.cancelamento_justificativa))throw new FalhaNfse('NFSE_CANCELAMENTO_MOTIVO','Dados do cancelamento inválidos.')
 return `<?xml version="1.0" encoding="utf-8"?><pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"><infPedReg Id="${n.cancelamento_id}"><tpAmb>${n.ambiente==='sandbox'?2:1}</tpAmb><verAplic>Refugio-0.2</verAplic><dhEvento>${horarioBrasilia(horarioFiscal(n.cancelamento_em))}</dhEvento><CNPJAutor>${n.snapshot.prestador.cnpj.replace(/\D/g,'')}</CNPJAutor><chNFSe>${n.chave_acesso}</chNFSe><e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>${n.cancelamento_codigo}</cMotivo><xMotivo>${escapeXml(n.cancelamento_justificativa)}</xMotivo></e101101></infPedReg></pedRegEvento>`
}
export function conferirCancelamento(n:NotaCancelamento,xml:string){
 const obj=lerXML(xml),inf=procurar(obj,['infEvento']),pedido=procurar(inf,['infPedReg'])
 if(!inf||!pedido||!procurar(pedido,['e101101'])||escalar(pedido,['@_Id'])!==n.cancelamento_id||escalar(pedido,['chNFSe'])!==n.chave_acesso||escalar(pedido,['CNPJAutor'])!==n.snapshot.prestador.cnpj.replace(/\D/g,'')||escalar(pedido,['tpAmb'])!==(n.ambiente==='sandbox'?'2':'1')||!Number.isFinite(Date.parse(escalar(inf,['dhProc'])))||!(Number(escalar(inf,['nDFe']))>=1))throw new FalhaNfse('NFSE_CANCELAMENTO_INDETERMINADO','Evento processado não confere com o pedido de cancelamento.')
}
export function criarCancelador(cofre:CofreCancelamento,emissor:EmissorCancelamento,ambiente:'sandbox'|'producao'){
 return {async cancelar(id:string,autor:string,codigo:string,justificativa:string):Promise<ResultadoCancelamento>{
  const c=await cofre.adquirir(id,autor,codigo,justificativa),n=c.nota
  if(c.situacao==='cancelada')return {id,status:'CANCELADA'}
  if(c.situacao==='ocupada')throw new FalhaNfse('NFSE_EM_ANDAMENTO','Cancelamento já está sendo confirmado.')
  try{
   if(n.ambiente!==ambiente)throw new FalhaNfse('NFSE_CONFIGURACAO','Ambiente da nota diverge da configuração.')
   // E0840 = o governo informa que o cancelamento desta NFS-e já está registrado.
   const enviar=async():Promise<{xml:string;vinculado:boolean}>=>{
    try{return {xml:await emissor.cancelar(n.snapshot.prestador.cnpj,montarCancelamento(n),n.ambiente),vinculado:false}}
    catch(e){if(e instanceof FalhaNfse&&/\bE0840\b/.test(e.original))return {xml:`<retornoGoverno chave="${n.chave_acesso}" evento="${n.cancelamento_id}">${e.original.replace(/[<&]/g,' ')}</retornoGoverno>`,vinculado:true};throw e}
   }
   const r=await enviar();let xml=r.xml
   if(!r.vinculado){
    try{conferirCancelamento(n,xml)}catch(conf){
     // O governo devolveu um evento que a conferência não reconhece (26/11/2026). Reenviar o MESMO pedido não cria outro evento:
     // se o cancelamento foi registrado, a resposta é E0840 e o evento devolvido antes vira o comprovante.
     if(!/<(?:\w+:)?evento\b/.test(xml)||!xml.includes(n.chave_acesso))throw new FalhaNfse('NFSE_CANCELAMENTO_INDETERMINADO','Evento processado não confere com o pedido de cancelamento. Retorno: '+xml.slice(0,1500))
     const r2=await enviar()
     if(!r2.vinculado)throw new FalhaNfse('NFSE_CANCELAMENTO_INDETERMINADO','Evento processado não confere com o pedido e o reenvio não confirmou. Retorno: '+xml.slice(0,1500))
    }
   }
   await cofre.confirmar(n,autor,xml)
   return {id,status:'CANCELADA'}
  }catch(e){
   const codigo=e instanceof FalhaNfse?e.codigo:'NFSE_CANCELAMENTO_INDETERMINADO',original=e instanceof FalhaNfse?e.original:'Não foi possível confirmar o evento fiscal.'
   const incerto=['NFSE_TRANSPORTE','NFSE_CANCELAMENTO_INDETERMINADO','NFSE_RETORNO_INVALIDO'].includes(codigo)
   await cofre.erro(id,c.token!,codigo,original,incerto)
   return {id,status:'EMITIDA',codigo,mensagem:incerto?'O cancelamento ainda não foi confirmado. A nota continua emitida e as estadias permanecem vinculadas; retome o mesmo pedido com o gerente.':`O governo recusou o cancelamento (código ${codigo}). A nota continua emitida. Confira com o contador a substituição ou o processo de cancelamento na prefeitura.`}
  }
 }}
}
