import {XMLParser,XMLValidator} from 'fast-xml-parser'
import {gunzipSync} from 'node:zlib'
import {FalhaNfse} from './erros.js'
const limite=10*1024*1024
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,removeNSPrefix:true,processEntities:true})
export function lerXML(xml:string):Record<string,unknown>{
 if(Buffer.byteLength(xml)>limite||/<!DOCTYPE|<!ENTITY/i.test(xml)||XMLValidator.validate(xml)!==true)throw new FalhaNfse('NFSE_RETORNO_INVALIDO','XML inválido ou excedente no retorno fiscal.')
 return parser.parse(xml) as Record<string,unknown>
}
const nome=(s:string)=>s.replace(/[^a-z0-9]/gi,'').toLowerCase()
export function procurar(obj:unknown,nomes:string[],nivel=0):unknown {
 if(nivel>40||!obj||typeof obj!=='object')return undefined
 for(const [k,v] of Object.entries(obj))if(nomes.map(nome).includes(nome(k)))return v
 for(const v of Object.values(obj)){const x=procurar(v,nomes,nivel+1);if(x!==undefined)return x}
 return undefined
}
export const escalar=(o:unknown,n:string[])=>{const v=procurar(o,n);return typeof v==='string'||typeof v==='number'?String(v):''}
export function lerRetorno(texto:string):unknown{
 if(Buffer.byteLength(texto)>limite)throw new FalhaNfse('NFSE_RETORNO_INVALIDO','Retorno excedente.')
 let v:unknown=texto
 for(let i=0;i<4;i++){
  if(typeof v!=='string'){
   const compactado=escalar(v,['nfseXmlGZipB64','eventoXmlGZipB64','xmlGZipB64']);if(compactado){v=gunzipSync(Buffer.from(compactado,'base64'),{maxOutputLength:limite}).toString('utf8');continue}
   const dentro=procurar(v,['String','Object','xml','xmlRetorno','xmlNfse','retorno']);if(typeof dentro==='string'&&/^[\s]*[<{\[]/.test(dentro)){v=dentro;continue}
   return v
  }
  const s=v.trim();if(s.startsWith('<'))v=lerXML(s);else {try{v=JSON.parse(s)}catch{return {mensagem:s.slice(0,2000)}}}
 }
 return v
}
export function xmlDoRetorno(texto:string,raizes=['NFSe']):string {
 if(new RegExp('^\\s*(?:<\\?xml[^>]+\\?>\\s*)?<(?:\\w+:)?(?:'+raizes.join('|')+')\\b').test(texto)){lerXML(texto);return texto}
 let v:unknown;try{v=JSON.parse(texto)}catch{v=lerXML(texto)}
 if(typeof v==='string'&&v!==texto)return xmlDoRetorno(v,raizes) // a Unimake devolve o XML como texto JSON: "<NFSe ...>"
 const compactado=escalar(v,['nfseXmlGZipB64','eventoXmlGZipB64','xmlGZipB64']);if(compactado){const xml=gunzipSync(Buffer.from(compactado,'base64'),{maxOutputLength:limite}).toString('utf8');lerXML(xml);return xml}
 const dentro=procurar(v,['String','Object','xml','xmlRetorno','xmlNfse']);if(typeof dentro==='string'&&dentro!==texto)return xmlDoRetorno(dentro,raizes)
 return ''
}
export function erroRetorno(texto:string):{codigo:string;original:string}{
 const obj=lerRetorno(texto),detalhes=procurar(obj,['errors','erros','erro','error']),strings:string[]=[]
 function coletar(v:unknown,nivel=0){if(nivel>10||strings.length>=20)return;if(typeof v==='string')strings.push(v);else if(v&&typeof v==='object')for(const x of Object.values(v))coletar(x,nivel+1)}
 coletar(detalhes)
 let codigo=escalar(obj,['codigo','code','cStat']),descricao=escalar(obj,['descricao','xMotivo','message','mensagem','title']),complemento=escalar(obj,['complemento'])
 for(const s of strings)if(/^[\s]*[\[{]/.test(s)){try{const dentro=JSON.parse(s);codigo=escalar(dentro,['codigo','code'])||codigo;descricao=escalar(dentro,['descricao','xMotivo','message'])||descricao;complemento=escalar(dentro,['complemento'])||complemento}catch{/* Mensagem textual é preservada sem interpretação. */}}
 if(!codigo)codigo=/\b(?:E\d{3,4}|RNG\d{4})\b/.exec(strings.join(' '))?.[0]??''
 return {codigo:/^[A-Z_0-9]{1,80}$/i.test(codigo)?codigo:'NFSE_RECUSADA',original:[...new Set([descricao,complemento,...strings].filter(Boolean))].join(' · ').slice(0,2000)||'Retorno fiscal sem descrição.'}
}
