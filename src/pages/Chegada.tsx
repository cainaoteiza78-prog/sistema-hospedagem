import { AvisoQuartosVazios } from '../components/AvisoQuartosVazios'
/**
 * Tela de chegada — a peça mais importante do alinhamento V1: o motorista chega de madrugada,
 * informa CPF ou código, a recepção vê nome, empresa e reserva, e libera o quarto.
 */
import { AlertTriangle, BedDouble, Building2, CheckCircle2, DoorOpen, Search, UserPlus } from 'lucide-react'
import { useEffect,useMemo, useState } from 'react'
import { Link } from 'react-router'
import { CheckinModal } from '../components/CheckinModal'
import { Badge, Button, Card, PageHeader, useToast } from '../components/ui'
import { nomeTipo } from '../data/dominios'
import { rotuloQuarto } from '../lib/quartos-cadastro'
import { useDB } from '../data/store'
import type { Hospede } from '../data/types'
import { brl, cpfValido, hojeISO, dataBR, digits, maskCpf } from '../lib/br'
import {pendenciasDaCopia,descricaoReconhecimento} from '../data/offline/diretorio'
import { ReservasPendentes } from '../components/ReservasPendentes'
import { useBuscaAuditada } from '../components/useBuscaAuditada'

export function Chegada() {
  const { db, confirmarChegada, modo, sessao,contingencia,buscarReconhecimento,recarregar } = useDB()
  const toast = useToast()
  const [q, setQ] = useState(''),[reconhecidos,setReconhecidos]=useState<string[]>([]),[escolhido,setEscolhido]=useState('')
  useEffect(()=>{let vivo=true;if(contingencia?.offline)void buscarReconhecimento(q).then(rs=>{if(vivo)setReconhecidos(rs.map(r=>r.id))});else setReconhecidos([]);return()=>{vivo=false}},[q,contingencia?.offline,buscarReconhecimento,db])
  const liberada=useBuscaAuditada(q)
  const [checkinDe, setCheckinDe] = useState<string | null>(null)

  const termo = q.trim().toUpperCase()
  const d = digits(termo)
  const resultado = useMemo(() => {
    if (!liberada || termo.length < 4) return null
    const porCodigo = db.estadias.find((e) => e.codigo === termo && (e.status === 'RESERVADA' || e.status === 'HOSPEDADO'))
    if (porCodigo) return { hospede: db.hospedes.find((h) => h.id === porCodigo.hospedeIds[0]) ?? null, estadia: porCodigo }
    if(contingencia?.offline&&reconhecidos.length){const h=db.hospedes.find(h=>h.id===(escolhido||reconhecidos[0]))!;return {hospede:h,estadia:db.estadias.find(e=>e.hospedeIds.includes(h.id)&&['RESERVADA','HOSPEDADO'].includes(e.status))}}
    if (d.length === 11) {
      const h = db.hospedes.find((x) => digits(x.numeroDocumento) === d) ?? null
      const e = h ? db.estadias.find((x) => x.hospedeIds.includes(h.id) && (x.status === 'RESERVADA' || x.status === 'HOSPEDADO')) : undefined
      return { hospede: h, estadia: e }
    }
    const h = db.hospedes.find((x) => x.tipoDocumento === 'PASSAPORTE' && x.numeroDocumento.toUpperCase() === termo) ?? null
    if (h) return { hospede: h, estadia: db.estadias.find((x) => x.hospedeIds.includes(h.id) && (x.status === 'RESERVADA' || x.status === 'HOSPEDADO')) }
    return null
  }, [termo, d, db,liberada,contingencia?.offline,reconhecidos,escolhido])

  // Lê de novo no servidor ao encontrar alguém: a ficha pode ter sido concluída pelo link depois da última carga.
  const achadoId=resultado?.hospede?.id??''
  useEffect(()=>{if(achadoId&&!contingencia?.offline)void recarregar().catch(()=>{})},[achadoId,contingencia?.offline,recarregar])

  const chegamHoje = db.estadias.filter((e) => e.status === 'RESERVADA' && e.entrada <= hojeISO())

  function onInput(v: string) {
    setEscolhido('')
    const so = digits(v)
    // Se parece CPF (só números), mascara; senão é código/passaporte
    setQ(/^[\d.\-\s]+$/.test(v) && so.length > 0 ? maskCpf(v) : v.toUpperCase())
  }

  return (
    <>
      <PageHeader eyebrow="Recepção" title="Chegada" desc="Digite CPF ou código de chegada. Na contingência, também é possível reconhecer clientes habituais pelo nome." />

      {!db.acomodacoes.some(a=>a.ativo) && <AvisoQuartosVazios gerente={modo === 'demo' || sessao?.papel === 'GERENTE'} />}
      <ReservasPendentes />
      <div data-tour="busca-chegada"><Card className="mb-6">
        <div className="relative">
          <Search size={22} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
          <input
            autoFocus
            className="field h-16 pl-13 text-[1.35rem] font-bold tracking-wide tnum"
            placeholder="CPF ou código (ex.: 7KQ2MX)"
            value={q}
            onChange={(e) => onInput(e.target.value)}
          />
        </div>
        {d.length === 11 && !cpfValido(d) && <p className="mt-2 text-caption font-semibold text-danger">CPF inválido — confira os números.</p>}
      </Card></div>

      {reconhecidos.length>1&&<Card className="mb-4"><p>Escolha a pessoa:</p>{reconhecidos.map(id=><Button key={id} variant="secondary" className="mt-2 mr-2" onClick={()=>setEscolhido(id)}>{descricaoReconhecimento(db.diretorio!.find(r=>r.id===id)!,db)}</Button>)}</Card>}
      {resultado && (resultado.hospede ? (
        <Resultado hospede={resultado.hospede} estadiaId={resultado.estadia?.id} onCheckinSemReserva={() => setCheckinDe(resultado.hospede!.id)} onConfirmar={async (id) => {
          if (!await confirmarChegada(id)) return
          toast('Quarto liberado. FNRH registrada (simulação).')
          setQ('')
        }} />
      ) : (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-section">Ninguém cadastrado com esse CPF</p>
            <p className="text-caption text-muted">Cadastre agora — leva cerca de 2 minutos com os campos da FNRH.</p>
          </div>
          <Link to={`/cadastros/hospedes/novo?cpf=${d}`}><Button icon={<UserPlus size={18} />}>Cadastrar hóspede</Button></Link>
        </Card>
      ))}

      <div data-tour="chegam-hoje">
      <h2 className="eyebrow mb-3 text-graphite">Chegam hoje · {chegamHoje.length}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {chegamHoje.map((e, i) => {
          const h = db.hospedes.find((x) => x.id === e.hospedeIds[0])
          const quarto = db.acomodacoes.find((a) => a.id === e.acomodacaoId)
          const emp = e.empresaId ? db.empresas.find((x) => x.id === e.empresaId) : null
          const pend = h ? pendenciasDaCopia(db,h).length : 0
          return (
            <button key={e.id} data-tour={i === 0 ? 'chegada-exemplo' : undefined} onClick={() => setQ(e.codigo)} className="rounded-lg border border-line bg-white p-4 text-left shadow-card hover:border-brand">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-body font-bold">{h?.nome}</p>
                <span className="text-micro font-bold text-muted">{e.codigo}</span>
              </div>
              <p className="mt-1 text-caption text-muted">Quarto {quarto?.numero} · {emp?.nomeFantasia ?? 'Avulso'}</p>
              <div className="mt-2">{pend ? <Badge tone="ambar">Ficha: faltam {pend} campos</Badge> : <Badge tone="mata">Ficha pronta</Badge>}</div>
            </button>
          )
        })}
        {!chegamHoje.length && <p className="text-caption text-muted">Nenhuma reserva pendente para hoje.</p>}
      </div>
      </div>

      {checkinDe && <CheckinModal open onClose={() => { setCheckinDe(null); setQ('') }} hospedeId={checkinDe} />}
    </>
  )
}

