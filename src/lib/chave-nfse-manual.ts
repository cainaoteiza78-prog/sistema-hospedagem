import {digits} from './br'

export function erroChaveNfseManual(chave:string,cnpj:string):string {
 if(!/^\d{50}$/.test(chave))return 'Informe a chave de acesso de 50 dígitos.'
 if(chave.slice(0,7)!=='3537800')return 'A chave deve ser de Piedade (3537800).'
 const documento=digits(cnpj)
 if(documento.length!==14||chave.slice(9,23)!==documento)return 'A chave deve conter o CNPJ do hotel nas posições 10 a 23.'
 return ''
}
