/**
 * Tour guiado da demo: escurece a tela, recorta um "holofote" sobre um elemento marcado com
 * data-tour="…" e mostra um balão com a explicação. Um passo pode trocar de tela (route).
 * Sem alvo (ou alvo invisível, ex.: menu lateral no celular) o balão aparece centralizado.
 * Um passo pode abrir uma janela (modal) clicando no elemento que a abre, ou preparar a tela
 * (ex.: clicar num exemplo) antes de iluminar — assim o tour mostra também o conteúdo das janelas.
 */
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { cx } from './ui'

export interface TourStep {
  /** valor de data-tour do elemento; o primeiro encontrado na página */
  target?: string
  /** tela em que o passo acontece */
  route?: string
  title: string
  body: ReactNode
  /** data-tour do elemento que abre a janela onde está o alvo; sem isso, janelas abertas são fechadas */
  modal?: string
  /** prepara a tela quando o passo começa (ex.: clicar num exemplo) */
  antes?: () => void
}

type Rect = { top: number; left: number; width: number; height: number }

const PAD = 8
const GAP = 14
const LARGURA = 360

/** Primeiro elemento visível marcado com o alvo (data-tour aceita vários nomes separados por espaço) */
function acharAlvo(target?: string): HTMLElement | null {
  if (!target) return null
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour~="${target}"]`)) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0 && r.right>0 && r.left<innerWidth && r.bottom>0 && r.top<innerHeight) return el
  }
  return null
}

const janelaAberta = () => document.querySelector('[role="dialog"][aria-modal]')
/** Fecha a janela aberta pelo mesmo Esc que o usuário usaria (o tour ignora eventos sintéticos) */
const fecharJanela = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

/** Para usar em `antes`: clica no elemento marcado, se estiver na tela */
export const clicar = (target: string) => () => acharAlvo(target)?.click()

export const tourVisto = (chave: string) => {
  try { return localStorage.getItem(chave) === '1' } catch { return true }
}
const marcarVisto = (chave: string) => {
  try { localStorage.setItem(chave, '1') } catch { /* sem armazenamento: o tour só volta a abrir sozinho */ }
}

export function Tour({ steps, open, onClose, chave }: { steps: TourStep[]; open: boolean; onClose: () => void; chave: string }) {
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [pronto, setPronto] = useState(false)
  const nav = useNavigate()
  const { pathname } = useLocation()
  const balao = useRef<HTMLDivElement>(null)
  const [tamBalao, setTamBalao] = useState({ w: LARGURA, h: 200 })
  const janelaDoTour = useRef<string | null>(null)
  const passo = steps[i]

  useEffect(() => { if (open) setI(0) }, [open])

  const fechar = useCallback(() => {
    marcarVisto(chave)
    if (janelaDoTour.current && janelaAberta()) fecharJanela()
    janelaDoTour.current = null
    onClose()
  }, [chave, onClose])

  // Troca de tela quando o passo pede
  useEffect(() => {
    if (!open || !passo?.route || passo.route === pathname) return
    nav(passo.route)
  }, [open, passo, pathname, nav])

  // Espera o alvo aparecer, rola até ele e acompanha a posição (scroll, resize, animações)
  useEffect(() => {
    if (!open || !passo) return
    setPronto(false)
    let raf = 0
    let ultimo = ''
    let tentativas = 0
    let rolou = false
    let preparado = false
    const loop = () => {
      const noLugar = !passo.route || passo.route === pathname
      // Prepara a tela uma vez: abre/fecha janelas e roda o `antes` do passo
      if (noLugar && !preparado) {
        const aberta = janelaAberta()
        if (passo.modal) {
          if (aberta && janelaDoTour.current !== passo.modal) {
            fecharJanela()
            janelaDoTour.current = null
            raf = requestAnimationFrame(loop)
            return
          }
          if (!aberta) {
            const abridor = acharAlvo(passo.modal)
            if (!abridor && ++tentativas <= 40) { raf = requestAnimationFrame(loop); return }
            abridor?.click()
            janelaDoTour.current = passo.modal
            tentativas = 0
          }
        } else if (aberta && janelaDoTour.current) {
          fecharJanela()
          janelaDoTour.current = null
        }
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        passo.antes?.()
        preparado = true
      }
      const el = noLugar ? acharAlvo(passo.target) : null
      if (el && !rolou) {
        rolou = true
        el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      }
      if (el) {
        const r = el.getBoundingClientRect()
        const chave = `${r.top}|${r.left}|${r.width}|${r.height}`
        if (chave !== ultimo) {
          ultimo = chave
          setRect({ top: r.top, left: r.left, width: r.width, height: r.height })
        }
        setPronto(true)
      } else if (noLugar && (!passo.target || ++tentativas > 40)) {
        // sem alvo ou alvo invisível: balão centralizado
        setRect(null)
        setPronto(true)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [open, passo, pathname])

  useLayoutEffect(() => {
    if (balao.current) {
      const b = balao.current.getBoundingClientRect()
      if (Math.abs(b.width - tamBalao.w) > 1 || Math.abs(b.height - tamBalao.h) > 1) setTamBalao({ w: b.width, h: b.height })
    }
  })

  const proximo = useCallback(() => (i < steps.length - 1 ? setI(i + 1) : fechar()), [i, steps.length, fechar])
  const anterior = useCallback(() => setI((x) => Math.max(0, x - 1)), [])

  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => {
      if (!e.isTrusted) return
      if (e.key === 'Escape') fechar()
      else if (e.key === 'Enter' && (e.target as HTMLElement).closest?.('button')) return // o próprio botão já trata
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); proximo() }
      else if (e.key === 'ArrowLeft') anterior()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, fechar, proximo, anterior])

  if (!open || !passo) return null

  const vw = window.innerWidth
  const vh = window.innerHeight
  const celular = vw < 640
  const furo = rect && { top:Math.max(0,rect.top-PAD),left:Math.max(0,rect.left-PAD),width:Math.max(0,Math.min(vw,rect.left+rect.width+PAD)-Math.max(0,rect.left-PAD)),height:Math.max(0,Math.min(vh,rect.top+rect.height+PAD)-Math.max(0,rect.top-PAD)) }

  // Posição do balão: abaixo, acima, à direita ou à esquerda do alvo — o que couber. Quando nada cabe
  // (alvo grande), fica na posição que cobre menos o alvo; em empate, vale a ordem de preferência.
  const w = celular ? vw - 24 : tamBalao.w
  const h = tamBalao.h
  let pos: { top: number; left: number }
  if (!furo) {
    pos = { left: (vw - w) / 2, top: (vh - h) / 2 }
  } else {
    const limitar = (c: { top: number; left: number }) => ({
      left: Math.min(Math.max(12, c.left), vw - w - 12),
      top: Math.min(Math.max(12, c.top), vh - h - 12),
    })
    const cobre = (c: { top: number; left: number }) =>
      Math.max(0, Math.min(c.left + w, furo.left + furo.width) - Math.max(c.left, furo.left)) *
      Math.max(0, Math.min(c.top + h, furo.top + furo.height) - Math.max(c.top, furo.top))
    const abaixo = furo.top + furo.height + GAP
    const acima = furo.top - GAP - h
    const direita = furo.left + furo.width + GAP
    const esquerda = furo.left - GAP - w
    const candidatos = celular
      ? [{ top: abaixo, left: 12 }, { top: acima, left: 12 }, { top: vh, left: 12 }, { top: 0, left: 12 }]
      : [
          ...(furo.height > vh * 0.45 ? [{ left: direita, top: furo.top }] : []),
          { top: abaixo, left: furo.left }, { top: acima, left: furo.left },
          { left: direita, top: furo.top }, { left: esquerda, top: furo.top },
          // cantos da tela, para alvos grandes
          { top: vh, left: 0 }, { top: vh, left: vw }, { top: 0, left: 0 }, { top: 0, left: vw },
        ]
    pos = candidatos.map(limitar).reduce((melhor, c) => (cobre(c) < cobre(melhor) ? c : melhor))
  }

  return (
    <div className="fixed inset-0 z-[80]" aria-live="polite">
      {/* bloqueia cliques na aplicação durante o tour */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />
      <div
        data-tour-spotlight
        aria-hidden
        className={cx('pointer-events-none fixed rounded-[16px] transition-all duration-300 ease-out', furo && 'ring-2 ring-brand ring-offset-2 ring-offset-transparent')}
        style={{
          top: furo ? furo.top : vh / 2,
          left: furo ? furo.left : vw / 2,
          width: furo ? furo.width : 0,
          height: furo ? furo.height : 0,
          boxShadow: '0 0 0 9999px rgb(42 40 38 / 0.66)',
        }}
      />
      <div
        data-tour-target={passo.target ?? ''}
        data-tour-ready={pronto}
        data-tour-step={i}
        ref={balao}
        role="dialog"
        aria-label={passo.title}
        className={cx('fixed rounded-lg border border-line bg-white p-5 shadow-pop max-h-[calc(100dvh-24px)] overflow-y-auto transition-opacity duration-300 ease-out', pronto ? 'opacity-100' : 'opacity-0')}
        style={{ top: pos.top, left: pos.left, width: celular ? vw - 24 : LARGURA }}
      >
        <div className="mb-2 flex items-start justify-between gap-3">
          <p className="eyebrow text-brand-ink">{i + 1} de {steps.length}</p>
          <button onClick={fechar} className="-mt-1 -mr-1 grid size-8 place-items-center rounded text-muted hover:bg-surface" aria-label="Fechar tour"><X size={16} /></button>
        </div>
        <h2 className="text-section">{passo.title}</h2>
        <div className="mt-1.5 space-y-2 text-caption text-ink-2">{passo.body}</div>
        <div className="mt-4 h-1 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-brand transition-all duration-300" style={{ width: `${((i + 1) / steps.length) * 100}%` }} /></div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button onClick={fechar} className="text-caption font-semibold text-muted hover:text-ink">{i === steps.length - 1 ? '' : 'Pular tour'}</button>
          <div className="flex gap-2">
            {i > 0 && (
              <button onClick={anterior} className="inline-flex min-h-10 items-center gap-1 rounded-md border border-line px-3 text-caption font-bold hover:bg-surface"><ArrowLeft size={15} /> Voltar</button>
            )}
            <button onClick={proximo} className="inline-flex min-h-10 items-center gap-1 rounded-md bg-brand px-4 text-caption font-bold text-ink hover:bg-brand-2">
              {i === steps.length - 1 ? 'Começar a usar' : <>Próximo <ArrowRight size={15} /></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
