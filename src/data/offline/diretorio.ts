import type {DB,Hospede,Reconhecimento,TipoDocumento} from '../types'
import {pendenciasFnrh,type Pendencia} from '../regras'
import {hospedeVazio} from '../vazios'
import {digits,hojeISO} from '../../lib/br'
const norm=(v:string)=>v.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR').trim()
export async function chaveHmac(material:string) {
 if(!/^[a-f0-9]{64}$/.test(material))throw new Error('Chave do diretório inválida.')
 return crypto.subtle.importKey('raw',Uint8Array.from(material.match(/../g)!,b=>parseInt(b,16)),{name:'HMAC',hash:'SHA-256'},false,['sign'])
}
export async function hmacDocumento(chave:CryptoKey,tipo:TipoDocumento,documento:string) {
 const valor=tipo==='CPF'?digits(documento):documento.trim().toUpperCase()
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',chave,new TextEncoder().encode(tipo+':'+valor))),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function montarDiretorio(db:DB,material:string) {
 const empresas=new Set(db.empresas.filter(e=>e.status==='ATIVA').map(e=>e.id)),ids=new Set(db.vinculos.filter(v=>v.ativo&&empresas.has(v.empresaId)).map(v=>v.hospedeId))
 const limite=hojeISO(-90)
 for(const e of db.estadias.filter(e=>!e.empresaId&&['HOSPEDADO','FINALIZADA'].includes(e.status)&&e.saida>=limite))for(const id of e.hospedeIds)ids.add(id)
 const chave=await chaveHmac(material),camposFaltantes:NonNullable<DB['camposFaltantes']>={},camposVaziosCondicionais:NonNullable<DB['camposVaziosCondicionais']>={}
 const diretorio=await Promise.all(db.hospedes.filter(h=>ids.has(h.id)).map(async h=>{
  const faltas=[...pendenciasFnrh(h),...(!h.consentimentoEm?[{campo:'consentimentoEm',label:'Aceite LGPD'}]:[])]
  if(faltas.some(p=>p.campo==='responsavelDocumento')&&!h.responsavelTipoDoc)faltas.push({campo:'responsavelTipoDoc',label:'Tipo do documento do responsável'})
  if(faltas.length){camposFaltantes[h.id]=faltas;camposVaziosCondicionais[h.id]=['tipoDeficiencia','responsavelTipoDoc','responsavelDocumento','endereco.uf','endereco.cidadeIbge','endereco.logradouro','endereco.numero','endereco.bairro'].filter(c=>c.startsWith('endereco.')?!h.endereco[c.slice(9) as keyof Hospede['endereco']]:!h[c as keyof Hospede])}
  return {id:h.id,nome:h.nome,nomeSocial:h.nomeSocial,tipoDocumento:h.tipoDocumento,documentoHmac:await hmacDocumento(chave,h.tipoDocumento,h.numeroDocumento),documentoFinal:(h.tipoDocumento==='CPF'?digits(h.numeroDocumento):h.numeroDocumento).slice(-3),empresaIds:[...new Set(db.vinculos.filter(v=>v.hospedeId===h.id&&v.ativo&&empresas.has(v.empresaId)).map(v=>v.empresaId))],fichaCompleta:faltas.length===0} satisfies Reconhecimento
 }))
 return {diretorio,camposFaltantes,camposVaziosCondicionais}
}
export async function buscarDiretorio(db:DB,material:string,termo:string):Promise<Reconhecimento[]> {
 const t=norm(termo),d=digits(t);if(t.length<2)return []
 if(d.length===11&&/^[\d.\-\s]+$/.test(termo)){const hash=await hmacDocumento(await chaveHmac(material),'CPF',d);return (db.diretorio??[]).filter(h=>h.tipoDocumento==='CPF'&&h.documentoHmac===hash)}
 return (db.diretorio??[]).filter(h=>norm(h.nome+' '+h.nomeSocial).includes(t)).slice(0,12)
}
export function pessoaDoDiretorio(r:Reconhecimento):Hospede {
 return {...hospedeVazio(),id:r.id,nome:r.nome,nomeSocial:r.nomeSocial,tipoDocumento:r.tipoDocumento,nacionalidade:'',paisResidencia:'',numeroDocumento:'',tokenFicha:'',criadoEm:'',atualizadoEm:''}
}
export function pendenciasDaCopia(db:DB,h:Hospede):Pendencia[] {
 const r=db.diretorio?.find(r=>r.id===h.id)
 if(r)return r.fichaCompleta?[]:db.camposFaltantes?.[h.id]??[{campo:'ficha',label:'Ficha FNRH'}]
 return [...pendenciasFnrh(h),...(!h.consentimentoEm?[{campo:'consentimentoEm',label:'Aceite LGPD'}]:[])]
}
export function descricaoReconhecimento(r:Reconhecimento,db:DB){return `${r.nomeSocial||r.nome} — ${r.tipoDocumento==='CPF'?'CPF':'Passaporte'} final ${r.documentoFinal} — ${r.empresaIds.map(id=>db.empresas.find(e=>e.id===id)?.nomeFantasia).filter(Boolean).join(', ')||'Avulso'}`}
