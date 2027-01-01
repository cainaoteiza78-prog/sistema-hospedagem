import { codigoCurto, uid } from '../lib/br'
import { enderecoVazio } from './vazio'
import type { Acomodacao, Empresa, Hospede, Vinculo } from './types'

export function hospedeVazio(parcial: Partial<Hospede> = {}): Hospede {
  const agora = new Date().toISOString()
  return {
    id: uid(), nome: '', nomeSocial: '', nacionalidade: 'BR', genero: '', dataNascimento: '', raca: '', deficiencia: '', tipoDeficiencia: '',
    tipoDocumento: 'CPF', numeroDocumento: '', email: '', telefone: '', paisResidencia: 'BR', endereco: enderecoVazio(),
    responsavelTipoDoc: '', responsavelDocumento: '', responsavelNome: '', motivoViagem: '', meioTransporte: '',
    rg: '', rgOrgao: '', profissao: '', veiculoPlaca: '', veiculoModelo: '', ultimaProcedencia: '', proximoDestino: '', observacoes: '',
    criadoPorEmpresaId: null, consentimentoVersao: '', consentimentoEm: '', origem: 'RECEPCAO', tokenFicha: codigoCurto(8), criadoEm: agora, atualizadoEm: agora, ...parcial,
  }
}

export function empresaVazia(): Empresa {
  return {
    id: uid(), cnpj: '', razaoSocial: '', nomeFantasia: '', inscricaoEstadual: '', ieIsento: false, inscricaoMunicipal: '',
    endereco: enderecoVazio(), telefone: '', emailNfe: '', retemIss: false, exigePedidoCompra: false, observacoesNota: '',
    financeiroNome: '', financeiroEmail: '', financeiroTelefone: '', solicitanteNome: '', solicitanteEmail: '', solicitanteTelefone: '',
    formaCobranca: 'BOLETO', ciclo: 'MENSAL', diaFechamento: 30, prazoVencimentoDias: 15, limiteCredito: 0, tarifas: {}, cafeIncluso: true,
    contratoInicio: '', contratoFim: '', status: 'ATIVA', criadoEm: new Date().toISOString(),
  }
}

export function acomodacaoVazia(): Acomodacao {
  return {
    id: uid(), numero: '', bloco: '', tipo: 'SOLTEIRO', capacidade: 1, camasCasal: 0, camasSolteiro: 1,
    comodidades: ['TV', 'Wi-Fi', 'Banheiro privativo'], tarifaBalcao: 0, status: 'DISPONIVEL', observacoes: '', ativo: true, nome: '', extras: {},
  }
}

export function vinculoNovo(hospedeId: string, empresaId: string, v: Partial<Vinculo> = {}): Vinculo {
  return {
    id: uid(), hospedeId, empresaId, nomeInformado: '', matricula: '', cargo: '', centroCusto: '', podeReservarSozinho: false, tetoDiaria: 0, tetoDiariasMes: 0,
    ativo: true, criadoEm: new Date().toISOString(), ...v,
  }
}

