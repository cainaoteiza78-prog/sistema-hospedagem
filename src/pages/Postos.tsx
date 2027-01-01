import {useCallback,useEffect,useState} from 'react'
import {useDB} from '../data/store'
import type {Posto} from '../data/repo/contrato'
import {postoAtual} from '../data/offline/posto'
import {Button,Card,Check,Field,Modal,PageHeader} from '../components/ui'
export function Postos() {
 const {listarPostos,autorizarPosto,revogarPosto,modo}=useDB()
 const [postos,setPostos]=useState<Posto[]>([]),[nome,setNome]=useState(''),[confirmou,setConfirmou]=useState(false),[revogar,setRevogar]=useState(''),[ocupado,setOcupado]=useState(false)
 const carregar=useCallback(async()=>{const p=await listarPostos();if(p)setPostos(p)},[listarPostos])
 useEffect(()=>{void carregar()},[carregar])
 const atual=postoAtual(localStorage,modo)?.id
 return <><PageHeader title="Postos autorizados" desc="Somente computadores autorizados pelo gerente podem guardar a cópia de contingência. Os outros navegadores continuam funcionando online."/>
 <Card className="mb-4" tour="postos"><h2 className="text-section">Autorizar este computador</h2><p className="my-3 text-caption">Faça isto no PC da recepção, depois de verificar a senha do Windows e a criptografia do disco. A autorização fica neste navegador. Para reativar uma fila preservada, autorize novamente o mesmo computador.</p><Field label="Nome do posto"><input className="field" maxLength={100} value={nome} onChange={e=>setNome(e.target.value)} placeholder="Recepção — PC 1"/></Field><div className="my-4"><Check checked={confirmou} onChange={setConfirmou} label="Este computador tem senha no Windows e criptografia de disco (BitLocker/Criptografia do dispositivo) ligada"/></div><Button disabled={ocupado||!confirmou||nome.trim().length<3} onClick={async()=>{setOcupado(true);try{if(await autorizarPosto(nome,confirmou)){setNome('');setConfirmou(false);await carregar()}}finally{setOcupado(false)}}}>Autorizar este computador</Button></Card>
 <div className="space-y-3">{postos.map(p=><Card key={p.id}><h2 className="text-section">{p.nome}{p.id===atual?' · Este navegador':''}</h2><p className="my-2 text-caption">{p.ativo?'Autorizado':'Inativo / revogado'} · Último contato: {new Date(p.ultimoSinalEm).toLocaleString('pt-BR')}</p>{p.ativo&&<Button variant="secondary" onClick={()=>setRevogar(p.id)}>Revogar posto</Button>}</Card>)}</div>
 {revogar&&<Modal open title="Revogar posto" onClose={()=>setRevogar('')} footer={<><Button variant="secondary" onClick={()=>setRevogar('')}>Voltar</Button><Button onClick={async()=>{if(await revogarPosto(revogar)){setRevogar('');await carregar()}}}>Confirmar revogação</Button></>}><p>No próximo contato online a contingência será bloqueada. Uma fila pendente será preservada; exige reautorização deste computador para enviar. Dados sincronizados serão removidos do cofre local.</p></Modal>}
 </>
}
