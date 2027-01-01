import type { Hotel, SnapshotNota } from '../data/types'
import { cnpjValido, digits, hojeISO } from './br'
import { fiscalDoHotel } from './nfse-fiscal'

/** Uma linha da planilha do cliente: período, hóspedes, diária e dias. */
export interface LinhaDireta { de: string; ate: string; hospedes: number; diaria: number; dias: number }
export interface TomadorDireto { cnpj: string; razao_social: string; nome_fantasia?: string; email: string; telefone: string; inscricao_municipal: string; endereco: { cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; cidade_ibge: string; uf: string } }
export interface NotaDiretaDados { tomador: TomadorDireto; linhas: LinhaDireta[]; pedidoCompra: string; info: string; issRetido: boolean }

const centavos = (v: number) => Math.round(v * 100) / 100
export const valorLinha = (l: LinhaDireta) => centavos(l.hospedes * l.dias * centavos(l.diaria))
/** Dias contados como na planilha: 23 a 29 = 7. */
export function diasInclusivos(de: string, ate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate) || ate < de) return 0
  return Math.round((Date.parse(ate + 'T12:00:00Z') - Date.parse(de + 'T12:00:00Z')) / 86_400_000) + 1
}
const brl = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const br = (d: string) => d.split('-').reverse().join('/')
export const textoLinha = (l: LinhaDireta) => `Hospedagem de ${br(l.de)} a ${br(l.ate)}: ${l.hospedes} hóspede${l.hospedes > 1 ? 's' : ''} x ${l.dias} diária${l.dias > 1 ? 's' : ''} de R$ ${brl(centavos(l.diaria))} = R$ ${brl(valorLinha(l))}`

/** Mesmas regras do SQL `snapshot_nota_direta` — usado na demo e nos testes. */
export function pendenciasDireta(h: Hotel, d: NotaDiretaDados, hoje = hojeISO()): string[] {
  const p: string[] = [], t = d.tomador, e = t.endereco
  const falta = (ok: boolean, label: string) => { if (!ok) p.push(label) }
  falta(digits(h.cnpj).length === 14, 'CNPJ do hotel'); falta(!!h.codTributacaoNacional, 'Código de tributação nacional'); falta(/^\d{7}$/.test(h.endereco.cidadeIbge), 'Município do hotel')
  falta(cnpjValido(t.cnpj), 'CNPJ do tomador'); falta(t.razao_social.trim().length >= 2, 'Razão social')
  falta(digits(e.cep).length === 8, 'CEP'); falta(!!e.logradouro.trim(), 'Logradouro'); falta(!!e.numero.trim(), 'Número'); falta(!!e.bairro.trim(), 'Bairro'); falta(/^\d{7}$/.test(e.cidade_ibge), 'Município IBGE')
  falta(d.linhas.length >= 1 && d.linhas.length <= 50, 'Linhas da hospedagem (1 a 50)')
  if (p.length) return p
  if (d.linhas.some((l) => !l.de || !l.ate || l.ate < l.de || l.ate > hoje || !(l.hospedes >= 1 && l.hospedes <= 999 && Number.isInteger(l.hospedes)) || !(l.dias >= 1 && l.dias <= 366 && Number.isInteger(l.dias)) || !(l.diaria > 0 && l.diaria <= 100000)))
    p.push('Linhas: período já encerrado, hóspedes, diária e dias maiores que zero')
  return p
}

export function snapshotNotaDireta(h: Hotel, d: NotaDiretaDados): SnapshotNota {
  const t = d.tomador, e = t.endereco
  return {
    versao: 1, direta: true, fiscal: fiscalDoHotel(h),
    prestador: { razao_social: h.razaoSocial, nome_fantasia: h.nomeFantasia, cnpj: digits(h.cnpj), inscricao_municipal: h.inscricaoMunicipal, regime: h.regime, endereco: { cep: digits(h.endereco.cep), logradouro: h.endereco.logradouro, numero: h.endereco.numero, complemento: h.endereco.complemento, bairro: h.endereco.bairro, cidade: h.endereco.cidade, cidade_ibge: h.endereco.cidadeIbge, uf: h.endereco.uf }, telefone: digits(h.telefone), email: h.email },
    tomador: { tipo: 'PJ', documento: digits(t.cnpj), nome: t.razao_social.trim().slice(0, 150), inscricao_municipal: t.inscricao_municipal.trim().slice(0, 15), inscricao_estadual: '', email: t.email.trim().slice(0, 80), telefone: digits(t.telefone).slice(0, 20), endereco: { ...e, cep: digits(e.cep), uf: e.uf.toUpperCase() } },
    servico: { item_lc116: h.itemLc116, cod_tributacao_nacional: h.codTributacaoNacional, cod_nbs: h.codNbs, cnae: h.cnae, aliquota_iss: h.aliquotaIss, municipio_ibge: h.endereco.cidadeIbge, competencia: d.linhas.map((l) => l.ate).sort().at(-1) ?? '', descricao: d.linhas.map(textoLinha).join('\n'), linhas: d.linhas.map((l) => ({ estadia_id: '', codigo: '', quarto: '', entrada: l.de, saida: l.ate, noites: l.dias, tarifa: centavos(l.diaria), valor: valorLinha(l), hospedes: [], quantidade: l.hospedes })), valor_total: centavos(d.linhas.reduce((s, l) => s + valorLinha(l), 0)), iss_retido: d.issRetido, pedido_compra: d.pedidoCompra.trim().slice(0, 60), info_complementar: d.info.slice(0, 2000), observacoes_nota: '' },
    cobranca: { forma: '', vencimento: '', banco: h.banco, agencia: h.agencia, conta: h.conta, chave_pix: h.chavePix },
  }
}
