import {useState} from 'react'
import {Field,Modal,useToast} from './ui'

export function useCompartilharFicha(){
 const [link,setLink]=useState(''),toast=useToast()
 return {
  copiar:async(url:string)=>{try{await navigator.clipboard.writeText(url);toast('Link da ficha copiado.')}catch{setLink(url)}},
  janela:link?<Modal open title="Link da ficha" onClose={()=>setLink('')}>
   <Field label="Link da ficha"><textarea className="field min-h-24" readOnly value={link} onFocus={e=>e.target.select()} /></Field>
   <a className="mt-4 inline-block font-bold text-brand-ink" href={`https://wa.me/?text=${encodeURIComponent('Complete sua ficha no Hotel Demonstração: '+link)}`} target="_blank" rel="noreferrer">Abrir WhatsApp</a>
  </Modal>:null,
 }
}
