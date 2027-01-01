import type {Repositorio} from '../repo/contrato'
export interface Operacao {opId:string;rpc:string;params:unknown[];ocorridoEm:string;erro?:string;dependencias?:string[];bloqueadaPor?:string;codigo?:string;camposFaltantes?:string[]}
export interface Ponte {chaves():Promise<{chave:string;diretorio:string}|null>;usuarioAtual?():string|null;sairOffline?():Promise<void>;resolver?(op:Operacao,posto:string,motivo:string):Promise<void>;enviar(op:Operacao,posto:string):Promise<unknown>}
const pontes=new WeakMap<Repositorio,Ponte>()
export const registrarPonte=(r:Repositorio,p:Ponte)=>{pontes.set(r,p)}
export const ponteDe=(r:Repositorio)=>pontes.get(r)
