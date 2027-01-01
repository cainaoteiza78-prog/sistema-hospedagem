import { lazy, Suspense } from 'react'
import { createHashRouter, RouterProvider } from 'react-router'
import { Shell } from './components/Shell'
import { Exige } from './components/Exige'
import { Cadastros, RotaCadastroAntiga } from './pages/Cadastros'
import { Funcionarios } from './pages/Funcionarios'
import { Acomodacoes } from './pages/Acomodacoes'
import { Chegada } from './pages/Chegada'
import { EmpresaEditar } from './pages/EmpresaEditar'
import { Empresas } from './pages/Empresas'
import { Ficha } from './pages/Ficha'
import { HospedeEditar } from './pages/HospedeEditar'
import { Hospedes } from './pages/Hospedes'
import { HotelDados } from './pages/HotelDados'
import { Emissor } from './pages/Emissor'
import { Notas } from './pages/Notas'
import { Portal } from './pages/Portal'
import { MinhaArea } from './pages/MinhaArea'
import { Quartos } from './pages/Quartos'
import {MinhaConta,SegundoFator} from './pages/MinhaConta'
import {Postos} from './pages/Postos'
import {Pendencias} from './pages/Pendencias'

const automaticas = import.meta.env.VITE_NFSE_AUTOMATICA === '1'
const NotaImpressao = (automaticas||import.meta.env.VITE_MODO!=='real') ? lazy(() => import('./pages/NotaImpressao').then((m) => ({ default: m.NotaImpressao }))) : () => null
const Login = lazy(() => import('./pages/Login').then(m=>({default:m.Login})))
const PrimeiroAcesso = lazy(() => import('./pages/PrimeiroAcesso').then(m=>({default:m.PrimeiroAcesso})))
const Usuarios = lazy(() => import('./pages/Usuarios').then(m=>({default:m.Usuarios})))
const router = createHashRouter([
  {
    element: <Exige papeis={['GERENTE','RECEPCAO']}><Shell /></Exige>,
    children: [
      { path: '/', element: <Quartos /> },
      { path: '/chegada', element: <Chegada /> },
      {path:'/pendencias',element:<Pendencias/>},
      {path:'/postos',element:<Exige papeis={['GERENTE']}><Postos/></Exige>},
      { path: '/hospedes', element: <RotaCadastroAntiga /> },
      { path: '/hospedes/:id', element: <RotaCadastroAntiga /> },
      { path: '/empresas', element: <RotaCadastroAntiga /> },
      { path: '/empresas/:id', element: <RotaCadastroAntiga /> },
      { path: '/notas', element: <Notas /> },
      { path: '/cadastros', element: <Cadastros />, children: [
        { path: 'quartos', element: <Exige papeis={['GERENTE','RECEPCAO']}><Acomodacoes /></Exige> },
        { path: 'empresas', element: <Empresas /> },{ path: 'empresas/:id', element: <EmpresaEditar /> },
        { path: 'hospedes', element: <Hospedes /> },{ path: 'hospedes/:id', element: <HospedeEditar /> },
        { path: 'funcionarios', element: <Funcionarios /> },
      ] },
      { path: '/acomodacoes', element: <RotaCadastroAntiga /> },
      { path: '/hotel', element: <Exige papeis={['GERENTE']}><HotelDados /></Exige> },
      { path: '/usuarios', element: <Exige papeis={['GERENTE']}><Suspense><Usuarios /></Suspense></Exige> },
    ],
  },
  // Telas externas (sem menu da recepção)
  {path:'/conta',element:<Exige papeis={['GERENTE','RECEPCAO','EMPRESA','EMISSOR','FUNCIONARIO']}><MinhaConta /></Exige>},
  {path:'/segundo-fator',element:<Exige papeis={['GERENTE','RECEPCAO','EMPRESA','EMISSOR']} permitirMfa><SegundoFator /></Exige>},
  { path: '/portal', element: <Exige papeis={['EMPRESA']}><Portal /></Exige> },
  { path: '/minha-area', element: <Exige papeis={['FUNCIONARIO']}><MinhaArea /></Exige> },
  { path: '/portal/:empresaId', element: <Exige papeis={['EMPRESA']}><Portal /></Exige> },
  { path: '/emissor', element: <Exige papeis={['EMISSOR','GERENTE']}><Emissor /></Exige> },
  { path: '/nota/:id', element: <Exige papeis={['GERENTE','RECEPCAO']}>{(automaticas||import.meta.env.VITE_MODO!=='real') ? <Suspense><NotaImpressao /></Suspense> : <p>Emissão automática desligada.</p>}</Exige> },
  { path: '/login', element: <Suspense><Login /></Suspense> },
  { path: '/primeiro-acesso', element: <Suspense><PrimeiroAcesso /></Suspense> },
  { path: '/ficha', element: <Ficha /> },
  { path: '/ficha/:token', element: <Ficha /> },
])

export function App() {
  return <RouterProvider router={router} />
}
