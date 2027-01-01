import { cnpjValido, digits } from './br'
import { diasInclusivos } from './nota-direta'

/** Linha lida da planilha, já no formato do formulário (texto, como o usuário digitaria). */
export interface LinhaLida { de: string; ate: string; hospedes: string; diaria: string; dias: string }
export interface PlanilhaLida { linhas: LinhaLida[]; avisos: string[] }

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/* ---------- Cartão CNPJ (texto extraído do PDF) ---------- */

/** Primeiro CNPJ válido do texto (no cartão é o "NÚMERO DE INSCRIÇÃO"). */
export function cnpjDoTexto(texto: string): string {
  for (const m of texto.matchAll(/\d{2}\.?\d{3}\.?\d{3}\s*\/?\s*\d{4}\s*-?\s*\d{2}/g)) { const d = digits(m[0]); if (d.length === 14 && cnpjValido(d)) return d }
  return ''
}
/** E-mail do cartão ("ENDEREÇO ELETRÔNICO"), que a consulta pública muitas vezes não traz. */
export function emailDoTexto(texto: string): string {
  return (texto.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0] ?? '').toLowerCase()
}

/** Dados do cartão CNPJ ("Comprovante de Inscrição e de Situação Cadastral"), lidos rótulo a rótulo. */
export interface CartaoCnpj {
  cnpj: string; razaoSocial: string; nomeFantasia: string
  logradouro: string; numero: string; complemento: string; cep: string; bairro: string; cidade: string; uf: string
  email: string; telefone: string; situacao: string
}
const ROTULOS: [keyof CartaoCnpj | null, string][] = [
  [null, 'DATA DE ABERTURA'], ['razaoSocial', 'NOME EMPRESARIAL'], ['nomeFantasia', 'TITULO DO ESTABELECIMENTO \\(NOME DE FANTASIA\\)'], [null, 'PORTE'],
  [null, 'CODIGO E DESCRICAO DA ATIVIDADE'], ['logradouro', 'LOGRADOURO'], ['numero', 'NUMERO'], ['complemento', 'COMPLEMENTO'], ['cep', 'CEP'],
  ['bairro', 'BAIRRO/DISTRITO'], ['cidade', 'MUNICIPIO'], ['uf', 'UF'], ['email', 'ENDERECO ELETRONICO'], ['telefone', 'TELEFONE'],
  [null, 'ENTE FEDERATIVO'], ['situacao', 'SITUACAO CADASTRAL'], [null, 'DATA DA SITUACAO CADASTRAL'],
]
export function dadosDoCartao(texto: string): CartaoCnpj {
  // Sem acento e em maiúsculas para achar os rótulos; os valores saem do mesmo texto (o cartão já é todo maiúsculo).
  const t = texto.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toUpperCase()
  // Os rótulos vêm sempre nesta ordem; procurar cada um depois do anterior evita confundir "NÚMERO" com "NÚMERO DE INSCRIÇÃO".
  const achados: { campo: keyof CartaoCnpj | null; ini: number; pos: number }[] = []
  let de = 0
  for (const [campo, r] of ROTULOS) {
    const re = new RegExp(`(?:^| )${r}(?= )`, 'g'); re.lastIndex = de
    const m = re.exec(t); if (!m) continue
    achados.push({ campo, pos: m.index, ini: m.index + m[0].length }); de = m.index + m[0].length
  }
  const d: CartaoCnpj = { cnpj: cnpjDoTexto(texto), razaoSocial: '', nomeFantasia: '', logradouro: '', numero: '', complemento: '', cep: '', bairro: '', cidade: '', uf: '', email: '', telefone: '', situacao: '' }
  achados.forEach((a, i) => {
    if (!a.campo || a.campo === 'cnpj') return
    const v = t.slice(a.ini, achados[i + 1]?.pos ?? t.length).trim()
    d[a.campo] = /^\*+$/.test(v) ? '' : v
  })
  d.email = emailDoTexto(d.email) || emailDoTexto(texto)
  d.uf = /^[A-Z]{2}$/.test(d.uf) ? d.uf : ''
  d.cep = digits(d.cep).length === 8 ? digits(d.cep).replace(/^(\d{5})/, '$1-') : ''
  if (d.situacao) d.situacao = d.situacao.split(' ')[0]
  return d
}

