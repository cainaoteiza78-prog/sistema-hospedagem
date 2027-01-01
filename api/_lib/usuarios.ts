import { z } from 'zod'
import type { Dependencias } from './contrato.js'
import { accessLinkUrl, authPassword } from './auth.js'
import { body, exigirUsuario, HttpError, json } from './http.js'
import { chave, consumir, ipHash } from './limite.js'
import { email, senha, texto, usuario, uuid } from './validacao.js'

export const convite = z.object({ nome: texto().min(2), email, papel: z.enum(['GERENTE','RECEPCAO','EMPRESA','EMISSOR']), empresaId: uuid.nullable() }).strict().refine(i => (i.papel === 'EMPRESA') === (i.empresaId !== null), { path: ['empresaId'] })
export async function handleConvidar(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d, ['GERENTE'])
  const b = await body(r, convite)
  await consumir(d, 'link', p.id)
  if(await d.conta(b.email))throw new HttpError(409,'Este e-mail já tem acesso.')
  if (b.empresaId && await d.contar('EMPRESA', b.empresaId) >= 10) throw new HttpError(409, 'A empresa já tem 10 usuários ativos.')
  const id = await d.criarUsuario(b.email)
  try {
    await d.inserirPerfil({ id, nome: b.nome, email: b.email, papel: b.papel, empresa_id: b.empresaId }, p.id)
    const link = accessLinkUrl(d.appUrl, await d.magicToken(b.email))
    await d.auditar(p, 'USUARIO_CONVIDADO', id, ipHash(d, r))
    return json({ link })
  } catch (e) { await d.apagarUsuario(id);if((e as {code?:string}).code==='23505')throw new HttpError(409,'Este e-mail já tem acesso.');throw e }
}
export async function handleUsuario(r: Request, d: Dependencias, acao: 'link' | 'desativar' | 'reativar') {
  const p = await exigirUsuario(r, d, ['GERENTE'])
  const { usuarioId } = await body(r, z.object({ usuarioId: uuid }).strict())
  const alvo = await d.alvo(usuarioId)
  if (!alvo) throw new HttpError(404, 'Usuário não encontrado.')
  if (acao !== 'desativar') await consumir(d, 'link', p.id)
  if (acao === 'desativar') {
    if (alvo.id === p.id || alvo.papel === 'GERENTE' && alvo.ativo && await d.contar('GERENTE') <= 1) throw new HttpError(409, 'Não dá para desativar a si mesmo nem o último gerente.')
    await d.ativo(alvo.id, false)
    try { await d.banir(alvo.id, true) } catch (e) { await d.ativo(alvo.id, alvo.ativo); throw e }
    await d.auditar(p, 'USUARIO_DESATIVADO', alvo.id, ipHash(d, r))
    return json({ ok: true })
  }
  if (acao === 'reativar') {
    if (alvo.empresa_id && !alvo.ativo && await d.contar('EMPRESA', alvo.empresa_id) >= 10) throw new HttpError(409, 'A empresa já tem 10 usuários ativos.')
    await d.ativo(alvo.id, true)
    try { await d.banir(alvo.id, false) } catch (e) { await d.ativo(alvo.id, alvo.ativo); throw e }
  } else if (!alvo.ativo) throw new HttpError(409, 'Reative o usuário antes de gerar o link.')
  const link = accessLinkUrl(d.appUrl, await d.magicToken(alvo.email))
  await d.auditar(p, acao === 'reativar' ? 'USUARIO_REATIVADO' : 'LINK_ACESSO_GERADO', alvo.id, ipHash(d, r))
  return json({ link })
}

