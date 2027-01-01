import { KeyRound } from 'lucide-react'
import { useState } from 'react'
import { Button, Modal, useToast } from './ui'
import { useDB } from '../data/store'
import type { Acesso, AlvoAcesso } from '../data/repo/contrato'
import { digits } from '../lib/br'

// Acesso automático de empresa (CNPJ) e funcionário (CPF): mostra usuário e senha UMA vez para a recepção passar.
interface Aberto { acesso: Acesso & { senha?: string }; nome: string; telefone: string }

export function useAcesso() {
  const { criarAcesso, modo } = useDB()
  const [aberto, setAberto] = useState<Aberto | null>(null)
  async function abrir(alvo: AlvoAcesso, nome: string, telefone = '') {
    if (modo === 'demo') return
    const acesso = await criarAcesso(alvo)
    if (acesso) setAberto({ acesso, nome, telefone })
  }
  const janela = aberto ? <AcessoModal {...aberto} onClose={() => setAberto(null)} onSenha={(senha) => setAberto((a) => a && { ...a, acesso: { ...a.acesso, senha } })} /> : null
  return { abrir, janela }
}

export function BotaoAcesso({ alvo, nome, telefone = '' }: { alvo: AlvoAcesso; nome: string; telefone?: string }) {
  const { modo } = useDB()
  const { abrir, janela } = useAcesso()
  if (modo === 'demo') return null
  return <>{janela}<Button size="sm" variant="secondary" icon={<KeyRound size={15} />} onClick={() => abrir(alvo, nome, telefone)}>Acesso ao sistema</Button></>
}

function AcessoModal({ acesso, nome, telefone, onClose, onSenha }: Aberto & { onClose: () => void; onSenha: (senha: string) => void }) {
  const { novaSenhaAcesso } = useDB(), toast = useToast()
  const [ocupado, setOcupado] = useState(false)
  const endereco = typeof window !== 'undefined' ? window.location.origin : ''
  const texto = `Seu acesso ao sistema do Hotel Demonstração na Neblina:\n${endereco}\nUsuário: ${acesso.usuario}${acesso.senha ? `\nSenha: ${acesso.senha}` : ''}`
  const fone = digits(telefone)
  const whatsapp = `https://wa.me/${fone.length >= 10 ? (fone.startsWith('55') ? fone : '55' + fone) : ''}?text=${encodeURIComponent(texto)}`
  return <Modal open onClose={onClose} title={`Acesso ao sistema · ${nome}`} footer={<>
    <Button variant="secondary" onClick={onClose}>Fechar</Button>
    {acesso.senha && <Button variant="secondary" onClick={async () => { try { await navigator.clipboard.writeText(texto); toast('Acesso copiado.') } catch { toast('Não foi possível copiar. Selecione o texto e copie.', 'erro') } }}>Copiar</Button>}
    {acesso.senha && <a className="inline-flex min-h-11 items-center rounded-md bg-brand px-4 font-bold text-ink hover:bg-brand-2" href={whatsapp} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>}
  </>}>
    <div className="space-y-4" data-tour="acesso-criado">
      {!acesso.existente && <p className="text-body">{nome} já pode entrar no sistema com:</p>}
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 rounded-md bg-brand-50 p-4">
        <dt className="text-caption text-muted">Endereço</dt><dd className="font-mono text-caption break-all">{endereco}</dd>
        <dt className="text-caption text-muted">Usuário</dt><dd className="font-mono text-section select-all">{acesso.usuario}</dd>
        <dt className="text-caption text-muted">Senha</dt><dd className="font-mono text-section select-all">{acesso.senha ?? '••••••••'}</dd>
      </dl>
      {acesso.senha
        ? <p className="text-caption text-muted">Anote ou envie agora: por segurança a senha não fica guardada e não aparece de novo.</p>
        : <div className="flex flex-wrap items-center gap-3"><p className="flex-1 text-caption text-muted">A senha já foi definida. Se a pessoa esqueceu, gere uma nova (a antiga deixa de valer).</p>
          <Button disabled={ocupado} onClick={async () => { setOcupado(true); try { const r = await novaSenhaAcesso(acesso.perfilId); if (r) onSenha(r.senha) } finally { setOcupado(false) } }}>Gerar nova senha</Button></div>}
    </div>
  </Modal>
}
