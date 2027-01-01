import { Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { UFS } from '../data/dominios'
import type { Endereco } from '../data/types'
import { buscarCep, digits, maskCep } from '../lib/br'
import { Field } from './ui'

/** Endereço com preenchimento por CEP (ViaCEP devolve também o código IBGE exigido pela FNRH e pela NFS-e). */
export function EnderecoFields({ value, onChange, fnrh, required }: { value: Endereco; onChange: (e: Endereco) => void; fnrh?: boolean; required?: boolean }) {
  const [buscando, setBuscando] = useState(false)
  const [erro, setErro] = useState('')
  // Respostas do ViaCEP podem chegar fora de ordem: só vale a da última busca, aplicada sobre o valor mais recente.
  const atual = useRef(value)
  atual.current = value
  const ultimaBusca = useRef('')
  const set = (p: Partial<Endereco>) => onChange({ ...value, ...p })

  async function onCep(v: string) {
    const cep = maskCep(v)
    set({ cep })
    setErro('')
    ultimaBusca.current = cep
    if (digits(cep).length !== 8) return setBuscando(false)
    setBuscando(true)
    const r = await buscarCep(cep)
    if (ultimaBusca.current !== cep) return
    setBuscando(false)
    const base = atual.current
    if (r) onChange({ ...base, cep, logradouro: r.logradouro || base.logradouro, bairro: r.bairro || base.bairro, cidade: r.cidade, uf: r.uf, cidadeIbge: r.ibge })
    else setErro('CEP não encontrado — preencha cidade e UF manualmente.')
  }

  return (
    <div className="grid gap-4 sm:grid-cols-6">
      <Field label="CEP" fnrh={fnrh} required={required} className="sm:col-span-2" error={erro} hint="Preenche rua, cidade e código IBGE">
        <div className="relative">
          <input className="field tnum" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={value.cep} onChange={(e) => onCep(e.target.value)} />
          {buscando && <Loader2 size={16} className="absolute top-1/2 right-3 -translate-y-1/2 animate-spin text-muted" />}
        </div>
      </Field>
      <Field label="Logradouro" fnrh={fnrh} required={required || !!digits(value.cep)} className="sm:col-span-4">
        <input className="field" autoComplete="address-line1" value={value.logradouro} onChange={(e) => set({ logradouro: e.target.value })} />
      </Field>
      <Field label="Número" fnrh={fnrh} required={required || !!digits(value.cep)} className="sm:col-span-2">
        <input className="field" value={value.numero} onChange={(e) => set({ numero: e.target.value })} />
      </Field>
      <Field label="Complemento" fnrh={fnrh} className="sm:col-span-4">
        <input className="field" value={value.complemento} onChange={(e) => set({ complemento: e.target.value })} />
      </Field>
      <Field label="Bairro" fnrh={fnrh} required={required || !!digits(value.cep)} className="sm:col-span-3">
        <input className="field" value={value.bairro} onChange={(e) => set({ bairro: e.target.value })} />
      </Field>
      <Field label="Cidade" required className="sm:col-span-3">
        <input className="field" value={value.cidade} onChange={(e) => set({ cidade: e.target.value, cidadeIbge: '' })} />
      </Field>
      <Field label="UF" fnrh={fnrh} required className="sm:col-span-2">
        <select className="field" value={value.uf} onChange={(e) => set({ uf: e.target.value })}>
          <option value="">—</option>
          {UFS.map((u) => <option key={u}>{u}</option>)}
        </select>
      </Field>
      <Field label="Cód. IBGE" fnrh={fnrh} required className="sm:col-span-4" hint={value.cidadeIbge ? 'Preenchido pelo CEP' : '7 dígitos'}>
        <input className="field tnum" inputMode="numeric" value={value.cidadeIbge} onChange={(e) => set({ cidadeIbge: digits(e.target.value).slice(0, 7) })} />
      </Field>
    </div>
  )
}
