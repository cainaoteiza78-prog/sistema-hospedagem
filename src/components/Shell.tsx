import { Building2, CircleHelp, DoorOpen, Hotel, ReceiptText, LayoutGrid, Menu, Smartphone, Users, X } from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useDB } from '../data/store'
import { Tour, tourVisto } from './Tour'
import { PASSOS_RECEPCAO, TOUR_RECEPCAO } from './tourPassos'
import { cx } from './ui'
import { Conta } from './Conta'
import {FaixaContingencia} from './Contingencia'

const NAV = [
  { to: '/', label: 'Quartos', icon: LayoutGrid, end: true, grupo: 'Operação' },
  { to: '/chegada', label: 'Chegada', icon: DoorOpen, end: false, grupo: 'Operação' },
  { to: '/notas', label: 'Notas fiscais', icon: ReceiptText, end: false, grupo: 'Operação' },
  { to: '/cadastros', label: 'Cadastros', icon: Users, end: false, grupo: 'Cadastros' },
  { to: '/hotel', label: 'Dados do hotel', icon: Hotel, end: false, grupo: 'Administração' },
  { to: '/postos', label: 'Postos', icon: Hotel, end: false, grupo: 'Administração' },
  { to: '/usuarios', label: 'Usuários', icon: Users, end: false, grupo: 'Administração' },
]

export function Logo({ dark = true, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <img src="/logo-neutral-hotel.svg" alt="" className="size-11 shrink-0 rounded-md bg-white object-cover" />
      {!compact && (
        <div className="leading-tight">
          <p className={cx('text-[0.95rem] font-extrabold tracking-wide', dark ? 'text-brand' : 'text-brand-ink')}>HOTEL DEMO</p>
          <p className={cx('text-[0.625rem] font-bold tracking-[0.16em]', dark ? 'text-faint' : 'text-graphite')}>HOSPEDAGEM</p>
        </div>
      )}
    </div>
  )
}

function BotaoTour({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button data-tour="tour-botao" onClick={onClick} className={cx('flex min-h-10 items-center gap-3 rounded-md px-3 text-caption font-semibold text-[#d9d4ce] hover:bg-white/8 hover:text-white', className)}>
      <CircleHelp size={17} /> Como funciona
    </button>
  )
}

function Nav({ onNav, onTour }: { onNav?: () => void; onTour: () => void }) {
  const { db,modo,sessao } = useDB()
  const primeiraEmpresa = db.empresas[0]
  return (
    <nav className="flex flex-1 flex-col gap-1">
      {['Operação','Cadastros','Administração'].filter(g=>g!=='Administração'||(modo==='demo'&&!sessao)||sessao?.papel==='GERENTE').map(grupo=><div key={grupo} className="space-y-1"><p className="mt-3 px-3 py-2 text-micro font-bold uppercase tracking-wide text-faint">{grupo}</p>{NAV.filter(n=>n.grupo===grupo&&(n.to!=='/usuarios'||modo==='real')).map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNav}
          data-tour={`nav-${to}`}
          className={({ isActive }) =>
            cx(
              'flex min-h-11 items-center gap-3 rounded-md px-3 text-body font-semibold transition-colors',
              isActive ? 'bg-brand text-ink' : 'text-[#d9d4ce] hover:bg-white/8 hover:text-white',
            )
          }
        >
          <Icon size={19} strokeWidth={2} />
          {label}
        </NavLink>
      ))}</div>)}
      <div className="mt-auto space-y-1 border-t border-white/10 pt-4">
        <BotaoTour onClick={() => { onNav?.(); onTour() }} className="mb-3 w-full" />
        {modo==='demo'?<div data-tour="ver-como" className="space-y-1">
        <p className="px-3 pb-1 text-[0.625rem] font-bold tracking-[0.16em] text-faint">VER COMO</p>
        {primeiraEmpresa && (
          <a href={`#/portal/${primeiraEmpresa.id}`} target="_blank" rel="noreferrer" className="flex min-h-10 items-center gap-3 rounded-md px-3 text-caption font-semibold text-[#d9d4ce] hover:bg-white/8 hover:text-white">
            <Building2 size={17} /> Portal da empresa
          </a>
        )}
        <a href="#/emissor" className="flex min-h-10 items-center gap-3 rounded-md px-3 text-caption font-semibold text-[#d9d4ce] hover:bg-white/8">Parceiro emissor</a>
        <a href="#/ficha" target="_blank" rel="noreferrer" className="flex min-h-10 items-center gap-3 rounded-md px-3 text-caption font-semibold text-[#d9d4ce] hover:bg-white/8 hover:text-white">
          <Smartphone size={17} /> Ficha do hóspede
        </a>
        </div>:<div className="px-3 text-surface"><Conta /></div>}
      </div>
    </nav>
  )
}

export function Shell() {
  const {modo}=useDB()
  const [aberto, setAberto] = useState(false)
  const [tour, setTour] = useState(() => modo==='demo'&&!tourVisto(TOUR_RECEPCAO))
  const { pathname } = useLocation()
  return (
    <div className="min-h-dvh lg:pl-[248px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col gap-8 bg-ink px-4 py-6 lg:flex">
        <Logo />
        <Nav onTour={() => setTour(true)} />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between bg-ink px-4 py-3 lg:hidden">
        <Logo compact />
        <p className="text-caption font-extrabold tracking-wide text-brand">HOTEL DEMO</p>
        <div className="flex items-center">
        <button data-tour="tour-botao" onClick={() => setTour(true)} className="grid size-10 place-items-center rounded-md text-surface" aria-label="Como funciona"><CircleHelp /></button>
        <button onClick={() => setAberto(true)} className="grid size-10 place-items-center rounded-md text-surface" aria-label="Abrir menu"><Menu /></button>
        </div>
      </header>
      {aberto && (
        <div className="fixed inset-0 z-40 bg-ink/60 lg:hidden" onClick={() => setAberto(false)}>
          <div className="flex h-full w-72 flex-col gap-6 overflow-y-auto bg-ink px-4 py-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><Logo /><button onClick={() => setAberto(false)} className="text-surface" aria-label="Fechar menu"><X /></button></div>
            <Nav onNav={() => setAberto(false)} onTour={() => setTour(true)} />
          </div>
        </div>
      )}

      <main key={pathname} className="mx-auto max-w-[1200px] px-4 py-6 sm:px-8 sm:py-8">
        <FaixaContingencia />
        <Outlet />
      </main>

      {modo==='demo'&&<Tour steps={PASSOS_RECEPCAO} open={tour} onClose={() => setTour(false)} chave={TOUR_RECEPCAO} />}
    </div>
  )
}
