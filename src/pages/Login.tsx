import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { Logo } from '../components/Shell'
import { Button, Card, Field } from '../components/ui'
import { useDB } from '../data/store'
import { casa } from '../components/Exige'
export function Login() {
  const { entrar, sessao, modo }=useDB(),nav=useNavigate()
  const [usuario,setUsuario]=useState(''),[senha,setSenha]=useState(''),[enviando,setEnviando]=useState(false),[ajuda,setAjuda]=useState(false)
  if(modo==='demo') return <Navigate to="/" replace />
  if(sessao) return <Navigate to={casa(sessao.papel)} replace />
  return <div className="neblina grid min-h-dvh place-items-center p-5"><div className="w-full max-w-md space-y-6"><Logo dark={false} /><Card><h1 className="mb-2 text-display">Entrar no sistema</h1><p className="mb-6 text-body text-muted">Use o acesso fornecido pelo gerente do hotel.</p><form className="space-y-4" onSubmit={async e=>{e.preventDefault();setEnviando(true);if(await entrar(usuario,senha)) nav('/',{replace:true});setEnviando(false)}}><Field label="Usuário"><input className="field" required autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} value={usuario} onChange={e=>setUsuario(e.target.value)} /></Field><Field label="Senha"><input className="field" type="password" required minLength={6} maxLength={72} autoComplete="current-password" value={senha} onChange={e=>setSenha(e.target.value)} /></Field><Button type="submit" className="w-full" disabled={enviando}>{enviando?'Entrando…':'Entrar'}</Button></form><button className="mt-4 text-caption font-bold text-brand-ink" onClick={()=>setAjuda(true)}>Esqueci a senha</button>{ajuda&&<p className="mt-2 text-caption">Fale com o Cainã, responsável pelo sistema.</p>}</Card></div></div>
}
