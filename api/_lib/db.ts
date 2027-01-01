import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Dependencias, Perfil, Rate } from './contrato.js'
import { conferirPeppers } from './limite.js'
import { HttpError } from './http.js'
import {criarRuntimeFiscal} from './nfse/runtime.js'

const fetchLimitado: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000) })
const must = (error: { code?: string; message: string } | null) => {
  if (!error) return
  if (error.message.includes('último gerente') || error.message.includes('10 usuários ativos')) throw new HttpError(409, 'Não dá para remover o último gerente ou exceder o limite de usuários da empresa.')
  throw Object.assign(new Error('Operação do banco recusada.'), { code: error.code })
}
export function serviceClient(env: NodeJS.ProcessEnv = process.env) {
  const url = env.SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Configuração do servidor ausente.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchLimitado } })
}
function clientePublico(env: NodeJS.ProcessEnv, jwt?: string) {
  const url = env.SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Configuração pública ausente.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchLimitado, ...(jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : {}) } })
}
const colunasPerfil = 'id,nome,email,usuario,papel,empresa_id,hospede_id,ativo,senha_definida'
async function perfilPor(sb: SupabaseClient, coluna: string, valor: string): Promise<Perfil | null> {
  const q=sb.from('perfis').select(colunasPerfil)
  const { data, error } = await (coluna==='email'?q.ilike(coluna,valor.replace(/[%_\\]/g,'\\$&')):q.eq(coluna,valor)).maybeSingle()
  must(error)
  return data as Perfil | null
}
export function dependencias(env: NodeJS.ProcessEnv = process.env): Dependencias {
  const passwordPepper = env.PASSWORD_PEPPER ?? '', hashPepper = env.HASH_PEPPER ?? '', appUrl = env.APP_URL ?? ''
  conferirPeppers(passwordPepper, hashPepper)
  if (!appUrl) throw new Error('APP_URL obrigatória.')
  let instance: SupabaseClient | undefined
  const sb = () => instance ??= serviceClient(env)
  return {
    nfse:()=>criarRuntimeFiscal(sb,env),
    appUrl, passwordPepper, hashPepper, cronSecret: env.CRON_SECRET ?? '', retencaoAtiva: env.RETENCAO_ATIVA === 'true',
    async perfil(jwt) {
      const { data, error } = await sb().auth.getUser(jwt)
      if (error || !data.user) return null
      const p=await perfilPor(sb(), 'id', data.user.id)
      // A assinatura já foi validada pelo Auth; aal nunca vem de metadados editáveis.
      let claims:{aal?:string}={}
      try{claims=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url').toString()) as {aal?:string}}catch{/* Ausência de claim válida nunca eleva aal1. */}
      const perfil=p?{...p,aal:claims.aal==='aal2'?'aal2' as const:'aal1' as const}:null
      if(p && data.user.factors?.some(f=>f.factor_type==='totp'&&f.status==='verified')) {
        // O JWT foi validado pelo Auth acima; não confiar em user_metadata.
        if(claims.aal!=='aal2') return {...perfil!,mfaPendente:true}
      }
      return perfil
    },
    conta: email => perfilPor(sb(), 'email', email), contaPorUsuario: usuario => perfilPor(sb(), 'usuario', usuario),
    async empresaParaAcesso(id) { const { data, error } = await sb().from('empresas').select('id,cnpj,razao_social,nome_fantasia').eq('id', id).maybeSingle(); must(error); return data ? { id: data.id, cnpj: data.cnpj, nome: data.nome_fantasia || data.razao_social } : null },
    async hospedeParaAcesso(id) { const { data, error } = await sb().from('hospedes').select('id,tipo_documento,numero_documento,nome').eq('id', id).maybeSingle(); must(error); return data as { id: string; tipo_documento: string; numero_documento: string; nome: string } | null },
    async perfilLoginEmpresa(empresaId) { const { data, error } = await sb().from('perfis').select(colunasPerfil).eq('papel', 'EMPRESA').eq('empresa_id', empresaId).order('criado_em').limit(1).maybeSingle(); must(error); return data as Perfil | null },
    perfilPorHospede: hospedeId => perfilPor(sb(), 'hospede_id', hospedeId),
    async hospedeDoVinculo(vinculoId) { const { data, error } = await sb().from('vinculos').select('hospede_id').eq('id', vinculoId).maybeSingle(); must(error); return (data?.hospede_id as string | undefined) ?? null },
    async vinculoAtivo(empresaId, hospedeId) { const { count, error } = await sb().from('vinculos').select('id', { count: 'exact', head: true }).eq('empresa_id', empresaId).eq('hospede_id', hospedeId).eq('ativo', true); must(error); return (count ?? 0) > 0 },
    alvo: id => perfilPor(sb(), 'id', id),
    async login(email, password) {
      const { data, error } = await clientePublico(env).auth.signInWithPassword({ email, password })
      return error || !data.session ? null : { access_token: data.session.access_token, refresh_token: data.session.refresh_token }
    },
    async atualizarSenha(id, password) { must((await sb().auth.admin.updateUserById(id, { password })).error) },
    async marcarSenha(id) { must((await sb().from('perfis').update({ senha_definida: true }).eq('id', id)).error) },
    async criarUsuario(email) {
      const { data, error } = await sb().auth.admin.createUser({ email, email_confirm: true })
      must(error)
      if (!data.user) throw new Error('Usuário não criado.')
      return data.user.id
    },
    async apagarUsuario(id) { must((await sb().auth.admin.deleteUser(id)).error) },
    async inserirPerfil(p, autor) { must((await sb().from('perfis').insert({ ...p, criado_por: autor, senha_definida: false })).error) },
    async contar(papel, empresaId) {
      let q = sb().from('perfis').select('id', { count: 'exact', head: true }).eq('papel', papel).eq('ativo', true)
      if (empresaId) q = q.eq('empresa_id', empresaId)
      const { count, error } = await q; must(error); return count ?? 0
    },
    async ativo(id, ativo) { must((await sb().from('perfis').update({ ativo }).eq('id', id)).error) },
    async banir(id, banido) { must((await sb().auth.admin.updateUserById(id, { ban_duration: banido ? '876000h' : 'none' })).error) },
    async removerMfa(userId) {
      const {data,error}=await sb().auth.admin.mfa.listFactors({userId});must(error)
      for(const f of data?.factors??[]) if(f.factor_type==='totp') must((await sb().auth.admin.mfa.deleteFactor({userId,id:f.id})).error)
    },
    async magicToken(email) {
      const { data, error } = await sb().auth.admin.generateLink({ type: 'magiclink', email })
      must(error)
      const t = data.properties?.hashed_token
      if (!t) throw new Error('Link não gerado.')
      return t
    },
    async rate(chave, acao, limite, janela, bloqueio) {
      const { data, error } = await sb().rpc('rate_limite', { p_chave: chave, p_acao: acao, p_limite: limite, p_janela_segundos: janela, p_bloqueio_segundos: bloqueio })
      must(error); return data as Rate
    },
    async bloqueios(chaves) {
      if (!chaves.length) return []
      const {data,error}=await sb().from('tentativas_acesso').select('chave,bloqueado_ate').in('chave',chaves).gt('bloqueado_ate',new Date().toISOString())
      must(error);return data ?? []
    },
    async limparRate(chave) { must((await sb().from('tentativas_acesso').delete().eq('chave', chave)).error) },
    async auditar(autor, acao, registroId, ipHash) {
      must((await sb().from('auditoria').insert({ autor_id: autor?.id, papel: autor?.papel, acao, registro_id: registroId ?? '', ip_hash: ipHash ?? '', origem: 'SERVIDOR', detalhe: {} })).error)
    },
    async rpc<T>(nome: string, params: Record<string, unknown>, jwt?: string): Promise<T> {
      if (nome === 'gerar_link_ficha') {
        if (!jwt) throw new HttpError(401, 'Entre novamente para continuar.')
        const { data: usuario, error: authError } = await sb().auth.getUser(jwt)
        const p = !authError && usuario.user ? await perfilPor(sb(), 'id', usuario.user.id) : null
        if (!p?.ativo) throw new HttpError(401, 'Entre novamente para continuar.')
        const { data, error } = await sb().rpc('gerar_link_ficha_servidor', { p_usuario: p.id, p_hospede: params.p_hospede })
        must(error); return data as T
      }
      const { data, error } = await (jwt ? clientePublico(env, jwt) : sb()).rpc(nome, params)
      if (nome === 'ficha_salvar' && error) {
        throw Object.assign(new Error(error.code === 'P0001' ? error.message : 'Operação do banco recusada.'), {
          code: error.code, campo: error.message.includes('data_nascimento') || error.message.includes('nascimento') ? 'dataNascimento' : undefined,
        })
      }
      must(error); return data as T
    },
    async limparCron() {
      const ontem = new Date(Date.now() - 86400_000).toISOString()
      const agora = new Date().toISOString()
      must((await sb().from('tentativas_acesso').delete().lt('atualizado_em', ontem).or(`bloqueado_ate.is.null,bloqueado_ate.lt.${agora}`)).error)
      must((await sb().from('hospede_acessos').delete().lt('expira_em', new Date(Date.now() - 90 * 86400_000).toISOString())).error)
    },
  }
}
