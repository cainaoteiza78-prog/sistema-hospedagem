import { AvisoQuartosVazios } from '../components/AvisoQuartosVazios'
import { BedDouble, BedSingle, Building2, CalendarPlus, DoorOpen, LogOut, Sparkles, User, Users, Wrench } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate,useSearchParams } from 'react-router'
import { CheckoutModal } from '../components/CheckoutModal'
import { CancelarReservaModal } from '../components/CancelarReservaModal'
import { CheckinModal } from '../components/CheckinModal'
import { Badge, Button, Modal, PageHeader, STATUS_QUARTO, cx, useToast } from '../components/ui'
import { nomeTipo } from '../data/dominios'
import { urlFotoQuarto } from '../lib/quartos-cadastro'
import { statusQuarto, useDB, type StatusQuarto } from '../data/store'
import type { Acomodacao, Estadia } from '../data/types'
import { brl, dataBR, dataHoraBR, hojeISO, noites } from '../lib/br'
import { pendenciasFnrh } from '../lib/fnrh'
import { ReservasPendentes } from '../components/ReservasPendentes'

const ORDEM: StatusQuarto[] = ['LIVRE', 'OCUPADO', 'RESERVADO', 'LIMPEZA', 'MANUTENCAO']
const chegaHoje=(e?:Estadia)=>e?.status==='RESERVADA'&&e.entrada<=hojeISO()

