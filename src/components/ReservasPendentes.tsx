import { useState } from 'react'
import { useDB } from '../data/store'
import { Button,Card } from './ui'
import { CancelarReservaModal } from './CancelarReservaModal'
import {brl,dataBR} from '../lib/br'
import {valorEstadia} from '../data/regras'
export function ReservasPendentes() {
  const { db,confirmarReservaPendente }=useDB(),[cancelar,setCancelar]=useState<string|null>(null)
  const pendentes=db.estadias.filter(e=>e.status==='RESERVADA'&&e.aguardandoConfirmacao)
  if(!pendentes.length) return null
  return <>{[false,true].map(offline=>{
    const reservas=pendentes.filter(e=>e.registradoOffline===offline)
    return reservas.length>0&&<Card key={String(offline)} className="mb-5 border-ambar"><h2 className="text-section">{offline?'Reservas feitas enquanto o hotel estava sem internet':'Reservas da empresa para confirmar'}</h2>{reservas.map(e=><div key={e.id} className="mt-3 flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1 basis-56 break-words text-caption">
        {!offline&&<><p className="font-bold">{e.hospedeIds.map(id=>db.hospedes.find(h=>h.id===id)?.nome).filter(Boolean).join(', ')}</p><p>{db.empresas.find(emp=>emp.id===e.empresaId)?.nomeFantasia}</p></>}
        <p>Código {e.codigo} · quarto {db.acomodacoes.find(a=>a.id===e.acomodacaoId)?.numero}</p>
        {!offline&&<p>{dataBR(e.entrada)} → {dataBR(e.saida)} · {brl(valorEstadia(e))}</p>}
      </div><Button size="sm" onClick={()=>confirmarReservaPendente(e.id)}>Confirmar</Button><Button size="sm" variant="danger" onClick={()=>setCancelar(e.id)}>Cancelar</Button>
    </div>)}</Card>
  })}{cancelar&&<CancelarReservaModal id={cancelar} onClose={()=>setCancelar(null)} />}</>
}
