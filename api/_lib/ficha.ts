import { z } from 'zod'
import type { Dependencias } from './contrato.js'
import { body, bearer, exigirUsuario, HttpError, json } from './http.js'
import { consultar, consumir, falhar, ipHash, comSlots, proximoLimite } from './limite.js'
import { abrirFicha, ficha, token, uuid } from './validacao.js'

export const FICHA_NAO_ENCONTRADA = 'Não encontramos uma reserva com esses dados. Confira ou peça o link à recepção.'
const campos = {
  nome:'nome',nomeSocial:'nome_social',nacionalidade:'nacionalidade',genero:'genero',dataNascimento:'data_nascimento',raca:'raca',deficiencia:'deficiencia',tipoDeficiencia:'tipo_deficiencia',email:'email',telefone:'telefone',paisResidencia:'pais_residencia',responsavelTipoDoc:'responsavel_tipo_doc',responsavelDocumento:'responsavel_documento',responsavelNome:'responsavel_nome',motivoViagem:'motivo_viagem',meioTransporte:'meio_transporte',rg:'rg',rgOrgao:'rg_orgao',profissao:'profissao',veiculoPlaca:'veiculo_placa',veiculoModelo:'veiculo_modelo',ultimaProcedencia:'ultima_procedencia',proximoDestino:'proximo_destino',consentimentoEm:'consentimento_em',consentimentoVersao:'consentimento_versao',
} as const
export function fichaParaSQL(h: z.infer<typeof ficha>) {
  const result: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(campos)) if (k in h) result[v] = h[k as keyof typeof campos]
  if (h.endereco) { const { cidadeIbge, ...resto } = h.endereco; result.endereco = { ...resto, ...(cidadeIbge !== undefined ? { cidade_ibge: cidadeIbge } : {}) } }
  return result
}
async function limiteFicha(r: Request, d: Dependencias) { return consultar(d, 'ficha-ip', r.headers.get('x-real-ip') ?? 'indisponivel', 20, 3600, 3600) }
async function consultaPublica<T>(d: Dependencias, nome: string, args: Record<string, unknown>) {
  try { return await d.rpc<T>(nome, args) } catch (e) {
    if ((e as { code?: string }).code === 'P0002') return null
    throw e
  }
}
export async function handleFichaAbrir(r: Request, d: Dependencias) {
  const a = await body(r, abrirFicha)
  const ip = await limiteFicha(r, d)
  const cpf = 'cpf' in a ? await consultar(d, 'ficha-cpf', a.cpf, 5, 86400, 900) : null
  return comSlots(d, [...(cpf ? [{ k: cpf.k, limite: proximoLimite(cpf.a), janela: 86400 }] : []), { k: ip.k, limite: 20, janela: 3600 }], async () => {
  const resultado = await consultaPublica(d, 'token' in a ? 'ficha_ler' : 'ficha_abrir_cpf', 'token' in a ? { p_token: a.token } : { p_cpf: a.cpf, p_codigo: a.codigo, p_nascimento: a.nascimento || null })
  if (!resultado) {
    if (cpf) await falhar(d, cpf.k, cpf.a, 'cpf')
    await d.rate(ip.k, 'falha', 20, 3600, 3600)
    return json({ error: FICHA_NAO_ENCONTRADA }, 404)
  }
  if (cpf) await d.rate(cpf.k, 'sucesso', 5, 86400, 900)
  return json(resultado)
  })
}
export async function handleFichaSalvar(r: Request, d: Dependencias) {
  const { token: t, hospede } = await body(r, z.object({ token, hospede: ficha, hospedeId: uuid.optional() }).strict())
  const ip = await limiteFicha(r, d)
  return comSlots(d, [{ k: ip.k, limite: 20, janela: 3600 }], async () => {
  let resultado: unknown
  try { resultado = await consultaPublica(d, 'ficha_salvar', { p_token: t, p_dados: fichaParaSQL(hospede) }) } catch (e) {
    const erro = e as Error & { code?: string; campo?: string }
    if (erro.code === 'P0001') throw new HttpError(400, erro.message)
    if (['23514','22007','22008'].includes(erro.code ?? '')) throw new HttpError(400, 'Confira os dados da ficha', erro.campo ? [erro.campo] : ['22007','22008'].includes(erro.code ?? '') ? ['dataNascimento'] : undefined)
    throw e
  }
  if (!resultado) { await d.rate(ip.k, 'falha', 20, 3600, 3600); return json({ error: FICHA_NAO_ENCONTRADA }, 404) }
  return json({ ok: true })
  })
}
export async function handleFichaLink(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d, ['GERENTE','RECEPCAO','EMPRESA','FUNCIONARIO'])
  const { hospedeId } = await body(r, z.object({ hospedeId: uuid }).strict())
  if (p.papel === 'FUNCIONARIO' && hospedeId !== p.hospede_id) throw new HttpError(403, 'Você só pode abrir a sua própria ficha.')
  await consumir(d, 'link', p.id)
  let t: string
  try { t = await d.rpc<string>('gerar_link_ficha', { p_hospede: hospedeId }, bearer(r)) } catch (e) {
    if ((e as { code?: string }).code === '42501') throw new HttpError(p.papel === 'EMPRESA' ? 404 : 403, 'Peça o link da ficha à recepção do hotel.')
    throw e
  }
  await d.auditar(p, 'LINK_FICHA_ACESSO', hospedeId, ipHash(d, r))
  return json({ link: `${d.appUrl.replace(/\/+$/, '')}/#/ficha/${encodeURIComponent(t)}` })
}
export async function handleLeitura(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d, ['GERENTE','RECEPCAO','EMISSOR'])
  const b = await body(r, z.object({ acao: z.enum(['BUSCA_CHEGADA','HOSPEDE_ABERTO','NOTA_ABERTA']), registroId: uuid.nullable() }).strict())
  if (b.acao !== 'NOTA_ABERTA' && p.papel === 'EMISSOR') throw new HttpError(403, 'Você não tem permissão para isso.')
  if (b.acao === 'BUSCA_CHEGADA') await consumir(d, 'busca', p.id)
  await d.rpc('auditar_leitura', { p_acao: b.acao, p_registro: b.registroId }, bearer(r))
  return json({ ok: true })
}