/* ---------- Planilha (Excel ou CSV) ---------- */

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const mesDe = (s: string) => { const t = sem(s).replace(/\.$/, ''); if (t.length < 3) return 0; const i = MESES.findIndex((m) => m.startsWith(t.slice(0, 3))); return i + 1 }
const iso = (a: number, m: number, d: number) => { const x = new Date(Date.UTC(a, m - 1, d)); return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : '' }
/** Ano não escrito: o mais recente em que a data já passou (planilha de hospedagem encerrada). */
const anoProvavel = (m: number, d: number, hoje: string) => { const a = Number(hoje.slice(0, 4)); const x = iso(a, m, d); return x && x <= hoje ? a : a - 1 }
const ano2 = (a: string) => (a.length === 2 ? 2000 + Number(a) : Number(a))

/** Período em texto: "23 a 29 novembro", "23 a 29 de nov", "28/11 a 02/12", "23/11/2026 a 29/11/2026", "28 nov a 2 dez". */
export function periodoDoTexto(v: unknown, hoje: string): { de: string; ate: string } | null {
  if (v instanceof Date) { const d = v.toISOString().slice(0, 10); return { de: d, ate: d } }
  const t = sem(String(v ?? '')).replace(/\s+/g, ' ')
  if (!t) return null
  const partes = t.split(/\s+(?:a|ate|-|–|—|\/\s)\s+/)
  if (partes.length !== 2) return null
  const [p1, p2] = partes
  const num = (s: string) => s.match(/^(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?)?(?:\s+(?:de\s+)?([a-z.]+)(?:\s+(?:de\s+)?(\d{4}))?)?$/)
  const a = num(p1.trim()), b = num(p2.trim())
  if (!a || !b) return null
  const mesB = b[2] ? Number(b[2]) : b[4] ? mesDe(b[4]) : 0
  const mesA = a[2] ? Number(a[2]) : a[4] ? mesDe(a[4]) : mesB
  if (!mesA || !mesB) return null
  const dA = Number(a[1]), dB = Number(b[1])
  const anoB = b[3] ? ano2(b[3]) : b[5] ? Number(b[5]) : anoProvavel(mesB, dB, hoje)
  const anoA = a[3] ? ano2(a[3]) : a[5] ? Number(a[5]) : mesA > mesB ? anoB - 1 : anoB
  const de = iso(anoA, mesA, dA), ate = iso(anoB, mesB, dB)
  return de && ate && de <= ate ? { de, ate } : null
}

/** "R$ 1.260,00", "180", 180.5 → número; texto vazio/inválido → NaN. */
export function valorDoTexto(v: unknown): number {
  if (typeof v === 'number') return v
  let s = String(v ?? '').replace(/[^\d,.-]/g, '')
  if (!s) return NaN
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  return Number(s)
}
const brl = (n: number) => n.toFixed(2).replace('.', ',')

type Coluna = 'periodo' | 'hospedes' | 'diaria' | 'dias'
function cabecalho(row: unknown[]): Partial<Record<Coluna, number>> | null {
  const c: Partial<Record<Coluna, number>> = {}
  row.forEach((v, i) => {
    const t = sem(String(v ?? ''))
    if (!t) return
    if (c.periodo === undefined && /^(data|datas|periodo|estadia|hospedagem)/.test(t)) c.periodo = i
    else if (c.hospedes === undefined && /^(hosped|pessoas|qtd|quantidade)/.test(t)) c.hospedes = i
    else if (c.dias === undefined && /^(dias|diarias|noites)$/.test(t)) c.dias = i
    else if (c.diaria === undefined && /^(reais|diaria|valor|tarifa|preco)/.test(t) && !/total/.test(t)) c.diaria = i
  })
  return c.periodo !== undefined && c.hospedes !== undefined && c.diaria !== undefined ? c : null
}

