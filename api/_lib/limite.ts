import { createHmac, randomUUID } from 'node:crypto'
import type { Dependencias, Rate } from './contrato.js'
import { logSeguro } from './log.js'
import { HttpError } from './http.js'

export function conferirPeppers(password: string, hash: string) {
  if (password.length < 32 || hash.length < 32 || password === hash) throw new Error('Peppers distintas com pelo menos 32 caracteres são obrigatórias.')
}
export function chave(d: Dependencias, tipo: string, valor: string) {
  conferirPeppers(d.passwordPepper, d.hashPepper)
  return `${tipo}:${createHmac('sha256', d.hashPepper).update(valor).digest('hex')}`
}
export const ipHash = (d: Dependencias, r: Request) => chave(d, 'ip', r.headers.get('x-real-ip') ?? 'indisponivel').slice(3)
export async function consultar(d: Dependencias, tipo: string, valor: string, limite: number, janela: number, bloqueio: number) {
  const k = chave(d, tipo, valor), a = await d.rate(k, 'consultar', limite, janela, bloqueio)
  verificar(a, tipo === 'login' || tipo === 'login-ip')
  return { k, a }
}
export function verificar(a: Rate, login = false) {
  if (a.bloqueado) {
    const minutos = Math.max(1, Math.ceil((Date.parse(a.bloqueado_ate ?? '') - Date.now()) / 60_000) || 1)
    throw new HttpError(429, login ? `Muitas tentativas. Tente de novo em ${minutos} minutos ou peça ao gerente para liberar seu acesso.` : `Muitas tentativas. Tente novamente em ${minutos} minutos.`)
  }
}
export async function falhar(d: Dependencias, k: string, a: Rate, tipo: 'login' | 'cpf') {
  if (tipo === 'login') return d.rate(k, 'falha', 10, 900, 900)
  const proximo = (Math.floor(a.falhas / 5) + 1) * 5
  const segundos = proximo === 5 ? 900 : proximo >= 15 ? 86400 : 3600
  return d.rate(k, 'falha', proximo, 86400, segundos)
}
export async function consumir(d: Dependencias, tipo: 'link' | 'busca', usuario: string) {
  const limite = tipo === 'link' ? 30 : 60, janela = tipo === 'link' ? 3600 : 600
  const { k } = await consultar(d, tipo, usuario, limite, janela, janela)
  // A operação que atinge o teto é permitida; a seguinte recebe 429.
  const a = await d.rate(k, 'falha', limite, janela, janela)
  if (a.contabilizada === false) verificar(a)
}

export const proximoLimite = (a: Rate) => (Math.floor(a.falhas / 5) + 1) * 5
export async function comSlots<T>(d: Dependencias, politicas: { k: string; limite: number; janela: number }[], verificarDados: () => Promise<T>, login = false): Promise<T> {
  const id = randomUUID(), obtidas: string[] = []
  try {
    for (const p of politicas) {
      const permitido = await d.rpc<boolean>('limite_reservar', { p_chave: p.k, p_id: id, p_limite: p.limite, p_janela_segundos: p.janela })
      if (!permitido) throw new HttpError(429, login ? 'Muitas tentativas. Tente de novo em 1 minuto ou peça ao gerente para liberar seu acesso.' : 'Muitas tentativas. Tente novamente em 1 minuto.')
      obtidas.push(p.k)
    }
    return await verificarDados()
  } finally {
    for (const k of obtidas) {
      try { await d.rpc('limite_liberar', { p_chave: k, p_id: id }) }
      catch { logSeguro({ rota: 'limite/liberar', status: 500, duracaoMs: 0 }) }
    }
  }
}
