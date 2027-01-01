import {ROTULOS_PAGAMENTO} from '../data/dominios'
import { useState } from 'react'
import { useDB } from '../data/store'
import type { Estadia, FormaPagamento, NotaFiscal } from '../data/types'
import { saldo, valorEstadia } from '../data/regras'
import { brl, hojeISO } from '../lib/br'
import { Button, Field, Modal, useToast } from './ui'

export function PagamentoModal({ estadia, nota, onClose }: { estadia?: Estadia; nota?: NotaFiscal; onClose: () => void }) {
  const { db, registrarPagamento } = useDB(), toast = useToast()
  const restante = saldo(estadia ? valorEstadia(estadia) : nota!.valor, db.pagamentos.filter((p) => !p.estornadoEm && (estadia ? p.estadiaId === estadia.id : p.notaId === nota!.id)).map((p) => p.valor))
  const [valor, setValor] = useState(String(restante)), [forma, setForma] = useState<FormaPagamento>('PIX'), [data, setData] = useState(hojeISO()), [obs, setObs] = useState(''), [busy, setBusy] = useState(false)
  const formas: FormaPagamento[] = estadia ? ['DINHEIRO','PIX','CARTAO_CREDITO','CARTAO_DEBITO'] : ['BOLETO','PIX','TRANSFERENCIA']
  const salvar = async () => {
    setBusy(true)
    const ok = await registrarPagamento({ estadiaId: estadia?.id, notaId: nota?.id, valor: Number(valor), forma, recebidoEm: data, observacao: obs })
    setBusy(false)
    if (ok) { toast('Pagamento registrado.'); onClose() }
  }
  return <Modal open onClose={onClose} title="Registrar pagamento" footer={<><Button variant="secondary" onClick={onClose}>Agora não</Button><Button disabled={busy || !data || Number(valor) <= 0 || Number(valor) > restante} onClick={salvar}>Confirmar pagamento</Button></>}>
    <div className="space-y-4"><p className="text-body font-bold">Saldo: {brl(restante)}</p>
      <Field label="Valor (R$)" error={Number(valor)>restante?`O valor não pode ultrapassar o saldo de ${brl(restante)}.`:undefined}><input className="field" type="number" min="0.01" step="0.01" max={restante} value={valor} onChange={(e) => setValor(e.target.value)} /></Field>
      <Field label="Forma de pagamento"><select className="field" value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>{formas.map((f) => <option key={f} value={f}>{ROTULOS_PAGAMENTO[f]}</option>)}</select></Field>
      <Field label="Data do recebimento"><input className="field" type="date" value={data} onChange={(e) => setData(e.target.value)} /></Field>
      <Field label="Observação"><input className="field" maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
    </div>
  </Modal>
}
