import {useCompartilharFicha} from '../components/useCompartilharFicha'
import {rotuloNota} from '../lib/nfse-interface'
import { AvisoQuartosVazios } from '../components/AvisoQuartosVazios'
/**
 * Portal da empresa pagadora. A empresa cadastra os funcionários (rápido: nome, CPF, celular)
 * e o próprio funcionário completa a ficha pelo link. LGPD: a empresa nunca vê os documentos —
 * só o status da ficha, a estadia e o custo.
 */
import { BedDouble, CheckCircle2, CircleHelp, Clock, Copy, MessageCircle, Search, ShieldCheck, UserPlus, Users, Zap } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { CheckinModal } from '../components/CheckinModal'
import { BotaoAcesso, useAcesso } from '../components/Acesso'
import { CancelarReservaModal } from '../components/CancelarReservaModal'
import { Logo } from '../components/Shell'
import { Conta } from '../components/Conta'
import { Tour, tourVisto } from '../components/Tour'
import { PASSOS_PORTAL, TOUR_PORTAL } from '../components/tourPassos'
import { Badge, Button, Card, Check, Field, Grid, Modal, ToastProvider, cx, useToast } from '../components/ui'
import { hospedeVazio, useDB, vinculoNovo } from '../data/store'
import type { Empresa, Hospede, Vinculo } from '../data/types'
import { brl, hojeISO, cpfOculto, cpfValido, dataBR, digits, maskCpf, maskFone, noites } from '../lib/br'
import { nivelFicha, pendenciasFnrh } from '../lib/fnrh'

export function Portal() {
  const { empresaId } = useParams()
  const { db, sessao, modo } = useDB()
  const empresa = db.empresas.find((e) => e.id === (modo === 'real' ? sessao?.empresaId : empresaId))
  if ((modo==='real' && empresaId)||!empresa) return <div className="grid min-h-dvh place-items-center p-6 text-center"><p className="text-section">Portal não encontrado.</p></div>
  return <ToastProvider><PortalConteudo empresa={empresa} /></ToastProvider>
}

