/**
 * Regras da FNRH Digital (API SNRHos v2) aplicadas ao cadastro do hóspede:
 * o que falta para o registro poder ser enviado, e o payload no formato do endpoint de reservas.
 */
import type { Estadia, Hospede } from '../data/types'
import { digits, idade } from './br'

export { pendenciasFnrh } from '../data/regras'
import { pendenciasFnrh, type Pendencia } from '../data/regras'
/** Pendências do hotel (não exigidas pela FNRH, mas necessárias à operação) */
export function pendenciasHotel(h: Hospede): Pendencia[] {
  const p: Pendencia[] = []
  if (digits(h.telefone).length < 10) p.push({ campo: 'telefone', label: 'Celular' })
  if (!h.consentimentoEm) p.push({ campo: 'consentimentoEm', label: 'Aceite LGPD' })
  return p
}

export type NivelFicha = 'COMPLETA' | 'QUASE' | 'INCOMPLETA'
export function nivelFicha(h: Hospede): { nivel: NivelFicha; faltam: number; pct: number } {
  const faltam = pendenciasFnrh(h).length
  const total = 16
  const pct = Math.round(((total - Math.min(faltam, total)) / total) * 100)
  return { nivel: faltam === 0 ? 'COMPLETA' : faltam <= 3 ? 'QUASE' : 'INCOMPLETA', faltam, pct }
}

/** Monta o corpo do POST /reservas (v2) como o SNRHos espera. Apenas pré-visualização no MVP. */
export function payloadFnrh(e: Estadia, hospedes: Hospede[]) {
  return {
    reserva: {
      numero_reserva: e.codigo,
      numero_reserva_ota: '',
      data_entrada: e.entrada,
      data_saida: e.saida,
      quantidade_hospede_adulto: hospedes.filter((h) => (idade(h.dataNascimento) ?? 18) >= 18).length,
      quantidade_hospede_menor: hospedes.filter((h) => (idade(h.dataNascimento) ?? 18) < 18).length,
      origem_reserva_id: 'MEIOHOSPEDAGEM',
    },
    dados_hospede: hospedes.map((h, i) => ({
      is_principal: i === 0,
      situacao_hospede: e.status === 'HOSPEDADO' ? 'CHECKIN_REALIZADO' : 'PRECHECKIN_PENDENTE',
      check_in_em: e.checkinEm ? e.checkinEm.slice(0, 19) : '',
      check_out_em: e.checkoutEm ? e.checkoutEm.slice(0, 19) : '',
      dados_pessoais: {
        nome: h.nome.toUpperCase(),
        nome_social: h.nomeSocial,
        PaisNacionalidade_id: h.nacionalidade,
        genero_id: h.genero,
        GeneroDescricao: '',
        data_nascimento: h.dataNascimento,
        raca_id: h.raca,
        deficiencia_id: h.deficiencia,
        tipo_deficiencia_id: h.deficiencia === 'SIM' ? h.tipoDeficiencia : '',
        documento_id: { numero_documento: h.tipoDocumento === 'CPF' ? digits(h.numeroDocumento) : h.numeroDocumento.toUpperCase(), tipo_documento_id: h.tipoDocumento },
        contato: {
          email: h.email,
          telefone: digits(h.telefone),
          cep: digits(h.endereco.cep),
          logradouro: h.endereco.logradouro,
          numero: h.endereco.numero,
          complemento: h.endereco.complemento,
          bairro: h.endereco.bairro,
          PaisResidencia_id: h.paisResidencia,
          cidade_id: h.paisResidencia === 'BR' ? Number(h.endereco.cidadeIbge) || 0 : 0,
          estado_id: h.paisResidencia === 'BR' ? h.endereco.uf : '',
        },
      },
      responsavel: {
        numero_documento: digits(h.responsavelDocumento),
        tipo_documento_id: h.responsavelTipoDoc,
      },
      dados_ficha: { motivo_viagem_id: h.motivoViagem, meio_transporte_id: h.meioTransporte },
    })),
  }
}
