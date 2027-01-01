import { z } from 'zod'
import { nascimentoValido } from '../../src/lib/nascimento.js'
import { cpfValido } from '../../src/lib/br.js'
export const texto = (n = 200) => z.string().max(n)
export const email = z.email().max(254).transform(s => s.trim().toLowerCase())
// Nome de usuário: minúsculas, números, ponto, hífen e sublinhado (3 a 30). Nunca vai para SQL sem parâmetro.
export const usuario = z.string().transform(s => s.trim().toLowerCase()).pipe(z.string().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/, 'Use de 3 a 30 letras minúsculas, números, ponto, hífen ou sublinhado.'))
export const senha = z.string().min(6).max(72).refine(s => s.trim() === s)
// Postgres aceita UUIDs de fixtures/seed sem exigir bits de versão RFC.
export const uuid = z.guid()
export const token = z.string().min(1).max(128)
export const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s)
const opcionalData = z.union([data, z.literal('')])
const pais = z.string().regex(/^(|[A-Z]{2})$/)
const vazioEnum = <T extends string>(items: readonly T[]) => z.enum(['', ...items] as ['', T, ...T[]])
export const endereco = z.object({ cep: z.string().regex(/^(|\d{5}-?\d{3})$/).transform(s=>s.replace(/\D/g,'')), logradouro: texto(), numero: texto(30), complemento: texto(), bairro: texto(), cidade: texto(), cidadeIbge: z.string().regex(/^(|\d{7})$/), uf: z.string().regex(/^(|[A-Z]{2})$/) }).partial().strict()
export const ficha = z.object({
  nome: texto(), nomeSocial: texto(), nacionalidade: pais, genero: vazioEnum(['HOMEM','MULHER','OUTRO','NAOINFORMADO']), dataNascimento: z.union([data.refine(nascimentoValido), z.literal('')]),
  raca: vazioEnum(['AMARELA','BRANCA','INDIGENA','PARDA','PRETA','NAOINFORMAR']), deficiencia: vazioEnum(['SIM','NAO','NAOINFORMAR']), tipoDeficiencia: vazioEnum(['FISICA','AUDITIVA_SURDEZ','VISUAL','INTELECTUAL','MULTIPLA']),
  email: z.union([email,z.literal('')]), telefone: z.string().regex(/^\d{0,15}$/), paisResidencia: pais, endereco,
  responsavelTipoDoc: vazioEnum(['CPF','PASSAPORTE']), responsavelDocumento: texto(30), responsavelNome: texto(),
  motivoViagem: vazioEnum(['COMPRAS','CONGRESSO_FEIRA','ESTUDOS_CURSOS','LAZER_FERIAS','NEGOCIOS','PARENTES_AMIGOS','RELIGIAO','SAUDE']), meioTransporte: vazioEnum(['ONIBUS','AUTOMOVEL','AVIAO','MOTO','NAVIO_BARCO','PE','TREM','BICICLETA']),
  rg: texto(30), rgOrgao: texto(50), profissao: texto(), veiculoPlaca: texto(10), veiculoModelo: texto(100), ultimaProcedencia: texto(), proximoDestino: texto(),
  consentimentoEm: z.union([z.iso.datetime({ offset: true }),z.literal('')]), consentimentoVersao: texto(100),
}).partial().strict().superRefine((h, ctx) => {
  if (h.responsavelTipoDoc === 'CPF' && h.responsavelDocumento && !cpfValido(h.responsavelDocumento)) ctx.addIssue({ code: 'custom', message: 'Documento inválido', path: ['responsavelDocumento'] })
})
export const abrirFicha = z.union([z.object({ token }).strict(), z.object({ cpf: z.string().regex(/^\d{11}$/).refine(cpfValido), codigo: z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/), nascimento: opcionalData }).strict()])
