/**
 * Modelo do MVP. Regras que vêm do alinhamento V1 (set/2026):
 * - A conta é da PESSOA (CPF). O vínculo empresa↔hóspede é separado (Vinculo), com limites próprios.
 * - Quem paga ≠ quem dorme. O registro FNRH é sempre do hóspede, nunca da empresa.
 * - LGPD: a empresa vê status e custo, não os documentos do hóspede.
 */

export type ID = string

export interface Endereco {
  cep: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  cidade: string
  /** Código IBGE do município, 7 dígitos (exigido pela FNRH e pela NFS-e) */
  cidadeIbge: string
  uf: string
}

/* ---------- Hotel (prestador na NFS-e) ---------- */
export type RegimeTributario = 'SIMPLES' | 'MEI' | 'PRESUMIDO' | 'REAL'

export interface Hotel {
  percentualTributosSimples?:string
  cadastroConferidoEm?: string
  razaoSocial: string
  nomeFantasia: string
  cnpj: string
  inscricaoEstadual: string
  inscricaoMunicipal: string
  cnae: string
  regime: RegimeTributario
  /** Item da lista de serviços da LC 116/2003 */
  itemLc116: string
  /** Código de tributação nacional (NFS-e padrão nacional) */
  codTributacaoNacional: string
  codNbs: string
  aliquotaIss: string
  endereco: Endereco
  telefone: string
  email: string
  site: string
  cadastur: string
  cadasturValidade: string
  serieDps: string
  proximoNumeroDps: string
  ambienteNfse: 'HOMOLOGACAO' | 'PRODUCAO'
  certificadoA1: string
  contadorNome: string
  contadorEmail: string
  banco: string
  agencia: string
  conta: string
  chavePix: string
  horarioCheckin: string
  horarioCheckout: string
  emissorTelefone: string
}

/* ---------- Acomodações ---------- */
export type TipoQuarto = 'SOLTEIRO' | 'CASAL' | 'DUPLO_SOLTEIRO' | 'TRIPLO' | 'QUADRUPLO' | 'FAMILIA'
export type StatusManual = 'DISPONIVEL' | 'LIMPEZA' | 'MANUTENCAO'

export interface Acomodacao {
  id: ID
  numero: string
  bloco: string
  tipo: TipoQuarto
  capacidade: number
  camasCasal: number
  camasSolteiro: number
  comodidades: string[]
  tarifaBalcao: number
  status: StatusManual
  observacoes: string
  ativo: boolean
  /** Nome do quarto (ex.: Suíte Serra). Opcional. */
  nome?: string
  /** Informações extras criadas pela equipe (ex.: Banheiros: 2, Vista: serra). */
  extras?: Record<string, string>
  /** Fotos do quarto: caminhos no Storage (ou imagem embutida na demo). */
  fotos?: string[]
}

/* ---------- Empresas pagadoras (tomador na NFS-e + cobrança) ---------- */
export type FormaCobranca = 'BOLETO' | 'PIX' | 'TRANSFERENCIA'
export type CicloFaturamento = 'MENSAL' | 'QUINZENAL' | 'SEMANAL' | 'POR_ESTADIA'

export interface Empresa {
  id: ID
  cnpj: string
  razaoSocial: string
  nomeFantasia: string
  inscricaoEstadual: string
  ieIsento: boolean
  inscricaoMunicipal: string
  endereco: Endereco
  telefone: string
  emailNfe: string
  /** Tomador retém o ISS na fonte (comum em empresas grandes/órgãos) */
  retemIss: boolean
  exigePedidoCompra: boolean
  observacoesNota: string
  financeiroNome: string
  financeiroEmail: string
  financeiroTelefone: string
  solicitanteNome: string
  solicitanteEmail: string
  solicitanteTelefone: string
  formaCobranca: FormaCobranca
  ciclo: CicloFaturamento
  diaFechamento: number
  prazoVencimentoDias: number
  limiteCredito: number
  /** Tarifa negociada por tipo de quarto (R$/diária). Vazio = tarifa de balcão. */
  tarifas: Partial<Record<TipoQuarto, number>>
  cafeIncluso: boolean
  contratoInicio: string
  contratoFim: string
  status: 'ATIVA' | 'BLOQUEADA'
  criadoEm: string
}

