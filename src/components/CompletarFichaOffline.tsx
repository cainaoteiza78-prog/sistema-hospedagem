import {useState} from 'react'
import {Link,useNavigate} from 'react-router'
import type {Hospede} from '../data/types'
import {useDB} from '../data/store'
import {descricaoReconhecimento} from '../data/offline/diretorio'
import {camposComplemento,faltasComplemento,valorCampo,escreverCampo} from '../data/offline/mesclagem'
import {GENEROS,RACAS,OPCOES_DEFICIENCIA,TIPOS_DEFICIENCIA,MOTIVOS_VIAGEM,MEIOS_TRANSPORTE,PAISES,TIPOS_DOCUMENTO} from '../data/dominios'
import {Button,Card,Field,PageHeader,Check} from './ui'
const opcoes:Record<string,{id:string;label:string}[]>={genero:GENEROS,raca:RACAS,deficiencia:OPCOES_DEFICIENCIA,tipoDeficiencia:TIPOS_DEFICIENCIA,motivoViagem:MOTIVOS_VIAGEM,meioTransporte:MEIOS_TRANSPORTE,nacionalidade:PAISES,paisResidencia:PAISES,responsavelTipoDoc:TIPOS_DOCUMENTO}
export function CompletarFichaOffline({h}:{h:Hospede}) {
 const {db,completarFicha}=useDB(),nav=useNavigate(),[campos,setCampos]=useState<Partial<Hospede>&{id:string}>({id:h.id}),[busy,setBusy]=useState(false)
 const faltas=faltasComplemento(db,h,campos),mostrar=camposComplemento(db,h,campos)
 const editar=(campo:string,valor:string)=>setCampos(atual=>{const novo=structuredClone(atual);escreverCampo(novo,campo,valor);return novo})
 const r=db.diretorio?.find(r=>r.id===h.id)
 return <><PageHeader title={h.nome} desc={r?descricaoReconhecimento(r,db):'Completar ficha durante a queda'}/><Card>
  {!mostrar.length?<p>Ficha registrada e completa. Os demais dados ficam disponíveis ao voltar a internet.</p>:<><p className="mb-4 text-caption">Preencha os campos faltantes para liberar o check-in. Ao sincronizar, o sistema preserva os dados já registrados e separa divergências em Conferir depois.</p><div className="grid gap-4 sm:grid-cols-2">
   {mostrar.map(p=>p.campo==='consentimentoEm'?<Check key={p.campo} checked={!!campos.consentimentoEm} label="O hóspede autoriza o uso dos dados para sua hospedagem (LGPD)." onChange={v=>setCampos(atual=>({...atual,consentimentoEm:v?new Date().toISOString():'',consentimentoVersao:v?'1':''}))}/>:<Field key={p.campo} label={p.label} required>
    {opcoes[p.campo]?<select className="field" value={valorCampo(campos,p.campo)} onChange={e=>editar(p.campo,e.target.value)}><option value="">Escolha…</option>{opcoes[p.campo].map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select>:<input className="field" type={p.campo==='dataNascimento'?'date':'text'} value={valorCampo(campos,p.campo)} onChange={e=>editar(p.campo,e.target.value)}/>}
   </Field>)}
  </div><Button className="mt-5" disabled={busy||faltas.length>0} onClick={async()=>{setBusy(true);const ok=await completarFicha({...campos,...(campos.numeroDocumento?{tipoDocumento:h.tipoDocumento}:{})});setBusy(false);if(ok)nav('/chegada')}}>Guardar complemento da ficha</Button></>}
  <Link to="/chegada"><Button className="mt-5 ml-2" variant="secondary">Voltar à chegada</Button></Link>
 </Card></>
}
