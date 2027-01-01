import {useCompartilharFicha} from '../components/useCompartilharFicha'
import { Building2, Copy, Search, Smartphone, UserPlus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Badge, Button, Card, Empty, PageHeader, Progress, cx, type Tone } from '../components/ui'
import { useDB } from '../data/store'
import type { OrigemCadastro } from '../data/types'
import { digits } from '../lib/br'
import { nivelFicha } from '../lib/fnrh'
import { useBuscaAuditada } from '../components/useBuscaAuditada'

export const ORIGEM: Record<OrigemCadastro, { label: string; tone: Tone }> = {
  RECEPCAO: { label: 'Recepção', tone: 'neutral' },
  EMPRESA: { label: 'Empresa', tone: 'ardosia' },
  HOSPEDE: { label: 'Pelo celular', tone: 'mata' },
}

export function linkFicha(token: string) {
  return `${location.origin}${location.pathname}#/ficha/${token}`
}

export function Hospedes() {
  const { db, linkFicha: gerarLink } = useDB()
  const nav = useNavigate()
  const fichaLink=useCompartilharFicha()
  const [q, setQ] = useState('')
  const liberada=useBuscaAuditada(q)
  const [so, setSo] = useState<'TODOS' | 'PENDENTES' | 'HOSPEDADOS'>('TODOS')

  const lista = useMemo(() => {
    const t = q.trim().toLowerCase()
    const d = digits(t)
    const ativos = new Set(db.estadias.filter((e) => e.status === 'HOSPEDADO').flatMap((e) => e.hospedeIds))
    if(!liberada) return []
    return db.hospedes
      .filter((h) => !t || h.nome.toLowerCase().includes(t) || (d.length >= 3 && digits(h.numeroDocumento).includes(d)) || h.veiculoPlaca.toLowerCase().replace('-', '').includes(t.replace('-', '')))
      .filter((h) => so === 'TODOS' || (so === 'PENDENTES' ? nivelFicha(h).faltam > 0 : ativos.has(h.id)))
      .map((h) => ({ h, ficha: nivelFicha(h), hospedado: ativos.has(h.id), empresas: db.vinculos.filter((v) => v.hospedeId === h.id && v.ativo).map((v) => db.empresas.find((e) => e.id === v.empresaId)?.nomeFantasia).filter(Boolean) }))
      .sort((a, b) => a.h.nome.localeCompare(b.h.nome))
  }, [db, q, so,liberada])

  const pendentes = db.hospedes.filter((h) => nivelFicha(h).faltam > 0).length

  return (
    <>
      {fichaLink.janela}
      <PageHeader
        eyebrow="Cadastros"
        title="Hóspedes"
        desc="Cada pessoa tem um cadastro só (pelo CPF), mesmo que viaje por empresas diferentes. A ficha pode ser preenchida aqui, pela empresa ou pelo próprio hóspede no celular."
        actions={<Button icon={<UserPlus size={18} />} onClick={() => nav('/cadastros/hospedes/novo')}>Novo hóspede</Button>}
      />

      <div data-tour="filtros-hospedes" className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-64 flex-1">
          <Search size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
          <input className="field pl-10" placeholder="Nome, CPF ou placa…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex rounded-md border border-line bg-white p-1">
          {([['TODOS', 'Todos'], ['PENDENTES', `Ficha incompleta (${pendentes})`], ['HOSPEDADOS', 'Na casa']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setSo(k)} className={cx('rounded px-3 py-1.5 text-caption font-semibold', so === k ? 'bg-ink text-surface' : 'text-ink-2 hover:bg-surface')}>{l}</button>
          ))}
        </div>
      </div>

      {!lista.length ? (
        <Empty icon={<Users />} title="Nenhum hóspede encontrado" desc="Ajuste a busca ou cadastre um novo." />
      ) : (
        <Card pad={false} className="divide-y divide-line overflow-hidden">
          {lista.map(({ h, ficha, hospedado, empresas }) => (
            <div key={h.id} className="flex flex-wrap items-center gap-4 px-5 py-3.5 hover:bg-brand-50/60">
              <Link to={`/cadastros/hospedes/${h.id}`} className="min-w-56 flex-1">
                <p className="flex items-center gap-2 text-body font-bold">
                  {h.nome || <span className="text-muted">Sem nome</span>}
                  {hospedado && <Badge tone="brand">Na casa</Badge>}
                </p>
                <p className="text-caption text-muted tnum">{h.numeroDocumento || 'sem documento'}{h.veiculoPlaca && ` · ${h.veiculoPlaca}`}</p>
              </Link>
              <div className="flex min-w-40 items-center gap-1.5 text-caption text-ink-2">
                <Building2 size={15} className="text-muted" />
                <span className="truncate">{empresas.join(', ') || 'Avulso'}</span>
              </div>
              <div data-tour="ficha" className="w-40">
                <div className="mb-1 flex justify-between text-micro font-semibold">
                  <span className={ficha.faltam ? 'text-ambar' : 'text-mata'}>{ficha.faltam ? `Faltam ${ficha.faltam}` : 'FNRH completa'}</span>
                  <span className="text-muted">{ficha.pct}%</span>
                </div>
                <Progress pct={ficha.pct} />
              </div>
              <Badge tone={ORIGEM[h.origem].tone}>{ORIGEM[h.origem].label}</Badge>
              <Button
                data-tour="link-ficha"
                size="sm"
                variant="ghost"
                title="Copiar link para o hóspede completar pelo celular"
                icon={ficha.faltam ? <Smartphone size={15} /> : <Copy size={15} />}
                onClick={async () => { const url = await gerarLink(h.id); if (url) { await fichaLink.copiar(url) } }}
              >
                Link
              </Button>
            </div>
          ))}
        </Card>
      )}
    </>
  )
}