/* ---------- Hóspede (pessoa) — campos FNRH v2 + ficha do hotel ---------- */
export type Genero = 'HOMEM' | 'MULHER' | 'OUTRO' | 'NAOINFORMADO'
export type Raca = 'AMARELA' | 'BRANCA' | 'INDIGENA' | 'PARDA' | 'PRETA' | 'NAOINFORMAR'
export type OpcaoDeficiencia = 'SIM' | 'NAO' | 'NAOINFORMAR'
export type TipoDeficiencia = 'FISICA' | 'AUDITIVA_SURDEZ' | 'VISUAL' | 'INTELECTUAL' | 'MULTIPLA'
export type TipoDocumento = 'CPF' | 'PASSAPORTE'
export type MotivoViagem =
  | 'COMPRAS' | 'CONGRESSO_FEIRA' | 'ESTUDOS_CURSOS' | 'LAZER_FERIAS'
  | 'NEGOCIOS' | 'PARENTES_AMIGOS' | 'RELIGIAO' | 'SAUDE'
export type MeioTransporte = 'ONIBUS' | 'AUTOMOVEL' | 'AVIAO' | 'MOTO' | 'NAVIO_BARCO' | 'PE' | 'TREM' | 'BICICLETA'

export type OrigemCadastro = 'RECEPCAO' | 'EMPRESA' | 'HOSPEDE'

export interface Hospede {
  id: ID
  // FNRH — dados pessoais
  nome: string
  nomeSocial: string
  nacionalidade: string // ISO 3166-1 alpha-2
  genero: Genero | ''
  dataNascimento: string // YYYY-MM-DD
  raca: Raca | ''
  deficiencia: OpcaoDeficiencia | ''
  tipoDeficiencia: TipoDeficiencia | ''
  tipoDocumento: TipoDocumento
  numeroDocumento: string
  // FNRH — contato/residência
  email: string
  telefone: string
  paisResidencia: string
  endereco: Endereco
  // FNRH — menor de idade
  responsavelTipoDoc: TipoDocumento | ''
  responsavelDocumento: string
  responsavelNome: string
  // FNRH — dados da ficha (padrão; confirmados a cada estadia)
  motivoViagem: MotivoViagem | ''
  meioTransporte: MeioTransporte | ''
  // Ficha do hotel (complementares)
  rg: string
  rgOrgao: string
  profissao: string
  veiculoPlaca: string
  veiculoModelo: string
  ultimaProcedencia: string
  proximoDestino: string
  observacoes: string
  // Controle
  consentimentoEm: string
  origem: OrigemCadastro
  tokenFicha: string
  criadoEm: string
  atualizadoEm: string
  criadoPorEmpresaId: string | null
  consentimentoVersao: string
}

/** Vínculo pessoa ↔ empresa pagadora (a mesma pessoa pode ter vários) */
export interface Vinculo {
  id: ID
  hospedeId: ID
  empresaId: ID
  nomeInformado: string
  documentoMascarado?: string
  fichaCompleta?: boolean
  matricula: string
  cargo: string
  centroCusto: string
  podeReservarSozinho: boolean
  tetoDiaria: number
  tetoDiariasMes: number
  ativo: boolean
  criadoEm: string
}

/* ---------- Estadias (reserva → check-in → check-out) ---------- */
export type StatusEstadia = 'RESERVADA' | 'HOSPEDADO' | 'FINALIZADA' | 'CANCELADA'

export interface Estadia {
  id: ID
  codigo: string
  acomodacaoId: ID
  hospedeIds: ID[]
  /** null = hóspede avulso, paga na hora */
  empresaId: ID | null
  tarifa: number
  entrada: string // YYYY-MM-DD
  saida: string
  saidaPrevista: string
  status: StatusEstadia
  checkinEm: string
  checkoutEm: string
  fnrhEnviadaEm: string
  observacoes: string
  criadoEm: string
  canceladaEm: string
  motivoCancelamento: string
  registradoOffline: boolean
  aguardandoConfirmacao: boolean
}

/* ---------- Notas fiscais de serviço (NFS-e padrão nacional) ---------- */
export type StatusNota = 'SOLICITADA' | 'ENVIANDO' | 'ERRO_EMISSAO' | 'EMITIDA' | 'CANCELADA'

