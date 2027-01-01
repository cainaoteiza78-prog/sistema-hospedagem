import {useEffect,useState} from 'react'
import {Link,useNavigate} from 'react-router'
import {Button,Card,Field,PageHeader,useToast} from '../components/ui'
import {useDB} from '../data/store'
import {casa} from '../components/Exige'
import type {MfaEstado} from '../data/repo/contrato'

export function SegundoFator() {
  const {sessao,mfaEstado,mfaConfirmar,sair}=useDB(),nav=useNavigate()
  const [estado,setEstado]=useState<MfaEstado|null>(null),[codigo,setCodigo]=useState(''),[ocupado,setOcupado]=useState(false)
  useEffect(()=>{void mfaEstado().then(setEstado)},[mfaEstado])
  return <main className="neblina grid min-h-dvh place-items-center p-4"><Card className="w-full max-w-md"><h1 className="text-display">Segundo fator</h1><p className="my-4 text-body">Digite o código do seu aplicativo autenticador.</p><form className="space-y-4" onSubmit={async e=>{e.preventDefault();if(!estado?.fatores[0])return;setOcupado(true);try{const s=await mfaConfirmar(estado.fatores[0].id,codigo);if(s)nav(casa(s.papel),{replace:true})}finally{setOcupado(false)}}}><Field label="Código de confirmação"><input className="field" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" minLength={6} maxLength={6} value={codigo} onChange={e=>setCodigo(e.target.value.replace(/\D/g,''))} /></Field><Button type="submit" disabled={ocupado||!estado?.fatores.length}>Confirmar e entrar</Button></form><p className="mt-4 text-caption">Perdeu o celular? Peça ajuda a outro gerente. Se você é o único gerente, use o procedimento de recuperação do administrador no painel Supabase.</p><button className="mt-4 min-h-11 font-bold underline" onClick={()=>sair()}>Sair</button>{!sessao?.mfaPendente&&<Link className="ml-4 underline" to="/">Voltar</Link>}</Card></main>
}

export function MinhaConta() {
  const {modo,sessao}=useDB()
  if(modo==='demo') return <Card>Na demo não há login. <Link to="/">Voltar</Link></Card>
  return <main className="mx-auto w-full max-w-2xl space-y-5 p-4 sm:p-8"><PageHeader title="Minha conta" eyebrow={sessao?.papel??''} desc="Seu acesso é por nome de usuário e senha." /><TrocarSenha /><Link className="inline-flex min-h-11 items-center font-bold underline" to={sessao?casa(sessao.papel):'/'}>Voltar ao sistema</Link></main>
}

function TrocarSenha() {
  const {trocarMinhaSenha}=useDB(),toast=useToast()
  const [usuario,setUsuario]=useState(''),[atual,setAtual]=useState(''),[nova,setNova]=useState(''),[repete,setRepete]=useState(''),[ocupado,setOcupado]=useState(false)
  const erro=nova&&nova.length<6?'Use pelo menos 6 caracteres.':repete&&repete!==nova?'As duas senhas novas não são iguais.':''
  return <Card><h2 className="text-section">Trocar senha</h2>
    <form className="mt-4 grid gap-4" onSubmit={async e=>{e.preventDefault();if(erro)return;setOcupado(true);try{if(await trocarMinhaSenha(usuario,atual,nova)){toast('Senha trocada. Use a nova no próximo acesso.');setUsuario('');setAtual('');setNova('');setRepete('')}}finally{setOcupado(false)}}}>
      <Field label="Usuário" required><input className="field" autoComplete="username" autoCapitalize="none" value={usuario} onChange={e=>setUsuario(e.target.value)} /></Field>
      <Field label="Senha atual" required><input className="field" type="password" autoComplete="current-password" value={atual} onChange={e=>setAtual(e.target.value)} /></Field>
      <Field label="Senha nova" required error={nova&&nova.length<6?'Use pelo menos 6 caracteres.':''}><input className="field" type="password" autoComplete="new-password" value={nova} onChange={e=>setNova(e.target.value)} /></Field>
      <Field label="Repita a senha nova" required error={repete&&repete!==nova?'As duas senhas novas não são iguais.':''}><input className="field" type="password" autoComplete="new-password" value={repete} onChange={e=>setRepete(e.target.value)} /></Field>
      <Button type="submit" disabled={ocupado||!usuario||!atual||!nova||!repete||!!erro}>Trocar senha</Button>
    </form>
    <p className="mt-4 text-caption">Esqueceu a senha? Fale com o Cainã, responsável pelo sistema.</p>
  </Card>
}
