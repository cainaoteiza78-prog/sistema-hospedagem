import { AlertTriangle, Ban, Building2, Check, Download, FlaskConical, Loader2, Printer, ReceiptText, Send, User } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Danfse } from '../components/Danfse'
import { Badge, Button, Card, Empty, Modal, PageHeader, cx, useToast } from '../components/ui'
import { useDB } from '../data/store'
import type { NotaFiscal } from '../data/types'
import { brl, dataHoraBR } from '../lib/br'
import { PASSOS_EMISSAO, autorizarSimulado, avisosNota, chamadaApi, montarDps, notasPendentes, previaNota, type PedidoNota } from '../lib/nfse'

type Aberta = { pedido: PedidoNota } | { nota: NotaFiscal }

export function NotasAutomaticas() {
  const { db } = useDB()
  const { state } = useLocation()
  const nav = useNavigate()
  const [aberta, setAberta] = useState<Aberta | null>(null)
  const pendentes = useMemo(() => notasPendentes(db), [db])
  const emitidas = useMemo(() => db.notas.slice().sort((a, b) => b.emitidaEm.localeCompare(a.emitidaEm)), [db.notas])
  const totalMes = emitidas.filter((n) => n.status === 'EMITIDA' && n.emitidaEm.slice(0, 7) === new Date().toISOString().slice(0, 7)).reduce((s, n) => s + n.valor, 0)

  // Veio do check-out de um avulso: já abre a emissão daquela estadia
  useEffect(() => {
    const id = (state as { emitir?: string } | null)?.emitir
    const p = id && pendentes.find((x) => x.estadias.some((e) => e.id === id))
    if (p) setAberta({ pedido: p })
    // Limpa o pedido da navegação: recarregar a página não deve reabrir a emissão
    if (id) nav('/notas', { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <PageHeader
        eyebrow="Financeiro"
        title="Notas fiscais"
        desc={`Nota fiscal de serviço (NFS-e) da hospedagem · ${pendentes.length} a emitir · ${brl(totalMes)} emitidos neste mês`}
      />

      <p className="mb-6 flex items-start gap-2.5 rounded-md border border-ardosia/25 bg-ardosia-50 p-3 text-caption text-ardosia">
        <FlaskConical size={17} className="mt-px shrink-0" />
        <span><b>Demonstração:</b> a emissão é simulada. Nenhuma nota é transmitida à prefeitura; número e chave são fictícios. O conteúdo enviado e a chamada à API são os que o sistema real usará.</span>
      </p>

      <section data-tour="notas-a-emitir" className="mb-8">
        <h2 className="eyebrow mb-3 text-graphite">A emitir</h2>
        {!pendentes.length ? (
          <Card className="text-caption text-muted">Nenhuma estadia encerrada sem nota. Faça um check-out no mapa de <Link to="/" className="font-bold text-brand-ink underline">Quartos</Link> para ver uma aparecer aqui.</Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {pendentes.map((p) => (
              <Card key={p.id} className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 truncate text-section">{p.empresa ? <Building2 size={17} className="shrink-0 text-muted" /> : <User size={17} className="shrink-0 text-muted" />}{p.empresa ? p.empresa.nomeFantasia : p.tomadorNome}</p>
                    <p className="text-caption text-muted">{p.empresa ? `Fechamento · ${p.estadias.length} estadia(s)` : 'Hóspede avulso · check-out'}</p>
                  </div>
                  <p className="text-section tnum">{brl(p.valor)}</p>
                </div>
                <Button size="sm" className="self-start" icon={<Send size={15} />} onClick={() => setAberta({ pedido: p })}>Emitir nota</Button>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="eyebrow mb-3 text-graphite">Emitidas</h2>
        {!emitidas.length ? (
          <Empty icon={<ReceiptText />} title="Nenhuma nota emitida ainda" desc="As notas emitidas ficam aqui, com o PDF e o XML de cada uma." />
        ) : (
          <Card pad={false} className="overflow-hidden">
            {emitidas.map((n) => (
              <button key={n.id} onClick={() => setAberta({ nota: n })} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 text-left last:border-b-0 hover:bg-surface">
                <span className="w-16 text-body font-extrabold tnum">Nº {n.numero}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold">{n.tomadorNome}</span>
                  <span className="block text-micro text-muted tnum">{n.tomadorDoc} · {dataHoraBR(n.emitidaEm)}</span>
                </span>
                <span className="text-body font-bold tnum">{brl(n.valor)}</span>
                <Badge tone={n.status === 'EMITIDA' ? 'mata' : 'danger'}>{n.status === 'EMITIDA' ? 'Autorizada' : 'Cancelada'}</Badge>
              </button>
            ))}
          </Card>
        )}
      </section>

      {aberta && <NotaModal aberta={aberta} onClose={() => setAberta(null)} />}
    </>
  )
}

type Aba = 'CONFERIR' | 'NOTA' | 'XML' | 'API'

function NotaModal({ aberta, onClose }: { aberta: Aberta; onClose: () => void }) {
  const { db, salvarNota, salvarHotel } = useDB()
  const toast = useToast()
  const pedido = 'pedido' in aberta ? aberta.pedido : null
  const [nota, setNota] = useState<NotaFiscal | null>('nota' in aberta ? aberta.nota : null)
  const [passo, setPasso] = useState(-1)
  const [aba, setAba] = useState<Aba>('nota' in aberta ? 'NOTA' : 'CONFERIR')
  const [cancelando, setCancelando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const vivo = useRef(true)
  useEffect(() => { vivo.current = true; return () => { vivo.current = false } }, [])

  const hotel = db.hotel
  const enviando = passo >= 0 && !nota
  const avisos = pedido ? avisosNota(hotel, pedido) : []
  const api = chamadaApi(hotel)
  const xml = nota ? nota.xmlDps : pedido ? montarDps(hotel, pedido, hotel.proximoNumeroDps || '1') : ''

  async function emitir() {
    if (!pedido) return
    for (let i = 0; i < PASSOS_EMISSAO.length; i++) {
      setPasso(i)
      await new Promise((r) => setTimeout(r, 700))
      if (!vivo.current) return
    }
    const n = autorizarSimulado(hotel, pedido)
    if (!await salvarNota(n)) return
    if (!await salvarHotel({ ...hotel, proximoNumeroDps: String(Number(n.numeroDps) + 1) })) return
    setNota(n)
    setAba('NOTA')
    toast(`NFS-e nº ${n.numero} autorizada (simulação).`)
  }

  async function cancelar() {
    if (!nota) return
    const n: NotaFiscal = { ...nota, status: 'CANCELADA', canceladaEm: new Date().toISOString(), motivoCancelamento: motivo.trim() }
    if (!await salvarNota(n)) return
    setNota(n)
    setCancelando(false)
    toast(`NFS-e nº ${n.numero} cancelada (simulação). As estadias voltam para "A emitir".`)
  }

  function baixarXml() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }))
    a.download = `DPS-${nota?.numeroDps ?? 'previa'}.xml`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const titulo = nota ? <span className="flex items-center gap-3">NFS-e nº {nota.numero} <Badge tone={nota.status === 'EMITIDA' ? 'mata' : 'danger'}>{nota.status === 'EMITIDA' ? 'Autorizada' : 'Cancelada'}</Badge></span> : 'Emitir nota fiscal'

  return (
    <Modal
      open
      wide
      onClose={enviando ? () => {} : onClose}
      title={titulo}
      footer={
        nota ? (
          cancelando ? <>
            <Button variant="ghost" onClick={() => setCancelando(false)}>Voltar</Button>
            <Button variant="danger" icon={<Ban size={16} />} disabled={motivo.trim().length < 5} onClick={cancelar}>Confirmar cancelamento</Button>
          </> : <>
            {nota.status === 'EMITIDA' && <Button variant="danger" icon={<Ban size={16} />} onClick={() => setCancelando(true)}>Cancelar nota</Button>}
            <Button variant="secondary" icon={<Download size={16} />} onClick={baixarXml}>Baixar XML</Button>
            <a href={`#/nota/${nota.id}`} target="_blank" rel="noreferrer"><Button variant="secondary" icon={<Printer size={16} />}>Imprimir / PDF</Button></a>
            <Button onClick={onClose}>Fechar</Button>
          </>
        ) : <>
          <Button variant="ghost" onClick={onClose} disabled={enviando}>Agora não</Button>
          <Button icon={enviando ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} onClick={emitir} disabled={enviando}>{enviando ? 'Emitindo…' : 'Emitir NFS-e'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {enviando ? (
          <ol className="space-y-3 py-4">
            {PASSOS_EMISSAO.map((t, i) => (
              <li key={t} className={cx('flex items-center gap-3 text-body', i > passo && 'text-faint')}>
                <span className={cx('grid size-7 shrink-0 place-items-center rounded-full border', i < passo ? 'border-mata bg-mata-50 text-mata' : i === passo ? 'border-brand text-brand-ink' : 'border-line')}>
                  {i < passo ? <Check size={15} /> : i === passo ? <Loader2 size={15} className="animate-spin" /> : <span className="text-micro font-bold">{i + 1}</span>}
                </span>
                <span className={cx(i === passo && 'font-semibold')}>{t}</span>
              </li>
            ))}
          </ol>
        ) : (
          <>
            <div className="flex gap-1 rounded-md bg-surface p-1">
              {((nota ? [['NOTA', 'Nota'], ['XML', 'XML enviado'], ['API', 'Chamada à API']] : [['CONFERIR', 'Conferir'], ['NOTA', 'Prévia da nota'], ['XML', 'XML'], ['API', 'Chamada à API']]) as [Aba, string][]).map(([id, rotulo]) => (
                <button key={id} onClick={() => setAba(id)} aria-pressed={aba === id} className={cx('min-h-9 flex-1 rounded px-2 text-caption font-bold', aba === id ? 'bg-white text-ink shadow-card' : 'text-muted hover:text-ink')}>{rotulo}</button>
              ))}
            </div>

            {aba === 'CONFERIR' && pedido && <Conferencia pedido={pedido} avisos={avisos} onPrevia={() => setAba('NOTA')} />}
            {aba === 'NOTA' && (nota ? <Danfse nota={nota} hotel={hotel} /> : pedido && <>
              <p className="text-caption text-muted">É assim que a nota vai sair. Número, chave e QR code chegam na autorização.</p>
              <Danfse nota={previaNota(hotel, pedido)} hotel={hotel} previa />
            </>)}

            {aba === 'XML' && <>
              <p className="text-caption text-muted">A declaração de serviço (DPS) no layout do padrão nacional. É este o conteúdo enviado no corpo da chamada.</p>
              <pre className="max-h-[46dvh] overflow-auto rounded-md bg-ink p-4 text-[0.75rem] leading-relaxed text-surface">{xml}</pre>
            </>}

            {aba === 'API' && <div className="space-y-3 text-caption">
              <p className="text-muted">O que o servidor do sistema fará na emissão real. As credenciais e o certificado do hotel ficam só no servidor.</p>
              <ChamadaApi n={1} titulo="Pedir o token de acesso (vale 1 hora)" codigo={`POST ${api.auth}\nContent-Type: application/json\n\n{ "appId": "unmk-app-…", "secret": "unmk-sct-…" }`} />
              <ChamadaApi n={2} titulo="Autorizar a nota e receber o PDF" codigo={`POST ${api.url}\nAuthorization: Bearer <token>\nContent-Type: application/xml\n\n<DPS …>  (o XML da aba ao lado)`} />
              <ChamadaApi n={3} titulo="Guardar a resposta" codigo={'chave da NFS-e · XML autorizado · PDF em base64\n→ gravados junto da estadia ou da fatura da empresa'} />
              <p className="text-muted">Se a API estiver fora do ar, o check-out não trava: o pedido fica na fila e é reenviado. Antes de reenviar, o sistema consulta a nota pela chave da DPS para não emitir em dobro.</p>
            </div>}

            {cancelando && (
              <label className="block space-y-1.5 rounded-md border border-danger/25 bg-danger-50 p-3">
                <span className="text-caption font-semibold text-danger">Motivo do cancelamento</span>
                <input autoFocus className="field" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: valor lançado errado" />
              </label>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

function Conferencia({ pedido, avisos, onPrevia }: { pedido: PedidoNota; avisos: string[]; onPrevia: () => void }) {
  return (
    <div className="space-y-4">
      <dl className="grid gap-x-4 gap-y-2 text-caption sm:grid-cols-2">
        <div><dt className="text-muted">Tomador (quem paga)</dt><dd className="font-semibold">{pedido.tomadorNome}</dd></div>
        <div><dt className="text-muted">{pedido.empresa ? 'CNPJ' : 'CPF'}</dt><dd className="font-semibold tnum">{pedido.tomadorDoc || '—'}</dd></div>
      </dl>
      <div className="overflow-hidden rounded-md border border-line">
        {pedido.linhas.map((l) => (
          <div key={l.estadiaId} className="flex items-start justify-between gap-4 border-b border-line px-3 py-2 text-caption last:border-b-0">
            <span>{l.texto}</span><span className="shrink-0 font-semibold tnum">{brl(l.valor)}</span>
          </div>
        ))}
        <div className="flex justify-between bg-surface px-3 py-2 text-body font-extrabold"><span>Total da nota</span><span className="tnum">{brl(pedido.valor)}</span></div>
      </div>
      <button onClick={onPrevia} className="text-caption font-bold text-brand-ink underline">Ver como a nota vai ficar</button>
      {pedido.issRetido && <p className="text-caption text-ink-2"><b>ISS retido pelo tomador:</b> a empresa recolhe o imposto e paga o valor líquido.</p>}
      {avisos.length > 0 && (
        <p className="flex items-start gap-2 rounded-md border border-ambar/30 bg-ambar-50 p-3 text-caption text-ambar">
          <AlertTriangle size={16} className="mt-px shrink-0" />
          <span><b>Na emissão real esta nota seria rejeitada.</b> Falta: {avisos.join(', ')}. Nesta demonstração a emissão segue mesmo assim.</span>
        </p>
      )}
    </div>
  )
}

function ChamadaApi({ n, titulo, codigo }: { n: number; titulo: string; codigo: string }) {
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-2 font-bold text-ink"><span className="grid size-5 place-items-center rounded-full bg-brand-soft text-micro text-brand-ink">{n}</span>{titulo}</p>
      <pre className="overflow-auto rounded-md bg-ink p-3 text-[0.75rem] leading-relaxed text-surface">{codigo}</pre>
    </div>
  )
}
