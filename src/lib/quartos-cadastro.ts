import type { Acomodacao } from '../data/types'
import { uid } from './br'
export function erroQuarto(a: Acomodacao): string | null {
  if (!a.numero.trim()) return 'Informe o número do quarto.'
  if (!Number.isInteger(a.capacidade) || a.capacidade < 1 || a.capacidade > 20) return 'A capacidade deve ser um número inteiro de 1 a 20.'
  if (![a.camasCasal,a.camasSolteiro].every(n=>Number.isInteger(n)&&n>=0) || a.camasCasal*2+a.camasSolteiro<a.capacidade) return 'As camas precisam acomodar todas as pessoas da capacidade.'
  if (!Number.isFinite(a.tarifaBalcao) || a.tarifaBalcao<=0) return 'A diária deve ser maior que zero.'
  return null
}
export function quartosDaFaixa(inicio: string, fim: string, modelo: Acomodacao): Acomodacao[] {
  if (!/^\d{1,6}$/.test(inicio) || !/^\d{1,6}$/.test(fim) || Number(fim)<Number(inicio) || Number(fim)-Number(inicio)>99) return []
  const largura=Math.max(inicio.length,fim.length)
  return Array.from({length:Number(fim)-Number(inicio)+1},(_,i)=>({...structuredClone(modelo),id:uid(),numero:String(Number(inicio)+i).padStart(largura,'0'),status:'DISPONIVEL'}))
}

/** "101 · Suíte Serra" quando o quarto tem nome; senão só o número. */
export function rotuloQuarto(a: Pick<Acomodacao, 'numero' | 'nome'>): string {
  return a.nome?.trim() ? `${a.numero} · ${a.nome.trim()}` : a.numero
}

/** Endereço público da foto: caminho no Storage (bucket "quartos") ou imagem embutida (demo). */
export function urlFotoQuarto(caminho: string, base = import.meta.env?.VITE_SUPABASE_URL ?? ''): string {
  if (/^(data:image\/|https?:\/\/|blob:)/.test(caminho)) return caminho
  return `${String(base).replace(/\/$/, '')}/storage/v1/object/public/quartos/${caminho.split('/').map(encodeURIComponent).join('/')}`
}

export const MAX_FOTOS_QUARTO = 12

/** Reduz a foto (celular costuma ter 3–8 MB) para no máximo 1600 px em JPEG antes de enviar. */
export async function reduzirFoto(arquivo: Blob, lado = 1600, qualidade = 0.82): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(arquivo.type) && arquivo.type) throw new Error('Envie uma foto (JPG, PNG ou WEBP).')
  const bitmap = await createImageBitmap(arquivo)
  const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * escala); canvas.height = Math.round(bitmap.height * escala)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return await new Promise<Blob>((ok, erro) => canvas.toBlob(b => b ? ok(b) : erro(new Error('Não foi possível ler a foto.')), 'image/jpeg', qualidade))
}
