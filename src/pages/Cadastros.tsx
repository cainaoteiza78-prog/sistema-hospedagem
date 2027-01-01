import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router'
import { Card, cx } from '../components/ui'
import { useDB } from '../data/store'
import type { DB, Usuario } from '../data/types'
import type { Papel } from '../data/repo/contrato'

export function AbasCadastros({ papel = 'GERENTE' }: { papel?: Papel }) {
  return <nav aria-label="Abas de Cadastros" data-tour="cadastros-abas" className="mb-6 flex flex-wrap gap-2 rounded-lg border border-line bg-white p-2">
    {(['quartos','empresas','funcionarios','hospedes'] as const).filter(aba=>aba!=='quartos'||papel==='GERENTE'||papel==='RECEPCAO').map(aba=><NavLink key={aba} to={`/cadastros/${aba}`} data-tour={`nav-/cadastros/${aba}`} className={({isActive})=>cx('min-h-11 rounded-md px-4 py-3 text-caption font-bold',isActive?'bg-ink text-surface':'text-ink-2 hover:bg-brand-50')}>{({quartos:'Quartos',empresas:'Empresas',funcionarios:'Funcionários',hospedes:'Hóspedes'})[aba]}</NavLink>)}
  </nav>
}
export function PrimeirosPassos({ db, usuarios }: { db: DB; usuarios: Usuario[] }) {
  const itens=[
    {texto:'Conferir dados do hotel',feito:!!db.hotel.cadastroConferidoEm,rota:'/hotel'},
    {texto:`Cadastrar os quartos (${db.acomodacoes.length} cadastrados)`,feito:db.acomodacoes.some(q=>q.ativo),rota:'/cadastros/quartos'},
    {texto:'Cadastrar as empresas e as tarifas delas',feito:db.empresas.some(e=>e.status==='ATIVA'&&Object.values(e.tarifas).some(v=>(v??0)>0)),rota:'/cadastros/empresas'},
    {texto:'Convidar a equipe',feito:usuarios.some(u=>u.ativo&&u.papel==='RECEPCAO'),rota:'/usuarios'},
  ]
  if(itens.every(i=>i.feito))return null
  return <Card className="mb-5" tour="primeiros-passos"><h2 className="mb-3 text-section">Primeiros passos</h2><ul className="space-y-2">{itens.map(i=><li key={i.rota} className="flex flex-wrap items-center justify-between gap-2 text-caption"><span>{i.feito?'✓':'○'} {i.texto}</span><Link className="min-h-10 rounded px-3 py-2 font-bold text-brand-ink hover:bg-brand-50" to={i.rota}>{i.feito?'Conferir':'Abrir'}</Link></li>)}</ul></Card>
}
export function Cadastros() {
  const {db,modo,sessao,listarUsuarios}=useDB(),[usuarios,setUsuarios]=useState<Usuario[]>([])
  const papel=sessao?.papel??'GERENTE',{pathname}=useLocation()
  useEffect(()=>{if(modo!=='real'||papel!=='GERENTE')return;let vivo=true;void listarUsuarios().then(u=>{if(vivo&&u)setUsuarios(u)});return()=>{vivo=false}},[modo,papel,listarUsuarios,pathname,db])
  if(pathname==='/cadastros')return <Navigate to={papel==='GERENTE'||papel==='RECEPCAO'?'/cadastros/quartos':'/cadastros/empresas'} replace />
  return <section data-tour="cadastros-area">{modo==='real'&&papel==='GERENTE'&&<PrimeirosPassos db={db} usuarios={usuarios} />}<AbasCadastros papel={papel} /><Outlet /></section>
}
export function RotaCadastroAntiga() {
  const {pathname,search}=useLocation()
  return <Navigate replace to={`${pathname==='/acomodacoes'?'/cadastros/quartos':'/cadastros'+pathname}${search}`} />
}
