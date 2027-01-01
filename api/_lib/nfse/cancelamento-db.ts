import type {SupabaseClient} from '@supabase/supabase-js'
import type {CofreCancelamento,NotaCancelamento} from './cancelamento.js'
import {FalhaNfse} from './erros.js'
export function cofreCancelamento(sb:SupabaseClient,env:NodeJS.ProcessEnv):CofreCancelamento{
 const rpc=async<T>(nome:string,p:Record<string,unknown>)=>{const {data,error}=await sb.rpc(nome,p);if(error)throw new FalhaNfse(error.hint??'NFSE_BANCO',error.message);return data as T}
 return {
  adquirir:(id,autor,codigo,justificativa)=>rpc<{situacao:'enviar'|'ocupada'|'cancelada';nota:NotaCancelamento;token?:string}>('nfse_cancelamento_adquirir',{p_nota:id,p_autor:autor,p_codigo:codigo,p_justificativa:justificativa}),
  confirmar:async(n,autor,xml)=>{await rpc('nfse_cancelamento_confirmar',{p_nota:n.id,p_autor:autor,p_evento:n.cancelamento_id,p_xml:xml})},
  erro:async(id,token,codigo,original,incerto)=>{
   let mensagem=original
   for(const [k,v] of Object.entries(env))if(v&&v.length>=8&&/SECRET|TOKEN|PASSWORD|PEPPER|CERTIFICADO_SENHA|UNIMAKE_APP_ID/.test(k))mensagem=mensagem.split(v).join('[segredo omitido]')
   await rpc('nfse_cancelamento_erro',{p_nota:id,p_token:token,p_codigo:codigo,p_mensagem:mensagem,p_incerto:incerto})
  },
 }
}
