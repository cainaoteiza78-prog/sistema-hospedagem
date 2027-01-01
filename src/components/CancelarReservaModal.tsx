import { useState } from 'react'
import { useDB } from '../data/store'
import { Button, Field, Modal, useToast } from './ui'

export function CancelarReservaModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { cancelarReserva } = useDB(), toast = useToast(), [motivo, setMotivo] = useState(''), [busy, setBusy] = useState(false)
  return <Modal open onClose={onClose} title="Cancelar reserva" footer={<><Button variant="secondary" onClick={onClose}>Voltar</Button><Button variant="danger" disabled={busy || motivo.trim().length < 10} onClick={async () => { setBusy(true); if (await cancelarReserva(id, motivo)) { toast('Reserva cancelada.'); onClose() } setBusy(false) }}>Confirmar cancelamento</Button></>}>
    <div className="space-y-4"><Field label="Motivo" hint="Pelo menos 10 caracteres"><textarea className="field" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={1000} /></Field><Button variant="secondary" onClick={() => setMotivo('Não compareceu')}>Não compareceu</Button></div>
  </Modal>
}
