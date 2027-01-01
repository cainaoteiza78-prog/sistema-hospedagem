import type {SnapshotNota} from '../../../src/data/types.js'
import {DadosFiscaisError,montarDpsSnapshot,horarioFiscal} from './dps.js'
import {FalhaNfse,mensagemFiscal,duplicidadeFiscal} from './erros.js'
import type {Autorizada,EmissorFiscal} from './unimake.js'
import {lerXML,procurar,escalar} from './xml.js'

export interface NotaNfse {id:string;status:string;snapshot:SnapshotNota;numero_dps:string|number;serie_dps:string;id_dps:string;ambiente:'sandbox'|'producao';dps_em:string;chave_acesso:string;numero_nota:string;emitida_automaticamente:boolean;danfse_caminho:string;xml_autorizado:string;enviada_por:string}
export interface Aquisicao {situacao:'enviar'|'consultar'|'ocupada'|'emitida';nota:NotaNfse;token?:string}
export interface CofreFiscal {
 adquirir(id:string,autor:string,ambiente:'sandbox'|'producao'):Promise<Aquisicao>
 congelarDps(id:string,token:string,xml:string):Promise<string>
 registrarEnvio(id:string,token:string,autor:string):Promise<void>
 confirmar(n:NotaNfse,autor:string,a:Autorizada):Promise<void>
 erro(id:string,token:string,autor:string,codigo:string,original:string):Promise<void>
 guardarXml(n:NotaNfse,xml:string):Promise<void>
 guardarPdf(n:NotaNfse,pdf:Uint8Array):Promise<void>
 erroPdf(id:string):Promise<void>
 vencidas():Promise<{id:string;autor:string}[]>
}
export interface ResultadoFiscal {id:string;status:'EMITIDA'|'ERRO_EMISSAO';numero?:string;chave?:string;codigo?:string;mensagem?:string;campos?:string[]}
export function conferirAutorizada(n:NotaNfse,a:Autorizada){
 const obj=lerXML(a.xml),inf=procurar(obj,['infNFSe']),dps=procurar(inf,['infDPS']),prest=procurar(dps,['prest'])
 if(!inf||!dps||escalar(dps,['@_Id'])!==n.id_dps||escalar(prest,['CNPJ'])!==n.snapshot.prestador.cnpj.replace(/\D/g,'')||Number(escalar(dps,['vServ']))!==n.snapshot.servico.valor_total||escalar(dps,['tpAmb'])!==(n.ambiente==='sandbox'?'2':'1')||escalar(inf,['@_Id'])!=='NFS'+a.chave||escalar(inf,['nNFSe'])!==a.numero||escalar(inf,['cStat'])!=='100')throw new FalhaNfse('NFSE_RETORNO_INVALIDO','XML autorizado diverge da identidade, ambiente ou valor congelado da DPS.')
}
export function criarMotorFiscal(cofre:CofreFiscal,emissor:EmissorFiscal,ambiente:'sandbox'|'producao',leiauteNovoDesde='2026-12-01'){
 async function concluir(n:NotaNfse,autor:string,a:Autorizada):Promise<ResultadoFiscal>{
  conferirAutorizada(n,a)
  // Primeiro o XML e o estado são confirmados juntos no banco; falha de arquivo não autoriza novo envio.
  await cofre.confirmar(n,autor,a)
  const autorizada={...n,status:'EMITIDA',chave_acesso:a.chave,numero_nota:a.numero}
  try{await cofre.guardarXml(autorizada,a.xml)}catch{/* Cópia transacional preservada; download tenta arquivar novamente. */}
  try{await cofre.guardarPdf(autorizada,await emissor.pdf(n.snapshot.prestador.cnpj,a.chave,a.xml))}catch{await cofre.erroPdf(n.id).catch(()=>{})}
  return {id:n.id,status:'EMITIDA',numero:a.numero,chave:a.chave}
 }
 async function emitir(id:string,autor:string,somenteConsultar=false):Promise<ResultadoFiscal>{
  const c=await cofre.adquirir(id,autor,ambiente),n=c.nota
  if(c.situacao==='ocupada')throw new FalhaNfse('NFSE_EM_ANDAMENTO','Há uma chamada em andamento para esta DPS.')
  if(c.situacao==='emitida')return {id:n.id,status:'EMITIDA',numero:n.numero_nota,chave:n.chave_acesso}
  const cnpj=n.snapshot.prestador.cnpj.replace(/\D/g,''),token=c.token!
  try{
   const xml=await cofre.congelarDps(n.id,token,montarDpsSnapshot(n.snapshot,{serie:n.serie_dps,numero:String(n.numero_dps),ambiente:n.ambiente,em:horarioFiscal(n.dps_em),leiauteNovoDesde}))
   if(c.situacao==='consultar'||somenteConsultar){
    const q=await emissor.consultar(cnpj,n.id_dps)
    if(q.situacao==='autorizada')return await concluir(n,autor,q.nota)
    if(q.confirmada)throw new FalhaNfse('E2404',q.original??'Não foi gerada uma NFS-e com o identificador de DPS informado.')
    if(somenteConsultar)throw new FalhaNfse('NFSE_CONSULTA_INDETERMINADA','A consulta não encontrou autorização; mantenha a mesma DPS para eventual reenvio.')
   }
   await cofre.registrarEnvio(n.id,token,autor)
   let autorizada:Autorizada
   try{autorizada=await emissor.autorizar(cnpj,xml)}catch(e){
    if(e instanceof FalhaNfse&&(['NFSE_TRANSPORTE','NFSE_CONSULTA_INDETERMINADA','NFSE_RETORNO_INVALIDO','NFSE_RECUSADA'].includes(e.codigo)||duplicidadeFiscal(e.codigo,e.original))){
     const q=await emissor.consultar(cnpj,n.id_dps)
     if(q.situacao==='autorizada')return await concluir(n,autor,q.nota)
     if(q.confirmada)throw new FalhaNfse('E2404',q.original??'Não foi gerada uma NFS-e com o identificador de DPS informado.')
     throw new FalhaNfse('NFSE_CONSULTA_INDETERMINADA','A consulta afirmou ausência após transmissão incerta; próxima tentativa consultará novamente a mesma DPS antes de reenviar.')
    }
    throw e
   }
   return await concluir(n,autor,autorizada)
  }catch(e){
   const codigo=e instanceof DadosFiscaisError?e.codigo:e instanceof FalhaNfse?e.codigo:'NFSE_CONSULTA_INDETERMINADA'
   const original=e instanceof DadosFiscaisError?e.message:e instanceof FalhaNfse?e.original:'Resultado não confirmado; consultar a mesma DPS antes de repetir.'
   await cofre.erro(n.id,token,autor,codigo,original)
   return {id:n.id,status:'ERRO_EMISSAO',codigo,mensagem:e instanceof DadosFiscaisError?e.message:mensagemFiscal(codigo,original),...(e instanceof DadosFiscaisError?{campos:e.campos}:{})}
  }
 }
 async function recuperar(){
  let recuperadas=0
  for(const n of await cofre.vencidas()){
   const r=await emitir(n.id,n.autor,true);if(r.status==='EMITIDA')recuperadas++
   if(['NFSE_CREDENCIAL','NFSE_SALDO'].includes(r.codigo??''))break
  }
  return recuperadas
 }
 return {emitir,recuperar}
}
