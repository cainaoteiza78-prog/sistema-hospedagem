import type {DB,Hospede} from '../types'
import {cpfValido,digits,idade} from '../../lib/br'
import {nascimentoValido} from '../../lib/nascimento'
import {pendenciasDaCopia} from './diretorio'
import {RuleError} from '../repo/contrato'

export const camposMescla=['nome','nomeSocial','nacionalidade','genero','dataNascimento','raca','deficiencia','tipoDeficiencia','tipoDocumento','numeroDocumento','email','telefone','paisResidencia','responsavelTipoDoc','responsavelDocumento','responsavelNome','motivoViagem','meioTransporte','consentimentoEm','consentimentoVersao','endereco.cep','endereco.logradouro','endereco.complemento','endereco.numero','endereco.bairro','endereco.cidade','endereco.cidadeIbge','endereco.uf']
export function valorCampo(h:Partial<Hospede>,campo:string):string {
 return String(campo.startsWith('endereco.')?h.endereco?.[campo.slice(9) as keyof Hospede['endereco']]??'':h[campo as keyof Hospede]??'')
}
export function escreverCampo(h:Partial<Hospede>,campo:string,valor:string) {
 if(!camposMescla.includes(campo))throw new RuleError('Campo não permitido na complementação da ficha.')
 if(campo.startsWith('endereco.'))h.endereco={...h.endereco,[campo.slice(9)]:valor} as Hospede['endereco']
 else Object.assign(h,{[campo]:valor})
}
export function campoValido(h:Partial<Hospede>,campo:string,tipo= h.tipoDocumento??'CPF') {
 const v=valorCampo(h,campo).trim()
 if(!v)return false
 if(campo==='nome')return v.split(/\s+/).length>=2
 if(campo==='dataNascimento')return nascimentoValido(v)
 if(campo==='numeroDocumento')return tipo==='CPF'?cpfValido(v):v.length>=5
 if(campo==='endereco.cidadeIbge')return /^\d{7}$/.test(v)
 if(campo==='responsavelDocumento')return h.responsavelTipoDoc==='CPF'?cpfValido(v):v.length>=5
 if(campo==='endereco.uf')return /^[A-Z]{2}$/.test(v)
 return true
}
export function camposComplemento(db:DB,h:Hospede,campos:Partial<Hospede>) {
 const faltas=[...pendenciasDaCopia(db,h)]
 const adicionar=(campo:string,label:string)=>{if(db.diretorio?.some(r=>r.id===h.id)&&!db.camposVaziosCondicionais?.[h.id]?.includes(campo))return;if(!faltas.some(p=>p.campo===campo))faltas.push({campo,label})}
 if(campos.deficiencia==='SIM')adicionar('tipoDeficiencia','Tipo de deficiência')
 if(campos.dataNascimento&&Number(idade(campos.dataNascimento))<18){adicionar('responsavelDocumento','Documento do responsável (menor de 18)');adicionar('responsavelTipoDoc','Tipo do documento do responsável')}
 if(campos.paisResidencia==='BR'){adicionar('endereco.uf','UF de residência');adicionar('endereco.cidadeIbge','Cidade de residência (código IBGE)')}
 if(digits(campos.endereco?.cep??'')){adicionar('endereco.logradouro','Logradouro');adicionar('endereco.numero','Número do endereço');adicionar('endereco.bairro','Bairro')}
 return faltas
}
export function faltasComplemento(db:DB,h:Hospede,campos:Partial<Hospede>){return camposComplemento(db,h,campos).filter(p=>!campoValido(campos,p.campo,h.tipoDocumento))}
export function completarLocal(db:DB,id:string,campos:Partial<Hospede>) {
 const h=db.hospedes.find(h=>h.id===id);if(!h)throw new RuleError('Hóspede não encontrado.')
 for(const campo of camposMescla){const v=valorCampo(campos,campo);if(v&&!valorCampo(h,campo))escreverCampo(h,campo,v)}
 const r=db.diretorio?.find(r=>r.id===id)
 if(r&&db.camposFaltantes){db.camposFaltantes[id]=faltasComplemento(db,h,campos);r.fichaCompleta=db.camposFaltantes[id].length===0}
 return h
}
