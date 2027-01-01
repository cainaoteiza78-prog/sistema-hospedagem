import {montarDpsSnapshot} from '../../api/_lib/nfse/dps'
/**
 * NFS-e padrão nacional: o que falta emitir, o XML da DPS e a chamada à API UniNFe (Unimake).
 * Na demonstração a transmissão é SIMULADA — nada sai deste navegador. Na versão real, o XML
 * montado aqui é enviado pelo servidor, que guarda as credenciais e o certificado do hotel.
 */
import type { DB, Empresa, Endereco, Estadia, Hotel, NotaFiscal, SnapshotNota } from '../data/types'
import { brl, dataBR, digits, noites, uid, hojeISO, cpfValido } from './br'
import {fiscalDoHotel} from './nfse-fiscal'

export interface LinhaNota { estadiaId: string; texto: string; valor: number; quarto: string; hospedes: string[] }

export interface PedidoNota {
  id: string
  empresa: Empresa | null
  tomadorNome: string
  tomadorDoc: string
  tomadorEmail: string
  tomadorEndereco: Endereco
  estadias: Estadia[]
  linhas: LinhaNota[]
  valor: number
  issRetido: boolean
}

const dataReal=(instante:string,fallback:string)=>instante?new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(instante)):fallback

export function montarPedido(db: DB, empresa: Empresa | null, estadias: Estadia[]): PedidoNota {
  const linhas = estadias.map((e) => {
    const n = noites(e.entrada, e.saida)
    const quarto = db.acomodacoes.find((a) => a.id === e.acomodacaoId)?.numero ?? '—'
    const hospedes = e.hospedeIds.map((id) => db.hospedes.find((h) => h.id === id)?.nome ?? '').filter(Boolean)
    const nomes = hospedes.join(', ')
    return {
      estadiaId: e.id, quarto, hospedes,
      texto: `Hospedagem quarto ${quarto}, ${dataBR(dataReal(e.checkinEm,e.entrada))} a ${dataBR(dataReal(e.checkoutEm,e.saida))} (${n} diária${n > 1 ? 's' : ''} de ${brl(e.tarifa)}) - ${nomes}`,
      valor: e.tarifa * n,
    }
  })
  const titular = db.hospedes.find((h) => h.id === estadias[0]?.hospedeIds[0])
  return {
    id: empresa ? `emp-${empresa.id}` : `est-${estadias[0].id}`,
    empresa,
    tomadorNome: empresa ? empresa.razaoSocial : titular?.nome ?? 'Consumidor',
    tomadorDoc: empresa ? empresa.cnpj : titular?.numeroDocumento ?? '',
    tomadorEmail: empresa ? empresa.emailNfe : titular?.email ?? '',
    tomadorEndereco: empresa ? empresa.endereco : titular!.endereco,
    estadias,
    linhas,
    valor: linhas.reduce((s, l) => s + l.valor, 0),
    issRetido: empresa?.retemIss ?? false,
  }
}

/** Estadias encerradas sem nota autorizada: uma nota por empresa, uma por estadia avulsa. */
export function notasPendentes(db: DB): PedidoNota[] {
  const faturadas = new Set(db.notas.filter((n) => n.status !== 'CANCELADA').flatMap((n) => n.estadiaIds))
  const abertas = db.estadias.filter((e) => e.status === 'FINALIZADA' && !faturadas.has(e.id))
  const pedidos: PedidoNota[] = []
  for (const emp of db.empresas) {
    const dela = abertas.filter((e) => e.empresaId === emp.id)
    if (dela.length) pedidos.push(montarPedido(db, emp, dela))
  }
  for (const e of abertas.filter((x) => !x.empresaId)) pedidos.push(montarPedido(db, null, [e]))
  return pedidos
}

/** O que faria a nota ser rejeitada na emissão real. Na demonstração só avisa. */
export function avisosNota(hotel: Hotel, p: PedidoNota): string[] {
  const a: string[] = []
  if (digits(hotel.cnpj).length !== 14) a.push('CNPJ do hotel')
  if (!hotel.inscricaoMunicipal.trim()) a.push('Inscrição municipal do hotel')
  if (!hotel.certificadoA1.trim()) a.push('Certificado digital A1')
  if (p.empresa && digits(p.tomadorDoc).length !== 14) a.push('CNPJ da empresa')
  if (p.empresa && !/^\d{7}$/.test(p.tomadorEndereco.cidadeIbge)) a.push('Endereço da empresa')
  return a
}

const cnpjHotel = (h: Hotel) => digits(h.cnpj).padStart(14, '0')

export function montarDps(hotel: Hotel, p: PedidoNota, numeroDps: string): string {
  return montarDpsSnapshot(snapshotPedido(hotel,p),{serie:hotel.serieDps,numero:numeroDps,ambiente:hotel.ambienteNfse==='PRODUCAO'?'producao':'sandbox'})
}

/** A chamada que o servidor faria à API UniNFe para autorizar a nota e já receber o PDF. */
export function chamadaApi(hotel: Hotel) {
  const producao = hotel.ambienteNfse === 'PRODUCAO'
  return {
    auth: producao ? "{UNIMAKE_AUTH_URL}" : "{UNIMAKE_AUTH_URL}",
    url: `${producao ? '{endereço de produção}' : "{UNIMAKE_API_URL}"}/api/v1/${cnpjHotel(hotel)}/NFSeNacional/AutorizarNFSeComDanfe`,
  }
}

