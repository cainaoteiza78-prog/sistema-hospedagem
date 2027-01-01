import { useEffect, useState } from 'react'
import { FilePlus2 } from 'lucide-react'
import { NotaDiretaModal } from '../components/NotaDiretaModal'
import { Badge, Button, Card, PageHeader } from '../components/ui'
import { SolicitarNotaModal } from '../components/SolicitarNotaModal'
import { PedidoDetalhe } from '../components/PedidoNota'
import {rotuloNota} from '../lib/nfse-interface'
import { useDB } from '../data/store'
import { aSolicitarNota, valorEstadia } from '../data/regras'
import { brl, dataBR, digits } from '../lib/br'

export function Notas() {
  const { db } = useDB()
  const [pedido, setPedido] = useState<{ empresaId?: string; estadiaId?: string } | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [direta, setDireta] = useState(false), [abrirDoc, setAbrirDoc] = useState('')
  useEffect(() => { if (!abrirDoc) return; const n = db.notas.filter((n) => n.status === 'SOLICITADA' && digits(n.tomadorDoc) === abrirDoc).sort((a, b) => b.solicitadaEm.localeCompare(a.solicitadaEm))[0]; if (n) { setId(n.id); setAbrirDoc('') } }, [abrirDoc, db.notas])
  const pend = aSolicitarNota(db), empresas = db.empresas.filter((e) => pend.some((s) => s.empresaId === e.id)), nota = db.notas.find((n) => n.id === id)
  return <>
    <PageHeader eyebrow="Financeiro" title="Notas fiscais" actions={<Button icon={<FilePlus2 size={16} />} onClick={() => setDireta(true)}>Nova nota</Button>} />
    <section data-tour="notas-a-emitir notas-a-solicitar" className="mb-8"><h2 className="eyebrow mb-3 text-graphite">A solicitar</h2><div className="grid gap-3 md:grid-cols-2">
      {empresas.map((emp) => { const es = pend.filter((e) => e.empresaId === emp.id); return <Card key={emp.id}><p className="text-section">{emp.nomeFantasia || emp.razaoSocial}</p><p className="mb-3 text-caption text-muted">Fechamento · {es.length} estadia(s) · {brl(es.reduce((v, e) => v + valorEstadia(e), 0))}</p><Button size="sm" onClick={() => setPedido({ empresaId: emp.id })}>Solicitar nota</Button></Card> })}
      {pend.filter((e) => !e.empresaId).map((e) => <Card key={e.id}><p className="text-section">{db.hospedes.find((h) => h.id === e.hospedeIds[0])?.nome}</p><p className="mb-3 text-caption text-muted">Avulso · {brl(valorEstadia(e))}</p><div className="flex gap-2"><Button size="sm" onClick={() => setPedido({ estadiaId: e.id })}>Solicitar nota</Button></div></Card>)}
      {!pend.length && <Card><p className="text-caption text-muted">Nenhuma estadia encerrada sem nota. Faça um check-out em Quartos.</p></Card>}
    </div></section>
    {(['SOLICITADA','ENVIANDO','ERRO_EMISSAO','EMITIDA','CANCELADA'] as const).map((status) => <section key={status} className="mb-8" data-tour={`notas-${status}`}><h2 className="eyebrow mb-3 text-graphite">{rotuloNota[status]}</h2><Card pad={false}>
      {db.notas.filter((n) => n.status === status).sort((a, b) => b.solicitadaEm.localeCompare(a.solicitadaEm)).map((n) => <div key={n.id} className="flex flex-wrap items-center gap-3 border-b border-line p-4 last:border-0"><button className="min-w-40 flex-1 text-left" onClick={() => setId(n.id)}><p className="text-body font-bold">{n.tomadorNome}</p><p className="text-caption text-muted">{dataBR(n.solicitadaEm)} · {brl(n.valor)}{n.numero && ` · Nº ${n.numero}`}</p></button><Badge tone={status === 'EMITIDA' ? 'mata' : status === 'CANCELADA' ? 'danger' : 'ambar'}>{rotuloNota[status]}</Badge><Button size="sm" variant="secondary" onClick={() => setId(n.id)}>Ver pedido</Button></div>)}
      {!db.notas.some((n) => n.status === status) && <p className="p-4 text-caption text-muted">Nenhuma nota nesta situação.</p>}
    </Card></section>)}
    {direta && <NotaDiretaModal onClose={() => setDireta(false)} onCriada={(doc) => { setDireta(false); setAbrirDoc(doc) }} />}
    {pedido && <SolicitarNotaModal {...pedido} onClose={() => setPedido(null)} />}
    {nota && <PedidoDetalhe nota={nota} onClose={() => setId(null)} />}
  </>
}
export {PedidoDetalhe} from '../components/PedidoNota'
