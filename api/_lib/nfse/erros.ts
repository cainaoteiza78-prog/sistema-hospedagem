export const duplicidadeFiscal=(codigo:string,original='')=>codigo==='E0014'||/duplicidade|duplicad|(?:DPS|NFS-e)[^.]{0,80}já (?:existe|gerada)|já existe[^.]{0,80}NFS-e/i.test(original)
export const codigoRecusaDefinitiva=(codigo:string)=>/^E\d+$/.test(codigo)&&codigo!=='E0014'||['DADOS_FISCAIS_INCOMPLETOS','NFSE_CREDENCIAL','NFSE_SALDO'].includes(codigo)
export function mensagemFiscal(codigo:string,original=''){
 if(codigo==='NFSE_DESLIGADA')return 'A emissão automática está desligada. Use o pedido manual ou peça ao gerente para conferir a configuração.'
 if(codigo==='NFSE_CONFIGURACAO')return 'A configuração fiscal não corresponde ao ambiente. Peça ao gerente para conferir o ambiente e o acesso ao serviço fiscal.'
 if(codigo==='NFSE_EM_ANDAMENTO')return 'Esta nota já está sendo emitida. Aguarde e atualize a lista; após cinco minutos o sistema consultará a mesma DPS.'
 if(codigo==='E0037')return 'O governo recusou porque o município não tem convênio ativo neste ambiente. No sandbox de Piedade isso é esperado; mantenha a produção desligada.'
 if(codigo==='E1235')return 'O governo recusou a estrutura da nota. Peça ao suporte para corrigir o gerador; depois use Tentar de novo, ou cancele o pedido para corrigir os dados.'
 if(codigo==='E0015')return 'A competência ficou posterior à emissão. Peça ao suporte para conferir as datas e use Tentar de novo; cancele o pedido se precisar corrigir o cadastro.'
 if(codigo==='E2404')return 'O governo confirmou que esta DPS não gerou uma nota. Use Tentar de novo, cancele o pedido para corrigir os dados ou registre a nota emitida à mão.'
 if(['E1280','E1284','E0080','E0096','E0188','E0206','E0248','E0266','E0478'].includes(codigo))return 'O governo recusou um CPF ou CNPJ inválido. Cancele o pedido, corrija o documento no cadastro e solicite a nota novamente.'
 if(codigo==='E0014'||/duplicidade|já existe|duplicad/i.test(original))return 'O governo informou duplicidade. Consulte a mesma DPS para recuperar a nota; não crie outro pedido nem outro número.'
 if(codigo==='DADOS_FISCAIS_INCOMPLETOS')return 'Faltam dados fiscais no pedido congelado. Cancele o pedido, corrija os campos indicados no cadastro e solicite a nota de novo.'
 if(codigo==='NFSE_CREDENCIAL'||codigo==='NFSE_SALDO')return 'O serviço fiscal recusou o acesso ou o saldo. Peça ao gerente para conferir a conta; as chamadas externas foram interrompidas.'
 if(/schema|esquema|leiaute|RNG9997/i.test(codigo+' '+original))return 'O governo recusou a estrutura do XML. Informe o código ao suporte para corrigir o gerador antes de tentar novamente.'
 if(/CNPJ|CPF|inscrição/i.test(original))return 'O governo recusou a identificação fiscal. Confira os cadastros com o contador e o código de retorno antes de repetir.'
 if(/data|competência/i.test(original))return 'O governo recusou a data fiscal. Confira a competência e o horário do pedido com o contador antes de repetir.'
 if(codigo==='NFSE_CONSULTA_INDETERMINADA'||codigo==='NFSE_RETORNO_INVALIDO'||codigo==='NFSE_TRANSPORTE')return 'Não foi possível confirmar o resultado. A DPS está preservada; tente novamente para consultá-la antes de qualquer reenvio.'
 return `O governo recusou a operação (código ${/^[A-Z_0-9]{1,80}$/.test(codigo)?codigo:'DESCONHECIDO'}). Informe o código ao gerente e confira a mesma DPS antes de tentar novamente.`
}
export class FalhaNfse extends Error {
 constructor(public codigo:string,public original:string){super(mensagemFiscal(codigo,original))}
}