export const PASSOS_EMISSAO = [
  'Montando a declaração de serviço (DPS)',
  'Autenticando na API UniNFe',
  'Enviando para autorização',
  'Recebendo a nota e o PDF',
]

/** Observações que saem em "Informações complementares" da nota */
function infoComplementar(p: PedidoNota) {
  const partes = [`Estadia(s): ${p.estadias.map((e) => e.codigo).join(', ')}.`]
  if (p.empresa?.exigePedidoCompra) partes.push('Pedido de compra: informar no fechamento.')
  if (p.empresa?.observacoesNota.trim()) partes.push(p.empresa.observacoesNota.trim())
  return partes.join(' ')
}

function notaBase(hotel: Hotel, p: PedidoNota, numeroDps: string, chave: string): NotaFiscal {
  return {
    id: uid(),
    numero: numeroDps,
    serie: hotel.serieDps,
    numeroDps,
    chave,
    emitidaEm: new Date().toISOString(),
    empresaId: p.empresa?.id ?? null,
    tomadorNome: p.tomadorNome,
    tomadorDoc: p.tomadorDoc,
    tomadorEmail: p.tomadorEmail,
    tomadorIm: p.empresa?.inscricaoMunicipal ?? '',
    tomadorTelefone: p.empresa?.telefone ?? '',
    tomadorEndereco: p.tomadorEndereco,
    infoComplementar: infoComplementar(p),
    estadiaIds: p.estadias.map((e) => e.id),
    descricao: p.linhas.map((l) => l.texto).join('\n'),
    valor: p.valor,
    issRetido: p.issRetido,
    ambiente: hotel.ambienteNfse,
    status: 'EMITIDA',
    canceladaEm: '',
    motivoCancelamento: '',
    snapshot: snapshotPedido(hotel, p), solicitadaEm: new Date().toISOString(), vencimento: '', pedidoCompra: '',
    xmlDps: montarDps(hotel, p, numeroDps),
  }
}

/** Como a nota vai ficar, antes de emitir: sem número nem chave */
export function previaNota(hotel: Hotel, p: PedidoNota): NotaFiscal {
  return { ...notaBase(hotel, p, hotel.proximoNumeroDps || '1', ''), numero: '' }
}

/** Gera a nota como se a autorização tivesse voltado. Número e chave são fictícios. */
export function autorizarSimulado(hotel: Hotel, p: PedidoNota): NotaFiscal {
  const numeroDps = hotel.proximoNumeroDps || '1'
  const agora = new Date()
  const aamm = String(agora.getFullYear()).slice(2) + String(agora.getMonth() + 1).padStart(2, '0')
  const aleatorio = String(crypto.getRandomValues(new Uint32Array(1))[0]).padStart(10, '0')
  return notaBase(hotel, p, numeroDps, `${hotel.endereco.cidadeIbge}22${cnpjHotel(hotel)}${numeroDps.padStart(13, '0')}${aamm}${aleatorio}`)
}


export function snapshotPedido(h: Hotel, p: PedidoNota, pedidoCompra = '', info = '', agora = hojeISO()): SnapshotNota {
  const end = (e: Endereco) => ({ cep: digits(e.cep), logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, cidade_ibge: e.cidadeIbge, uf: e.uf })
  const competencia = p.estadias.map((e) => dataReal(e.checkoutEm,e.saida)).sort().at(-1) ?? agora
  const venc = new Date(agora + 'T12:00:00Z'); venc.setUTCDate(venc.getUTCDate() + (p.empresa?.prazoVencimentoDias ?? 0))
  return {
    versao: 1,
    fiscal:fiscalDoHotel(h),
    prestador: { razao_social: h.razaoSocial, nome_fantasia: h.nomeFantasia, cnpj: digits(h.cnpj), inscricao_municipal: h.inscricaoMunicipal, regime: h.regime, endereco: end(h.endereco), telefone: digits(h.telefone), email: h.email },
    tomador: { tipo: p.empresa ? 'PJ' : 'PF', nome: p.tomadorNome, documento: p.empresa || cpfValido(p.tomadorDoc) ? digits(p.tomadorDoc) : p.tomadorDoc.toUpperCase(), inscricao_municipal: p.empresa?.inscricaoMunicipal ?? '', inscricao_estadual: p.empresa?.inscricaoEstadual ?? '', email: p.tomadorEmail, telefone: p.empresa ? digits(p.empresa.telefone) : '', endereco: end(p.tomadorEndereco) },
    servico: { item_lc116: h.itemLc116, cod_tributacao_nacional: h.codTributacaoNacional, cod_nbs: h.codNbs, cnae: h.cnae, aliquota_iss: h.aliquotaIss, municipio_ibge: h.endereco.cidadeIbge, competencia, descricao: p.linhas.map((l) => l.texto).join('\n'), linhas: p.estadias.map((e, i) => ({ estadia_id: e.id, codigo: e.codigo, quarto: p.linhas[i].quarto, entrada: dataReal(e.checkinEm,e.entrada), saida: dataReal(e.checkoutEm,e.saida), noites: noites(e.entrada, e.saida), tarifa: e.tarifa, valor: p.linhas[i].valor, hospedes: p.linhas[i].hospedes })), valor_total: p.valor, iss_retido: p.issRetido, pedido_compra: pedidoCompra, info_complementar: info, observacoes_nota: p.empresa?.observacoesNota ?? '' },
    cobranca: { forma: p.empresa?.formaCobranca ?? '', vencimento: p.empresa ? venc.toISOString().slice(0,10) : '', banco: h.banco, agencia: h.agencia, conta: h.conta, chave_pix: h.chavePix },
  }
}
