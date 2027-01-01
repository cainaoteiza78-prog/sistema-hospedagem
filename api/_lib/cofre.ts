import {createHmac} from 'node:crypto'
import {z} from 'zod'
import type {Dependencias} from './contrato.js'
import {bearer,body,exigirUsuario,HttpError,json} from './http.js'
export async function handleCofre(r:Request,d:Dependencias,segredo=process.env.CONTINGENCIA_WRAP_SECRET) {
  const p=await exigirUsuario(r,d,['GERENTE','RECEPCAO'])
  if(p.mfaPendente)throw new HttpError(403,'Confirme o segundo fator para preparar a contingência.')
  const b=await body(r,z.object({posto:z.string().uuid(),segredo:z.string().regex(/^[a-f0-9]{64}$/)}).strict())
  try{if(!await d.rpc<boolean>('validar_posto',{p_posto:b.posto,p_segredo:b.segredo},bearer(r)))throw new Error('Posto inválido')}catch{throw new HttpError(403,'Posto não autorizado. Peça ao gerente para autorizar este computador.')}
  if(!segredo||segredo.length<32)throw new Error('CONTINGENCIA_WRAP_SECRET obrigatória no servidor.')
  const chave=(tipo:string)=>createHmac('sha256',segredo).update(JSON.stringify(['refugio-contingencia-v2',tipo,b.posto,p.id])).digest('hex')
  return json({chave:chave('envelope'),diretorio:chave('diretorio')})
}
