import { BedDouble, CalendarPlus, ClipboardList } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Logo } from '../components/Shell'
import { Conta } from '../components/Conta'
import { Badge, Button, Card, Field, Grid, useToast } from '../components/ui'
import { nomeTipo } from '../data/dominios'
import { useDB } from '../data/store'
import type { MinhaArea as Dados, QuartoParaReserva } from '../data/repo/contrato'
import { brl, dataBR, hojeISO } from '../lib/br'

// Área do funcionário (pedido do dono, 26/11/2026): próprias reservas, própria ficha e reserva para si
// quando a empresa permite — com os limites que a empresa definiu.
const STATUS: Record<string, { rotulo: string; tom: 'mata' | 'ambar' | 'graphite' }> = {
  RESERVADA: { rotulo: 'Reservada', tom: 'mata' }, HOSPEDADO: { rotulo: 'Hospedado', tom: 'ambar' }, FINALIZADA: { rotulo: 'Encerrada', tom: 'graphite' },
}

export function MinhaArea() {
  const { sessao, minhaArea, linkFicha } = useDB(), nav = useNavigate()
  const [dados, setDados] = useState<Dados | null>(null), [reservando, setReservando] = useState(false), [abrindoFicha, setAbrindoFicha] = useState(false)
  const carregar = useCallback(async () => { const d = await minhaArea(); if (d) setDados(d) }, [minhaArea])
  useEffect(() => { void carregar() }, [carregar])
  const podeReservar = dados?.vinculos.filter((v) => v.podeReservar) ?? []
  return <div className="neblina min-h-dvh">
    <header className="bg-ink">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Logo /><div className="text-surface"><Conta /></div>
      </div>
    </header>
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
      <div><p className="text-micro font-bold tracking-[0.16em] text-muted uppercase">Minha área</p><h1 className="text-display">Olá, {sessao?.nome.split(' ')[0]}</h1></div>
      <div className="flex flex-wrap gap-3">
        <Button icon={<ClipboardList size={18} />} disabled={!sessao?.hospedeId || abrindoFicha} onClick={async () => {
          setAbrindoFicha(true)
          try { const link = await linkFicha(sessao!.hospedeId!); if (link) { const token = link.split('/#/ficha/')[1] ?? link.split('#/ficha/')[1]; if (token) nav(`/ficha/${token}`); else window.location.href = link } } finally { setAbrindoFicha(false) }
        }}>{abrindoFicha ? 'Abrindo…' : 'Completar minha ficha'}</Button>
        {podeReservar.length > 0 && <Button variant="secondary" icon={<CalendarPlus size={18} />} onClick={() => setReservando(true)}>Reservar</Button>}
      </div>
      {reservando && <NovaReserva vinculos={podeReservar} onFechar={() => setReservando(false)} onReservado={() => { setReservando(false); void carregar() }} />}
      <Card>
        <h2 className="mb-3 text-section">Minhas reservas</h2>
        {!dados ? <p className="text-caption text-muted">Carregando…</p> : !dados.estadias.length ? <p className="text-caption text-muted">Nenhuma reserva ainda.</p> :
          <ul className="divide-y divide-line">{dados.estadias.map((e) => <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
            <BedDouble size={18} className="text-muted" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">Quarto {e.quartoNumero}{e.quartoNome && ` · ${e.quartoNome}`} <span className="font-normal text-muted">· {nomeTipo(e.quartoTipo as never)}</span></p>
              <p className="text-caption text-muted">{dataBR(e.entrada)} a {dataBR(e.saida)} · {e.empresa}{e.aguardandoConfirmacao ? ' · aguardando confirmação do hotel' : ''}</p>
            </div>
            {e.status === 'RESERVADA' && <p className="text-caption">Código de chegada <span className="font-mono text-section">{e.codigo}</span></p>}
            <Badge tone={STATUS[e.status]?.tom ?? 'graphite'}>{STATUS[e.status]?.rotulo ?? e.status}</Badge>
          </li>)}</ul>}
      </Card>
      {dados && dados.vinculos.length > 0 && podeReservar.length === 0 && <p className="text-caption text-muted">Suas reservas são feitas pela empresa ({dados.vinculos.map((v) => v.empresa).join(', ')}). Fale com o responsável por lá.</p>}
    </main>
  </div>
}

function NovaReserva({ vinculos, onFechar, onReservado }: { vinculos: Dados['vinculos']; onFechar: () => void; onReservado: () => void }) {
  const { sessao, quartosParaFuncionario, criarReserva } = useDB(), toast = useToast()
  const [empresaId, setEmpresaId] = useState(vinculos[0]?.empresaId ?? ''), [entrada, setEntrada] = useState(hojeISO(1)), [saida, setSaida] = useState(hojeISO(2))
  const [quartos, setQuartos] = useState<QuartoParaReserva[]>([]), [quarto, setQuarto] = useState(''), [ocupado, setOcupado] = useState(false)
  useEffect(() => { let vivo = true; void quartosParaFuncionario(empresaId).then((q) => { if (vivo && q) { setQuartos(q.filter((x) => x.capacidade >= 1)); setQuarto('') } }); return () => { vivo = false } }, [empresaId, quartosParaFuncionario])
  const v = vinculos.find((x) => x.empresaId === empresaId), q = quartos.find((x) => x.id === quarto)
  return <Card>
    <h2 className="mb-3 text-section">Nova reserva</h2>
    <Grid>
      {vinculos.length > 1 && <Field label="Empresa"><select className="field" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)}>{vinculos.map((x) => <option key={x.empresaId} value={x.empresaId}>{x.empresa}</option>)}</select></Field>}
      <Field label="Entrada"><input className="field" type="date" min={hojeISO()} value={entrada} onChange={(e) => setEntrada(e.target.value)} /></Field>
      <Field label="Saída"><input className="field" type="date" min={entrada} value={saida} onChange={(e) => setSaida(e.target.value)} /></Field>
      <Field label="Quarto"><select className="field" value={quarto} onChange={(e) => setQuarto(e.target.value)}><option value="">Escolha…</option>{quartos.map((x) => <option key={x.id} value={x.id}>{x.numero}{x.nome && ` · ${x.nome}`} · {nomeTipo(x.tipo as never)} · {brl(x.tarifa)}</option>)}</select></Field>
    </Grid>
    {v && (v.tetoDiaria > 0 || v.tetoDiariasMes > 0) && <p className="mt-2 text-caption text-muted">Limites da empresa: {[v.tetoDiaria > 0 && `até ${brl(v.tetoDiaria)} por diária`, v.tetoDiariasMes > 0 && `até ${v.tetoDiariasMes} diárias no mês`].filter(Boolean).join(' · ')}.</p>}
    <div className="mt-4 flex flex-wrap gap-3">
      <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
      <Button disabled={ocupado || !q || !sessao?.hospedeId || saida <= entrada} onClick={async () => {
        setOcupado(true)
        try {
          if (await criarReserva({ acomodacaoId: q!.id, hospedeIds: [sessao!.hospedeId!], empresaId, tarifa: null, entrada, saida, observacoes: '', justificativa: '' })) { toast('Reserva feita. Ela aparece em Minhas reservas.'); onReservado() }
        } finally { setOcupado(false) }
      }}>Confirmar reserva</Button>
    </div>
  </Card>
}
