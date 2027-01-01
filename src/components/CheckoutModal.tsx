import { useState } from 'react'
import { useDB } from '../data/store'
import type { Estadia } from '../data/types'
import { valorEstadia } from '../data/regras'
import { brl, hojeISO } from '../lib/br'
import { Button, Modal, useToast } from './ui'

export function CheckoutModal({ estadia, onClose }: { estadia: Estadia; onClose: () => void }) {
  const { fazerCheckout } = useDB(), toast = useToast()
  const [busy, setBusy] = useState(false)
  const confirmar = async () => {
    setBusy(true)
    if (await fazerCheckout(estadia.id)) {
      toast('Check-out registrado. Quarto em limpeza.')
      onClose()
    }
    setBusy(false)
  }
  const total = valorEstadia({ ...estadia, saida: hojeISO() > estadia.entrada ? hojeISO() : estadia.entrada })
  return <Modal open onClose={onClose} title="Confirmar check-out" footer={<><Button variant="secondary" onClick={onClose}>Voltar</Button><Button disabled={busy} onClick={confirmar}>Confirmar check-out</Button></>}>
    <p className="text-body">Diárias efetivas: <b>{brl(total)}</b>. O quarto ficará em limpeza.{estadia.empresaId && ' A estadia entra no fechamento da empresa.'}</p>
  </Modal>
}