export async function handleDesbloquear(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d, ['GERENTE'])
  const { usuarioId } = await body(r, z.object({ usuarioId: uuid }).strict())
  if (!await d.alvo(usuarioId)) throw new HttpError(404, 'Usuário não encontrado.')
  await d.limparRate(chave(d, 'login', usuarioId))
  await d.auditar(p, 'USUARIO_DESBLOQUEADO', usuarioId, ipHash(d, r))
  return json({ ok: true })
}
export async function handleBloqueios(r: Request, d: Dependencias) {
  await exigirUsuario(r, d, ['GERENTE'])
  const { usuarioIds } = await body(r, z.object({ usuarioIds: z.array(uuid).max(200) }).strict())
  const ids = new Map(usuarioIds.map(id => [chave(d, 'login', id), id]))
  const bloqueios = await d.bloqueios([...ids.keys()])
  return json(bloqueios.map(b => ({ usuarioId: ids.get(b.chave), bloqueadoAte: b.bloqueado_ate })))
}

export async function handleRecuperarMfa(r:Request,d:Dependencias) {
  const p=await exigirUsuario(r,d,['GERENTE'])
  const {usuarioId}=await body(r,z.object({usuarioId:uuid}).strict())
  const alvo=await d.alvo(usuarioId)
  if(!alvo?.ativo||alvo.papel!=='GERENTE'||usuarioId===p.id) throw new HttpError(403,'A recuperação deve ser feita por outro gerente ativo.')
  await consumir(d,'link',p.id)
  await d.removerMfa(usuarioId)
  await d.auditar(p,'MFA_RECUPERADO',usuarioId,ipHash(d,r))
  return json({ok:true})
}

// Criação direta pelo gerente: nome de usuário + senha, sem e-mail nem link (pedido do dono, 26/11/2026).
// O Auth exige um e-mail; usa-se um endereço interno que nunca recebe mensagem.
export const emailInterno = (u: string) => `${u}@usuarios.refugio.invalid`
const novoUsuario = z.object({ nome: texto().min(2), usuario, senha, papel: z.enum(['GERENTE','RECEPCAO','EMPRESA','EMISSOR']), empresaId: uuid.nullable() }).strict().refine(i => (i.papel === 'EMPRESA') === (i.empresaId !== null), { path: ['empresaId'] })
export async function handleCriarUsuario(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d, ['GERENTE'])
  const b = await body(r, novoUsuario)
  await consumir(d, 'link', p.id)
  if (b.senha.toLowerCase() === b.usuario) throw new HttpError(400, 'A senha deve ser diferente do nome de usuário.')
  if (await d.contaPorUsuario(b.usuario)) throw new HttpError(409, 'Este nome de usuário já existe.')
  if (b.empresaId && await d.contar('EMPRESA', b.empresaId) >= 10) throw new HttpError(409, 'A empresa já tem 10 usuários ativos.')
  const id = await d.criarUsuario(emailInterno(b.usuario))
  try {
    await d.atualizarSenha(id, authPassword(id, b.senha, d.passwordPepper))
    await d.inserirPerfil({ id, nome: b.nome, email: emailInterno(b.usuario), usuario: b.usuario, papel: b.papel, empresa_id: b.empresaId }, p.id)
    await d.marcarSenha(id)
    await d.auditar(p, 'USUARIO_CRIADO', id, ipHash(d, r))
    return json({ ok: true, id })
  } catch (e) { await d.apagarUsuario(id); if ((e as { code?: string }).code === '23505') throw new HttpError(409, 'Este nome de usuário já existe.'); throw e }
}
export async function handleTrocarSenha(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d, ['GERENTE'])
  const b = await body(r, z.object({ usuarioId: uuid, senha }).strict())
  const alvo = await d.alvo(b.usuarioId)
  if (!alvo) throw new HttpError(404, 'Usuário não encontrado.')
  if (alvo.usuario && b.senha.toLowerCase() === alvo.usuario) throw new HttpError(400, 'A senha deve ser diferente do nome de usuário.')
  await consumir(d, 'link', p.id)
  await d.atualizarSenha(alvo.id, authPassword(alvo.id, b.senha, d.passwordPepper))
  await d.marcarSenha(alvo.id)
  await d.limparRate(chave(d, 'login', alvo.id))
  await d.auditar(p, 'SENHA_REDEFINIDA', alvo.id, ipHash(d, r))
  return json({ ok: true })
}
