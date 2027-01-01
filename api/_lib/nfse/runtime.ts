import type {SupabaseClient} from '@supabase/supabase-js'
import {createHash} from 'node:crypto'
import {ClienteUnimake,configuracaoNfse} from './unimake.js'
import {FalhaNfse} from './erros.js'
import {criarMotorFiscal,type CofreFiscal,type NotaNfse,type Aquisicao} from './motor.js'
import {criarCancelador} from './cancelamento.js'
import {cofreCancelamento} from './cancelamento-db.js'
let cache:{chave:string;cliente:ClienteUnimake}|undefined
export function clienteFiscal(env:NodeJS.ProcessEnv,ligada=true){
 const c=configuracaoNfse(env,ligada),chave=createHash('sha256').update(JSON.stringify(c)).digest('hex')
 if(cache?.chave!==chave)cache={chave,cliente:new ClienteUnimake(c)}
 return {cliente:cache.cliente,ambiente:c.ambiente}
}
export function cofreFiscal(sb:SupabaseClient,env:NodeJS.ProcessEnv):CofreFiscal{
 const rpc=async<T>(nome:string,p:Record<string,unknown>)=>{const {data,error}=await sb.rpc(nome,p);if(error)throw new FalhaNfse(error.hint??'NFSE_BANCO',error.message);return data as T}
 const must=(error:{message:string}|null)=>{if(error)throw new Error('Arquivo fiscal não arquivado.')}
 const caminho=(n:NotaNfse,tipo:'xml'|'pdf')=>{if(!/^[a-f0-9-]{36}$/.test(n.id)||!['sandbox','producao'].includes(n.ambiente))throw new Error('Identidade de arquivo inválida.');return `${n.ambiente}/${n.id}/nfse.${tipo}`}
 return {
  adquirir:(id,autor,ambiente)=>rpc<Aquisicao>('nfse_adquirir',{p_nota:id,p_autor:autor,p_ambiente:ambiente}),
  congelarDps:(id,token,xml)=>rpc<string>('nfse_congelar_dps',{p_nota:id,p_token:token,p_xml:xml}),
  registrarEnvio:(id,token,autor)=>rpc<void>('nfse_registrar_envio',{p_nota:id,p_token:token,p_autor:autor}),
  confirmar:async(n,autor,a)=>{await rpc('nfse_confirmar',{p_nota:n.id,p_autor:autor,p_id_dps:n.id_dps,p_chave:a.chave,p_numero:a.numero,p_protocolo:a.protocolo,p_xml:a.xml})},
  erro:async(id,token,autor,codigo,original)=>{
   let mensagem=original
   for(const [k,v] of Object.entries(env))if(v&&v.length>=8&&/SECRET|TOKEN|PASSWORD|PEPPER|CERTIFICADO_SENHA|UNIMAKE_APP_ID/.test(k))mensagem=mensagem.split(v).join('[segredo omitido]')
   mensagem=mensagem.replace(/("?(?:password|secret|token)"?\s*[:=]\s*)[^,\s<]+/gi,'$1[omitido]')
   await rpc('nfse_erro',{p_nota:id,p_token:token,p_autor:autor,p_codigo:codigo,p_mensagem:mensagem})
  },
  async guardarXml(n,xml){const path=caminho(n,'xml');must((await sb.storage.from('nfse').upload(path,xml,{contentType:'application/xml',upsert:true,cacheControl:'0'})).error);must((await sb.from('notas').update({xml_autorizado:path}).eq('id',n.id).in('status',['EMITIDA','CANCELADA'])).error)},
  async guardarPdf(n,pdf){const path=caminho(n,'pdf');must((await sb.storage.from('nfse').upload(path,pdf,{contentType:'application/pdf',upsert:true,cacheControl:'0'})).error);must((await sb.from('notas').update({danfse_caminho:path,danfse_erro:''}).eq('id',n.id).in('status',['EMITIDA','CANCELADA'])).error)},
  async erroPdf(id){must((await sb.from('notas').update({danfse_erro:'O PDF não foi gerado. A nota está emitida; use Gerar PDF de novo.'}).eq('id',id).eq('status','EMITIDA')).error)},
  async vencidas(){
   const {data,error}=await sb.from('notas').select('id,enviada_por').eq('status','ENVIANDO').eq('ambiente',env.NFSE_AMBIENTE).lt('enviando_em',new Date(Date.now()-5*60_000).toISOString()).limit(20);must(error)
   if(!data?.length)return []
   const perfis=await sb.from('perfis').select('id,papel').eq('ativo',true).in('papel',['GERENTE','EMISSOR']).order('id');must(perfis.error)
   const ativos=new Set(perfis.data?.map(p=>p.id)),gerente=perfis.data?.find(p=>p.papel==='GERENTE')?.id
   return data.flatMap(n=>{const autor=ativos.has(n.enviada_por)?n.enviada_por:gerente;return autor?[{id:n.id as string,autor:autor as string}]:[]})
  },
 }
}
export function criarRuntimeFiscal(sb:()=>SupabaseClient,env:NodeJS.ProcessEnv){
 return {
  async emitir(id:string,autor:string){const {cliente,ambiente}=clienteFiscal(env);return criarMotorFiscal(cofreFiscal(sb(),env),cliente,ambiente,env.NFSE_LEIAUTE_NOVO_DESDE).emitir(id,autor)},
  async consultar(id:string,autor:string){
   const {cliente,ambiente}=clienteFiscal(env,false),client=sb(),r=await client.from('notas').select('numero_dps').eq('id',id).maybeSingle()
   if(r.error||!r.data?.numero_dps)throw new FalhaNfse('NFSE_CONSULTA_INDETERMINADA','Este pedido ainda não tem DPS reservada.')
   return criarMotorFiscal(cofreFiscal(client,env),cliente,ambiente,env.NFSE_LEIAUTE_NOVO_DESDE).emitir(id,autor,true)
  },
  async gerarPdf(id:string){
   const {cliente,ambiente}=clienteFiscal(env,false),client=sb(),r=await client.from('notas').select('*').eq('id',id).maybeSingle(),n=r.data as NotaNfse|null
   if(r.error||!n||!n.emitida_automaticamente||!['EMITIDA','CANCELADA'].includes(n.status)||n.ambiente!==ambiente||!/^\d{50}$/.test(n.chave_acesso))throw new FalhaNfse('NFSE_ARQUIVO_INDISPONIVEL','Nota automática não disponível neste ambiente.')
   try{await cofreFiscal(client,env).guardarPdf(n,await cliente.pdf(n.snapshot.prestador.cnpj,n.chave_acesso,(await client.from('nfse_documentos').select('xml').eq('nota_id',id).maybeSingle()).data?.xml??''));return {ok:true}}catch{await cofreFiscal(client,env).erroPdf(id);throw new FalhaNfse('NFSE_ARQUIVO_INDISPONIVEL','O PDF ainda está indisponível; a nota continua emitida.')}
  },
  async recuperar(){if(!env.UNIMAKE_APP_ID||!env.UNIMAKE_SECRET)return 0;const {cliente,ambiente}=clienteFiscal(env,false);return criarMotorFiscal(cofreFiscal(sb(),env),cliente,ambiente,env.NFSE_LEIAUTE_NOVO_DESDE).recuperar()},
  async cancelar(id:string,autor:string,codigo:string,justificativa:string){const {cliente,ambiente}=clienteFiscal(env,false);return criarCancelador(cofreCancelamento(sb(),env),cliente,ambiente).cancelar(id,autor,codigo,justificativa)},
  async arquivo(id:string,formato:'xml'|'pdf'){
   const client=sb(),{data,error}=await client.from('notas').select('*').eq('id',id).maybeSingle(),n=data as NotaNfse|null
   if(error||!n||!n.emitida_automaticamente||!['EMITIDA','CANCELADA'].includes(n.status))throw new FalhaNfse('NFSE_ARQUIVO_INDISPONIVEL','A nota não tem arquivo fiscal automático.')
   if(formato==='xml'&&!n.xml_autorizado){
    const doc=await client.from('nfse_documentos').select('xml').eq('nota_id',id).maybeSingle();if(doc.error||!doc.data?.xml)throw new FalhaNfse('NFSE_ARQUIVO_INDISPONIVEL','XML fiscal ainda não recuperado.')
    await cofreFiscal(client,env).guardarXml(n,doc.data.xml);n.xml_autorizado=`${n.ambiente}/${n.id}/nfse.xml`
   }
   const path=formato==='xml'?n.xml_autorizado:n.danfse_caminho,esperado=`${n.ambiente}/${n.id}/nfse.${formato}`
   if(!path||path!==esperado)throw new FalhaNfse('NFSE_ARQUIVO_INDISPONIVEL',formato==='pdf'?'PDF indisponível. Gere o PDF de novo; a nota continua emitida.':'XML ainda não arquivado.')
   const r=await client.storage.from('nfse').createSignedUrl(path,60,{download:`nfse-${n.numero_nota}.${formato}`})
   if(r.error||!r.data?.signedUrl)throw new FalhaNfse('NFSE_ARQUIVO_INDISPONIVEL','Não foi possível criar o download privado.')
   return {url:r.data.signedUrl,expiraEm:60}
  },
 }
}
