import { useDB } from '../data/store'
import {Link} from 'react-router'
import {ROTULOS_PAPEL} from '../data/dominios'
export function Conta() {
  const { modo,sessao,sair }=useDB()
  if(modo==='demo'||!sessao) return null
  return <div className="space-y-1 text-caption"><p>{sessao.nome} · {ROTULOS_PAPEL[sessao.papel]}</p><div className="flex flex-wrap gap-3"><Link className="inline-flex min-h-11 items-center underline" to="/conta">Minha conta</Link><button className="min-h-11 font-bold underline" onClick={()=>sair()}>Sair</button><button className="min-h-11 underline" onClick={()=>sair(true)}>Sair de todos os aparelhos</button></div></div>
}
