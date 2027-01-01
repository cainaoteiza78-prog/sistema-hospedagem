import {Wifi,WifiOff} from 'lucide-react'
import {Link} from 'react-router'
import {useDB} from '../data/store'
import {Button,cx} from './ui'
export function FaixaContingencia() {
  const {modo,contingencia:c,simularQueda,sincronizar}=useDB()
  if(!c?.pronto)return (c?.erro||modo==='real')?<p className="mb-4 rounded-md bg-ambar-50 p-3 text-caption text-ambar" role="status">{c?.pin==='criar'?'Saia e entre de novo com sua senha para preparar este computador para funcionar sem internet.':c?.erro||'Este navegador funciona online. Para contingência, peça ao gerente para autorizar este computador em Postos.'}{c?.pendentes? <Link to="/pendencias" className="ml-2 underline">Abrir Pendências</Link>:null}</p>:null
  return <div data-tour="offline-demo" className={cx('mb-5 space-y-2 rounded-md border p-4',c.offline||c.pendentes?'border-ambar/40 bg-ambar-50':'border-mata/30 bg-mata-50')} role="status">
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="flex items-center gap-2 text-caption font-bold">{c.offline?<WifiOff size={18}/>:<Wifi size={18}/>} {c.offline?`SEM INTERNET — ${c.pendentes} operações aguardando envio`:c.sincronizando?'Sincronizando…':c.pendentes?`${c.pendentes} operações aguardando envio`:'Sincronizado'}</p>
      <div className="flex flex-wrap gap-2">{modo==='demo'&&<Button size="sm" variant="secondary" onClick={simularQueda}>{c.simulado?'Restaurar internet':'Simular queda de internet'}</Button>}{!c.offline&&c.pendentes>0&&<Button size="sm" variant="secondary" onClick={sincronizar}>Sincronizar agora</Button>}<Link className="inline-flex min-h-11 items-center text-caption font-bold underline" to="/pendencias">Pendências da sincronização</Link></div></div>
    {c.offline&&<p className="text-micro">Somente operações do posto. Novas reservas da internet aparecerão quando a conexão voltar. Pedidos de nota serão preparados e validados ao sincronizar.</p>}
    {c.fila.some(op=>op.erro)&&<Link to="/pendencias" className="block text-caption font-bold underline">{c.fila.filter(op=>op.erro).length} {c.fila.filter(op=>op.erro).length===1?'operação precisa':'operações precisam'} de atenção — abrir Pendências</Link>}
    {c.erro&&<p className="text-caption text-danger">{c.erro}</p>}
  </div>
}
