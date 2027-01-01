import { useState } from 'react'
import { Badge, Button, Card, PageHeader } from '../components/ui'
import { useDB } from '../data/store'
import type { StatusNota } from '../data/types'
import { brl, dataBR } from '../lib/br'
import { PedidoDetalhe } from './Notas'
import {rotuloNota} from '../lib/nfse-interface'
import { Conta } from '../components/Conta'

export function Emissor() {
  const { db, modo, auditarLeitura } = useDB(), [status, setStatus] = useState<StatusNota>('SOLICITADA'), [id, setId] = useState<string | null>(null)
  const n = db.notas.find((n) => n.id === id)
  return <div className="mx-auto max-w-5xl px-4 py-8"><PageHeader eyebrow="Parceiro emissor" title="Fila de notas" actions={modo === 'real' ? <Conta /> : <a className="text-caption font-bold text-brand-ink" href="#/">Recepção</a>} />
    <div className="mb-5 flex flex-wrap gap-2">{(['SOLICITADA','ENVIANDO','ERRO_EMISSAO','EMITIDA','CANCELADA'] as const).map((s) => <Button key={s} variant={status === s ? 'primary' : 'secondary'} onClick={() => setStatus(s)}>{rotuloNota[s]}</Button>)}</div>
    <Card pad={false}>{db.notas.filter((n) => n.status === status).sort((a, b) => a.solicitadaEm.localeCompare(b.solicitadaEm)).map((n) => <div className="flex flex-wrap items-center gap-3 border-b border-line p-4" key={n.id}><div className="flex-1"><p className="text-section">{n.tomadorNome}</p><p className="text-caption text-muted">{dataBR(n.solicitadaEm)} · {brl(n.valor)}</p></div><Badge>{rotuloNota[n.status]}</Badge><Button onClick={async () => {if(modo==='demo'||await auditarLeitura('NOTA_ABERTA',n.id))setId(n.id)}}>Abrir pedido</Button></div>)}{!db.notas.some((n) => n.status === status) && <p className="p-5 text-caption text-muted">Nenhum pedido nesta situação.</p>}</Card>
    {n && <PedidoDetalhe nota={n} emissor onClose={() => setId(null)} />}
  </div>
}
