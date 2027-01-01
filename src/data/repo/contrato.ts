import type { NotaDiretaDados } from '../../lib/nota-direta'
import type { Acomodacao, DB, Empresa, Estadia, Hospede, Hotel, StatusManual, NotaFiscal, Vinculo, Pagamento, FormaPagamento, TipoDocumento, Usuario, Conferencia, SnapshotNota } from '../types'

export type Modo = 'demo' | 'real'
export type Papel = 'GERENTE' | 'RECEPCAO' | 'EMPRESA' | 'EMISSOR' | 'FUNCIONARIO'
export interface Sessao { usuarioId: string; nome: string; papel: Papel; empresaId: string | null; hospedeId?: string | null; mfaPendente?:boolean }
export type AlvoAcesso = { tipo: 'EMPRESA'; empresaId: string } | { tipo: 'FUNCIONARIO'; hospedeId: string } | { tipo: 'FUNCIONARIO'; vinculoId: string }
export interface Acesso { usuario: string; senha?: string; existente: boolean; perfilId: string }
export interface MinhaArea {
  vinculos: { empresaId: string; empresa: string; podeReservar: boolean; tetoDiaria: number; tetoDiariasMes: number }[]
  estadias: { id: string; codigo: string; status: string; entrada: string; saida: string; quartoNumero: string; quartoNome: string; quartoTipo: string; empresa: string; aguardandoConfirmacao: boolean }[]
}
export interface QuartoParaReserva { id: string; numero: string; nome: string; tipo: string; capacidade: number; tarifa: number }
export interface MfaEstado {fatores:{id:string;nome:string}[];pendente:boolean}
export class RuleError extends Error {constructor(message:string,public codigo='',public camposFaltantes:string[]=[]){super(message)}}
export interface Posto {id:string;nome:string;ativo:boolean;ultimoSinalEm:string;autorizadoEm:string|null;revogadoEm:string|null}

