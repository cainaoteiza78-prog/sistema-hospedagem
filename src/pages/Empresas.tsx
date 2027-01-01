import { Building2, ExternalLink, Plus, Users } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { Badge, Button, Card, Empty, PageHeader, Progress } from '../components/ui'
import { CICLOS, FORMAS_COBRANCA, label } from '../data/dominios'
import { useDB } from '../data/store'
import type { DB } from '../data/types'
import { brl, noites } from '../lib/br'

/** Em aberto = estadias não canceladas do mês corrente (ainda não faturadas no MVP) */
export function consumoMes(db: DB, empresaId: string) {
  const mes = new Date().toISOString().slice(0, 7)
  return db.estadias
    .filter((e) => e.empresaId === empresaId && e.status !== 'CANCELADA' && (e.entrada.startsWith(mes) || e.status === 'HOSPEDADO' || e.status === 'RESERVADA'))
    .reduce((s, e) => s + e.tarifa * noites(e.entrada, e.saida), 0)
}

export function Empresas() {
  const { db,modo,sessao } = useDB()
  const nav = useNavigate()
  return (
    <>
      <PageHeader
        eyebrow="Cadastros"
        title="Empresas"
        desc="Quem paga a hospedagem dos funcionários: dados do tomador para a nota fiscal, regras de cobrança e tarifa negociada."
        actions={(modo==='demo'||['GERENTE','RECEPCAO'].includes(sessao?.papel??''))&&<Button icon={<Plus size={18} />} onClick={() => nav('/cadastros/empresas/nova')}>Nova empresa</Button>}
      />
      {!db.empresas.length ? (
        <Empty icon={<Building2 />} title="Nenhuma empresa ainda" desc="Cadastre as transportadoras e equipes que já mandam funcionários." action={<Button onClick={() => nav('/cadastros/empresas/nova')}>Cadastrar empresa</Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {db.empresas.map((e) => {
            const func = db.vinculos.filter((v) => v.empresaId === e.id && v.ativo).length
            const agora = db.estadias.filter((s) => s.empresaId === e.id && s.status === 'HOSPEDADO').reduce((n, s) => n + s.hospedeIds.length, 0)
            const consumo = consumoMes(db, e.id)
            const pct = e.limiteCredito ? Math.min(100, Math.round((consumo / e.limiteCredito) * 100)) : 0
            return (
              <div key={e.id} data-tour="empresa" className="flex"><Card className="flex w-full flex-col gap-4">
                <Link to={`/cadastros/empresas/${e.id}`} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-section">{e.nomeFantasia || e.razaoSocial}</p>
                    <p className="truncate text-caption text-muted">{e.razaoSocial}</p>
                    <p className="text-micro text-muted tnum">{e.cnpj} · {e.endereco.cidade}/{e.endereco.uf}</p>
                  </div>
                  <Badge tone={e.status === 'ATIVA' ? 'mata' : 'danger'}>{e.status === 'ATIVA' ? 'Ativa' : 'Bloqueada'}</Badge>
                </Link>
                <div className="grid grid-cols-3 gap-3 text-caption">
                  <div><p className="text-muted">Funcionários</p><p className="font-bold tnum">{func}</p></div>
                  <div><p className="text-muted">Na casa agora</p><p className="font-bold tnum">{agora}</p></div>
                  <div><p className="text-muted">Cobrança</p><p className="font-bold">{label(FORMAS_COBRANCA, e.formaCobranca)} · {label(CICLOS, e.ciclo).split(' ')[0].toLowerCase()}</p></div>
                </div>
                {e.limiteCredito > 0 && (
                  <div>
                    <div className="mb-1 flex justify-between text-micro font-semibold"><span>Em aberto {brl(consumo)}</span><span className="text-muted">limite {brl(e.limiteCredito)}</span></div>
                    <Progress pct={100 - pct} />
                  </div>
                )}
                <div className="mt-auto flex gap-2 border-t border-line pt-3">
                  <Link to={`/cadastros/empresas/${e.id}`} className="flex-1"><Button size="sm" variant="secondary" className="w-full" icon={<Users size={15} />}>Cadastro e funcionários</Button></Link>
                  <a href={`#/portal/${e.id}`} target="_blank" rel="noreferrer"><Button data-tour="portal" size="sm" variant="ghost" icon={<ExternalLink size={15} />}>Portal</Button></a>
                </div>
              </Card></div>
            )
          })}
        </div>
      )}
    </>
  )
}