export function Quartos() {
  const { db, modo, sessao } = useDB()
  const nav = useNavigate()
  const [filtro, setFiltro] = useState<StatusQuarto | null>(null)
  const [aberto, setAberto] = useState<Acomodacao | null>(null)
  const [params,setParams]=useSearchParams(),quartoPedido=params.get('quarto')
  useEffect(()=>{if(!quartoPedido)return;const q=db.acomodacoes.find(q=>q.id===quartoPedido);if(q){setAberto(q);setParams({}, {replace:true})}},[quartoPedido,db.acomodacoes,setParams])
  const [checkin, setCheckin] = useState<{ quarto?: string; modo: 'CHECKIN' | 'RESERVA' } | null>(null)

  const quartos = useMemo(
    () => db.acomodacoes.filter((a) => a.ativo).map((a) => ({ a, ...statusQuarto(db, a) })).sort((x, y) => x.a.numero.localeCompare(y.a.numero, 'pt', { numeric: true })),
    [db],
  )
  const contagem = Object.fromEntries(ORDEM.map((s) => [s, quartos.filter((q) => q.status === s||s==='RESERVADO'&&chegaHoje(q.estadia)).length])) as Record<StatusQuarto, number>
  const hospedesAgora = quartos.filter((q) => q.status === 'OCUPADO').reduce((s, q) => s + (q.estadia?.hospedeIds.length ?? 0), 0)
  const blocos = [...new Set(quartos.map((q) => q.a.bloco || 'Sem bloco'))]
  const visiveis = quartos.filter((q) => !filtro || q.status === filtro||filtro==='RESERVADO'&&chegaHoje(q.estadia))
  const hoje = new Date().toLocaleDateString('pt-BR', { timeZone:'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <>
      <PageHeader
        eyebrow={hoje}
        title="Quartos"
        descTour="resumo"
        desc={`${quartos.length} acomodações · ${hospedesAgora} hóspede(s) na casa agora · ocupação ${Math.round((contagem.OCUPADO / Math.max(1, quartos.length)) * 100)}%`}
        actions={
          <>
            <Button data-tour="btn-reserva" variant="secondary" icon={<CalendarPlus size={18} />} onClick={() => setCheckin({ modo: 'RESERVA' })}>Nova reserva</Button>
            <Button data-tour="btn-chegada" icon={<DoorOpen size={18} />} onClick={() => nav('/chegada')}>Registrar chegada</Button>
          </>
        }
      />

      {!quartos.length && <AvisoQuartosVazios gerente={modo === 'demo' || sessao?.papel === 'GERENTE'} />}
      <ReservasPendentes />
      <div data-tour="kpis" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {ORDEM.map((s) => {
          const info = STATUS_QUARTO[s]
          const ativo = filtro === s
          return (
            <button
              key={s}
              data-tour={`kpi-${s}`}
              onClick={() => setFiltro(ativo ? null : s)}
              aria-pressed={ativo}
              className={cx('rounded-lg border bg-white p-4 text-left transition-shadow hover:shadow-card', ativo ? 'border-ink ring-2 ring-ink/10' : 'border-line')}
            >
              <span className="flex items-center gap-2 text-caption font-semibold text-muted"><span className={cx('size-2.5 rounded-full', info.bar)} />{info.label}</span>
              <span className="mt-1 block text-[1.75rem] leading-none font-extrabold tnum">{contagem[s]}</span>
            </button>
          )
        })}
      </div>

      {blocos.map((bloco) => {
        const lista = visiveis.filter((q) => (q.a.bloco || 'Sem bloco') === bloco)
        if (!lista.length) return null
        return (
          <section key={bloco} className="mb-8">
            <h2 className="eyebrow mb-3 text-graphite">{bloco}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {lista.map(({ a, status, estadia }) => {
                const info = STATUS_QUARTO[status]
                const hs = estadia?.hospedeIds.map((id) => db.hospedes.find((h) => h.id === id)).filter(Boolean) ?? []
                const emp = estadia?.empresaId ? db.empresas.find((e) => e.id === estadia.empresaId) : null
                const mostraPessoa = status === 'OCUPADO' || status === 'RESERVADO'||status==='LIMPEZA'&&chegaHoje(estadia)
                return (
                  <button key={a.id} data-tour={`quarto quarto-${status}`} onClick={() => setAberto(a)} className="group relative overflow-hidden rounded-lg border border-line bg-white p-4 pt-5 text-left shadow-card transition-transform hover:-translate-y-0.5">
                    <span className={cx('absolute inset-x-0 top-0 h-1.5', info.bar)} />
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[1.75rem] leading-none font-extrabold tnum">{a.numero}</span>
                      <Badge tone={info.tone}>{info.label}</Badge>
                    </div>
                    {a.nome && <p className="mt-1 truncate text-caption font-semibold text-ink">{a.nome}</p>}
                    <p className="mt-2 flex items-center gap-1.5 text-caption text-muted">
                      {a.capacidade > 1 ? <BedDouble size={15} /> : <BedSingle size={15} />} {nomeTipo(a.tipo)} · {a.capacidade}p
                    </p>
                    <div className="mt-3 min-h-[2.6rem] border-t border-line pt-2.5 text-caption">
                      {mostraPessoa && hs.length ? (
                        <>
                          {status==='LIMPEZA'&&<p className="mb-1 font-bold text-brand-ink">Chega hoje</p>}
                          <p className="flex items-center gap-1.5 truncate font-semibold"><User size={14} className="shrink-0 text-muted" />{hs[0]!.nome.split(' ').slice(0, 2).join(' ')}{hs.length > 1 && ` +${hs.length - 1}`}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 truncate text-muted"><Building2 size={14} className="shrink-0" />{emp ? emp.nomeFantasia : 'Avulso'} · até {dataBR(estadia!.saida).slice(0, 5)}</p>
                        </>
                      ) : status === 'LIVRE' ? (
                        <p className="text-muted">{estadia ? `Reserva p/ ${dataBR(estadia.entrada).slice(0, 5)}` : brl(a.tarifaBalcao) + ' balcão'}</p>
                      ) : status === 'LIMPEZA' ? (
                        <p className="text-ambar">Aguardando arrumação</p>
                      ) : (
                        <p className="text-muted">{a.observacoes || 'Indisponível'}</p>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}

      {aberto && <QuartoDetalhe a={aberto} onClose={() => setAberto(null)} onCheckin={(modo) => { setCheckin({ quarto: aberto.id, modo }); setAberto(null) }} />}
      {checkin && <CheckinModal open onClose={() => setCheckin(null)} acomodacaoId={checkin.quarto} modo={checkin.modo} />}
    </>
  )
}

function QuartoDetalhe({ a, onClose, onCheckin }: { a: Acomodacao; onClose: () => void; onCheckin: (m: 'CHECKIN' | 'RESERVA') => void }) {
  const { db, definirStatusQuarto, confirmarChegada: chegar } = useDB()
  const toast = useToast()
  const [checkoutDe, setCheckoutDe] = useState<Estadia | null>(null), [cancelarDe, setCancelarDe] = useState<string | null>(null)
  const { status, estadia } = statusQuarto(db, a)
  const info = STATUS_QUARTO[status]
  const hs = estadia?.hospedeIds.map((id) => db.hospedes.find((h) => h.id === id)!).filter(Boolean) ?? []
  const emp = estadia?.empresaId ? db.empresas.find((e) => e.id === estadia.empresaId) : null
  const pendentes = hs.filter((h) => pendenciasFnrh(h).length > 0 || !h.consentimentoEm)

  async function confirmarChegada() {
    if (estadia && await chegar(estadia.id)) { toast(`Chegada confirmada no quarto ${a.numero}. FNRH registrada (simulação).`); onClose() }
  }
  const setStatus = async (s: Acomodacao['status'], msg: string) => { if (await definirStatusQuarto(a.id, s)) { toast(msg); onClose() } }
  if (checkoutDe) return <CheckoutModal estadia={checkoutDe} onClose={onClose} />
  if (cancelarDe) return <CancelarReservaModal id={cancelarDe} onClose={onClose} />

  return (
    <Modal
      open
      onClose={onClose}
      title={<span className="flex items-center gap-3">Quarto {a.numero}{a.nome && ` · ${a.nome}`} <Badge tone={info.tone}>{info.label}</Badge></span>}
      footer={
        <>
          {status === 'LIVRE' && <>
            <Button variant="ghost" icon={<Wrench size={16} />} onClick={() => setStatus('MANUTENCAO', `Quarto ${a.numero} em manutenção.`)}>Manutenção</Button>
            <Button variant="secondary" onClick={() => onCheckin('RESERVA')}>Reservar</Button>
            <Button onClick={() => onCheckin('CHECKIN')}>Fazer check-in</Button>
          </>}
          {status === 'RESERVADO' && <><Button variant="danger" onClick={() => setCancelarDe(estadia!.id)}>Cancelar reserva</Button><Button onClick={confirmarChegada} disabled={pendentes.length > 0}>Confirmar chegada</Button></>}
          {status === 'OCUPADO' && <Button icon={<LogOut size={16} />} onClick={() => setCheckoutDe(estadia!)}>Fazer check-out</Button>}
          {status === 'LIMPEZA' && <Button icon={<Sparkles size={16} />} onClick={() => setStatus('DISPONIVEL', `Quarto ${a.numero} liberado.`)}>Quarto arrumado — liberar</Button>}
          {status === 'MANUTENCAO' && <Button onClick={() => setStatus('DISPONIVEL', `Quarto ${a.numero} liberado.`)}>Encerrar manutenção</Button>}
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-caption text-muted">
          {nomeTipo(a.tipo)} · {a.bloco} · {a.capacidade} pessoa(s) · {[a.camasCasal && `${a.camasCasal} casal`, a.camasSolteiro && `${a.camasSolteiro} solteiro`].filter(Boolean).join(' + ')} · balcão {brl(a.tarifaBalcao)}
        </p>
        {!!a.fotos?.length && <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1" aria-label="Fotos do quarto">{a.fotos.map((f, i) => <a key={`${i}-${f.slice(-24)}`} href={urlFotoQuarto(f)} target="_blank" rel="noreferrer" className="shrink-0 snap-start"><img src={urlFotoQuarto(f)} alt={`Foto ${i + 1} do quarto ${a.numero}`} loading="lazy" className="h-28 w-40 rounded-md border border-line object-cover" /></a>)}</div>}
        <div className="flex flex-wrap gap-1.5">{a.comodidades.map((c) => <Badge key={c}>{c}</Badge>)}</div>
        {Object.keys(a.extras ?? {}).length > 0 && <p className="text-caption text-muted">{Object.entries(a.extras ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ')}</p>}

        {estadia && (status === 'OCUPADO' || status === 'RESERVADO'||status==='LIMPEZA'&&chegaHoje(estadia)) && (
          <div data-tour="quarto-estadia" className="space-y-3 rounded-md border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-body font-bold"><Users size={16} /> {hs.length} hóspede(s)</p>
              <span className="text-micro font-bold text-muted">CÓDIGO {estadia.codigo}</span>
            </div>
            {hs.map((h) => (
              <Link key={h.id} to={`/cadastros/hospedes/${h.id}`} className="block rounded bg-white px-3 py-2 hover:ring-1 hover:ring-brand">
                <p className="text-body font-semibold">{h.nome}</p>
                <p className="text-micro text-muted">{h.numeroDocumento} {h.veiculoPlaca && `· placa ${h.veiculoPlaca}`}</p>
              </Link>
            ))}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-caption">
              <div><dt className="text-muted">Quem paga</dt><dd className="font-semibold">{emp ? emp.nomeFantasia : 'Avulso (na hora)'}</dd></div>
              <div><dt className="text-muted">Período</dt><dd className="font-semibold">{dataBR(estadia.entrada)} → {dataBR(estadia.saida)}</dd></div>
              <div><dt className="text-muted">Diária</dt><dd className="font-semibold">{brl(estadia.tarifa)}</dd></div>
              <div><dt className="text-muted">Total previsto</dt><dd className="font-semibold">{brl(estadia.tarifa * noites(estadia.entrada, estadia.saida))}</dd></div>
              {estadia.checkinEm && <div><dt className="text-muted">Check-in</dt><dd className="font-semibold">{dataHoraBR(estadia.checkinEm)}</dd></div>}
              {estadia.fnrhEnviadaEm && <div><dt className="text-muted">FNRH</dt><dd className="font-semibold text-mata">Registrada {dataHoraBR(estadia.fnrhEnviadaEm)}</dd></div>}
            </dl>
          </div>
        )}
        {status === 'RESERVADO' && pendentes.length > 0 && (
          <p className="rounded-md border border-ambar/30 bg-ambar-50 p-3 text-caption text-ambar">
            <b>Ficha FNRH incompleta:</b> {pendentes.map((h) => <Link key={h.id} to={`/cadastros/hospedes/${h.id}`} className="font-bold underline">{h.nome}</Link>)} — complete antes de confirmar a chegada.
          </p>
        )}
        {a.observacoes && <p className="text-caption text-ink-2">Obs.: {a.observacoes}</p>}
      </div>
    </Modal>
  )
}
