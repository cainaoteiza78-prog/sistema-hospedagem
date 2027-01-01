/**
 * Domínios oficiais da FNRH (API SNRHos v2, documentação de 09/03/2026 — Ministério do Turismo/Serpro).
 * Os ids batem 1:1 com os endpoints /dominios/* para o envio não precisar de tradução.
 */
import type {
  CicloFaturamento, FormaCobranca, FormaPagamento, Genero, MeioTransporte, MotivoViagem, OpcaoDeficiencia, Raca,
  RegimeTributario, StatusEstadia, TipoDeficiencia, TipoDocumento, TipoQuarto,
} from './types'
import type {Papel} from './repo/contrato'

export const ROTULOS_PAPEL:Record<Papel,string>={GERENTE:'Gerente',RECEPCAO:'Recepção',EMPRESA:'Empresa',EMISSOR:'Emissor',FUNCIONARIO:'Funcionário'}
export const ROTULOS_PAGAMENTO:Record<FormaPagamento,string>={DINHEIRO:'Dinheiro',PIX:'Pix',CARTAO_CREDITO:'Cartão de crédito',CARTAO_DEBITO:'Cartão de débito',BOLETO:'Boleto',TRANSFERENCIA:'Transferência'}

type Opt<T extends string> = { id: T; label: string }

export const GENEROS: Opt<Genero>[] = [
  { id: 'HOMEM', label: 'Masculino' },
  { id: 'MULHER', label: 'Feminino' },
  { id: 'OUTRO', label: 'Outros' },
  { id: 'NAOINFORMADO', label: 'Prefiro não informar' },
]

export const RACAS: Opt<Raca>[] = [
  { id: 'AMARELA', label: 'Amarela' },
  { id: 'BRANCA', label: 'Branca' },
  { id: 'INDIGENA', label: 'Indígena' },
  { id: 'PARDA', label: 'Parda' },
  { id: 'PRETA', label: 'Preta' },
  { id: 'NAOINFORMAR', label: 'Prefiro não informar' },
]

export const OPCOES_DEFICIENCIA: Opt<OpcaoDeficiencia>[] = [
  { id: 'NAO', label: 'Não' },
  { id: 'SIM', label: 'Sim' },
  { id: 'NAOINFORMAR', label: 'Prefiro não informar' },
]

export const TIPOS_DEFICIENCIA: Opt<TipoDeficiencia>[] = [
  { id: 'FISICA', label: 'Física' },
  { id: 'AUDITIVA_SURDEZ', label: 'Auditiva/Surdez' },
  { id: 'VISUAL', label: 'Visual' },
  { id: 'INTELECTUAL', label: 'Intelectual' },
  { id: 'MULTIPLA', label: 'Múltipla' },
]

export const TIPOS_DOCUMENTO: Opt<TipoDocumento>[] = [
  { id: 'CPF', label: 'CPF' },
  { id: 'PASSAPORTE', label: 'Passaporte' },
]

export const MOTIVOS_VIAGEM: Opt<MotivoViagem>[] = [
  { id: 'NEGOCIOS', label: 'Negócios / trabalho' },
  { id: 'LAZER_FERIAS', label: 'Lazer / férias' },
  { id: 'PARENTES_AMIGOS', label: 'Parentes / amigos' },
  { id: 'CONGRESSO_FEIRA', label: 'Congresso / feira' },
  { id: 'ESTUDOS_CURSOS', label: 'Estudos / cursos' },
  { id: 'SAUDE', label: 'Saúde' },
  { id: 'RELIGIAO', label: 'Religião' },
  { id: 'COMPRAS', label: 'Compras' },
]

export const MEIOS_TRANSPORTE: Opt<MeioTransporte>[] = [
  { id: 'AUTOMOVEL', label: 'Automóvel / caminhão' },
  { id: 'ONIBUS', label: 'Ônibus' },
  { id: 'MOTO', label: 'Moto' },
  { id: 'AVIAO', label: 'Avião' },
  { id: 'TREM', label: 'Trem' },
  { id: 'NAVIO_BARCO', label: 'Navio / barco' },
  { id: 'BICICLETA', label: 'Bicicleta' },
  { id: 'PE', label: 'A pé' },
]

