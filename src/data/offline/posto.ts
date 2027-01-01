import type {Modo} from '../repo/contrato'
export interface CredencialPosto {id:string;segredo:string}
const key='refugio:posto:credencial'
export function postoAtual(storage:Storage=localStorage,modo:Modo='real'):CredencialPosto|null {
 try {
  const s=JSON.parse(storage.getItem(key)??'null') as CredencialPosto|null
  if(s&&/^[a-f0-9-]{36}$/.test(s.id)&&/^[a-f0-9]{64}$/.test(s.segredo))return s
 }catch{/* Um cadastro inválido não autoriza o navegador. */}
 if(modo==='demo') {const p={id:crypto.randomUUID(),segredo:Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')};guardarPosto(p,storage);return p}
 return null
}
export function guardarPosto(p:CredencialPosto,storage:Storage=localStorage){storage.setItem(key,JSON.stringify(p));storage.setItem('refugio:posto',p.id)}
