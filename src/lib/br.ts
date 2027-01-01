/** Utilitários brasileiros: máscaras, validação de CPF/CNPJ, datas, dinheiro e APIs públicas (ViaCEP, BrasilAPI). */

export const digits = (s: string) => (s ?? '').replace(/\D/g, '')

export function maskCpf(v: string) {
  const d = digits(v).slice(0, 11)
  return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2')
}
export function maskCnpj(v: string) {
  const d = digits(v).slice(0, 14)
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}
export function maskCep(v: string) {
  const d = digits(v).slice(0, 8)
  return d.replace(/(\d{5})(\d)/, '$1-$2')
}
export function maskFone(v: string) {
  const d = digits(v).slice(0, 11)
  if (d.length <= 10) return d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2')
  return d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2')
}
export function maskPlaca(v: string) {
  const s = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7)
  return s.length > 3 ? `${s.slice(0, 3)}-${s.slice(3)}` : s
}
/** CPF parcialmente oculto — o que a empresa enxerga (LGPD) */
export function cpfOculto(v: string) {
  const d = digits(v)
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : '—'
}

export function cpfValido(v: string) {
  const d = digits(v)
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const calc = (n: number) => {
    let s = 0
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i)
    const r = (s * 10) % 11
    return r === 10 ? 0 : r
  }
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10])
}

export function cnpjValido(v: string) {
  const d = digits(v)
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  const calc = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const s = pesos.reduce((acc, p, i) => acc + Number(d[i]) * p, 0)
    const r = s % 11
    return r < 2 ? 0 : 11 - r
  }
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13])
}

export function idade(nasc: string, ref = new Date()) {
  if (!nasc) return null
  const n = new Date(nasc + 'T12:00:00Z')
  if (Number.isNaN(n.getTime())) return null
  const [ano,mes,dia]=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(ref).split('-').map(Number)
  let a = ano - n.getUTCFullYear()
  const m = mes - 1 - n.getUTCMonth()
  if (m < 0 || (m === 0 && dia < n.getUTCDate())) a--
  return a
}

export const brl = (n: number) => (n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export function dataBR(iso: string) {
  if (!iso) return '—'
  if(iso.includes('T')) return new Date(iso).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}
export function dataHoraBR(iso: string) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('pt-BR', { timeZone:'America/Sao_Paulo',day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}
export function hojeISO(offsetDias = 0) {
  const data = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const d = new Date(data + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + offsetDias)
  return d.toISOString().slice(0, 10)
}
export function noites(entrada: string, saida: string) {
  const a = new Date(entrada + 'T12:00:00').getTime()
  const b = new Date(saida + 'T12:00:00').getTime()
  return Math.max(1, Math.round((b - a) / 86400000))
}

export function uid() {
  return crypto.randomUUID()
}
/** Código curto de chegada/ficha — sem letras ambíguas (0/O, 1/I) */
export function codigoCurto(n = 6) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (byte) => abc[byte % abc.length]).join('')
}

/* ---------- APIs públicas ---------- */

export interface CepInfo { logradouro: string; bairro: string; cidade: string; uf: string; ibge: string }

export async function buscarCep(cep: string): Promise<CepInfo | null> {
  const d = digits(cep)
  if (d.length !== 8) return null
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d}/json/`)
    const j = await r.json()
    if (j.erro) return null
    return { logradouro: j.logradouro ?? '', bairro: j.bairro ?? '', cidade: j.localidade ?? '', uf: j.uf ?? '', ibge: j.ibge ?? '' }
  } catch {
    return null
  }
}

export interface CnpjInfo {
  razaoSocial: string
  nomeFantasia: string
  cep: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  cidade: string
  uf: string
  ibge: string
  telefone: string
  email: string
  situacao: string
  cnae: string
  simples: boolean | null
}

export async function buscarCnpj(cnpj: string): Promise<CnpjInfo | null> {
  const d = digits(cnpj)
  if (d.length !== 14) return null
  try {
    const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`)
    if (!r.ok) return null
    const j = await r.json()
    return {
      razaoSocial: j.razao_social ?? '',
      nomeFantasia: j.nome_fantasia ?? '',
      cep: j.cep ? maskCep(String(j.cep)) : '',
      logradouro: [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(' '),
      numero: j.numero ?? '',
      complemento: j.complemento ?? '',
      bairro: j.bairro ?? '',
      cidade: j.municipio ?? '',
      uf: j.uf ?? '',
      ibge: j.codigo_municipio_ibge ? String(j.codigo_municipio_ibge) : '',
      telefone: j.ddd_telefone_1 ? maskFone(String(j.ddd_telefone_1)) : '',
      email: (j.email ?? '').toLowerCase(),
      situacao: j.descricao_situacao_cadastral ?? '',
      cnae: j.cnae_fiscal ? String(j.cnae_fiscal) : '',
      simples: typeof j.opcao_pelo_simples === 'boolean' ? j.opcao_pelo_simples : null,
    }
  } catch {
    return null
  }
}