/** ISO 3166-1 alpha-2 — os mais prováveis primeiro */
export const PAISES: Opt<string>[] = [
  { id: 'BR', label: 'Brasil' },
  { id: 'AR', label: 'Argentina' },
  { id: 'PY', label: 'Paraguai' },
  { id: 'UY', label: 'Uruguai' },
  { id: 'BO', label: 'Bolívia' },
  { id: 'CL', label: 'Chile' },
  { id: 'PE', label: 'Peru' },
  { id: 'CO', label: 'Colômbia' },
  { id: 'VE', label: 'Venezuela' },
  { id: 'EC', label: 'Equador' },
  { id: 'HT', label: 'Haiti' },
  { id: 'US', label: 'Estados Unidos' },
  { id: 'CA', label: 'Canadá' },
  { id: 'MX', label: 'México' },
  { id: 'PT', label: 'Portugal' },
  { id: 'ES', label: 'Espanha' },
  { id: 'IT', label: 'Itália' },
  { id: 'DE', label: 'Alemanha' },
  { id: 'FR', label: 'França' },
  { id: 'GB', label: 'Reino Unido' },
  { id: 'NL', label: 'Países Baixos' },
  { id: 'CH', label: 'Suíça' },
  { id: 'JP', label: 'Japão' },
  { id: 'CN', label: 'China' },
  { id: 'KR', label: 'Coreia do Sul' },
  { id: 'IN', label: 'Índia' },
  { id: 'AO', label: 'Angola' },
  { id: 'MZ', label: 'Moçambique' },
  { id: 'ZA', label: 'África do Sul' },
  { id: 'AU', label: 'Austrália' },
]
export const nomePais = (iso: string) => PAISES.find((p) => p.id === iso)?.label ?? iso

export const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO']

export const TIPOS_QUARTO: Opt<TipoQuarto>[] = [
  { id: 'SOLTEIRO', label: 'Single' },
  { id: 'CASAL', label: 'Casal' },
  { id: 'DUPLO_SOLTEIRO', label: 'Duplo solteiro' },
  { id: 'TRIPLO', label: 'Triplo' },
  { id: 'QUADRUPLO', label: 'Quádruplo' },
  { id: 'FAMILIA', label: 'Família' },
]
export const nomeTipo = (t: TipoQuarto) => TIPOS_QUARTO.find((x) => x.id === t)?.label ?? t

export const COMODIDADES = [
  'Ar-condicionado', 'Ventilador', 'TV', 'Wi-Fi', 'Frigobar', 'Banheiro privativo',
  'Chuveiro a gás', 'Aquecedor', 'Mesa de trabalho', 'Tomada USB', 'Blackout', 'Acessível (PCD)', 'Térreo',
]

export const REGIMES: Opt<RegimeTributario>[] = [
  { id: 'SIMPLES', label: 'Simples Nacional' },
  { id: 'MEI', label: 'MEI' },
  { id: 'PRESUMIDO', label: 'Lucro Presumido' },
  { id: 'REAL', label: 'Lucro Real' },
]

export const FORMAS_COBRANCA: Opt<FormaCobranca>[] = [
  { id: 'BOLETO', label: 'Boleto' },
  { id: 'PIX', label: 'Pix' },
  { id: 'TRANSFERENCIA', label: 'Transferência' },
]

export const CICLOS: Opt<CicloFaturamento>[] = [
  { id: 'MENSAL', label: 'Mensal (fatura única)' },
  { id: 'QUINZENAL', label: 'Quinzenal' },
  { id: 'SEMANAL', label: 'Semanal' },
  { id: 'POR_ESTADIA', label: 'A cada estadia' },
]

export const STATUS_ESTADIA: Record<StatusEstadia, string> = {
  RESERVADA: 'Reservada',
  HOSPEDADO: 'Hospedado',
  FINALIZADA: 'Finalizada',
  CANCELADA: 'Cancelada',
}

export const label = <T extends string>(opts: Opt<T>[], id: T | '') => opts.find((o) => o.id === id)?.label ?? '—'