export interface OpcoesOperacao { opId?: string; ocorridoEm?: string }
export interface NovaReserva { id?: string; acomodacaoId: string; hospedeIds: string[]; empresaId: string | null; tarifa: number | null; entrada: string; saida: string; observacoes: string; justificativa: string }
export interface NovoPagamento { id?: string; estadiaId?: string; notaId?: string; valor: number; forma: FormaPagamento; recebidoEm: string; observacao: string }
export type AcessoFicha = { token: string } | { cpf: string; codigo: string; nascimento: string }
export interface FichaAberta { token: string; hospede: Partial<Hospede>; hotelNome: string; empresaNome: string | null; proxima: { codigo: string; entrada: string; saida: string; horarioCheckin: string } | null }
export interface Repositorio {
  modo: Modo
  sessao(): Promise<Sessao | null>
  aoMudarSessao(cb: (s: Sessao | null) => void): () => void
  carregar(s: Sessao | null): Promise<DB>
  salvarHotel(h: Hotel): Promise<Hotel>
  salvarAcomodacao(a: Acomodacao): Promise<Acomodacao>
  removerAcomodacao(id: string): Promise<void>
  /** Envia a foto já reduzida e devolve o caminho a guardar em Acomodacao.fotos. */
  enviarFotoQuarto(quartoId: string, foto: Blob): Promise<string>
  removerFotoQuarto(caminho: string): Promise<void>
  acomodacoesEmLote(quartos: Acomodacao[], o?: OpcoesOperacao): Promise<void>
  confirmarHotelCadastro(): Promise<void>
  removerEmpresa(id: string): Promise<void>
  removerHospede(id: string): Promise<void>
  equipeCadastrarFuncionario(i: { empresaId: string; tipoDocumento: TipoDocumento; documento: string; nome: string; telefone: string; email: string; vinculo: Partial<Vinculo> }, o?: OpcoesOperacao): Promise<{ vinculoId: string }>
  funcionarioJaVinculado(tipo:TipoDocumento,documento:string,empresaId:string):Promise<boolean>
  salvarEmpresa(e: Empresa): Promise<Empresa>
  salvarHospede(h: Hospede): Promise<Hospede>
  completarFicha(h:Partial<Hospede>&{id:string},o?:OpcoesOperacao):Promise<Hospede>
  listarConferencias():Promise<Conferencia[]>
  conferirCampo(id:string):Promise<void>
  salvarVinculo(v: Vinculo): Promise<Vinculo>
  removerVinculo(id: string): Promise<void>
  salvarEstadia(e: Estadia): Promise<Estadia>
  salvarNota(n: NotaFiscal): Promise<NotaFiscal>
  entrar(usuario: string, senha: string): Promise<Sessao>
  sair(todos?: boolean): Promise<void>
  primeiroAcesso(t: string, senha: string): Promise<Sessao>
  mfaEstado():Promise<MfaEstado>
  mfaCadastrar():Promise<{id:string;qr:string;segredo:string}>
  mfaConfirmar(id:string,codigo:string):Promise<Sessao>
  mfaRemover(id:string,codigo:string):Promise<void>
  mfaRecuperar(usuarioId:string):Promise<void>
  verificarLimites(n: NovaReserva): Promise<string[]>
  criarReserva(n: NovaReserva, o?: OpcoesOperacao): Promise<Estadia>
  fazerCheckin(n: NovaReserva, o?: OpcoesOperacao): Promise<Estadia>
  confirmarChegada(id: string, o?: OpcoesOperacao): Promise<Estadia>
  fazerCheckout(id: string, o?: OpcoesOperacao): Promise<Estadia>
  cancelarReserva(id: string, motivo: string, o?: OpcoesOperacao): Promise<Estadia>
  definirStatusQuarto(id: string, status: StatusManual, o?: OpcoesOperacao): Promise<Acomodacao>
  confirmarReservaPendente(id: string, o?: OpcoesOperacao): Promise<Estadia>
  sinalDeVida(id: string, nome: string, segredo?:string): Promise<void>
  listarPostos():Promise<Posto[]>
  autorizarPosto(nome:string,requisitos:boolean):Promise<{id:string;segredo:string}>
  revogarPosto(id:string):Promise<void>
  auditarLeitura(acao: 'BUSCA_CHEGADA' | 'HOSPEDE_ABERTO' | 'NOTA_ABERTA', registroId?: string): Promise<void>
  registrarPagamento(p: NovoPagamento, o?: OpcoesOperacao): Promise<Pagamento>
  estornarPagamento(id: string, motivo: string, o?: OpcoesOperacao): Promise<Pagamento>
  preverNota(empresaId:string|null,estadiaId:string|null,ate:string,pedidoCompra:string,info:string):Promise<SnapshotNota>
  solicitarNotaEmpresa(empresaId: string, ate: string, pedidoCompra: string, info: string, o?: OpcoesOperacao): Promise<NotaFiscal>
  solicitarNotaAvulsa(estadiaId: string, info: string, o?: OpcoesOperacao): Promise<NotaFiscal>
  preverNotaDireta(d: NotaDiretaDados): Promise<SnapshotNota>
  solicitarNotaDireta(d: NotaDiretaDados, o?: OpcoesOperacao): Promise<NotaFiscal>
  emitirNota(notaId:string):Promise<NotaFiscal>
  consultarNota(notaId:string):Promise<NotaFiscal>
  gerarPdfNota(notaId:string):Promise<NotaFiscal>
  arquivoNota(notaId:string,formato:'xml'|'pdf'):Promise<{url:string}>
  cancelarNotaAutomatica(notaId:string,codigo:string,justificativa:string):Promise<NotaFiscal>
  marcarNotaEmitida(notaId: string, numeroNota: string, chave:string, o?: OpcoesOperacao): Promise<NotaFiscal>
  cancelarNota(notaId: string, motivo: string, o?: OpcoesOperacao): Promise<NotaFiscal>
  empresaCadastrarFuncionario(i: { tipoDocumento: TipoDocumento; documento: string; nome: string; telefone: string; email: string; vinculo: Partial<Vinculo>; empresaId?: string }, o?: OpcoesOperacao): Promise<{ vinculoId: string }>
  linkFicha(hospedeId: string): Promise<string>
  fichaAbrir(a: AcessoFicha): Promise<FichaAberta>
  fichaSalvar(token: string, h: Partial<Hospede>): Promise<void>
  listarUsuarios(): Promise<Usuario[]>
  convidarUsuario(i: { nome: string; email: string; papel: Papel; empresaId: string | null }): Promise<{ link: string }>
  novoLinkAcesso(usuarioId: string): Promise<{ link: string }>
  criarUsuario(i: { nome: string; usuario: string; senha: string; papel: Papel; empresaId: string | null }): Promise<{ ok: boolean }>
  trocarSenhaUsuario(usuarioId: string, senha: string): Promise<{ ok: boolean }>
  trocarMinhaSenha(usuario: string, senhaAtual: string, senhaNova: string): Promise<{ ok: boolean }>
  /** Cria (ou mostra) o acesso automático de empresa/funcionário. A senha só vem quando é criada agora. */
  criarAcesso(a: AlvoAcesso): Promise<Acesso>
  novaSenhaAcesso(perfilId: string): Promise<{ usuario: string; senha: string }>
  minhaArea(): Promise<MinhaArea>
  quartosParaFuncionario(empresaId: string): Promise<QuartoParaReserva[]>
  desbloquearUsuario(usuarioId: string): Promise<void>
  desativarUsuario(usuarioId: string): Promise<void>
  reativarUsuario(usuarioId: string): Promise<{ link: string }>
  restaurar(): Promise<void>
  zerar(): Promise<void>
}
