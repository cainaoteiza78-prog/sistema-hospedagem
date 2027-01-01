import { useState } from 'react'
import { useNavigate,useSearchParams } from 'react-router'
import { Logo } from '../components/Shell'
import { Button, Card, Field } from '../components/ui'
import { useDB } from '../data/store'
export function PrimeiroAcesso() {
  const [params]=useSearchParams(),nav=useNavigate(),{primeiroAcesso}=useDB()
  const [senha,setSenha]=useState(''),[confirmacao,setConfirmacao]=useState(''),[enviando,setEnviando]=useState(false)
  const token=params.get('t')??''
  return <div className="neblina grid min-h-dvh place-items-center p-5"><div className="w-full max-w-md space-y-6"><Logo dark={false} /><Card><h1 className="mb-4 text-display">Defina sua senha</h1>{!token?<p>Link inválido. Peça um novo link ao gerente.</p>:<form className="space-y-4" onSubmit={async e=>{e.preventDefault();if(senha!==confirmacao)return;setEnviando(true);if(await primeiroAcesso(token,senha)) {history.replaceState(null,'',location.pathname+'#/');nav('/',{replace:true})}setEnviando(false)}}><Field label="Nova senha" hint="De 6 a 72 caracteres, sem espaço nas pontas."><input className="field" type="password" autoComplete="new-password" required minLength={6} maxLength={72} value={senha} onChange={e=>setSenha(e.target.value)} /></Field><Field label="Confirme a senha" error={confirmacao&&senha!==confirmacao?'As senhas não são iguais.':undefined}><input className="field" type="password" autoComplete="new-password" required value={confirmacao} onChange={e=>setConfirmacao(e.target.value)} /></Field><Button type="submit" disabled={enviando||senha!==confirmacao} className="w-full">{enviando?'Salvando…':'Definir senha e entrar'}</Button></form>}</Card></div></div>
}
