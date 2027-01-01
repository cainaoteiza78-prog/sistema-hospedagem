import {useCompartilharFicha} from '../components/useCompartilharFicha'
import {CompletarFichaOffline} from '../components/CompletarFichaOffline'
import { AlertTriangle, ArrowLeft, Building2, CheckCircle2, Copy, MessageCircle, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { BlocoConsentimento, BlocoContato, BlocoIdentificacao, BlocoViagem } from '../components/HospedeCampos'
import { Badge, Button, Card, Check, Field, Modal, PageHeader, Progress, Section, useToast } from '../components/ui'
import { STATUS_ESTADIA } from '../data/dominios'
import { hospedeVazio, useDB, vinculoNovo } from '../data/store'
import type { Hospede, Vinculo } from '../data/types'
import { brl, dataBR, digits, maskCpf, noites } from '../lib/br'
import { nivelFicha, pendenciasFnrh, pendenciasHotel } from '../lib/fnrh'
import { ORIGEM } from './Hospedes'

export function HospedeEditar() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const fichaLink=useCompartilharFicha()
  const toast = useToast()
  const { db, salvarHospede, salvarVinculo, removerVinculo, auditarLeitura, modo, sessao, removerHospede, linkFicha: gerarLink,contingencia } = useDB()
  const existente = db.hospedes.find((h) => h.id === id)
  useEffect(()=>{if(modo==='real'&&existente)void auditarLeitura('HOSPEDE_ABERTO',existente.id)},[modo,existente?.id,auditarLeitura])
  const novo = !existente
  const [h, setH] = useState<Hospede>(() => existente ?? hospedeVazio({ numeroDocumento: sp.get('cpf') ? maskCpf(sp.get('cpf')!) : '' }))
  const [url, setUrl] = useState('')
  const [vinculoAberto, setVinculoAberto] = useState<Vinculo | null>(null)
  const set = (p: Partial<Hospede>) => setH((x) => ({ ...x, ...p }))

  const pend = pendenciasFnrh(h)
  const pendH = pendenciasHotel(h)
  const ficha = nivelFicha(h)
  const duplicado = h.tipoDocumento === 'CPF' && digits(h.numeroDocumento).length === 11
    ? db.hospedes.find((x) => x.id !== h.id && digits(x.numeroDocumento) === digits(h.numeroDocumento))
    : undefined
  const vinculos = db.vinculos.filter((v) => v.hospedeId === h.id)
  const estadias = useMemo(() => db.estadias.filter((e) => e.hospedeIds.includes(h.id)).sort((a, b) => b.entrada.localeCompare(a.entrada)), [db.estadias, h.id])
  const alterado = JSON.stringify(existente) !== JSON.stringify(h)

  async function salvar() {
    if (!h.nome.trim()) return toast('Informe ao menos o nome.')
    if (duplicado) return toast('Já existe hóspede com esse CPF.')
    if (!await salvarHospede(h)) return
    toast(pend.length ? `Salvo. Ainda faltam ${pend.length} campo(s) da FNRH.` : 'Salvo. Ficha FNRH completa.')
    if (novo) nav(`/cadastros/hospedes/${h.id}`, { replace: true })
  }

  const msgWhats = encodeURIComponent(`Olá, ${h.nome.split(' ')[0]}! Para agilizar sua chegada no Refúgio na Neblina, complete sua ficha (leva 2 minutos): ${url}`)

  if(existente&&contingencia?.offline&&db.diretorio?.some(r=>r.id===existente.id))return <CompletarFichaOffline h={existente}/>

  return (
    <>
      {fichaLink.janela}
      <Link to="/cadastros/hospedes" className="mb-3 inline-flex items-center gap-1.5 text-caption font-bold text-brand-ink hover:underline"><ArrowLeft size={16} /> Hóspedes</Link>
      <PageHeader
        eyebrow={novo ? 'Novo cadastro' : `Cadastrado via ${ORIGEM[h.origem].label.toLowerCase()}`}
        title={h.nome || 'Novo hóspede'}
        actions={<>{!novo&&(modo==='demo'||sessao?.papel==='GERENTE')&&<Button variant="danger" onClick={async()=>{if(confirm('Excluir este hóspede? Só é possível se não tiver histórico.'))if(await removerHospede(h.id))nav('/cadastros/hospedes')}}>Excluir hóspede</Button>}<Button onClick={salvar} disabled={!alterado && !novo}>{novo ? 'Cadastrar hóspede' : 'Salvar alterações'}</Button></>}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          {duplicado && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ambar/30 bg-ambar-50 p-4 text-caption text-ambar">
              <span className="font-semibold">Este CPF já pertence a <b>{duplicado.nome}</b>. Cada pessoa tem um cadastro só.</span>
              <Link to={`/cadastros/hospedes/${duplicado.id}`}><Button size="sm" variant="secondary">Abrir cadastro existente</Button></Link>
            </div>
          )}
          <Section tour="hospede-identificacao" title="Identificação" desc="Dados pessoais exigidos pela Ficha Nacional de Registro de Hóspedes."><BlocoIdentificacao h={h} set={set} compacto={contingencia?.offline} /></Section>
          <Section title="Contato e residência"><BlocoContato h={h} set={set} /></Section>
          <Section title="Viagem e ficha do hotel" desc="Motivo e transporte vão para a FNRH; placa, procedência e destino são da ficha do hotel."><BlocoViagem h={h} set={set} compacto={contingencia?.offline} /></Section>

          {!novo && (
            <Section
              tour="hospede-vinculos"
              title="Empresas que pagam a hospedagem"
              desc="O vínculo guarda os limites. A empresa vê quem dormiu e quanto custou — não os documentos."
              aside={<Button size="sm" variant="secondary" icon={<Plus size={15} />} disabled={!db.empresas.length} onClick={() => setVinculoAberto(vinculoNovo(h.id, db.empresas.find((e) => !vinculos.some((v) => v.empresaId === e.id))?.id ?? db.empresas[0].id))}>Vincular</Button>}
            >
              <Link className="text-caption font-bold text-brand-ink" to={`/cadastros/funcionarios?hospede=${h.id}`}>Ver na aba Funcionários</Link>
              {vinculos.length ? (
                <div className="divide-y divide-line rounded-md border border-line">
                  {vinculos.map((v) => {
                    const emp = db.empresas.find((e) => e.id === v.empresaId)
                    return (
                      <button key={v.id} onClick={() => setVinculoAberto(v)} className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-brand-50">
                        <span>
                          <span className="flex items-center gap-2 text-body font-bold"><Building2 size={16} className="text-muted" />{emp?.nomeFantasia}</span>
                          <span className="text-caption text-muted">{[v.cargo, v.matricula && `mat. ${v.matricula}`, v.centroCusto].filter(Boolean).join(' · ') || '—'}</span>
                        </span>
                        <span className="flex flex-wrap gap-1.5">
                          {!v.ativo && <Badge tone="danger">Desligado</Badge>}
                          <Badge tone={v.podeReservarSozinho ? 'mata' : 'neutral'}>{v.podeReservarSozinho ? 'Reserva sozinho' : 'Só a empresa reserva'}</Badge>
                          {v.tetoDiaria > 0 && <Badge>até {brl(v.tetoDiaria)}/diária</Badge>}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : <p className="text-caption text-muted">Hóspede avulso — nenhuma empresa vinculada.</p>}
            </Section>
          )}

          <Section title="Consentimento"><BlocoConsentimento h={h} set={set} quem="terceiro" /></Section>
          <div className="flex justify-end"><Button size="lg" onClick={salvar} disabled={!alterado && !novo}>{novo ? 'Cadastrar hóspede' : 'Salvar alterações'}</Button></div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <Card tour="hospede-ficha">
            <p className="eyebrow mb-2 text-graphite">Ficha FNRH</p>
            <div className="mb-2 flex items-center justify-between">
              {pend.length ? <Badge tone="ambar"><AlertTriangle size={12} /> Faltam {pend.length}</Badge> : <Badge tone="mata"><CheckCircle2 size={12} /> Pronta para envio</Badge>}
              <span className="text-caption font-bold tnum">{ficha.pct}%</span>
            </div>
            <Progress pct={ficha.pct} />
            {pend.length > 0 && <ul className="mt-3 space-y-1 text-caption text-ink-2">{pend.map((p) => <li key={p.campo} className="flex gap-2"><span className="text-ambar">•</span>{p.label}</li>)}</ul>}
            {pendH.length > 0 && <p className="mt-3 border-t border-line pt-2 text-micro text-muted">Hotel também pede: {pendH.map((p) => p.label).join(', ')}.</p>}
          </Card>

          {!novo && (
            <Card>
              <p className="eyebrow mb-1 text-graphite">Hóspede preenche no celular</p>
              <p className="mb-3 text-caption text-muted">Envie o link — ele completa o que falta e na próxima viagem só confirma.</p>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" className="flex-1" icon={<Copy size={15} />} onClick={async () => { const link = await gerarLink(h.id); if (link) { setUrl(link); await fichaLink.copiar(link) } }}>Enviar link da ficha</Button>
                {url && <a className="flex-1" href={`https://wa.me/55${digits(h.telefone)}?text=${msgWhats}`} target="_blank" rel="noreferrer"><Button size="sm" className="w-full" icon={<MessageCircle size={15} />} disabled={digits(h.telefone).length < 10}>WhatsApp</Button></a>}
              </div>
              <a href={url || undefined} target="_blank" rel="noreferrer" className="mt-2 block text-center text-micro font-bold text-brand-ink hover:underline">Abrir a ficha como o hóspede vê</a>
            </Card>
          )}

          {!novo && (
            <Card>
              <p className="eyebrow mb-2 text-graphite">Estadias · {estadias.length}</p>
              {estadias.length ? (
                <ul className="space-y-2 text-caption">
                  {estadias.slice(0, 6).map((e) => {
                    const q = db.acomodacoes.find((a) => a.id === e.acomodacaoId)
                    const emp = e.empresaId ? db.empresas.find((x) => x.id === e.empresaId) : null
                    return (
                      <li key={e.id} className="flex justify-between gap-2">
                        <span><b>Qto {q?.numero}</b> · {dataBR(e.entrada).slice(0, 5)} · {emp?.nomeFantasia ?? 'avulso'}</span>
                        <span className="text-muted">{STATUS_ESTADIA[e.status]} · {brl(e.tarifa * noites(e.entrada, e.saida))}</span>
                      </li>
                    )
                  })}
                </ul>
              ) : <p className="text-caption text-muted">Nenhuma ainda.</p>}
            </Card>
          )}
        </aside>
      </div>

      {vinculoAberto && (
        <VinculoModal
          v={vinculoAberto}
          onClose={() => setVinculoAberto(null)}
          onSave={async (v) => { if (await salvarVinculo(v)) { setVinculoAberto(null); toast('Vínculo salvo.') } }}
          onRemove={db.vinculos.some((x) => x.id === vinculoAberto.id) ? async () => { if (await removerVinculo(vinculoAberto.id)) setVinculoAberto(null) } : undefined}
        />
      )}
    </>
  )
}

export function VinculoModal({ v: inicial, onClose, onSave, onRemove, travarEmpresa }: { v: Vinculo; onClose: () => void; onSave: (v: Vinculo) => void; onRemove?: () => void; travarEmpresa?: boolean }) {
  const { db } = useDB()
  const [v, setV] = useState(inicial)
  const set = (p: Partial<Vinculo>) => setV((x) => ({ ...x, ...p }))
  return (
    <Modal
      open
      onClose={onClose}
      title="Vínculo com empresa"
      footer={<>
        {onRemove && <Button variant="danger" icon={<Trash2 size={15} />} onClick={onRemove} className="mr-auto">Remover</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={() => onSave(v)}>Salvar</Button>
      </>}
    >
      <div className="space-y-4">
        <Field label="Empresa" required>
          <select className="field" disabled={travarEmpresa} value={v.empresaId} onChange={(e) => set({ empresaId: e.target.value })}>
            {db.empresas.map((e) => <option key={e.id} value={e.id}>{e.nomeFantasia || e.razaoSocial}</option>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Matrícula"><input className="field" value={v.matricula} onChange={(e) => set({ matricula: e.target.value })} /></Field>
          <Field label="Cargo"><input className="field" value={v.cargo} onChange={(e) => set({ cargo: e.target.value })} /></Field>
          <Field label="Centro de custo"><input className="field" value={v.centroCusto} onChange={(e) => set({ centroCusto: e.target.value })} /></Field>
        </div>
        <Check checked={v.podeReservarSozinho} onChange={(x) => set({ podeReservarSozinho: x })} label="Pode reservar sozinho" desc="A diária cai na fatura da empresa, dentro dos limites abaixo." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Teto por diária (R$)" hint="0 = sem teto"><input className="field tnum" type="number" min={0} value={v.tetoDiaria || ''} onChange={(e) => set({ tetoDiaria: Number(e.target.value) })} /></Field>
          <Field label="Máx. diárias por mês" hint="0 = sem limite"><input className="field tnum" type="number" min={0} value={v.tetoDiariasMes || ''} onChange={(e) => set({ tetoDiariasMes: Number(e.target.value) })} /></Field>
        </div>
        <Check checked={v.ativo} onChange={(x) => set({ ativo: x })} label="Vínculo ativo" desc="Desmarque quando o funcionário sair da empresa — o cadastro dele continua existindo." />
      </div>
    </Modal>
  )
}
