import { timingSafeEqual } from 'node:crypto'
import type { ZodType } from 'zod'
import type { Papel } from '../../src/data/repo/contrato.js'
import type { Dependencias, Perfil } from './contrato.js'
import { logSeguro } from './log.js'

export class HttpError extends Error { constructor(public status: number, mensagem: string, public campos?: string[]) { super(mensagem) } }
export const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
export function bearer(r: Request) { return /^Bearer ([^\s]+)$/i.exec(r.headers.get('authorization') ?? '')?.[1] ?? '' }
export async function exigirUsuario(r: Request, d: Dependencias, papeis?: Papel[]): Promise<Perfil> {
  const jwt = bearer(r), p = jwt ? await d.perfil(jwt) : null
  if (!p?.ativo) throw new HttpError(401, 'Acesso inválido. Entre novamente.')
  if(p.papel==='GERENTE'&&p.mfaPendente) throw new HttpError(403,'Confirme o código do segundo fator para continuar.')
  if (papeis && !papeis.includes(p.papel)) throw new HttpError(403, 'Você não tem permissão para isso.')
  return p
}
export function conferirRequest(r: Request, appUrl: string, metodo = 'POST') {
  if (r.method !== metodo) throw new HttpError(405, `Use ${metodo}.`)
  if (new URL(r.url).search) throw new HttpError(400, 'Envie os dados no corpo da requisição.')
  const origin = r.headers.get('origin')
  if (origin && origin !== new URL(appUrl).origin) throw new HttpError(403, 'Origem não permitida.')
}
export async function body<T>(r: Request, schema: ZodType<T>): Promise<T> {
  if (Number(r.headers.get('content-length')) > 50_000) throw new HttpError(413, 'Requisição grande demais.')
  const texto = await r.text()
  if (Buffer.byteLength(texto) > 50_000) throw new HttpError(413, 'Requisição grande demais.')
  let b: unknown
  try { b = JSON.parse(texto) } catch { throw new HttpError(400, 'Dados inválidos.') }
  const p = schema.safeParse(b)
  if (!p.success) throw new HttpError(400, 'Confira os campos informados.', [...new Set(p.error.issues.map(i => i.path.join('.') || 'body'))])
  return p.data
}
export function iguais(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
export async function guarded(rota: string, fn: () => Promise<Response>) {
  const inicio = Date.now()
  let resposta: Response
  try { resposta = await fn() } catch (e) {
    resposta = e instanceof HttpError ? json({ error: e.message, ...(e.campos ? { campos: e.campos } : {}) }, e.status) : json({ error: 'Não foi possível concluir. Tente novamente.' }, 500)
  }
  logSeguro({ rota, status: resposta.status, duracaoMs: Date.now() - inicio })
  return resposta
}
