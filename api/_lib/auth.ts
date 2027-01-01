import { createHmac } from 'node:crypto'
import { z } from 'zod'
import type { Dependencias } from './contrato.js'
import { body, exigirUsuario, HttpError, json } from './http.js'
import { chave, consultar, falhar, ipHash, comSlots } from './limite.js'
import { senha } from './validacao.js'

const USUARIO = /^[a-z0-9][a-z0-9._-]{2,29}$/
// Conta inexistente ainda faz o mesmo trabalho (hash + Auth), para não revelar quais usuários existem.
const EMAIL_INEXISTENTE = 'inexistente@usuarios.refugio.invalid'

export const authPassword = (id: string, password: string, pepper: string) => {
  if (pepper.length < 32) throw new Error('PASSWORD_PEPPER obrigatória.')
  return createHmac('sha256', pepper).update(`${id}:${password}`).digest('base64url')
}
export const accessLinkUrl = (url: string, t: string) => `${url.replace(/\/+$/, '')}/#/primeiro-acesso?t=${encodeURIComponent(t)}`
export async function handleEntrar(r: Request, d: Dependencias) {
  // Aceita o nome de usuário (padrão) ou, por compatibilidade, o e-mail da conta.
  const ident = z.string().trim().toLowerCase().min(1).max(254)
  const entrada = await body(r, z.union([z.object({ usuario: ident, senha }).strict(), z.object({ email: ident, senha }).strict()]))
  const b = { usuario: 'usuario' in entrada ? entrada.usuario : entrada.email, senha: entrada.senha }
  const ip = r.headers.get('x-real-ip') ?? 'indisponivel'
  const ipRate = await consultar(d, 'login-ip', ip, 30, 900, 900)
  const p = b.usuario.includes('@') ? await d.conta(b.usuario) : USUARIO.test(b.usuario) ? await d.contaPorUsuario(b.usuario) : null
  const conta = await consultar(d, 'login', p?.id ?? b.usuario, 10, 900, 900)
  return comSlots(d, [{ k: conta.k, limite: 10, janela: 900 }, { k: ipRate.k, limite: 30, janela: 900 }], async () => {
  // Mesmo trabalho criptográfico e chamada Auth para contas ausentes/inativas.
  const tokens = await d.login(p?.email ?? EMAIL_INEXISTENTE, authPassword(p?.id ?? '00000000-0000-0000-0000-000000000000', b.senha, d.passwordPepper))
  if (!p?.ativo || !p.senha_definida || !tokens) {
    await falhar(d, conta.k, conta.a, 'login')
    await d.rate(ipRate.k, 'falha', 30, 900, 900)
    throw new HttpError(401, 'Usuário ou senha incorretos.')
  }
  await d.rate(conta.k, 'sucesso', 10, 900, 900)
  await d.auditar(p, 'LOGIN', p.id, ipHash(d, r))
  return json(tokens)
  }, true)
}
export async function handleSenha(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d)
  const b = await body(r, z.object({ senha }).strict())
  if (b.senha.toLowerCase() === p.email.toLowerCase()) throw new HttpError(400, 'A senha deve ser diferente do e-mail.')
  await d.atualizarSenha(p.id, authPassword(p.id, b.senha, d.passwordPepper))
  await d.marcarSenha(p.id)
  await d.limparRate(chave(d, 'login', p.id))
  await d.auditar(p, 'SENHA_DEFINIDA', p.id, ipHash(d, r))
  return json({ ok: true })
}

// Troca da própria senha (Minha conta): confirma usuário + senha atual antes de gravar a nova.
// Erros contam no mesmo limite do login, para não virar atalho de adivinhação.
export async function handleTrocarMinhaSenha(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d)
  const b = await body(r, z.object({ usuario: z.string().trim().toLowerCase().min(1).max(254), senhaAtual: z.string().min(1).max(72), senhaNova: senha }).strict())
  const conta = await consultar(d, 'login', p.id, 10, 900, 900)
  const tokens = b.usuario === (p.usuario ?? p.email).toLowerCase() ? await d.login(p.email, authPassword(p.id, b.senhaAtual, d.passwordPepper)) : null
  if (!tokens) { await falhar(d, conta.k, conta.a, 'login'); throw new HttpError(401, 'Usuário ou senha atual incorretos.') }
  if (b.senhaNova === b.senhaAtual) throw new HttpError(400, 'A senha nova deve ser diferente da atual.')
  if (b.senhaNova.toLowerCase() === b.usuario) throw new HttpError(400, 'A senha deve ser diferente do nome de usuário.')
  await d.atualizarSenha(p.id, authPassword(p.id, b.senhaNova, d.passwordPepper))
  await d.limparRate(conta.k)
  await d.auditar(p, 'SENHA_TROCADA', p.id, ipHash(d, r))
  return json({ ok: true })
}
