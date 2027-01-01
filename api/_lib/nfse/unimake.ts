import {createHash} from 'node:crypto'
const sha256=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex')
import {FalhaNfse} from './erros.js'
import {erroRetorno,lerRetorno,escalar,xmlDoRetorno,procurar} from './xml.js'
export interface ConfiguracaoNfse {ambiente:'sandbox'|'producao';appId:string;secret:string;auth:string;api:string}
export function configuracaoNfse(env:NodeJS.ProcessEnv,exigirLigada=true):ConfiguracaoNfse{
 if(exigirLigada&&env.NFSE_AUTOMATICA!=='1')throw new FalhaNfse('NFSE_DESLIGADA','Interruptor do servidor desligado.')
 const ambiente=env.NFSE_AMBIENTE,appId=env.UNIMAKE_APP_ID??'',secret=env.UNIMAKE_SECRET??''
 if(!['sandbox','producao'].includes(ambiente??'')||!appId||!secret||(ambiente==='sandbox')!==appId.startsWith('unmk-app-sbx-')||(ambiente==='sandbox')!==secret.startsWith('unmk-sct-sbx-'))throw new FalhaNfse('NFSE_CONFIGURACAO','Credencial e ambiente divergentes.')
 const sandbox=ambiente==='sandbox',auth=env.UNIMAKE_AUTH_URL?.replace(/\/$/,'')??'',api=env.UNIMAKE_API_URL?.replace(/\/$/,'')??''
 if(!sandbox){let u:URL;try{u=new URL(api)}catch{throw new FalhaNfse('NFSE_CONFIGURACAO','Falta a URL de produção fornecida pela Unimake.')};if(u.protocol!=='https:'||u.hostname!=='unimake.app'||u.username||u.password||u.search||u.hash)throw new FalhaNfse('NFSE_CONFIGURACAO','URL de produção inválida.')}
 // Candidate: endpoints mandatory; original exact canonical endpoints pinned by SHA-256.
 if(!auth||!api||sha256(auth)!==(sandbox?'e1f5106ef3edcc8699fe6d141a108c0a0db5cbd6355a3d15ceae971344c67163':'e8b86e25e1b7e85a21eef32388264ae633cc15883488c3b15cf09188dea03c92')||(sandbox&&sha256(api)!=='66545066b84cfa6778ed01bc13ec11f11085921b4bd78c2fa93a5351615d19c8'))throw new FalhaNfse('NFSE_CONFIGURACAO','URL fiscal ausente ou divergente do ambiente.')
 return {ambiente:ambiente as ConfiguracaoNfse['ambiente'],appId,secret,auth,api}
}
export interface Autorizada {xml:string;chave:string;numero:string;protocolo:string}
export type Consulta={situacao:'autorizada';nota:Autorizada}|{situacao:'ausente';confirmada?:boolean;original?:string}
export interface EmissorFiscal {autorizar(cnpj:string,xml:string):Promise<Autorizada>;consultar(cnpj:string,id:string):Promise<Consulta>;pdf(cnpj:string,chave:string,xml?:string):Promise<Uint8Array>}
export class ClienteUnimake implements EmissorFiscal {
 private token='';private ate=0;private renovando?:Promise<string>;private bloqueada?:FalhaNfse
 constructor(private config:ConfiguracaoNfse,private rede:typeof fetch=fetch,private agora=()=>Date.now()){}
 private async autenticar(forcar=false):Promise<string>{
  if(this.bloqueada)throw this.bloqueada
  if(!forcar&&this.token&&this.ate>this.agora())return this.token
  if(this.renovando)return this.renovando
  this.renovando=(async()=>{
   let r:Response;try{r=await this.rede(this.config.auth,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({appId:this.config.appId,secret:this.config.secret}),redirect:'error',signal:AbortSignal.timeout(20_000)})}catch{throw new FalhaNfse('NFSE_TRANSPORTE','Autenticação indisponível.')}
   if(!r.ok){this.bloqueada=new FalhaNfse('NFSE_CREDENCIAL','Autenticação recusada; chamadas interrompidas.');throw this.bloqueada}
   const j=await r.json() as {token?:string;expiration?:number}
   if(!j.token){this.bloqueada=new FalhaNfse('NFSE_CREDENCIAL','Autenticação sem token.');throw this.bloqueada}
   this.token=j.token;this.ate=this.agora()+Math.min(Number(j.expiration)||900_000,900_000)-120_000;return this.token
  })()
  try{return await this.renovando}finally{this.renovando=undefined}
 }
 private async chamada(cnpj:string,rota:string,init:RequestInit={}):Promise<Response>{
  if(!/^\d{14}$/.test(cnpj))throw new FalhaNfse('NFSE_CONFIGURACAO','CNPJ inválido.')
  for(let i=0;i<2;i++){
   const tk=await this.autenticar(i===1)
   let r:Response;try{r=await this.rede(`${this.config.api}/api/v1/${cnpj}/NFSeNacional/${rota}`,{...init,headers:{...init.headers,authorization:'Bearer '+tk,accept:'application/xml, application/json'},redirect:'error',signal:AbortSignal.timeout(25_000)})}catch{throw new FalhaNfse('NFSE_TRANSPORTE','Resultado da transmissão não confirmado.')}
   if(r.status===401&&i===0){this.token='';continue}
   if([401,403].includes(r.status)){this.bloqueada=new FalhaNfse('NFSE_CREDENCIAL','Credencial recusada; chamadas interrompidas.');throw this.bloqueada}
   if(r.status===402){this.bloqueada=new FalhaNfse('NFSE_SALDO','Saldo recusado; chamadas interrompidas.');throw this.bloqueada}
   if(!r.ok&&/saldo|cr[eé]ditos?[^.]{0,60}insuf|licen[cç]a[^.]{0,60}(?:inv[aá]lid|expirad)/i.test(await r.clone().text())){this.bloqueada=new FalhaNfse('NFSE_SALDO','Saldo ou licença recusados; chamadas interrompidas.');throw this.bloqueada}
   return r
  }
  throw new FalhaNfse('NFSE_CREDENCIAL','Credencial recusada.')
 }
 private async autorizada(cnpj:string,texto:string):Promise<Autorizada>{
  let xml=xmlDoRetorno(texto),obj=lerRetorno(texto),chave=escalar(obj,['chaveAcesso','chNFSe','chaveDFe'])
  if(!chave){const id=escalar(obj,['@_Id']);if(/^NFS\d{50}$/.test(id))chave=id.slice(3)}
  if(!xml&&/^\d{50}$/.test(chave)){
   const r=await this.chamada(cnpj,`Consultar/NFS${chave}?tpAmb=${this.config.ambiente==='sandbox'?2:1}`);if(!r.ok)throw new FalhaNfse('NFSE_CONSULTA_INDETERMINADA','Autorização sem XML; consulta deve ser repetida.');xml=xmlDoRetorno(await r.text());obj=lerRetorno(xml)
  }
  if(xml){obj=lerRetorno(xml);const id=escalar(obj,['@_Id']);if(/^NFS\d{50}$/.test(id))chave=id.slice(3)}
  const numero=escalar(obj,['nNFSe','numeroNFSe']),protocolo=escalar(obj,['nProt','protocolo','dhProc'])
  if(!xml||!/^\d{50}$/.test(chave)||!numero)throw new FalhaNfse('NFSE_CONSULTA_INDETERMINADA','Retorno sem XML autorizado, chave ou número.')
  return {xml,chave,numero,protocolo}
 }
 async autorizar(cnpj:string,xml:string):Promise<Autorizada>{
  const r=await this.chamada(cnpj,'Autorizar',{method:'POST',headers:{'content-type':'application/xml'},body:xml}),texto=await r.text()
  if(r.status>=500)throw new FalhaNfse('NFSE_TRANSPORTE','Servidor fiscal indisponível; resultado da transmissão não confirmado.')
  if(!r.ok){const e=erroRetorno(texto);throw new FalhaNfse(e.codigo,e.original)}
  const e=erroRetorno(texto);if(/^E\d+$/.test(e.codigo)||procurar(lerRetorno(texto),['erro','erros','error','errors'])!==undefined)throw new FalhaNfse(e.codigo,e.original)
  return this.autorizada(cnpj,texto)
 }
 async consultar(cnpj:string,id:string):Promise<Consulta>{
  if(!/^DPS\d{42}$/.test(id))throw new FalhaNfse('NFSE_RETORNO_INVALIDO','ID da DPS inválido.')
  const r=await this.chamada(cnpj,`ConsultarDPS/${id}?tpAmb=${this.config.ambiente==='sandbox'?2:1}`),texto=await r.text()
  if(r.status>=500)throw new FalhaNfse('NFSE_CONSULTA_INDETERMINADA','Consulta fiscal indisponível.')
  const erro=erroRetorno(texto)
  if(erro.codigo==='E2404')return {situacao:'ausente',confirmada:true,original:erro.original}
  if(/^E\d+$/.test(erro.codigo))throw new FalhaNfse('NFSE_CONSULTA_INDETERMINADA',erro.codigo+': '+erro.original)
  if(!r.ok){const e=erroRetorno(texto);if(r.status===404&&/DPS[\s\S]{0,80}(?:não (?:foi )?(?:encontrada|localizada)|inexistente|não existe)/i.test(e.original))return {situacao:'ausente'};throw new FalhaNfse('NFSE_CONSULTA_INDETERMINADA',e.codigo+': '+e.original)}
  return {situacao:'autorizada',nota:await this.autorizada(cnpj,texto)}
 }
 async pdf(cnpj:string,chave:string,xml=''){
  if(!/^\d{50}$/.test(chave))throw new FalhaNfse('NFSE_RETORNO_INVALIDO','Chave inválida.')
  let r=await this.chamada(cnpj,`DANFE/${chave}`),bytes=new Uint8Array(await r.arrayBuffer())
  // Em produção a Unimake só guarda o PDF que ela mesma gerou; sem ele, gera a partir do XML autorizado.
  if((!r.ok||new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')&&xml){r=await this.chamada(cnpj,`DANFE/${chave}`,{method:'POST',headers:{'content-type':'application/xml'},body:xml});bytes=new Uint8Array(await r.arrayBuffer())}
  if(!r.ok||bytes.length>10*1024*1024||new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw new FalhaNfse('NFSE_PDF_INDISPONIVEL','PDF indisponível; nota continua emitida.')
  return bytes
 }
 async cancelar(cnpj:string,xml:string,ambiente:'sandbox'|'producao'){
  if(ambiente!==this.config.ambiente)throw new FalhaNfse('NFSE_CONFIGURACAO','Ambiente do evento divergente.')
  const r=await this.chamada(cnpj,`RecepcaoEvento?tpAmb=${ambiente==='sandbox'?2:1}`,{method:'POST',headers:{'content-type':'application/xml'},body:xml}),texto=await r.text(),processado=xmlDoRetorno(texto,['evento'])
  if(r.ok&&processado)return processado
  const e=erroRetorno(texto)
  if(r.status>=500||e.codigo==='NFSE_RECUSADA'||['E0840','E1805','E0802'].includes(e.codigo)||/duplicad|já[^.]{0,30}registrad/i.test(e.original))throw new FalhaNfse('NFSE_CANCELAMENTO_INDETERMINADO',e.codigo+': '+e.original)
  throw new FalhaNfse(e.codigo,e.original)
 }
}
