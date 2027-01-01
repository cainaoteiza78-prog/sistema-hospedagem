const texto=new TextEncoder()
export interface Trava {iv:Uint8Array;dados:ArrayBuffer}
export interface Envelope {versao:2;servidor:Trava;pin:Trava&{sal:Uint8Array;iteracoes:600000};falhas:number}
const aad=(contexto:string,tipo:string)=>texto.encode(contexto+':'+tipo)
async function servidor(material:string) {
  if(!/^[a-f0-9]{64}$/.test(material))throw new Error('Chave do servidor inválida.')
  const bytes=Uint8Array.from(material.match(/../g)!,b=>parseInt(b,16))
  return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt'])
}
async function doPin(pin:string,sal:Uint8Array) {
  if(pin.length<6||pin.length>72)throw new Error('Informe sua senha (mínimo de 6 caracteres).')
  const base=await crypto.subtle.importKey('raw',texto.encode(pin),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:new Uint8Array(sal),iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function embrulhar(bytes:Uint8Array,key:CryptoKey,contexto:string,tipo:string):Promise<Trava> {
  const iv=crypto.getRandomValues(new Uint8Array(12))
  return {iv,dados:await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(contexto,tipo)},key,new Uint8Array(bytes))}
}
async function abrir(trava:Trava,key:CryptoKey,contexto:string,tipo:string) {
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(trava.iv),additionalData:aad(contexto,tipo)},key,trava.dados))
}
async function importar(bytes:Uint8Array) {try{return await crypto.subtle.importKey('raw',new Uint8Array(bytes),'AES-GCM',false,['encrypt','decrypt'])}finally{bytes.fill(0)}}
export async function novoEnvelope(materialServidor:string,pin:string,contexto:string) {
  const bytes=crypto.getRandomValues(new Uint8Array(32)),sal=crypto.getRandomValues(new Uint8Array(16))
  try {
    const envelope:Envelope={versao:2,servidor:await embrulhar(bytes,await servidor(materialServidor),contexto,'servidor'),pin:{...await embrulhar(bytes,await doPin(pin,sal),contexto,'pin'),sal,iteracoes:600000},falhas:0}
    return {envelope,chave:await importar(bytes)}
  }finally{bytes.fill(0)}
}
export async function abrirPeloServidor(e:Envelope,material:string,contexto:string) {return importar(await abrir(e.servidor,await servidor(material),contexto,'servidor'))}
export async function abrirPeloPin(e:Envelope,pin:string,contexto:string) {
  if(e.falhas>=5)throw new Error('Senha bloqueada nesta cópia. Reconecte para recuperar o acesso; a fila está preservada.')
  if(e.pin.iteracoes!==600000)throw new Error('Parâmetros do PIN inválidos.')
  return importar(await abrir(e.pin,await doPin(pin,e.pin.sal),contexto,'pin'))
}
export async function trocarPin(e:Envelope,material:string,pin:string,contexto:string):Promise<Envelope> {
  const bytes=await abrir(e.servidor,await servidor(material),contexto,'servidor'),sal=crypto.getRandomValues(new Uint8Array(16))
  try{return {...e,pin:{...await embrulhar(bytes,await doPin(pin,sal),contexto,'pin'),sal,iteracoes:600000},falhas:0}}finally{bytes.fill(0)}
}
