import { hojeISO } from './br.js'
export function nascimentoValido(valor: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) && !Number.isNaN(Date.parse(valor)) && new Date(valor).toISOString().slice(0,10) === valor && valor > '1900-01-01' && valor <= hojeISO()
}
export const AVISO_NASCIMENTO = 'Informe uma data depois de 01/01/1900 e que não esteja no futuro.'
