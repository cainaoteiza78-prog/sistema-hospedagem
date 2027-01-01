import { X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import type { StatusQuarto } from '../data/store'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export { cx }

type Variant = 'primary' | 'secondary' | 'ghost' | 'dark' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-brand text-ink hover:bg-brand-2 border border-brand',
  secondary: 'bg-white text-ink border border-line hover:bg-brand-50 hover:border-brand/40',
  ghost: 'bg-transparent text-brand-ink hover:bg-brand-50 border border-transparent',
  dark: 'bg-ink text-surface hover:bg-ink-2 border border-ink',
  danger: 'bg-white text-danger border border-danger/30 hover:bg-danger-50',
}

export function Button({ variant = 'primary', size = 'md', className, icon, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode }) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-md font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' && 'min-h-11 px-3 text-caption sm:min-h-9',
        size === 'md' && 'min-h-11 px-4 text-body',
        size === 'lg' && 'min-h-13 px-6 text-[1.0625rem]',
        variants[variant],
        className,
      )}
    >
      {icon}
      {children}
    </button>
  )
}

export function Card({ className, children, pad = true, tour }: { className?: string; children: ReactNode; pad?: boolean; tour?: string }) {
  return <div data-tour={tour} className={cx('rounded-lg border border-line bg-white shadow-card', pad && 'p-5', className)}>{children}</div>
}

export function Section({ title, desc, children, aside, tour }: { title: string; desc?: ReactNode; children: ReactNode; aside?: ReactNode; tour?: string }) {
  return (
    <Card tour={tour} className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-section">{title}</h2>
          {desc && <p className="mt-0.5 text-caption text-muted">{desc}</p>}
        </div>
        {aside}
      </div>
      {children}
    </Card>
  )
}

export function Field({ label, required, hint, error, children, className, fnrh, group, tour }: {
  label: string; required?: boolean; hint?: ReactNode; error?: string; children: ReactNode; className?: string; fnrh?: boolean; tour?: string
  /** Conteúdo com vários controles (ex.: Pills): vira grupo, não <label> — senão o rótulo aciona o 1º botão */
  group?: boolean
}) {
  const Tag = group ? 'div' : 'label'
  return (
    <Tag data-tour={tour} role={group ? 'group' : undefined} aria-label={group ? label : undefined} className={cx('block space-y-1.5', className)}>
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption font-semibold text-ink-2">
        {label}
        {required && <span className="text-brand-ink" aria-hidden>*</span>}
        {fnrh && <span className="rounded-full bg-ardosia-50 px-1.5 py-px text-[10px] font-bold tracking-wide text-ardosia" title="Campo enviado à FNRH Digital">FNRH</span>}
      </span>
      {children}
      {error ? <span className="block text-micro font-semibold text-danger">{error}</span> : hint ? <span className="block text-micro text-muted">{hint}</span> : null}
    </Tag>
  )
}

export function Grid({ cols = 2, children, className }: { cols?: 1 | 2 | 3 | 4; children: ReactNode; className?: string }) {
  const c = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' }[cols]
  return <div className={cx('grid gap-4', c, className)}>{children}</div>
}

export function Check({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; desc?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-white p-3 hover:border-brand/50">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 accent-[var(--color-brand)]" />
      <span>
        <span className="block text-body font-semibold">{label}</span>
        {desc && <span className="block text-caption text-muted">{desc}</span>}
      </span>
    </label>
  )
}

/** Escolha em pílulas — mais rápido que select no celular */
export function Pills<T extends string>({ value, onChange, options, cols }: { value: T | ''; onChange: (v: T) => void; options: { id: T; label: string }[]; cols?: number }) {
  return (
    <div className={cx('grid gap-2', cols === 2 ? 'grid-cols-2' : cols === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4')}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={cx(
            'min-h-11 rounded-md border px-3 py-2 text-caption font-semibold transition-colors',
            value === o.id ? 'border-brand bg-brand-soft text-ink' : 'border-line bg-white text-ink-2 hover:border-brand/50',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export type Tone = 'neutral' | 'brand' | 'mata' | 'ardosia' | 'ambar' | 'danger' | 'graphite' | 'success'
const tones: Record<Tone, string> = {
  neutral: 'bg-surface text-graphite border-line',
  brand: 'bg-brand-soft text-brand-ink border-brand/30',
  mata: 'bg-mata-50 text-mata border-mata/25',
  ardosia: 'bg-ardosia-50 text-ardosia border-ardosia/25',
  ambar: 'bg-ambar-50 text-ambar border-ambar/25',
  danger: 'bg-danger-50 text-danger border-danger/25',
  graphite: 'bg-[#ecebea] text-graphite border-graphite/20',
  success: 'bg-success-50 text-success border-success/25',
}
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-micro font-bold', tones[tone], className)}>{children}</span>
}

export const STATUS_QUARTO: Record<StatusQuarto, { label: string; tone: Tone; bar: string }> = {
  LIVRE: { label: 'Livre', tone: 'mata', bar: 'bg-mata' },
  OCUPADO: { label: 'Ocupado', tone: 'brand', bar: 'bg-brand' },
  RESERVADO: { label: 'Chega hoje', tone: 'ardosia', bar: 'bg-ardosia' },
  LIMPEZA: { label: 'Limpeza', tone: 'ambar', bar: 'bg-ambar' },
  MANUTENCAO: { label: 'Manutenção', tone: 'graphite', bar: 'bg-graphite' },
}

export function PageHeader({ eyebrow, title, desc, actions, descTour }: { eyebrow?: string; title: string; desc?: ReactNode; actions?: ReactNode; descTour?: string }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="eyebrow text-brand-ink">{eyebrow}</p>}
        <h1 className="text-display">{title}</h1>
        {desc && <p data-tour={descTour} className="mt-1 max-w-2xl text-body text-muted">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  )
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal
        onMouseDown={(e) => e.stopPropagation()}
        className={cx('flex h-dvh max-h-dvh w-full flex-col bg-white shadow-pop sm:h-auto sm:max-h-[92dvh] sm:rounded-lg', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}
      >
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
          <h2 className="text-section">{title}</h2>
          <button onClick={onClose} className="grid size-9 place-items-center rounded-md text-muted hover:bg-surface" aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer && <div data-tour="modal-rodape" className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

export function Empty({ icon, title, desc, action }: { icon: ReactNode; title: string; desc?: string; action?: ReactNode }) {
  return (
    <div className="grid place-items-center rounded-lg border border-dashed border-line bg-white/60 px-6 py-12 text-center">
      <div className="mb-3 grid size-12 place-items-center rounded-full bg-brand-soft text-brand-ink">{icon}</div>
      <p className="text-section">{title}</p>
      {desc && <p className="mt-1 max-w-sm text-caption text-muted">{desc}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Progress({ pct }: { pct: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
      <div className={cx('h-full rounded-full', pct === 100 ? 'bg-mata' : pct >= 80 ? 'bg-brand' : 'bg-ambar')} style={{ width: `${pct}%` }} />
    </div>
  )
}

/* ---------- Toast ---------- */
const ToastCtx = createContext<(msg: string, tom?: 'erro') => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null)
  const [tom, setTom] = useState<'erro' | undefined>()
  const show = useCallback((m: string, t?: 'erro') => { setMsg(m); setTom(t) }, [])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), 2800)
    return () => clearTimeout(t)
  }, [msg])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div role={tom === 'erro' ? 'alert' : 'status'} className={cx('fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-md px-4 py-3 text-caption font-semibold text-surface shadow-pop', tom === 'erro' ? 'bg-danger' : 'bg-ink')}>
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)
