import { AvisoQuartosVazios } from './AvisoQuartosVazios'
/**
 * Check-in (ou reserva) de um quarto: escolhe hóspede(s), quem paga, datas e tarifa.
 * Bloqueia o check-in se a ficha FNRH do hóspede estiver incompleta — o registro é obrigatório.
 */
import { AlertTriangle, CheckCircle2, Search, UserPlus, X } from 'lucide-react'
import { useEffect,useMemo, useState } from 'react'
import { Link } from 'react-router'
import { FORMAS_COBRANCA,label,nomeTipo } from '../data/dominios'
import { rotuloQuarto } from '../lib/quartos-cadastro'
import { statusQuarto, tarifaPara, useDB } from '../data/store'
import { violacoesLimite } from '../data/regras'
import { brl, digits, hojeISO, noites } from '../lib/br'
import {pendenciasDaCopia,descricaoReconhecimento} from '../data/offline/diretorio'
import { Badge, Button,Check, Field, Modal, useToast } from './ui'

export function CheckinModal({ open, onClose, acomodacaoId, hospedeId, modo = 'CHECKIN', pagadorEmpresaId }: {
  open: boolean; onClose: () => void; acomodacaoId?: string; hospedeId?: string; modo?: 'CHECKIN' | 'RESERVA'; pagadorEmpresaId?: string
}) {
  const { db, criarReserva, fazerCheckin, verificarLimites, sessao, modo: modoDados,contingencia,buscarReconhecimento } = useDB()
  const toast = useToast()
  const [quartoId, setQuartoId] = useState(acomodacaoId ?? '')
  const [hospedes, setHospedes] = useState<string[]>(hospedeId ? [hospedeId] : [])
  const vinculoInicial = hospedeId ? db.vinculos.find((v) => v.hospedeId === hospedeId && v.ativo) : undefined
  const [empresaId, setEmpresaId] = useState<string>(pagadorEmpresaId ?? vinculoInicial?.empresaId ?? '')
  const [entrada, setEntrada] = useState(hojeISO())
  const [saida, setSaida] = useState(hojeISO(1))
  const [busca, setBusca] = useState(''),[reconhecidos,setReconhecidos]=useState<string[]>([])
  useEffect(()=>{let vivo=true;if(contingencia?.offline)void buscarReconhecimento(busca).then(rs=>{if(vivo)setReconhecidos(rs.map(r=>r.id))});return()=>{vivo=false}},[busca,contingencia?.offline,buscarReconhecimento,db])
  const [tarifaManual, setTarifaManual] = useState<string>('')
  const [justificativa, setJustificativa] = useState(''), [busy, setBusy] = useState(false)

  const quarto = db.acomodacoes.find((a) => a.id === quartoId)
  const livres = db.acomodacoes.filter((a) => a.ativo && a.status !== 'MANUTENCAO' && !db.estadias.some((e) => e.acomodacaoId === a.id && ['RESERVADA','HOSPEDADO'].includes(e.status) && e.entrada < saida && e.saida > entrada) && (modo === 'RESERVA' || statusQuarto(db, a).status === 'LIVRE')).sort((a,b)=>a.numero.localeCompare(b.numero,'pt',{numeric:true}))
  const tarifaAuto = quarto ? tarifaPara(db, quarto, empresaId || null) : 0
  const tarifa = tarifaManual !== '' ? Number(tarifaManual) : tarifaAuto
  const n = noites(entrada, saida)

  const resultados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (q.length < 2) return []
    const d = digits(q)
    return db.hospedes
      .filter((h) => !hospedes.includes(h.id))
      .filter((h) => reconhecidos.includes(h.id)||h.nome.toLowerCase().includes(q) || (d.length >= 3 && digits(h.numeroDocumento).includes(d)))
      .slice(0, 6)
  }, [busca, db.hospedes, hospedes,reconhecidos])

  const selecionados = hospedes.map((id) => db.hospedes.find((h) => h.id === id)!).filter(Boolean)
  const pend = selecionados.map((h) => ({ h, p: pendenciasDaCopia(db,h) })).filter((x) => x.p.length)
  const empresa = db.empresas.find((e) => e.id === empresaId)
  const semVinculo=empresaId?selecionados.filter(h=>!db.vinculos.some(v=>v.hospedeId===h.id&&v.empresaId===empresaId&&v.ativo)):[]

  const nReserva = { acomodacaoId: quartoId, hospedeIds: hospedes, empresaId: empresaId || null, tarifa, entrada, saida, observacoes: '', justificativa }
  const alertas = violacoesLimite(db, nReserva)
  const portal = !!pagadorEmpresaId || sessao?.papel === 'EMPRESA'
  const funcionariosPortal=db.vinculos.filter(v=>v.ativo&&v.empresaId===empresaId).map(v=>({v,h:db.hospedes.find(h=>h.id===v.hospedeId)})).filter(x=>x.h&&(!busca||x.v.nomeInformado.toLowerCase().includes(busca.toLowerCase())))
  const podeSalvar = !!quarto && selecionados.length > 0 && selecionados.length <= quarto.capacidade && saida > entrada && semVinculo.length===0 && (modo === 'RESERVA' || pend.length === 0)
  async function salvar() {
    if (!quarto || busy) return
    setBusy(true)
    const limites = await verificarLimites(nReserva)
    if (limites === null || limites.length && (portal || justificativa.trim().length < 10)) { setBusy(false); return toast('Limite da empresa: ' + (limites ?? []).join(', ') + '. Informe uma justificativa para seguir.', 'erro') }
    const ok = modo === 'CHECKIN' ? await fazerCheckin(nReserva) : await criarReserva(nReserva)
    setBusy(false)
    if (ok) { toast(modo === 'CHECKIN' ? `Check-in feito no quarto ${quarto.numero}. FNRH registrada (simulação).` : 'Reserva criada.'); onClose() }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={modo === 'CHECKIN' ? 'Check-in' : 'Nova reserva'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button disabled={busy || !podeSalvar} onClick={salvar}>{modo === 'CHECKIN' ? 'Confirmar check-in' : 'Criar reserva'}</Button>
        </>
      }
    >
      <div className="space-y-5">
        {!db.acomodacoes.some(a=>a.ativo) && <AvisoQuartosVazios gerente={!portal && (modoDados === 'demo' || sessao?.papel === 'GERENTE')} />}
        <div data-tour="checkin-quarto" className="grid gap-4 sm:grid-cols-3">
          <Field label="Quarto" required>
            <select className="field" value={quartoId} onChange={(e) => { setQuartoId(e.target.value); setTarifaManual('') }}>
              <option value="">Escolha…</option>
              {quarto && !livres.includes(quarto) && <option value={quarto.id}>{rotuloQuarto(quarto)} · {nomeTipo(quarto.tipo)}</option>}
              {livres.map((a) => <option key={a.id} value={a.id}>{rotuloQuarto(a)} · {nomeTipo(a.tipo)} · {a.capacidade}p · {brl(a.tarifaBalcao)}</option>)}
            </select>
          </Field>
          <Field label="Entrada" required><input type="date" className="field" value={entrada} onChange={(e) => setEntrada(e.target.value)} /></Field>
          <Field label="Saída" required hint={`${n} diária(s)`}><input type="date" className="field" min={entrada} value={saida} onChange={(e) => setSaida(e.target.value)} /></Field>
        </div>

        <div data-tour="checkin-hospedes" className="space-y-2">
          <p className="text-caption font-semibold text-ink-2">Hóspede(s) <span className="text-brand-ink">*</span></p>
          {selecionados.map((h) => {
            const p = pendenciasDaCopia(db,h)
            return (
              <div key={h.id} className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-body font-semibold">{h.nome}</p>
                  <p className="text-micro text-muted">{portal?'Funcionário da sua equipe':db.diretorio?.find(r=>r.id===h.id)?descricaoReconhecimento(db.diretorio.find(r=>r.id===h.id)!,db):h.numeroDocumento || 'sem documento'}</p>
                </div>
                <div className="flex items-center gap-2">
                  {portal?<Badge tone={db.vinculos.find(v=>v.hospedeId===h.id&&v.empresaId===empresaId)?.fichaCompleta?'mata':'ambar'}>Ficha do funcionário</Badge>:p.length ? <Badge tone="ambar"><AlertTriangle size={12} /> faltam {p.length}</Badge> : <Badge tone="mata"><CheckCircle2 size={12} /> FNRH ok</Badge>}
                  <button onClick={() => setHospedes(hospedes.filter((x) => x !== h.id))} className="grid size-8 place-items-center rounded text-muted hover:bg-white" aria-label="Remover"><X size={16} /></button>
                </div>
              </div>
            )
          })}
          {portal&&<div className="space-y-2"><p className="text-caption text-muted">Selecione um ou vários funcionários para o mesmo quarto.</p><input className="field" placeholder="Buscar funcionário pelo nome" value={busca} onChange={e=>setBusca(e.target.value)} /><div className="max-h-60 space-y-2 overflow-y-auto">{funcionariosPortal.map(({v,h})=><Check key={v.id} checked={hospedes.includes(h!.id)} label={v.nomeInformado} onChange={marcado=>setHospedes(atual=>marcado?[...atual,h!.id]:atual.filter(id=>id!==h!.id))} />)}</div></div>}
          {!portal&&<div className="relative">
            <Search size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
            <input className="field pl-9" placeholder="Buscar por nome ou CPF…" value={busca} onChange={(e) => setBusca(e.target.value)} />
            {resultados.length > 0 && (
              <div className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-md border border-line bg-white shadow-pop">
                {resultados.map((h) => (
                  <button
                    key={h.id}
                    onClick={() => {
                      setHospedes([...hospedes, h.id])
                      setBusca('')
                      if (!empresaId) {
                        const v = db.vinculos.find((x) => x.hospedeId === h.id && x.ativo)
                        if (v) setEmpresaId(v.empresaId)
                      }
                    }}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-brand-50"
                  >
                    <span className="text-body font-semibold">{h.nome}</span>
                    <span className="text-micro text-muted">{h.numeroDocumento}</span>
                  </button>
                ))}
              </div>
            )}
          </div>}
          {!portal&&<Link to="/cadastros/hospedes/novo" className="inline-flex min-h-11 items-center gap-1.5 text-caption font-bold text-brand-ink hover:underline"><UserPlus size={15} /> Cadastrar hóspede novo</Link>}
        </div>

        <div data-tour="checkin-pagador" className="grid gap-4 sm:grid-cols-2">
          <Field label="Quem paga" hint={empresa ? `${empresa.ciclo === 'POR_ESTADIA' ? 'Cobrança por estadia' : 'Vai para a fatura'} · ${label(FORMAS_COBRANCA,empresa.formaCobranca)}` : 'Pix ou cartão na hora (tarifa de balcão)'}>
            <select disabled={portal} className="field" value={empresaId} onChange={(e) => { setEmpresaId(e.target.value); setTarifaManual('') }}>
              <option value="">Hóspede avulso (paga na hora)</option>
              {db.empresas.filter((e) => e.status === 'ATIVA').map((e) => <option key={e.id} value={e.id}>{e.nomeFantasia || e.razaoSocial}</option>)}
            </select>
          </Field>
          <Field label="Diária (R$)" hint={quarto ? `${empresa?.tarifas[quarto.tipo] ? 'Tarifa negociada' : 'Tarifa de balcão'}: ${brl(tarifaAuto)} · total ${brl(tarifa * n)}` : undefined}>
            <input className="field tnum" type="number" min={0} step="0.01" disabled={portal} value={tarifaManual !== '' ? tarifaManual : tarifaAuto || ''} onChange={(e) => setTarifaManual(e.target.value)} />
          </Field>
        </div>

        {semVinculo.length>0&&<p role="alert" className="rounded-md bg-ambar-50 p-3 text-caption font-semibold text-ambar">Sem vínculo ativo com a empresa: {semVinculo.map(h=>h.nome).join(', ')}.</p>}
        {modo === 'CHECKIN' && pend.length > 0 && (
          <div className="rounded-md border border-ambar/30 bg-ambar-50 p-4 text-caption">
            <p className="mb-2 flex items-center gap-2 font-bold text-ambar"><AlertTriangle size={16} /> Ficha FNRH incompleta — o check-in só pode ser registrado com todos os campos obrigatórios.</p>
            {pend.map(({ h, p }) => (
              <p key={h.id} className="text-ink-2">
                <b>{h.nome}:</b> {p.map((x) => x.label).join(', ')}.{' '}
                <Link to={`/cadastros/hospedes/${h.id}`} className="font-bold text-brand-ink underline">Completar agora</Link>
              </p>
            ))}
          </div>
        )}
        {alertas.length > 0 && (
          <div className="rounded-md border border-line bg-surface p-4 text-caption text-ink-2">
            <p className="mb-1 font-bold">Atenção</p>
            <ul className="list-disc space-y-0.5 pl-5">{alertas.map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
        )}
        {alertas.length > 0 && !portal && <Field label="Justificativa para sobrepor o limite" hint="Pelo menos 10 caracteres"><textarea className="field" value={justificativa} maxLength={1000} onChange={(e) => setJustificativa(e.target.value)} /></Field>}
      </div>
    </Modal>
  )
}
