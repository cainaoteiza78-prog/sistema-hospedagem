import { useEffect,useState } from 'react'
import { useDB } from '../data/store'
export function useBuscaAuditada(termo: string) {
  const {modo,auditarLeitura}=useDB(),[liberado,setLiberado]=useState('')
  useEffect(()=>{
    if(modo==='demo'||!termo.trim()) return
    let atual=true
    const timer=setTimeout(()=>{void auditarLeitura('BUSCA_CHEGADA').then(ok=>{if(atual&&ok)setLiberado(termo)})},400)
    return()=>{atual=false;clearTimeout(timer)}
  },[modo,termo,auditarLeitura])
  return modo==='demo'||!termo.trim()||liberado===termo
}