export interface EnderecoSnapshot {
  cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; cidade_ibge: string; uf: string
}
export interface FiscalNfse {serieDps?:string;versao:string;opSimpNac:string;regApTribSN:string;regEspTrib:string;tribISSQN:string;cstPisCofins:string;tpRetPisCofins:string;pTotTribSN:string}
export interface SnapshotNota {
  fiscal?:FiscalNfse
  versao: 1
  /** Nota direta: lançada sem estadias, a partir da planilha do cliente */
  direta?: boolean
  prestador: { razao_social: string; nome_fantasia: string; cnpj: string; inscricao_municipal: string; regime: string; endereco: EnderecoSnapshot; telefone: string; email: string }
  tomador: { tipo: 'PF' | 'PJ'; documento: string; nome: string; inscricao_municipal: string; inscricao_estadual: string; email: string; telefone: string; endereco: EnderecoSnapshot }
  servico: { item_lc116: string; cod_tributacao_nacional: string; cod_nbs: string; cnae: string; aliquota_iss: string; municipio_ibge: string; competencia: string; descricao: string; linhas: { estadia_id: string; codigo: string; quarto: string; entrada: string; saida: string; noites: number; tarifa: number; valor: number; hospedes: string[]; quantidade?: number }[]; valor_total: number; iss_retido: boolean; pedido_compra: string; info_complementar: string; observacoes_nota: string }
  cobranca: { forma: string; vencimento: string; banco: string; agencia: string; conta: string; chave_pix: string }
}

export interface NotaFiscal {
  resultadoIncerto?: boolean
  emitidaAutomaticamente?: boolean
  ultimoErroCodigo?: string
  ultimoErroMensagem?: string
  danfseCaminho?: string
  danfseErro?: string
  xmlAutorizado?: string
  idDps?: string
  cancelamentoStatus?: string
  cancelamentoErroCodigo?: string
  cancelamentoErroMensagem?: string
  id: ID
  /** Número da NFS-e devolvido na autorização */
  numero: string
  serie: string
  numeroDps: string
  /** Chave de acesso da NFS-e (50 dígitos) */
  chave: string
  emitidaEm: string
  /** null = hóspede avulso (tomador pessoa física) */
  empresaId: ID | null
  tomadorNome: string
  tomadorDoc: string
  /** Opcionais: notas emitidas antes desta versão da demo não têm */
  tomadorEmail?: string
  tomadorIm?: string
  tomadorTelefone?: string
  tomadorEndereco?: Endereco
  infoComplementar?: string
  estadiaIds: ID[]
  descricao: string
  valor: number
  issRetido: boolean
  ambiente: Hotel['ambienteNfse']
  status: StatusNota
  canceladaEm: string
  motivoCancelamento: string
  /** XML da DPS enviado na autorização */
  xmlDps: string
  snapshot: SnapshotNota
  solicitadaEm: string
  vencimento: string
  pedidoCompra: string
}

export type FormaPagamento = 'DINHEIRO' | 'PIX' | 'CARTAO_CREDITO' | 'CARTAO_DEBITO' | 'BOLETO' | 'TRANSFERENCIA'
export interface Pagamento {
  id: string; estadiaId: string | null; notaId: string | null; empresaId: string | null; valor: number; forma: FormaPagamento; recebidoEm: string; observacao: string; registradoPor: string; registradoEm: string; estornadoEm: string; motivoEstorno: string; registradoOffline: boolean
}
export interface Usuario {
  bloqueadoAte?: string
  id: string; nome: string; email: string; usuario?: string; papel: 'GERENTE' | 'RECEPCAO' | 'EMPRESA' | 'EMISSOR' | 'FUNCIONARIO'; empresaId: string | null; ativo: boolean; senhaDefinida: boolean; criadoEm: string
}

export interface Reconhecimento {id:string;nome:string;nomeSocial:string;tipoDocumento:TipoDocumento;documentoHmac:string;documentoFinal:string;empresaIds:string[];fichaCompleta:boolean}
export interface Conferencia {id:string;hospedeId:string;nome:string;campo:string;ocorridoEm:string;conferidoEm:string|null}
export interface DB {
  conferencias?:Conferencia[]
  diretorio?:Reconhecimento[]
  camposVaziosCondicionais?:Record<string,string[]>
  camposFaltantes?:Record<string,{campo:string;label:string}[]>
  limitesOffline?: {credito:Record<string,number>;diarias:Record<string,number>}
  versao: number
  hotel: Hotel
  acomodacoes: Acomodacao[]
  empresas: Empresa[]
  hospedes: Hospede[]
  vinculos: Vinculo[]
  estadias: Estadia[]
  notas: NotaFiscal[]
  pagamentos: Pagamento[]
}
