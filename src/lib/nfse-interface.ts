import type {NotaFiscal} from '../data/types'
import {codigoRecusaDefinitiva,mensagemFiscal} from '../../api/_lib/nfse/erros'
export const rotuloNota={SOLICITADA:'Solicitada',ENVIANDO:'Enviando',ERRO_EMISSAO:'Erro na emissão',EMITIDA:'Emitida',CANCELADA:'Cancelada'}
export const recusaDefinitiva=(n:NotaFiscal)=>!n.resultadoIncerto&&n.status==='ERRO_EMISSAO'&&codigoRecusaDefinitiva(n.ultimoErroCodigo??'')
export const permiteManual=(n:NotaFiscal,automatica:boolean)=>(!automatica||n.status==='ERRO_EMISSAO')&&(n.status==='SOLICITADA'&&!n.numeroDps||recusaDefinitiva(n))
export function acaoErroNota(n:NotaFiscal){
 if(n.resultadoIncerto)return 'Há uma transmissão anterior sem confirmação. Consulte a mesma DPS; uma recusa posterior não libera outro pedido nem confirmação manual.'
 if(recusaDefinitiva(n))return mensagemFiscal(n.ultimoErroCodigo??'',n.ultimoErroMensagem)
 if(n.ultimoErroCodigo==='E0037')return 'O município não tem convênio neste ambiente de teste. Use a reserva manual; mantenha a produção desligada.'
 if(n.ultimoErroCodigo==='DADOS_FISCAIS_INCOMPLETOS')return 'Faltam dados fiscais no pedido congelado. Confira com o gerente; cancele o pedido antes de corrigir o cadastro e solicitar outro.'
 if(['NFSE_CREDENCIAL','NFSE_SALDO'].includes(n.ultimoErroCodigo??''))return 'O serviço fiscal recusou o acesso ou o saldo. Peça ao gerente para conferir a conta; use a reserva manual.'
 return 'Resultado fiscal não confirmado. Consulte a mesma DPS antes de tentar novamente; mantenha este pedido e seu número.'
}
