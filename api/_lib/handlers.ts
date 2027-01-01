import {handleCofre} from './cofre.js'
import {handleEmitir,handleArquivo,handleCancelar,handleConsultar,handlePdf} from './nfse/handlers.js'
import type { Dependencias } from './contrato.js'
import { handleEntrar, handleSenha, handleTrocarMinhaSenha } from './auth.js'
import { handleConvidar, handleUsuario, handleDesbloquear, handleBloqueios,handleRecuperarMfa, handleCriarUsuario, handleTrocarSenha } from './usuarios.js'
import { handleCriarAcesso, handleNovaSenhaAcesso } from './acessos.js'
import { handleFichaAbrir, handleFichaSalvar, handleFichaLink, handleLeitura } from './ficha.js'
import { conferirRequest, guarded, iguais, HttpError, json } from './http.js'

export const INVENTARIO = {
  'notas/emitir':handleEmitir,
  'notas/consultar':handleConsultar,
  'notas/pdf':handlePdf,
  'notas/arquivo':handleArquivo,
  'notas/cancelar':handleCancelar,
  'contingencia/abrir':(r:Request,d:Dependencias)=>handleCofre(r,d),
  'auth/entrar': handleEntrar, 'auth/senha': handleSenha, 'auth/trocar': handleTrocarMinhaSenha,
  'acessos/criar': handleCriarAcesso, 'acessos/senha': handleNovaSenhaAcesso,
  'usuarios/convidar': handleConvidar, 'usuarios/criar': handleCriarUsuario, 'usuarios/senha': handleTrocarSenha,
  'usuarios/desbloquear': handleDesbloquear, 'usuarios/bloqueios': handleBloqueios,
  'usuarios/mfa-recuperar':handleRecuperarMfa,
  'usuarios/link': (r: Request, d: Dependencias) => handleUsuario(r, d, 'link'),
  'usuarios/desativar': (r: Request, d: Dependencias) => handleUsuario(r, d, 'desativar'),
  'usuarios/reativar': (r: Request, d: Dependencias) => handleUsuario(r, d, 'reativar'),
  'ficha/abrir': handleFichaAbrir, 'ficha/salvar': handleFichaSalvar, 'ficha/link': handleFichaLink,
  'auditoria/leitura': handleLeitura,
  'cron/diario': async (r: Request, d: Dependencias) => {
    if (!d.cronSecret || d.cronSecret.length < 32 || !iguais(r.headers.get('authorization') ?? '', `Bearer ${d.cronSecret}`)) throw new HttpError(401, 'Acesso inválido.')
    await d.limparCron()
    await d.nfse?.().recuperar()
    await d.rpc('aplicar_retencao', { p_ativa: d.retencaoAtiva })
    return json({ ok: true })
  },
} as const
export type Rota = keyof typeof INVENTARIO
export function criarHandler(rota: Rota, deps: () => Dependencias) {
  return (r: Request) => guarded(rota, async () => {
    const d = deps()
    conferirRequest(r, d.appUrl, rota === 'cron/diario' ? 'GET' : 'POST')
    return INVENTARIO[rota](r, d)
  })
}
