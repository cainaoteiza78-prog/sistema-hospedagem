import type { DB,Hotel,Endereco } from './types'
export const DB_VERSAO=2
export const enderecoVazio=():Endereco=>({cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',cidadeIbge:'',uf:''})
export function dbVazio():DB {
  const hotel:Hotel={razaoSocial:'',nomeFantasia:'',cnpj:'',inscricaoEstadual:'',inscricaoMunicipal:'',cnae:'',regime:'SIMPLES',itemLc116:'',codTributacaoNacional:'',codNbs:'',aliquotaIss:'',endereco:{cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',cidadeIbge:'',uf:''},telefone:'',email:'',site:'',cadastur:'',cadasturValidade:'',serieDps:'',proximoNumeroDps:'',ambienteNfse:'HOMOLOGACAO',certificadoA1:'',contadorNome:'',contadorEmail:'',banco:'',agencia:'',conta:'',chavePix:'',horarioCheckin:'12:00',horarioCheckout:'12:00',emissorTelefone:''}
  return {versao:DB_VERSAO,hotel,acomodacoes:[],empresas:[],hospedes:[],vinculos:[],estadias:[],notas:[],pagamentos:[]}
}
