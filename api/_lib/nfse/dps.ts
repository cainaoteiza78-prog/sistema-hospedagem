import type {SnapshotNota} from '../../../src/data/types.js'
import {cnpjValido,cpfValido} from '../../../src/lib/br.js'

export class DadosFiscaisError extends Error {
 readonly codigo='DADOS_FISCAIS_INCOMPLETOS'
 constructor(public campos:string[]){super('Faltam dados fiscais: '+campos.join(', ')+'.')}
}
export interface MetadadosDps {serie:string;numero:string;ambiente:'sandbox'|'producao';em?:Date;leiauteNovoDesde?:string}
export function leiauteNovo(ambiente:MetadadosDps['ambiente'],dhEmi:string,desde='2026-12-01'){
 if(ambiente==='sandbox')return true
 if(!/^\d{4}-\d{2}-\d{2}$/.test(desde)||new Date(desde+'T12:00:00Z').toISOString().slice(0,10)!==desde)throw new DadosFiscaisError(['data de corte do leiaute válida'])
 return dhEmi.slice(0,10)>=desde
}
export const escapeXml=(v:string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
const tag=(n:string,v:string)=>v?`<${n}>${escapeXml(v)}</${n}>`:''
const grupo=(n:string,v:string[])=>`<${n}>${v.filter(Boolean).join('')}</${n}>`
const digitos=(s:string)=>s.replace(/\D/g,'')
// O relógio do Sefin Nacional anda atrás do nosso: dhEmi/dhEvento no segundo exato do envio dá E0008. Recuamos uma folga.
export const FOLGA_RELOGIO_FISCAL_MS=120_000
export function horarioFiscal(em:string|Date){return new Date(new Date(em).getTime()-FOLGA_RELOGIO_FISCAL_MS)}
export function horarioBrasilia(data:Date){
 if(!Number.isFinite(data.getTime()))throw new DadosFiscaisError(['data de emissão válida'])
 const ps=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'}).formatToParts(data)
 const p=(n:Intl.DateTimeFormatPartTypes)=>ps.find(p=>p.type===n)?.value??''
 const offset=p('timeZoneName').replace('GMT','').replace('−','-')||'+00:00'
 return `${p('year')}-${p('month')}-${p('day')}T${p('hour')}:${p('minute')}:${p('second')}${offset}`
}
export function idDps(s:SnapshotNota,serie:string,numero:string){
 const cnpj=digitos(s.prestador.cnpj),mun=s.servico.municipio_ibge
 if(!cnpjValido(cnpj)||!/^\d{7}$/.test(mun)||!/^\d{1,5}$/.test(serie)||Number(serie)<1||Number(serie)>=50000||!/^\d{1,15}$/.test(numero)||BigInt(numero)<1n)throw new DadosFiscaisError(['identificação/numeração da DPS (série própria de 1 a 49999)'])
 return `DPS${mun}2${cnpj}${serie.padStart(5,'0')}${numero.padStart(15,'0')}`
}
export function montarDpsSnapshot(s:SnapshotNota,o:MetadadosDps):string {
 const p=s.prestador,t=s.tomador,v=s.servico,f=s.fiscal,faltas:string[]=[]
 const texto=(valor:string|undefined,nome:string,max:number,min=0)=>{if(valor==null||valor.trim().length<min||valor.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(valor))faltas.push(nome);return valor??''}
 texto(p.cnpj,'CNPJ do hotel',18,14);texto(t.nome,'nome do tomador (2 a 150 caracteres)',150,2);texto(v.descricao,'descrição do serviço (2 a 2000 caracteres)',2000,2)
 texto(p.email,'e-mail do prestador (até 80 caracteres)',80);texto(t.email,'e-mail do tomador (até 80 caracteres)',80)
 const pedido=v.pedido_compra?.trim()??'',complemento=[v.info_complementar,v.observacoes_nota].filter(s=>s?.trim()).join('\n')
 texto(pedido,'pedido de compra (até 60 caracteres)',60);texto(complemento,'informações complementares (até 2000 caracteres)',2000)
 const doc=digitos(t.documento)
 if(t.tipo==='PJ'?!cnpjValido(doc):!cpfValido(doc))faltas.push(t.tipo==='PJ'?'CNPJ do tomador':'CPF do tomador brasileiro')
 if(!/^\d{6}$/.test(v.cod_tributacao_nacional))faltas.push('código de tributação nacional')
 if(v.cod_nbs&&!/^\d{9}$/.test(v.cod_nbs))faltas.push('código NBS válido ou vazio')
 const competencia=new Date(v.competencia+'T12:00:00Z')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v.competencia)||!Number.isFinite(competencia.getTime())||competencia.toISOString().slice(0,10)!==v.competencia)faltas.push('competência válida')
 if(!Number.isFinite(v.valor_total)||v.valor_total<=0||Math.abs(v.valor_total-Math.round(v.valor_total*100)/100)>0.000001)faltas.push('valor total positivo com duas casas')
 if(!v.linhas.length||Math.abs(v.linhas.reduce((n,l)=>n+l.valor,0)-v.valor_total)>0.005)faltas.push('linhas do serviço coerentes com o valor total')
 if(!f||f.versao!=='1.01'||!['1','2','3'].includes(f.opSimpNac)||!['1','2','3'].includes(f.regApTribSN)||!/^[0-9]$/.test(f.regEspTrib)||!['1','2','3','4'].includes(f.tribISSQN)||!/^\d{2}$/.test(f.cstPisCofins)||!['0','1','2','3','4','5','6','7','8','9'].includes(f.tpRetPisCofins))faltas.push('tributação confirmada no snapshot')
 const pct=Number(f?.pTotTribSN?.replace(',','.'));if(!f?.pTotTribSN||!Number.isFinite(pct)||pct<0||pct>100)faltas.push('percentual do Simples entre 0 e 100')
 const e=t.endereco,temEndereco=t.tipo==='PJ'||[e.cep,e.logradouro,e.numero,e.bairro].some(Boolean)
 texto(t.inscricao_municipal,'inscrição municipal do tomador (até 15 caracteres)',15)
 if(digitos(p.telefone).length>20||digitos(t.telefone).length>20)faltas.push('telefone com até 20 dígitos')
 if(temEndereco){if(!/^\d{8}$/.test(digitos(e.cep))||!/^\d{7}$/.test(e.cidade_ibge))faltas.push('CEP e município do tomador');texto(e.logradouro,'logradouro do tomador',255,1);texto(e.numero,'número do endereço do tomador',60,1);texto(e.bairro,'bairro do tomador',60,1);texto(e.complemento,'complemento do tomador',156)}
 if(faltas.length)throw new DadosFiscaisError([...new Set(faltas)])
 const id=idDps(s,o.serie,o.numero),dh=horarioBrasilia(o.em??new Date())
 const contato=[tag('fone',digitos(p.telefone)),tag('email',p.email)]
 const endereco=temEndereco?grupo('end',[grupo('endNac',[tag('cMun',e.cidade_ibge),tag('CEP',digitos(e.cep))]),tag('xLgr',e.logradouro),tag('nro',e.numero),tag('xCpl',e.complemento),tag('xBairro',e.bairro)]):''
 const inf=[tag('tpAmb',o.ambiente==='producao'?'1':'2'),tag('dhEmi',dh),tag('verAplic','Refugio-0.2'),tag('serie',String(Number(o.serie))),tag('nDPS',BigInt(o.numero).toString()),tag('dCompet',v.competencia>dh.slice(0,10)?dh.slice(0,10):v.competencia),tag('tpEmit','1'),leiauteNovo(o.ambiente,dh,o.leiauteNovoDesde)?tag('finNFSe','0'):'',tag('cLocEmi',v.municipio_ibge),
  grupo('prest',[tag('CNPJ',digitos(p.cnpj)),...contato,grupo('regTrib',[tag('opSimpNac',f!.opSimpNac),f!.opSimpNac==='3'?tag('regApTribSN',f!.regApTribSN):'',tag('regEspTrib',f!.regEspTrib)])]),
  grupo('toma',[tag(t.tipo==='PJ'?'CNPJ':'CPF',doc),tag('IM',t.inscricao_municipal),tag('xNome',t.nome),endereco,tag('fone',digitos(t.telefone)),tag('email',t.email)]),
  grupo('serv',[grupo('locPrest',[tag('cLocPrestacao',v.municipio_ibge)]),grupo('cServ',[tag('cTribNac',v.cod_tributacao_nacional),tag('xDescServ',v.descricao),tag('cNBS',v.cod_nbs)]),pedido||complemento?grupo('infoCompl',[tag('xPed',pedido),tag('xInfComp',complemento)]):'']),
  grupo('valores',[grupo('vServPrest',[tag('vServ',v.valor_total.toFixed(2))]),grupo('trib',[grupo('tribMun',[tag('tribISSQN',f!.tribISSQN),tag('tpRetISSQN',v.iss_retido?'2':'1')]),grupo('tribFed',[grupo('piscofins',[tag('CST',f!.cstPisCofins),tag('tpRetPisCofins',f!.tpRetPisCofins)])]),grupo('totTrib',[tag('pTotTribSN',pct.toFixed(2))])])]),
 ].join('')
 return `<?xml version="1.0" encoding="utf-8"?>\n<DPS versao="1.01" xmlns="http://www.sped.fazenda.gov.br/nfse"><infDPS Id="${id}">${inf}</infDPS></DPS>`
}
