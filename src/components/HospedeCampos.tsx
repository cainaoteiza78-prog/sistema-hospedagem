/**
 * Blocos do cadastro de hóspede. Os mesmos blocos servem à recepção (tudo numa tela),
 * ao portal da empresa e à ficha no celular do hóspede (um bloco por passo).
 */
import { ShieldCheck } from 'lucide-react'
import {
  GENEROS, MEIOS_TRANSPORTE, MOTIVOS_VIAGEM, OPCOES_DEFICIENCIA, PAISES, RACAS, TIPOS_DEFICIENCIA, TIPOS_DOCUMENTO,
} from '../data/dominios'
import type { Hospede } from '../data/types'
import { cpfValido, digits, idade, maskCpf, maskFone, maskPlaca,hojeISO } from '../lib/br'
import { nascimentoValido, AVISO_NASCIMENTO } from '../lib/nascimento'
import { EnderecoFields } from './EnderecoFields'
import { Field, Pills } from './ui'

export type SetH = (p: Partial<Hospede>) => void
interface P { h: Hospede; set: SetH; compacto?: boolean; travarDocumento?: boolean }

export function BlocoIdentificacao({ h, set, compacto, travarDocumento }: P) {
  const cpfErro = h.tipoDocumento === 'CPF' && digits(h.numeroDocumento).length === 11 && !cpfValido(h.numeroDocumento) ? 'CPF inválido' : undefined
  const anos = idade(h.dataNascimento)
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome completo" required fnrh className="sm:col-span-2">
          <input className="field" autoComplete="name" value={h.nome} onChange={(e) => set({ nome: e.target.value })} />
        </Field>
        <Field label="Nome social" fnrh hint="Opcional — como prefere ser chamado(a)">
          <input className="field" value={h.nomeSocial} onChange={(e) => set({ nomeSocial: e.target.value })} />
        </Field>
        <Field label="Data de nascimento" required fnrh error={h.dataNascimento && !nascimentoValido(h.dataNascimento) ? AVISO_NASCIMENTO : undefined} hint={anos !== null ? `${anos} anos` : undefined}>
          <input className="field tnum" type="date" autoComplete="bday" min="1900-01-02" max={hojeISO()} value={h.dataNascimento} onChange={(e) => set({ dataNascimento: e.target.value })} />
        </Field>
        <Field label="Documento" required fnrh>
          <select className="field" disabled={travarDocumento} value={h.tipoDocumento} onChange={(e) => set({ tipoDocumento: e.target.value as Hospede['tipoDocumento'], numeroDocumento: '' })}>
            {TIPOS_DOCUMENTO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </Field>
        <Field label={h.tipoDocumento === 'CPF' ? 'Número do CPF' : 'Número do passaporte'} required fnrh error={cpfErro}>
          <input
            className="field tnum"
            inputMode={h.tipoDocumento === 'CPF' ? 'numeric' : 'text'}
            aria-invalid={!!cpfErro}
            disabled={travarDocumento}
            value={h.numeroDocumento}
            onChange={(e) => set({ numeroDocumento: h.tipoDocumento === 'CPF' ? maskCpf(e.target.value) : e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="Nacionalidade" required fnrh>
          <select className="field" value={h.nacionalidade} onChange={(e) => set({ nacionalidade: e.target.value })}>
            <option value="">Selecione…</option>
            {PAISES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </Field>
        {!compacto && (
          <div className="grid grid-cols-3 gap-3">
            <Field label="RG" className="col-span-2"><input className="field" value={h.rg} onChange={(e) => set({ rg: e.target.value })} /></Field>
            <Field label="Órgão/UF"><input className="field" placeholder="SSP/SP" value={h.rgOrgao} onChange={(e) => set({ rgOrgao: e.target.value.toUpperCase() })} /></Field>
          </div>
        )}
      </div>

      <Field group label="Gênero" required fnrh><Pills value={h.genero} onChange={(v) => set({ genero: v })} options={GENEROS} /></Field>
      <Field group label="Raça/cor" required fnrh hint="Pergunta obrigatória do Ministério do Turismo (uso estatístico)"><Pills value={h.raca} onChange={(v) => set({ raca: v })} options={RACAS} cols={3} /></Field>
      <Field group label="Possui alguma deficiência?" required fnrh>
        <Pills value={h.deficiencia} onChange={(v) => set({ deficiencia: v, tipoDeficiencia: v === 'SIM' ? h.tipoDeficiencia : '' })} options={OPCOES_DEFICIENCIA} cols={3} />
      </Field>
      {h.deficiencia === 'SIM' && (
        <Field group label="Tipo de deficiência" required fnrh><Pills value={h.tipoDeficiencia} onChange={(v) => set({ tipoDeficiencia: v })} options={TIPOS_DEFICIENCIA} cols={3} /></Field>
      )}

      {anos !== null && anos < 18 && (
        <div className="space-y-3 rounded-md border border-ambar/30 bg-ambar-50 p-4">
          <p className="text-caption font-bold text-ambar">Menor de 18 anos — a FNRH exige o documento do responsável.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nome do responsável"><input className="field" value={h.responsavelNome} onChange={(e) => set({ responsavelNome: e.target.value })} /></Field>
            <Field label="Documento" required fnrh>
              <select className="field" value={h.responsavelTipoDoc} onChange={(e) => set({ responsavelTipoDoc: e.target.value as Hospede['responsavelTipoDoc'] })}>
                <option value="">—</option>
                {TIPOS_DOCUMENTO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="Número" required fnrh>
              <input className="field tnum" inputMode={h.responsavelTipoDoc==='CPF'?'numeric':'text'} value={h.responsavelDocumento} onChange={(e) => set({ responsavelDocumento: h.responsavelTipoDoc === 'CPF' ? maskCpf(e.target.value) : e.target.value })} />
            </Field>
          </div>
        </div>
      )}
    </div>
  )
}

export function BlocoContato({ h, set }: P) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Celular (WhatsApp)" required fnrh hint="Para receber o código de chegada">
          <input className="field tnum" type="tel" inputMode="numeric" autoComplete="tel" placeholder="(00) 00000-0000" value={h.telefone} onChange={(e) => set({ telefone: maskFone(e.target.value) })} />
        </Field>
        <Field label="E-mail" fnrh>
          <input className="field" type="email" autoComplete="email" value={h.email} onChange={(e) => set({ email: e.target.value.trim() })} />
        </Field>
        <Field label="País de residência" required fnrh>
          <select className="field" value={h.paisResidencia} onChange={(e) => set({ paisResidencia: e.target.value })}>
            <option value="">—</option>
            {PAISES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </Field>
      </div>
      {h.paisResidencia === 'BR' ? (
        <EnderecoFields fnrh value={h.endereco} onChange={(endereco) => set({ endereco })} />
      ) : h.paisResidencia ? (
        <Field label="Cidade de residência" hint="Para estrangeiros a FNRH não exige endereço brasileiro">
          <input className="field" value={h.endereco.cidade} onChange={(e) => set({ endereco: { ...h.endereco, cidade: e.target.value } })} />
        </Field>
      ) : null}
    </div>
  )
}

export function BlocoViagem({ h, set, compacto }: P) {
  return (
    <div className="space-y-4">
      <Field group label="Motivo da viagem" required fnrh hint="Fica salvo como padrão; confirmado a cada estadia">
        <Pills value={h.motivoViagem} onChange={(v) => set({ motivoViagem: v })} options={MOTIVOS_VIAGEM} />
      </Field>
      <Field group label="Meio de transporte" required fnrh>
        <Pills value={h.meioTransporte} onChange={(v) => set({ meioTransporte: v })} options={MEIOS_TRANSPORTE} />
      </Field>
      {!compacto&&<div className="grid gap-4 sm:grid-cols-2">
        <Field label="Placa do veículo" hint="Caminhão ou carro que fica no pátio">
          <input className="field tnum uppercase" placeholder="ABC-1D23" value={h.veiculoPlaca} onChange={(e) => set({ veiculoPlaca: maskPlaca(e.target.value) })} />
        </Field>
        <Field label="Modelo / cor do veículo">
          <input className="field" value={h.veiculoModelo} onChange={(e) => set({ veiculoModelo: e.target.value })} />
        </Field>
        <Field label="Profissão">
          <input className="field" value={h.profissao} onChange={(e) => set({ profissao: e.target.value })} />
        </Field>
        {!compacto && (
          <>
            <Field label="Vindo de (última procedência)"><input className="field" placeholder="Cidade/UF" value={h.ultimaProcedencia} onChange={(e) => set({ ultimaProcedencia: e.target.value })} /></Field>
            <Field label="Próximo destino"><input className="field" placeholder="Cidade/UF" value={h.proximoDestino} onChange={(e) => set({ proximoDestino: e.target.value })} /></Field>
          </>
        )}
      </div>}
      {!compacto && (
        <Field label="Observações / preferências" hint="Ex.: alergia, quarto térreo, chega de madrugada">
          <textarea className="field min-h-20" value={h.observacoes} onChange={(e) => set({ observacoes: e.target.value })} />
        </Field>
      )}
    </div>
  )
}

export function BlocoConsentimento({ h, set, quem }: P & { quem: 'hospede' | 'terceiro' }) {
  const ok = !!h.consentimentoEm
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-surface p-4">
      <input type="checkbox" className="mt-1 size-5 accent-[var(--color-brand)]" checked={ok} onChange={(e) => set({ consentimentoEm: e.target.checked ? new Date().toISOString() : '', consentimentoVersao: e.target.checked ? '1' : '' })} />
      <span className="text-caption text-ink-2">
        <span className="mb-1 flex items-center gap-1.5 font-bold text-ink"><ShieldCheck size={16} className="text-mata" /> Proteção de dados (LGPD)</span>
        {quem === 'hospede'
          ? 'Autorizo o Hotel Demonstração na Neblina a guardar estes dados para agilizar minhas próximas hospedagens e a enviá-los à Ficha Nacional de Registro de Hóspedes (FNRH), conforme exige o Ministério do Turismo. A empresa que paga minha estadia não tem acesso aos meus documentos.'
          : 'Declaro que o hóspede foi informado e autorizou o uso destes dados para hospedagem e para o envio obrigatório à FNRH (Ministério do Turismo).'}
      </span>
    </label>
  )
}
