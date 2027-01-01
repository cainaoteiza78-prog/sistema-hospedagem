import type {Hotel,FiscalNfse} from '../data/types'
export const FISCAL_REFERENCIA:FiscalNfse={versao:'1.01',opSimpNac:'3',regApTribSN:'1',regEspTrib:'0',tribISSQN:'1',cstPisCofins:'00',tpRetPisCofins:'0',pTotTribSN:'2.01'}
export const fiscalDoHotel=(h:Hotel):FiscalNfse=>({...FISCAL_REFERENCIA,serieDps:h.serieDps,pTotTribSN:h.percentualTributosSimples??'2.01'})
