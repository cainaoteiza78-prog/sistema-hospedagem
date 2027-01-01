import {z} from 'zod'
import type {Dependencias} from '../contrato.js'
import {bearer,body,exigirUsuario,HttpError,json} from '../http.js'
import {FalhaNfse} from './erros.js'
export async function handleEmitir(r:Request,d:Dependencias){
 const p=await exigirUsuario(r,d,['GERENTE','EMISSOR']),b=await body(r,z.object({notaId:z.string().uuid()}).strict())
 try{if(!d.nfse)throw new FalhaNfse('NFSE_DESLIGADA','Serviço não configurado.');return json(await d.nfse().emitir(b.notaId,p.id))}
 catch(e){if(e instanceof FalhaNfse)return json({error:e.message,codigo:e.codigo},e.codigo==='NFSE_EM_ANDAMENTO'?409:e.codigo==='NFSE_DESLIGADA'||e.codigo==='NFSE_CONFIGURACAO'?503:400);throw new HttpError(500,'Não foi possível confirmar a emissão. Atualize a lista e consulte a mesma DPS.')}
}
export async function handleArquivo(r:Request,d:Dependencias){
 await exigirUsuario(r,d)
 const b=await body(r,z.object({notaId:z.string().uuid(),formato:z.enum(['xml','pdf'])}).strict())
 if(!await d.rpc<boolean>('nfse_pode_baixar',{p_nota:b.notaId},bearer(r)))throw new HttpError(404,'Arquivo não encontrado.')
 try{const servico=d.nfse?.();if(!servico?.arquivo)throw new FalhaNfse('NFSE_ARQUIVO_INDISPONIVEL','Download não configurado.');return json(await servico.arquivo(b.notaId,b.formato))}
 catch(e){if(e instanceof FalhaNfse)throw new HttpError(409,e.original);throw new HttpError(503,'Não foi possível baixar o arquivo fiscal. Tente novamente.')}
}
export async function handleCancelar(r:Request,d:Dependencias){
 const p=await exigirUsuario(r,d,['GERENTE'])
 const b=await body(r,z.object({notaId:z.string().uuid(),codigo:z.enum(['1','2','9']),justificativa:z.string().trim().min(15).max(255)}).strict())
 try{const servico=d.nfse?.();if(!servico?.cancelar)throw new FalhaNfse('NFSE_CONFIGURACAO','Cancelamento automático não configurado.');return json(await servico.cancelar(b.notaId,p.id,b.codigo,b.justificativa))}
 catch(e){if(e instanceof FalhaNfse)throw new HttpError(e.codigo==='NFSE_EM_ANDAMENTO'?409:400,e.message);throw new HttpError(500,'Não foi possível confirmar o cancelamento. A nota continua emitida; retome o mesmo pedido.')}
}
export async function handleConsultar(r:Request,d:Dependencias){
 const p=await exigirUsuario(r,d,['GERENTE','EMISSOR']),b=await body(r,z.object({notaId:z.string().uuid()}).strict())
 try{const s=d.nfse?.();if(!s?.consultar)throw new FalhaNfse('NFSE_CONFIGURACAO','Consulta não configurada.');return json(await s.consultar(b.notaId,p.id))}
 catch(e){if(e instanceof FalhaNfse)throw new HttpError(409,e.message);throw new HttpError(503,'Não foi possível consultar. A mesma DPS está preservada.')}
}
export async function handlePdf(r:Request,d:Dependencias){
 await exigirUsuario(r,d,['GERENTE','EMISSOR']);const b=await body(r,z.object({notaId:z.string().uuid()}).strict())
 if(!await d.rpc<boolean>('nfse_pode_baixar',{p_nota:b.notaId},bearer(r)))throw new HttpError(404,'Nota não encontrada.')
 try{const s=d.nfse?.();if(!s?.gerarPdf)throw new FalhaNfse('NFSE_ARQUIVO_INDISPONIVEL','PDF não configurado.');return json(await s.gerarPdf(b.notaId))}
 catch(e){if(e instanceof FalhaNfse)throw new HttpError(409,e.original);throw new HttpError(503,'Não foi possível gerar o PDF. A nota continua emitida.')}
}