function PortalConteudo({ empresa }: { empresa: Empresa }) {
  const fichaLink=useCompartilharFicha()
  const { db, salvarVinculo, linkFicha: gerarLink, modo } = useDB()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [novo, setNovo] = useState(false), [reservar, setReservar] = useState(false), [cancelar, setCancelar] = useState<string | null>(null), [links, setLinks] = useState<Record<string, string>>({})
  const [editar, setEditar] = useState<Vinculo | null>(null)
  const [tour, setTour] = useState(() => modo==='demo'&&!tourVisto(TOUR_PORTAL))

  const funcionarios = useMemo(() =>
    db.vinculos
      .filter((v) => v.empresaId === empresa.id)
      .map((v) => ({ v, h: db.hospedes.find((h) => h.id === v.hospedeId)! }))
      .filter((x) => x.h && (!q || x.v.nomeInformado.toLowerCase().includes(q.toLowerCase())))
      .sort((a, b) => Number(b.v.ativo) - Number(a.v.ativo) || a.v.nomeInformado.localeCompare(b.v.nomeInformado)),
  [db, empresa.id, q])

  const ativos = funcionarios.filter((f) => f.v.ativo)
  const prontos = ativos.filter((f) => f.v.fichaCompleta ?? (modo === 'demo' && pendenciasFnrh(f.h).length === 0 && !!f.h.consentimentoEm)).length
  const mes = hojeISO().slice(0, 7)
  const hospedados = db.estadias.filter((e) => e.empresaId === empresa.id && (e.status === 'HOSPEDADO' || e.status === 'RESERVADA'||e.status==='FINALIZADA'&&e.saida.startsWith(mes)))
  const gastoMes = db.estadias.filter((e) => e.empresaId === empresa.id && e.status !== 'CANCELADA'&&!e.aguardandoConfirmacao && e.entrada.startsWith(mes)).reduce((s, e) => s + e.tarifa * noites(e.entrada, e.saida), 0)

  return (
    <div className="neblina min-h-dvh">
      {fichaLink.janela}
      <header className="bg-ink">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Logo /><div className="order-last w-full text-surface sm:order-none sm:w-auto"><Conta /></div>
          <div className="flex items-center gap-2">
            <div className="text-right">
              <p className="text-[0.625rem] font-bold tracking-[0.16em] text-faint">PORTAL DA EMPRESA</p>
              <p className="text-caption font-bold text-surface">{empresa.nomeFantasia}</p>
            </div>
            <button data-tour="tour-botao" onClick={() => setTour(true)} className="grid size-10 place-items-center rounded-md text-surface hover:bg-white/8" aria-label="Como funciona" title="Como funciona"><CircleHelp size={20} /></button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow text-brand-ink">Olá{empresa.solicitanteNome ? `, ${empresa.solicitanteNome.split(' ')[0]}` : ''}</p>
            <h1 className="text-display">Sua equipe no Hotel Demonstração</h1>
            <p className="mt-1 max-w-xl text-body text-muted">Cadastre cada funcionário uma vez. Ele completa os próprios dados pelo celular e, na chegada, só informa o CPF.</p>
          </div>
          <div className="grid w-full gap-2 sm:flex sm:w-auto"><Button size="lg" icon={<BedDouble size={19} />} onClick={() => setReservar(true)}>Nova reserva</Button><Button variant="secondary" data-tour="btn-cadastrar" icon={<UserPlus size={19} />} onClick={() => setNovo(true)}>Cadastrar funcionário</Button></div>
        </div>

        {!db.acomodacoes.some(a=>a.ativo) && <AvisoQuartosVazios />}
        <div data-tour="kpis-portal" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Funcionários ativos" valor={ativos.length} />
          <Kpi label="Prontos para chegar" valor={prontos} tone="text-mata" />
          <Kpi label="Aguardando ficha" valor={ativos.length - prontos} tone={ativos.length - prontos ? 'text-ambar' : undefined} />
          <Kpi label="Gasto no mês" valor={brl(gastoMes)} />
        </div>

        {hospedados.length > 0 && (
          <div data-tour="hospedados"><Card>
            <p className="eyebrow mb-3 text-graphite">Hospedagens e reservas</p>
            <ul className="divide-y divide-line">
              {hospedados.map((e) => {
                const quarto = db.acomodacoes.find((a) => a.id === e.acomodacaoId)
                return (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-caption">
                    <span className="font-semibold">{e.hospedeIds.map((id) => db.vinculos.find((v) => v.hospedeId === id && v.empresaId === empresa.id)?.nomeInformado).join(', ')}</span>
                    <span className="flex flex-wrap items-center gap-2 text-muted">
                      <BedDouble size={14} /> Qto {quarto?.numero} · {dataBR(e.entrada).slice(0, 5)}–{dataBR(e.saida).slice(0, 5)} · {brl(e.tarifa * noites(e.entrada, e.saida))}
                      <Badge tone={e.status === 'HOSPEDADO' ? 'brand' : 'ardosia'}>{e.aguardandoConfirmacao ? 'Aguardando confirmação do hotel' : e.status === 'HOSPEDADO' ? 'Hospedado' : e.status==='FINALIZADA'?'Encerrada':'Reservado'}</Badge>{e.status === 'RESERVADA' && <Button size="sm" variant="danger" onClick={() => setCancelar(e.id)}>Cancelar reserva</Button>}
                    </span>
                  </li>
                )
              })}
            </ul>
          </Card></div>
        )}

        <div data-tour="equipe"><Card pad={false}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
            <p className="flex items-center gap-2 text-section"><Users size={18} /> Funcionários</p>
            <div className="relative w-full sm:w-64">
              <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <input className="field pl-9" placeholder="Buscar pelo nome" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          {funcionarios.length === 0 ? (
            <p className="p-6 text-center text-caption text-muted">Nenhum funcionário cadastrado ainda.</p>
          ) : (
            <ul className="divide-y divide-line">
              {funcionarios.map(({ v, h }, i) => {
                const f = v.fichaCompleta !== undefined ? { faltam: v.fichaCompleta ? 0 : 1 } : nivelFicha(h)
                const msg = encodeURIComponent(`Olá, ${v.nomeInformado.split(' ')[0]}! A ${empresa.nomeFantasia} cadastrou você no Refúgio na Neblina. Complete sua ficha (2 minutos) e na chegada é só informar o CPF: ${links[h.id] ?? ''}`)
                return (
                  <li key={v.id} className={cx('flex flex-wrap items-center gap-3 px-4 py-3', !v.ativo && 'opacity-55')}>
                    <button data-tour={i === 0 ? 'funcionario' : undefined} onClick={() => setEditar(v)} className="w-full flex-none text-left sm:min-w-48 sm:flex-1">
                      <p className="text-body font-bold">{v.nomeInformado}</p>
                      <p className="text-micro text-muted tnum">{v.documentoMascarado ?? cpfOculto(h.numeroDocumento)} · {[v.cargo, v.centroCusto].filter(Boolean).join(' · ') || 'sem centro de custo'}</p>
                    </button>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!v.ativo ? <Badge>Desligado</Badge> : f.faltam === 0
                        ? <Badge tone="mata"><CheckCircle2 size={12} /> Pronto para chegar</Badge>
                        : <Badge tone="ambar"><Clock size={12} /> Aguardando o funcionário</Badge>}
                      {v.ativo && v.tetoDiaria > 0 && <Badge tone="neutral">até {brl(v.tetoDiaria)}/diária</Badge>}
                    </div>
                    {v.ativo && <BotaoAcesso alvo={{ tipo: 'FUNCIONARIO', vinculoId: v.id }} nome={h.nome || v.nomeInformado} telefone={h.telefone} />}
                    {v.ativo && f.faltam > 0 && (
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="secondary" icon={<Copy size={14} />} onClick={async () => { const url = await gerarLink(h.id); if (url) { setLinks((l) => ({ ...l, [h.id]: url })); await fichaLink.copiar(url) } }}>Link</Button>
                        {links[h.id] && <a href={`https://wa.me/55${digits(h.telefone)}?text=${msg}`} target="_blank" rel="noreferrer"><Button size="sm" icon={<MessageCircle size={14} />} disabled={digits(h.telefone).length < 10}>WhatsApp</Button></a>}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </Card></div>

        {db.notas.some(n=>n.empresaId===empresa.id)&&<Card><h2 className="mb-3 text-section">Notas</h2>{db.notas.filter(n=>n.empresaId===empresa.id).map(n=><div key={n.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 text-caption"><span>{dataBR(n.solicitadaEm)} · {n.numero ? `Nota ${n.numero}` : 'Pedido de nota'} · {brl(n.valor)}</span><Badge>{rotuloNota[n.status]}</Badge></div>)}</Card>}
        <p data-tour="lgpd" className="flex items-start gap-2 text-micro text-muted">
          <ShieldCheck size={15} className="mt-px shrink-0 text-mata" />
          Por proteção de dados (LGPD), o portal mostra só o nome, o status da ficha e as hospedagens. Documentos e endereço ficam com o hotel, que é o responsável pelo registro na Ficha Nacional de Registro de Hóspedes.
        </p>
      </main>

      {modo==='demo'&&<Tour steps={PASSOS_PORTAL} open={tour} onClose={() => setTour(false)} chave={TOUR_PORTAL} />}
      {reservar && <CheckinModal open modo="RESERVA" pagadorEmpresaId={empresa.id} onClose={() => setReservar(false)} />}
      {cancelar && <CancelarReservaModal id={cancelar} onClose={() => setCancelar(null)} />}
      {novo && <NovoFuncionario empresa={empresa} onClose={() => setNovo(false)} />}
      {editar && (
        <Modal open onClose={() => setEditar(null)} title={editar.nomeInformado || 'Funcionário'}
          footer={<><Button variant="secondary" onClick={() => setEditar(null)}>Cancelar</Button><Button onClick={async () => { if (await salvarVinculo(editar)) { setEditar(null); toast('Atualizado.') } }}>Salvar</Button></>}>
          <VinculoCampos v={editar} set={(p) => setEditar({ ...editar, ...p })} mostrarAtivo />
        </Modal>
      )}
    </div>
  )
}

function Kpi({ label, valor, tone }: { label: string; valor: string | number; tone?: string }) {
  return (
    <div className="rounded-lg border border-line bg-white p-4 shadow-card">
      <p className="text-caption text-muted">{label}</p>
      <p className={cx('mt-1 text-[1.25rem] leading-tight font-extrabold tnum sm:text-[1.5rem]', tone)}>{valor}</p>
    </div>
  )
}

function VinculoCampos({ v, set, mostrarAtivo }: { v: Vinculo; set: (p: Partial<Vinculo>) => void; mostrarAtivo?: boolean }) {
  return (
    <div className="space-y-4">
      <Grid cols={3}>
        <Field label="Matrícula"><input className="field" value={v.matricula} onChange={(e) => set({ matricula: e.target.value })} /></Field>
        <Field label="Cargo"><input className="field" value={v.cargo} onChange={(e) => set({ cargo: e.target.value })} /></Field>
        <Field label="Centro de custo" hint="Sai no relatório da fatura"><input className="field" value={v.centroCusto} onChange={(e) => set({ centroCusto: e.target.value })} /></Field>
      </Grid>
      <div data-tour="vinculo-limites" className="space-y-4">
      <Check checked={v.podeReservarSozinho} onChange={(x) => set({ podeReservarSozinho: x })} label="Pode reservar sozinho, na conta da empresa" desc="Sem aprovação caso a caso: vale o limite abaixo. Ideal para quem roda sozinho na estrada." />
      {v.podeReservarSozinho && (
        <Grid>
          <Field label="Teto por diária (R$)" hint="0 = sem teto"><input className="field tnum" type="number" min={0} value={v.tetoDiaria || ''} onChange={(e) => set({ tetoDiaria: Number(e.target.value) })} /></Field>
          <Field label="Máx. diárias por mês" hint="0 = sem limite"><input className="field tnum" type="number" min={0} value={v.tetoDiariasMes || ''} onChange={(e) => set({ tetoDiariasMes: Number(e.target.value) })} /></Field>
        </Grid>
      )}
      </div>
      {mostrarAtivo && <div data-tour="vinculo-ativo"><Check checked={v.ativo} onChange={(x) => set({ ativo: x })} label="Funcionário ativo" desc="Desmarque quando ele sair da empresa — as diárias deixam de cair na sua conta na hora." /></div>}
    </div>
  )
}

type Etapa = 'CPF' | 'MODO' | 'RAPIDO' | 'FEITO'

function NovoFuncionario({ empresa, onClose }: { empresa: Empresa; onClose: () => void }) {
  const { empresaCadastrarFuncionario,funcionarioJaVinculado } = useDB()
  const acesso = useAcesso()
  const [etapa, setEtapa] = useState<Etapa>('CPF')
  const [cpf, setCpf] = useState('')
  const [jaVinculado,setJaVinculado]=useState(false),[consultando,setConsultando]=useState(false)
  const [h, setH] = useState<Hospede>(() => hospedeVazio({ origem: 'EMPRESA', motivoViagem: 'NEGOCIOS' }))
  const [v, setV] = useState<Vinculo>(() => vinculoNovo('', empresa.id, { podeReservarSozinho: true, tetoDiaria: 0 }))
  const setHp = (p: Partial<Hospede>) => setH((x) => ({ ...x, ...p }))
  const setVp = (p: Partial<Vinculo>) => setV((x) => ({ ...x, ...p }))

  async function avancarCpf() {
    if(consultando||jaVinculado)return
    setConsultando(true)
    try{const existe=await funcionarioJaVinculado('CPF',digits(cpf),empresa.id);if(existe===null)return;if(existe){setJaVinculado(true);return}setHp({ numeroDocumento: maskCpf(cpf) });setEtapa('MODO')}
    finally{setConsultando(false)}
  }
  async function concluir(pessoa: Hospede) {
    const result = await empresaCadastrarFuncionario({ tipoDocumento: pessoa.tipoDocumento, documento: pessoa.numeroDocumento, nome: pessoa.nome, telefone: pessoa.telefone, email: pessoa.email, vinculo: v, empresaId: empresa.id })
    if (!result) return
    setH(pessoa); setEtapa('FEITO')
    // O funcionário ganha login automático (usuário = CPF); a empresa vê a senha uma vez para passar.
    void acesso.abrir({ tipo: 'FUNCIONARIO', vinculoId: result.vinculoId }, pessoa.nome, pessoa.telefone)

  }

  const rapidoOk = h.nome.trim().split(/\s+/).length >= 2 && digits(h.telefone).length >= 10

  const titulos: Record<Etapa, string> = { CPF: 'Cadastrar funcionário', MODO: 'Como prefere cadastrar?', RAPIDO: 'Cadastro rápido', FEITO: 'Funcionário vinculado' }

  return (<>{acesso.janela}
    <Modal open  onClose={onClose} title={titulos[etapa]}
      footer={
        etapa === 'CPF' ? <Button disabled={!cpfValido(cpf)||consultando||jaVinculado} onClick={avancarCpf}>Continuar</Button>
       
        : etapa === 'RAPIDO' ? <><Button variant="secondary" onClick={() => setEtapa('MODO')}>Voltar</Button><Button disabled={!rapidoOk} onClick={() => concluir(h)}>Vincular funcionário</Button></>
        : etapa === 'FEITO' ? <Button onClick={onClose}>Concluir</Button> : null
      }
    >
      {etapa === 'CPF' && (
        <div className="space-y-3">
          <p className="text-caption text-muted">Informe CPF, nome e contato. Os dados pessoais da ficha ficam protegidos com o hotel.</p>
          <Field label="CPF do funcionário" required error={digits(cpf).length === 11 && !cpfValido(cpf) ? 'CPF inválido' : undefined}>
            <input autoFocus className="field h-14 text-[1.2rem] font-bold tnum" inputMode="numeric" value={cpf} onChange={(e) => {setJaVinculado(false);setCpf(maskCpf(e.target.value))}} onKeyDown={(e) => e.key === 'Enter' && cpfValido(cpf) && avancarCpf()} />
          </Field>
          {jaVinculado&&<p role="status" className="rounded bg-brand-50 p-3 text-caption">Já está na sua equipe.</p>}
        </div>
      )}

      {etapa === 'MODO' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <button onClick={() => setEtapa('RAPIDO')} className="rounded-lg border-2 border-brand bg-brand-50 p-5 text-left">
            <Zap className="mb-2 text-brand-ink" />
            <p className="text-section">Rápido <Badge tone="brand" className="ml-1">recomendado</Badge></p>
            <p className="mt-1 text-caption text-muted">Só nome e celular. O funcionário recebe um link e completa os dados dele — leva 2 minutos.</p>
          </button>

        </div>
      )}

      {etapa === 'RAPIDO' && (
        <div className="space-y-4">
          <Grid>
            <Field label="CPF"><input className="field tnum" disabled value={h.numeroDocumento} /></Field>
            <Field label="Nome completo" required><input autoFocus className="field" value={h.nome} onChange={(e) => setHp({ nome: e.target.value })} /></Field>
            <Field label="Celular (WhatsApp)" required hint="Para onde vai o link da ficha"><input className="field tnum" inputMode="tel" value={h.telefone} onChange={(e) => setHp({ telefone: maskFone(e.target.value) })} /></Field>
            <Field label="E-mail"><input className="field" type="email" value={h.email} onChange={(e) => setHp({ email: e.target.value })} /></Field>
          </Grid>
          <div className="border-t border-line pt-4"><VinculoCampos v={v} set={setVp} /></div>
        </div>
      )}

      {etapa === 'FEITO' && (
        <div className="space-y-4 text-center">
          <CheckCircle2 size={44} className="mx-auto text-mata" />
          <p className="text-section">{h.nome.split(' ')[0]} está na sua equipe.</p>
          <p className="text-caption text-muted">Funcionário vinculado. Use o botão Link na lista para pedir o preenchimento da ficha.</p>
        </div>
      )}
    </Modal></>
  )
}
