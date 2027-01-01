import { useEffect,useState } from 'react'
import { useDB } from '../data/store'
import { Button, Field, Modal, useToast } from './ui'
import { hojeISO,brl,dataBR } from '../lib/br'
import type {SnapshotNota} from '../data/types'

export function SolicitarNotaModal({ empresaId, estadiaId, onClose }: { empresaId?: string; estadiaId?: string; onClose: () => void }) {
  const { db, solicitarNotaEmpresa, solicitarNotaAvulsa,preverNota,contingencia } = useDB(), toast = useToast()
  const [ate, setAte] = useState(hojeISO()), [compra, setCompra] = useState(''), [info, setInfo] = useState(''), [busy, setBusy] = useState(false)
  const emp = db.empresas.find((e) => e.id === empresaId)
  const [previa,setPrevia]=useState<SnapshotNota|null>(null),[conferindo,setConferindo]=useState(true),[erro,setErro]=useState(false),[revisao,setRevisao]=useState(0)
  const faltaCompra=!!emp?.exigePedidoCompra&&!compra.trim(),offline=!!contingencia?.offline
  useEffect(()=>{
    let atual=true;setErro(false);setConferindo(!offline&&!faltaCompra)
    // Mantém a prévia anterior enquanto confere de novo, para o formulário não pular a cada tecla.
    if(offline||faltaCompra){setPrevia(null);return}
    const t=setTimeout(()=>{void preverNota(empresaId??null,estadiaId??null,ate,compra,info).then(s=>{if(atual){setPrevia(s);setErro(!s);setConferindo(false)}})},250)
    return()=>{atual=false;clearTimeout(t)}
  },[empresaId,estadiaId,ate,compra,info,preverNota,offline,faltaCompra,revisao])
  return <Modal open onClose={onClose} title="Solicitar nota" footer={<><Button variant="secondary" onClick={onClose}>Voltar</Button><Button disabled={busy || !!empresaId && !ate || faltaCompra || !offline&&(!previa||conferindo)} onClick={async () => { setBusy(true); const ok = empresaId ? await solicitarNotaEmpresa(empresaId, ate, compra, info) : await solicitarNotaAvulsa(estadiaId!, info); setBusy(false); if (ok) { toast(contingencia?.offline?'Pedido preparado na fila. Os dados fiscais serão validados ao reconectar.':'Pedido de nota criado. Copie a mensagem para o parceiro.'); onClose() } }}>Confirmar solicitação</Button></>}>
    <div className="space-y-4">{offline&&<p className="text-caption text-muted">Preparar pedido para envio quando a conexão voltar. Os dados fiscais serão validados online; nenhum documento será emitido aqui.</p>}
      {empresaId && <Field label="Estadias encerradas até"><input className="field" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></Field>}
      {empresaId && <Field label="Pedido de compra" required={emp?.exigePedidoCompra}><input className="field" value={compra} maxLength={200} onChange={(e) => setCompra(e.target.value)} /></Field>}
      <Field label="Informações complementares"><textarea className="field" value={info} maxLength={2000} onChange={(e) => setInfo(e.target.value)} /></Field>
      {faltaCompra&&<p className="text-caption" role="status">Informe o pedido de compra para conferir os dados.</p>}
      {conferindo&&!previa&&<p className="text-caption" role="status">Conferindo dados…</p>}
      {erro&&<div role="alert" className="text-caption text-danger"><p>Não foi possível conferir os dados. Confira o cadastro antes de solicitar.</p><Button variant="secondary" onClick={()=>setRevisao(v=>v+1)}>Conferir de novo</Button></div>}
      {previa&&<dl aria-busy={conferindo} className={`divide-y divide-line transition-opacity ${conferindo?'opacity-60':''}`}>{[['Tomador',previa.tomador.nome],['Documento',previa.tomador.documento],['Serviço',previa.servico.descricao],['Competência',dataBR(previa.servico.competencia)],['Valor',brl(previa.servico.valor_total)],['ISS retido',previa.servico.iss_retido?'Sim':'Não']].map(([label,valor])=><div key={label} className="py-2"><dt className="text-micro text-muted">{label}</dt><dd className="text-caption font-semibold whitespace-pre-wrap break-words">{valor}</dd></div>)}</dl>}
    </div>
  </Modal>
}
