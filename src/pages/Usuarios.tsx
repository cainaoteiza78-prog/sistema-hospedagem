import {ROTULOS_PAPEL} from '../data/dominios'
import { useCallback,useEffect,useState } from 'react'
import { Button,Card,Field,Grid,PageHeader,useToast } from '../components/ui'
import { useDB } from '../data/store'
import type { Usuario } from '../data/types'
import type { Papel } from '../data/repo/contrato'

const USUARIO=/^[a-z0-9][a-z0-9._-]{2,29}$/

export function Usuarios() {
  const { db,sessao,listarUsuarios,criarUsuario,trocarSenhaUsuario,desativarUsuario,reativarUsuario,desbloquearUsuario }=useDB(),toast=useToast()
  const [usuarios,setUsuarios]=useState<Usuario[]>([]),[nome,setNome]=useState(''),[usuario,setUsuario]=useState(''),[senha,setSenha]=useState(''),[papel,setPapel]=useState<Papel>('RECEPCAO'),[empresaId,setEmpresaId]=useState(''),[ocupado,setOcupado]=useState(false)
  const [trocando,setTrocando]=useState(''),[novaSenha,setNovaSenha]=useState('')
  const carregar=useCallback(async()=>{const lista=await listarUsuarios();if(lista)setUsuarios(lista)},[listarUsuarios])
  useEffect(()=>{void carregar()},[carregar])
  async function acao(fn:()=>Promise<unknown>,sucesso?:string) {setOcupado(true);try{const r=await fn();if(r){if(sucesso)toast(sucesso);await carregar();return true}}finally{setOcupado(false)}return false}
  const usuarioValido=USUARIO.test(usuario)
  return <>
    <PageHeader title="Usuários" eyebrow="Gerente" desc="Crie o acesso com nome de usuário e senha e passe para a pessoa." />
    <Card>
      <form className="space-y-4" onSubmit={async e=>{e.preventDefault();if(await acao(()=>criarUsuario({nome:nome.trim(),usuario,senha,papel,empresaId:papel==='EMPRESA'?empresaId:null}),`Usuário ${usuario} criado.`)){setNome('');setUsuario('');setSenha('')}}}>
        <Grid>
          <Field label="Nome"><input className="field" required minLength={2} value={nome} onChange={e=>setNome(e.target.value)} /></Field>
          <Field label="Nome de usuário" hint="Letras minúsculas, números, ponto ou hífen. Ex.: maria.recepcao" error={usuario&&!usuarioValido?'Use de 3 a 30 letras minúsculas, números, ponto, hífen ou sublinhado.':undefined}><input className="field" required autoComplete="off" autoCapitalize="none" spellCheck={false} value={usuario} onChange={e=>setUsuario(e.target.value.toLowerCase().replace(/\s/g,''))} /></Field>
          <Field label="Senha" hint="De 6 a 72 caracteres."><input className="field" type="password" required minLength={6} maxLength={72} autoComplete="new-password" value={senha} onChange={e=>setSenha(e.target.value)} /></Field>
          <Field label="Perfil"><select className="field" value={papel} onChange={e=>setPapel(e.target.value as Papel)}>{(['GERENTE','RECEPCAO','EMPRESA','EMISSOR'] as const).map(p=><option key={p} value={p}>{ROTULOS_PAPEL[p]}</option>)}</select></Field>
          {papel==='EMPRESA'&&<Field label="Empresa"><select className="field" required value={empresaId} onChange={e=>setEmpresaId(e.target.value)}><option value="">Selecione…</option>{db.empresas.map(e=><option value={e.id} key={e.id}>{e.nomeFantasia||e.razaoSocial}</option>)}</select></Field>}
        </Grid>
        <Button type="submit" disabled={ocupado||!usuarioValido||senha.length<6||nome.trim().length<2}>Criar usuário</Button>
      </form>
    </Card>
    <Card className="mt-5" pad={false}>
      {usuarios.map(u=><div className="border-b border-line p-4" key={u.id}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1">
            <p className="font-bold">{u.nome}</p>
            <p className="text-caption text-muted">Usuário <span className="font-mono font-semibold text-ink">{u.usuario||'—'}</span> · {ROTULOS_PAPEL[u.papel]} · {u.ativo?'Ativo':'Desativado'}</p>
            {u.bloqueadoAte&&Date.parse(u.bloqueadoAte)>Date.now()&&<p className="text-caption font-bold text-danger">Bloqueado por tentativas erradas até {new Date(u.bloqueadoAte).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</p>}
          </div>
          {u.bloqueadoAte&&Date.parse(u.bloqueadoAte)>Date.now()&&<Button size="sm" variant="secondary" disabled={ocupado} onClick={()=>acao(()=>desbloquearUsuario(u.id),'Acesso desbloqueado.')}>Desbloquear</Button>}
          <Button size="sm" variant="secondary" disabled={ocupado||!u.ativo} onClick={()=>{setTrocando(trocando===u.id?'':u.id);setNovaSenha('')}}>Trocar senha</Button>
          <Button size="sm" variant={u.ativo?'danger':'secondary'} disabled={ocupado||u.id===sessao?.usuarioId} onClick={()=>acao(()=>u.ativo?desativarUsuario(u.id):reativarUsuario(u.id),u.ativo?'Usuário desativado.':'Usuário reativado.')}>{u.ativo?'Desativar':'Reativar'}</Button>
        </div>
        {trocando===u.id&&<form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={async e=>{e.preventDefault();if(await acao(()=>trocarSenhaUsuario(u.id,novaSenha),'Senha trocada.')){setTrocando('');setNovaSenha('')}}}>
          <Field label={`Nova senha de ${u.usuario||u.nome}`} className="min-w-60 flex-1"><input className="field" type="password" required minLength={6} maxLength={72} autoComplete="new-password" value={novaSenha} onChange={e=>setNovaSenha(e.target.value)} /></Field>
          <Button type="submit" disabled={ocupado||novaSenha.length<6}>Salvar senha</Button>
        </form>}
      </div>)}
    </Card>
  </>
}
