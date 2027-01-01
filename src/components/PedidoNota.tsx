import {useEffect,useRef,useState} from 'react'
import {Badge,Button,Field,Modal,useToast} from './ui'
import {SnapshotDados} from './SnapshotDados'
import {useDB} from '../data/store'
import {mensagemWhatsApp} from '../data/regras'
import type {NotaFiscal} from '../data/types'
import {digits} from '../lib/br'
import {acaoErroNota,permiteManual,recusaDefinitiva,rotuloNota} from '../lib/nfse-interface'
import {erroChaveNfseManual} from '../lib/chave-nfse-manual'

export function PedidoDetalhe({nota,onClose,emissor=false}:{nota:NotaFiscal;onClose:()=>void;emissor?:boolean}){
 const {db,sessao,modo,emitirNota,consultarNota,arquivoNota,gerarPdfNota,marcarNotaEmitida,cancelarNota,cancelarNotaAutomatica,recarregar}=useDB(),toast=useToast()
 const [numero,setNumero]=useState(''),[chave,setChave]=useState(''),[motivo,setMotivo]=useState(''),[codigo,setCodigo]=useState('1'),[cancelando,setCancelando]=useState(false),[conferido,setConferido]=useState(false),[busy,setBusy]=useState('')
 const podeEmitir=modo==='demo'||sessao?.papel==='GERENTE'||sessao?.papel==='EMISSOR',gerente=modo==='demo'||sessao?.papel==='GERENTE'
 const automatica=modo==='demo'||import.meta.env.VITE_NFSE_AUTOMATICA==='1',enviando=nota.status==='ENVIANDO'||busy==='emitir'
 const manual=podeEmitir&&permiteManual(nota,automatica),automaticaEmitida=nota.emitidaAutomaticamente&&['EMITIDA','CANCELADA'].includes(nota.status)
 const podeCancelar=nota.status!=='CANCELADA'&&!enviando&&(nota.emitidaAutomaticamente?gerente:(recusaDefinitiva(nota)||!emissor&&(nota.status==='SOLICITADA'&&!nota.numeroDps||nota.status==='EMITIDA'&&gerente)))
 const erroChave=chave?erroChaveNfseManual(chave,nota.snapshot.prestador.cnpj):''
 const msg=mensagemWhatsApp(nota,location.origin),tel=digits(db.hotel.emissorTelefone)
 const aviso=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(nota.status!=='ERRO_EMISSAO')return;const r=requestAnimationFrame(()=>{aviso.current?.scrollIntoView({block:'start'});aviso.current?.focus({preventScroll:true})});return()=>cancelAnimationFrame(r)},[nota.id,nota.status,nota.ultimoErroCodigo,nota.ultimoErroMensagem])
 useEffect(()=>{if(!enviando)return;const t=setInterval(()=>{void recarregar().catch(()=>{})},2000);return()=>clearInterval(t)},[enviando,recarregar])
 async function acao(nome:string,f:()=>Promise<boolean>){setBusy(nome);try{await f()}finally{setBusy('')}}
 async function baixar(formato:'pdf'|'xml'){
  const janela=formato==='pdf'?window.open('about:blank','_blank'):null
  if(janela)janela.opener=null
  const r=await arquivoNota(nota.id,formato)
  if(!r){janela?.close();return}
  if(janela){janela.location.href=r.url;return}
  const a=document.createElement('a');a.href=r.url;a.download=`nfse-${nota.numero}.${formato}`;a.click()
  if(r.url.startsWith('blob:'))setTimeout(()=>URL.revokeObjectURL(r.url),1000)
 }
 return <Modal open wide onClose={onClose} title={`Pedido de nota · ${nota.tomadorNome}`} footer={<>
  <Button variant="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(msg);toast('Mensagem copiada.')}catch{toast('Não foi possível copiar.','erro')}}}>Copiar mensagem</Button>
  {tel&&<a href={`https://wa.me/${tel.startsWith('55')?tel:'55'+tel}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><Button variant="secondary">Abrir WhatsApp</Button></a>}
  {podeEmitir&&automatica&&['SOLICITADA','ERRO_EMISSAO'].includes(nota.status)&&<div className="flex flex-col items-end gap-1"><Button aria-describedby={!conferido?'nota-bloqueio-conferencia':undefined} disabled={!!busy||!conferido} onClick={()=>acao('emitir',()=>emitirNota(nota.id))}>{nota.status==='ERRO_EMISSAO'?(recusaDefinitiva(nota)?'Tentar de novo':'Tentar com a mesma DPS'):'Emitir nota'}</Button>{!conferido&&<p id="nota-bloqueio-conferencia" className="text-micro text-danger">Marque “Conferi os dados” para continuar.</p>}</div>}
  {podeEmitir&&nota.numeroDps&&['ENVIANDO','ERRO_EMISSAO'].includes(nota.status)&&<Button variant="secondary" disabled={!!busy} onClick={()=>acao('consultar',()=>consultarNota(nota.id))}>Consultar mesma DPS</Button>}
  {manual&&<Button disabled={!!busy||!numero.trim()||!chave||!!erroChave} onClick={()=>acao('manual',()=>marcarNotaEmitida(nota.id,numero,chave))}>Marcar como emitida à mão</Button>}
  {automaticaEmitida&&<><Button variant="secondary" disabled={!!busy} onClick={()=>baixar('pdf')}>Baixar PDF</Button><Button variant="secondary" disabled={!!busy} onClick={()=>baixar('xml')}>Baixar XML</Button>{podeEmitir&&(!nota.danfseCaminho||nota.danfseErro)&&<Button variant="secondary" disabled={!!busy} onClick={()=>acao('pdf',()=>gerarPdfNota(nota.id))}>Gerar PDF de novo</Button>}</>}
  {podeCancelar&&<Button variant="danger" disabled={!!busy||cancelando&&motivo.trim().length<(nota.emitidaAutomaticamente?15:10)} onClick={async()=>{if(!cancelando){setCancelando(true);return}await acao('cancelar',()=>nota.emitidaAutomaticamente?cancelarNotaAutomatica(nota.id,codigo,motivo):cancelarNota(nota.id,motivo));setCancelando(false)}}>{cancelando?'Confirmar cancelamento':recusaDefinitiva(nota)?'Cancelar pedido':'Cancelar nota'}</Button>}
  <Button variant="secondary" onClick={onClose}>Fechar</Button>
 </>}>
  <div aria-live="polite" className="mb-4 space-y-3">
   <Badge tone={nota.status==='EMITIDA'?'mata':nota.status==='ERRO_EMISSAO'||nota.status==='CANCELADA'?'danger':'ambar'}>{enviando?'Enviando':rotuloNota[nota.status]}</Badge>
   {(modo==='demo'||nota.ambiente==='HOMOLOGACAO'&&nota.numeroDps)&&<p className="text-caption font-bold text-danger">{modo==='demo'?'SIMULAÇÃO · ':''}SEM VALOR FISCAL</p>}
   {enviando&&<p role="status" className="text-caption">Emissão em andamento. Aguarde a confirmação da mesma DPS.</p>}
   {nota.numero&&<p className="font-bold">Nº {nota.numero}</p>}
   {nota.chave&&<p className="break-all text-caption">Chave de acesso: {nota.chave}</p>}
   {nota.numeroDps&&<p className="text-caption text-muted">DPS {nota.numeroDps} · Série {nota.serie}</p>}
   {nota.status==='ERRO_EMISSAO'&&<div ref={aviso} tabIndex={-1} role="alert" className="rounded-md border border-danger p-3 text-caption outline-danger"><p>{acaoErroNota(nota)}</p><p className="mt-2 text-micro text-muted break-words">{nota.ultimoErroCodigo} · {nota.ultimoErroMensagem}</p></div>}
   {nota.danfseErro&&<p role="alert" className="text-caption">A nota está emitida. O PDF não foi gerado; use Gerar PDF de novo.</p>}
   {['PENDENTE','RECUSADO'].includes(nota.cancelamentoStatus??'')&&<p role="alert" className="text-caption">{nota.cancelamentoErroCodigo} · {nota.cancelamentoStatus==='PENDENTE'?'Cancelamento ainda não confirmado. Retome o mesmo pedido; as estadias continuam vinculadas.':'Cancelamento recusado. A nota continua emitida; procure substituição ou processo na prefeitura.'}</p>}
  </div>
  <SnapshotDados s={nota.snapshot} copiar={emissor}/>
  {podeEmitir&&automatica&&['SOLICITADA','ERRO_EMISSAO'].includes(nota.status)&&<label className="my-4 flex items-start gap-2 text-caption"><input type="checkbox" checked={conferido} onChange={e=>setConferido(e.target.checked)}/>Conferi os dados e o valor deste pedido.</label>}
  {manual&&<div className="grid gap-3 sm:grid-cols-2"><Field label="Número da nota"><input className="field" maxLength={100} value={numero} onChange={e=>setNumero(e.target.value)}/></Field><Field label="Chave de acesso (50 dígitos)" error={erroChave||undefined}><input className="field" inputMode="numeric" maxLength={50} value={chave} onChange={e=>setChave(digits(e.target.value))}/></Field></div>}
  {cancelando&&<div className="mt-4 space-y-3">{nota.emitidaAutomaticamente&&<Field label="Código do motivo"><select className="field" value={codigo} onChange={e=>setCodigo(e.target.value)}><option value="1">1 · Erro na emissão</option><option value="2">2 · Serviço não prestado</option><option value="9">9 · Outros</option></select></Field>}<Field label="Justificativa do cancelamento" hint={`Pelo menos ${nota.emitidaAutomaticamente?15:10} caracteres`}><textarea className="field" maxLength={nota.emitidaAutomaticamente?255:1000} value={motivo} onChange={e=>setMotivo(e.target.value)}/></Field></div>}
 </Modal>
}
