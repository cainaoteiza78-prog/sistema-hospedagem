import type { ReactNode } from 'react'
import { Navigate, Outlet } from 'react-router'
import { useDB } from '../data/store'
import type { Papel } from '../data/repo/contrato'
export const casa = (papel: Papel) => papel === 'EMPRESA' ? '/portal' : papel === 'EMISSOR' ? '/emissor' : papel === 'FUNCIONARIO' ? '/minha-area' : '/'
export function Exige({ papeis, children,permitirMfa=false }: { papeis: Papel[]; children?: ReactNode; permitirMfa?:boolean }) {
  const { modo, sessao, carregando } = useDB()
  if(modo==='demo'&&!sessao) return children??<Outlet />
  if(carregando) return <p className="p-8 text-center text-muted">Carregando…</p>
  if(!sessao) return <Navigate to="/login" replace />
  if(sessao.mfaPendente&&!permitirMfa) return <Navigate to="/segundo-fator" replace />
  if(!papeis.includes(sessao.papel)) return <Navigate to={casa(sessao.papel)} replace />
  return children??<Outlet />
}
