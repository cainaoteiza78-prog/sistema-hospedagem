import { randomInt } from 'node:crypto'
import { z } from 'zod'
import type { Dependencias, Perfil } from './contrato.js'
import { authPassword } from './auth.js'
import { body, exigirUsuario, HttpError, json } from './http.js'
import { chave, consumir, ipHash } from './limite.js'
import { emailInterno } from './usuarios.js'
import { uuid } from './validacao.js'

// Acesso automático (pedido do dono, 26/11/2026): empresa entra com o CNPJ; funcionário com o CPF (ou passaporte).
// A senha é gerada aqui e mostrada uma vez para a recepção passar à pessoa.
const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789'
export const gerarSenha = (n = 8) => Array.from({ length: n }, () => ALFABETO[randomInt(ALFABETO.length)]).join('')
export function usuarioDoDocumento(tipo: string, numero: string): string {
  const base = tipo === 'CPF' || tipo === 'CNPJ' ? numero.replace(/\D/g, '') : numero.toLowerCase().replace(/[^a-z0-9]/g, '')
  const u = base.length >= 3 ? base : `p${base}`.padEnd(3, '0')
  return u.slice(0, 30)
}

const alvo = z.union([z.object({ tipo: z.literal('EMPRESA'), empresaId: uuid }).strict(), z.object({ tipo: z.literal('FUNCIONARIO'), hospedeId: uuid }).strict(), z.object({ tipo: z.literal('FUNCIONARIO'), vinculoId: uuid }).strict()])

async function nomeLivre(d: Dependencias, desejado: string, dono: (p: Perfil) => boolean) {
  for (let i = 1; i <= 9; i++) {
    const u = i === 1 ? desejado : `${desejado.slice(0, 27)}-${i}`
    const p = await d.contaPorUsuario(u)
    if (!p || dono(p)) return { usuario: u, existente: p }
  }
  throw new HttpError(409, 'Não foi possível escolher um nome de usuário livre. Crie o acesso em Usuários.')
}

async function exigirPermissao(d: Dependencias, p: Perfil, tipo: 'EMPRESA' | 'FUNCIONARIO', hospedeId: string | null) {
  if (p.papel === 'GERENTE' || p.papel === 'RECEPCAO') return
  if (p.papel === 'EMPRESA' && tipo === 'FUNCIONARIO' && hospedeId && p.empresa_id && await d.vinculoAtivo(p.empresa_id, hospedeId)) return
  throw new HttpError(403, 'Você não tem permissão para isso.')
}

export async function handleCriarAcesso(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d, ['GERENTE', 'RECEPCAO', 'EMPRESA'])
  const b = await body(r, alvo)
  if (b.tipo === 'EMPRESA') {
    await exigirPermissao(d, p, 'EMPRESA', null)
    const emp = await d.empresaParaAcesso(b.empresaId)
    if (!emp) throw new HttpError(404, 'Empresa não encontrada.')
    const atual = await d.perfilLoginEmpresa(b.empresaId)
    if (atual) return json({ usuario: atual.usuario, existente: true, perfilId: atual.id })
    await consumir(d, 'link', p.id)
    const { usuario } = await nomeLivre(d, usuarioDoDocumento('CNPJ', emp.cnpj), () => false)
    return json(await criar(d, r, p, { nome: emp.nome, usuario, papel: 'EMPRESA', empresa_id: emp.id, hospede_id: null }))
  }
  const hospedeId = 'hospedeId' in b ? b.hospedeId : (await d.hospedeDoVinculo(b.vinculoId))
  if (!hospedeId) throw new HttpError(404, 'Funcionário não encontrado.')
  await exigirPermissao(d, p, 'FUNCIONARIO', hospedeId)
  const h = await d.hospedeParaAcesso(hospedeId)
  if (!h) throw new HttpError(404, 'Hóspede não encontrado.')
  if (!h.numero_documento.trim()) throw new HttpError(400, 'Cadastre o CPF ou o passaporte antes de criar o acesso.')
  const atual = await d.perfilPorHospede(hospedeId)
  if (atual) return json({ usuario: atual.usuario, existente: true, perfilId: atual.id })
  await consumir(d, 'link', p.id)
  const { usuario } = await nomeLivre(d, usuarioDoDocumento(h.tipo_documento, h.numero_documento), () => false)
  return json(await criar(d, r, p, { nome: h.nome, usuario, papel: 'FUNCIONARIO', empresa_id: null, hospede_id: h.id }))
}

async function criar(d: Dependencias, r: Request, autor: Perfil, n: { nome: string; usuario: string; papel: 'EMPRESA' | 'FUNCIONARIO'; empresa_id: string | null; hospede_id: string | null }) {
  const senha = gerarSenha(), email = emailInterno(n.usuario)
  const id = await d.criarUsuario(email)
  try {
    await d.atualizarSenha(id, authPassword(id, senha, d.passwordPepper))
    await d.inserirPerfil({ id, nome: n.nome || n.usuario, email, usuario: n.usuario, papel: n.papel, empresa_id: n.empresa_id, hospede_id: n.hospede_id }, autor.id)
    await d.marcarSenha(id)
    await d.auditar(autor, 'ACESSO_CRIADO', id, ipHash(d, r))
    return { usuario: n.usuario, senha, existente: false, perfilId: id }
  } catch (e) { await d.apagarUsuario(id); if ((e as { code?: string }).code === '23505') throw new HttpError(409, 'Este acesso já existe. Recarregue a tela.'); throw e }
}

export async function handleNovaSenhaAcesso(r: Request, d: Dependencias) {
  const p = await exigirUsuario(r, d, ['GERENTE', 'RECEPCAO', 'EMPRESA'])
  const { perfilId } = await body(r, z.object({ perfilId: uuid }).strict())
  const a = await d.alvo(perfilId)
  if (!a || !a.ativo || (a.papel !== 'EMPRESA' && a.papel !== 'FUNCIONARIO')) throw new HttpError(404, 'Acesso não encontrado.')
  await exigirPermissao(d, p, a.papel, a.hospede_id ?? null)
  await consumir(d, 'link', p.id)
  const senha = gerarSenha()
  await d.atualizarSenha(a.id, authPassword(a.id, senha, d.passwordPepper))
  await d.marcarSenha(a.id)
  await d.limparRate(chave(d, 'login', a.id))
  await d.auditar(p, 'SENHA_ACESSO_GERADA', a.id, ipHash(d, r))
  return json({ usuario: a.usuario, senha })
}
