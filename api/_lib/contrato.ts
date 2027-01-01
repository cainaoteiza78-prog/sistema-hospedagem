import type { Papel } from '../../src/data/repo/contrato.js'
import type {ResultadoFiscal} from './nfse/motor.js'
import type {ResultadoCancelamento} from './nfse/cancelamento.js'

export interface Perfil { id: string; nome: string; email: string; usuario?: string; papel: Papel; empresa_id: string | null; hospede_id?: string | null; ativo: boolean; senha_definida: boolean; mfaPendente?:boolean;aal?:'aal1'|'aal2' }
export interface Tokens { access_token: string; refresh_token: string }
export interface Rate { bloqueado: boolean; falhas: number; bloqueado_ate: string | null; contabilizada?: boolean }
export interface Dependencias {
  nfse?:()=>{consultar?(id:string,autor:string):Promise<ResultadoFiscal>;gerarPdf?(id:string):Promise<{ok:boolean}>;emitir(id:string,autor:string):Promise<ResultadoFiscal>;recuperar():Promise<number>;arquivo?(id:string,formato:'xml'|'pdf'):Promise<{url:string;expiraEm:number}>;cancelar?(id:string,autor:string,codigo:string,justificativa:string):Promise<ResultadoCancelamento>}
  appUrl: string; passwordPepper: string; hashPepper: string; cronSecret: string; retencaoAtiva: boolean
  perfil(jwt: string): Promise<Perfil | null>
  conta(email: string): Promise<Perfil | null>
  contaPorUsuario(usuario: string): Promise<Perfil | null>
  empresaParaAcesso(id: string): Promise<{ id: string; cnpj: string; nome: string } | null>
  hospedeParaAcesso(id: string): Promise<{ id: string; tipo_documento: string; numero_documento: string; nome: string } | null>
  perfilLoginEmpresa(empresaId: string): Promise<Perfil | null>
  perfilPorHospede(hospedeId: string): Promise<Perfil | null>
  vinculoAtivo(empresaId: string, hospedeId: string): Promise<boolean>
  hospedeDoVinculo(vinculoId: string): Promise<string | null>
  alvo(id: string): Promise<Perfil | null>
  login(email: string, senha: string): Promise<Tokens | null>
  atualizarSenha(id: string, senha: string): Promise<void>
  marcarSenha(id: string): Promise<void>
  criarUsuario(email: string): Promise<string>
  apagarUsuario(id: string): Promise<void>
  inserirPerfil(p: Omit<Perfil, 'senha_definida' | 'ativo'>, autor: string): Promise<void>
  contar(papel: Papel, empresaId?: string): Promise<number>
  ativo(id: string, ativo: boolean): Promise<void>
  banir(id: string, banido: boolean): Promise<void>
  removerMfa(id:string):Promise<void>
  magicToken(email: string): Promise<string>
  rate(chave: string, acao: 'consultar' | 'falha' | 'sucesso', limite: number, janela: number, bloqueio: number): Promise<Rate>
  limparRate(chave: string): Promise<void>
  bloqueios(chaves: string[]): Promise<{ chave: string; bloqueado_ate: string }[]>
  auditar(autor: Perfil | null, acao: string, registroId?: string, ipHash?: string): Promise<void>
  rpc<T>(nome: string, params: Record<string, unknown>, jwt?: string): Promise<T>
  limparCron(): Promise<void>
}
