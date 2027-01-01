import type { Repositorio } from './contrato'

export const modo = import.meta.env?.VITE_MODO === 'real' ? 'real' : 'demo'

export async function abrirRepositorio(): Promise<Repositorio> {
  if (modo === 'real') return (await import('./supabase')).criarRepoSupabase()
  const { criarRepoDemo } = await import('./demo')
  return criarRepoDemo(localStorage, () => {
    const rota = location.hash.slice(1).split('?')[0]
    if (rota.startsWith('/portal/')) return { usuarioId: 'empresa-demo', nome: 'Empresa demo', papel: 'EMPRESA', empresaId: rota.split('/')[2] }
    if (rota === '/emissor') return { usuarioId: 'emissor-demo', nome: 'Emissor demo', papel: 'EMISSOR', empresaId: null }
    return null
  })
}
