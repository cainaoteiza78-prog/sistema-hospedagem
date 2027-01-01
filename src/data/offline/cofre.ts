import type {Envelope} from './envelope'
export interface BlobCifrado {versao:1|2;envelope?:Envelope;pendentes?:number;ate?:number;revogado?:boolean;iv:Uint8Array;dados:ArrayBuffer}
export interface Persistencia {ler(id:string):Promise<BlobCifrado|undefined>;gravar(id:string,v:BlobCifrado):Promise<void>;apagar(id:string):Promise<void>}
const texto=new TextEncoder()
export async function chaveDaSessao(material:string,contexto:string) {
  const base=await crypto.subtle.importKey('raw',texto.encode(material),'HKDF',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:texto.encode('refugio:contingencia:v1'),info:texto.encode(contexto)},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function cifrar(chave:CryptoKey,v:unknown):Promise<BlobCifrado> {
  const iv=crypto.getRandomValues(new Uint8Array(12))
  return {versao:1,iv,dados:await crypto.subtle.encrypt({name:'AES-GCM',iv},chave,texto.encode(JSON.stringify(v)))}
}
export async function decifrar<T>(chave:CryptoKey,v:BlobCifrado):Promise<T> {
  if(v.versao!==1&&v.versao!==2)throw new Error('Versão de cache não suportada.')
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(v.iv)},chave,v.dados))) as T
}
export function indexedDBLocal():Persistencia {
  const abrir=()=>new Promise<IDBDatabase>((resolve,reject)=>{
    const r=indexedDB.open('refugio-contingencia',1)
    r.onupgradeneeded=()=>r.result.createObjectStore('cofre')
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
  })
  async function transacao<T>(modo:IDBTransactionMode,f:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T> {
    const db=await abrir()
    return new Promise<T>((resolve,reject)=>{
      const tx=db.transaction('cofre',modo),r=f(tx.objectStore('cofre'))
      tx.oncomplete=()=>{db.close();resolve(r.result)}
      tx.onabort=tx.onerror=()=>{db.close();reject(tx.error??new Error('Não foi possível guardar a fila neste posto.'))}
    })
  }
  return {ler:id=>transacao('readonly',s=>s.get(id)),async gravar(id,v){await transacao('readwrite',s=>s.put(v,id))},async apagar(id){await transacao('readwrite',s=>s.delete(id))}}
}