function Resultado({ hospede: h, estadiaId, onCheckinSemReserva, onConfirmar }: { hospede: Hospede; estadiaId?: string; onCheckinSemReserva: () => void; onConfirmar: (id: string) => void }) {
  const { db } = useDB()
  const e = estadiaId ? db.estadias.find((x) => x.id === estadiaId) : undefined
  const quarto = e ? db.acomodacoes.find((a) => a.id === e.acomodacaoId) : undefined
  const emp = e?.empresaId ? db.empresas.find((x) => x.id === e.empresaId) : null
  const vinculos = db.vinculos.filter((v) => v.hospedeId === h.id && v.ativo)
  const pend = e ? e.hospedeIds.flatMap((id) => { const pessoa = db.hospedes.find((h) => h.id === id)!; return pendenciasDaCopia(db,pessoa) }) : pendenciasDaCopia(db,h)

  return (
    <Card tour="resultado-chegada" className="mb-6 overflow-hidden" pad={false}>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-5">
        <div>
          <p className="eyebrow text-brand-ink">{e?.status === 'HOSPEDADO' ? 'Já está hospedado' : e ? 'Reserva encontrada' : 'Cadastrado, sem reserva'}</p>
          <p className="text-title">{h.nomeSocial || h.nome}</p>
          <p className="text-caption text-muted">{db.diretorio?.find(r=>r.id===h.id)?descricaoReconhecimento(db.diretorio.find(r=>r.id===h.id)!,db):h.numeroDocumento}{h.veiculoPlaca && ` · placa ${h.veiculoPlaca}`}{h.veiculoModelo && ` (${h.veiculoModelo})`}</p>
        </div>
        {pend.length ? <Badge tone="ambar"><AlertTriangle size={13} /> Ficha: faltam {pend.length}</Badge> : <Badge tone="mata"><CheckCircle2 size={13} /> Ficha FNRH pronta</Badge>}
      </div>
      <div className="grid gap-4 p-5 sm:grid-cols-3">
        <div className="flex gap-3"><BedDouble className="text-muted" size={20} /><div><p className="text-micro text-muted">Quarto</p><p className="text-section">{quarto ? `${rotuloQuarto(quarto)} · ${nomeTipo(quarto.tipo)}` : '—'}</p></div></div>
        <div className="flex gap-3"><Building2 className="text-muted" size={20} /><div><p className="text-micro text-muted">Quem paga</p><p className="text-section">{e ? (emp?.nomeFantasia ?? 'Avulso') : vinculos.map((v) => db.empresas.find((x) => x.id === v.empresaId)?.nomeFantasia).join(', ') || 'Avulso'}</p></div></div>
        <div className="flex gap-3"><DoorOpen className="text-muted" size={20} /><div><p className="text-micro text-muted">Período</p><p className="text-section">{e ? `${dataBR(e.entrada).slice(0, 5)} → ${dataBR(e.saida).slice(0, 5)} · ${brl(e.tarifa)}` : '—'}</p></div></div>
      </div>
      {pend.length > 0 && (
        <div className="mx-5 mb-4 rounded-md bg-ambar-50 p-3 text-caption text-ambar">
          Falta: {pend.map((p) => p.label).join(', ')}. <Link to={`/cadastros/hospedes/${h.id}`} className="font-bold underline">Completar ficha</Link>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface px-5 py-3">
        <Link to={`/cadastros/hospedes/${h.id}`}><Button variant="secondary">Ver cadastro</Button></Link>
        {e?.status === 'RESERVADA' && <Button size="lg" disabled={pend.length > 0} onClick={() => onConfirmar(e.id)} icon={<DoorOpen size={20} />}>Liberar quarto {quarto?.numero}</Button>}
        {!e && <Button size="lg" onClick={onCheckinSemReserva} icon={<DoorOpen size={20} />}>Fazer check-in</Button>}
      </div>
    </Card>
  )
}