/** Lê as linhas da planilha do cliente. A coluna "Dias", se existir, prevalece sobre o período. */
export function linhasDaPlanilha(rows: unknown[][], hoje: string): PlanilhaLida {
  const avisos: string[] = [], linhas: LinhaLida[] = []
  const i0 = rows.findIndex((r) => cabecalho(r))
  if (i0 < 0) return { linhas, avisos: ['Não achei o cabeçalho da planilha (colunas Datas, Hóspedes e Reais/Diária).'] }
  const c = cabecalho(rows[i0])!
  for (const [k, r] of rows.slice(i0 + 1).entries()) {
    const n = i0 + k + 2
    if (r.every((v) => String(v ?? '').trim() === '')) continue
    if (r.some((v) => /^total/.test(sem(String(v ?? ''))))) continue
    const per = periodoDoTexto(r[c.periodo!], hoje), hosp = valorDoTexto(r[c.hospedes!]), diaria = valorDoTexto(r[c.diaria!])
    const dias = c.dias !== undefined ? valorDoTexto(r[c.dias]) : NaN
    if (!per || !(hosp >= 1) || !(diaria > 0)) { avisos.push(`Linha ${n} da planilha não foi entendida; confira e digite à mão.`); continue }
    const d = Number.isFinite(dias) && dias >= 1 ? Math.round(dias) : diasInclusivos(per.de, per.ate)
    linhas.push({ de: per.de, ate: per.ate, hospedes: String(Math.round(hosp)), diaria: brl(diaria), dias: String(d) })
  }
  if (!linhas.length && !avisos.length) avisos.push('A planilha não tem linhas de hospedagem.')
  return { linhas, avisos }
}

/** CSV simples (vírgula ou ponto e vírgula, aspas). */
export function lerCsv(texto: string): string[][] {
  const sep = (texto.split('\n')[0].match(/;/g)?.length ?? 0) >= (texto.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []; let row: string[] = [], campo = '', aspas = false
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]
    if (aspas) { if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++ } else if (ch === '"') aspas = false; else campo += ch }
    else if (ch === '"') aspas = true
    else if (ch === sep) { row.push(campo); campo = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && texto[i + 1] === '\n') i++; row.push(campo); rows.push(row); row = []; campo = '' }
    else campo += ch
  }
  if (campo || row.length) { row.push(campo); rows.push(row) }
  return rows
}

/* ---------- Excel (.xlsx) sem biblioteca de planilha: zip + XML da 1ª aba ---------- */

const ent = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&')
const textos = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => ent(m[1])).join('')
const colunaIdx = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1 }

/** Recebe os arquivos do zip (nome → texto) e devolve as linhas da primeira aba. */
export function linhasDoXlsx(arquivos: Record<string, string>): unknown[][] {
  const wb = arquivos['xl/workbook.xml'] ?? '', rels = arquivos['xl/_rels/workbook.xml.rels'] ?? ''
  const rid = wb.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1]
  const alvo = rid ? rels.match(new RegExp(`<Relationship\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`))?.[1] ?? rels.match(new RegExp(`<Relationship\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`))?.[1] : undefined
  const caminho = alvo ? (alvo.startsWith('/') ? alvo.slice(1) : 'xl/' + alvo.replace(/^\.\//, '')) : 'xl/worksheets/sheet1.xml'
  const sheet = arquivos[caminho] ?? arquivos['xl/worksheets/sheet1.xml']
  if (!sheet) throw new Error('Planilha sem abas.')
  const compartilhadas = [...(arquivos['xl/sharedStrings.xml'] ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]))
  const rows: unknown[][] = []
  for (const r of sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const linha: unknown[] = []
    for (const c of (r[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], corpo = c[2] ?? '', ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1], tipo = attrs.match(/\bt="([^"]+)"/)?.[1]
      const v = corpo.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      const valor = tipo === 's' ? compartilhadas[Number(v)] ?? '' : tipo === 'inlineStr' ? textos(corpo) : tipo === 'str' || tipo === 'e' ? ent(v ?? '') : tipo === 'b' ? v === '1' : v !== undefined && v !== '' ? Number(v) : ''
      linha[ref ? colunaIdx(ref) : linha.length] = valor
    }
    rows.push(Array.from(linha, (v) => v ?? ''))
  }
  return rows
}
