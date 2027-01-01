/**
 * Armazenamento do MVP: localStorage deste navegador. A interface (useDB) é o contrato —
 * trocar por Supabase/Postgres depois não mexe nas telas.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { hojeISO } from '../lib/br'
import { dbVazio } from './vazio'
import type { Acomodacao, DB, Estadia } from './types'

export { hospedeVazio, empresaVazia, acomodacaoVazia, vinculoNovo } from './vazios'

import { useToast } from '../components/ui'
import { abrirRepositorio, modo } from './repo'
import { RuleError, type Modo, type Repositorio, type Sessao } from './repo/contrato'
import {PinContingencia} from '../components/PinContingencia'
import {postoAtual} from './offline/posto'
import {comContingencia,controleDe,type Situacao,type Controle} from './offline/contingencia'

type Leituras = Pick<Repositorio, 'preverNota' | 'preverNotaDireta' | 'arquivoNota' | 'funcionarioJaVinculado' | 'listarConferencias' | 'verificarLimites' | 'linkFicha' | 'fichaAbrir' | 'listarUsuarios' | 'criarUsuario' | 'trocarSenhaUsuario' | 'trocarMinhaSenha' | 'enviarFotoQuarto' | 'removerFotoQuarto' | 'criarAcesso' | 'novaSenhaAcesso' | 'minhaArea' | 'quartosParaFuncionario' | 'empresaCadastrarFuncionario' | 'equipeCadastrarFuncionario' | 'convidarUsuario' | 'novoLinkAcesso' | 'reativarUsuario' | 'mfaEstado' | 'mfaCadastrar' | 'mfaConfirmar' | 'listarPostos' | 'autorizarPosto'>
type Acoes = Omit<Repositorio, 'modo' | 'sessao' | 'aoMudarSessao' | 'carregar' | keyof Leituras>
export interface ResultadoFicha {ok:boolean;mensagem?:string;campos:string[]}
type AcoesStore = { [K in keyof Acoes]: (...args: Parameters<Acoes[K]>) => Promise<K extends 'fichaSalvar'?ResultadoFicha:boolean> }
type LeiturasStore = { [K in keyof Leituras]: (...args: Parameters<Leituras[K]>) => Promise<Awaited<ReturnType<Leituras[K]>> | null> }
interface Ctx extends AcoesStore, LeiturasStore {
  contingencia:Situacao|null
  definirPin(pin:string,confirmacao:string):Promise<void>
  abrirPin(pin:string):Promise<void>
  buscarReconhecimento(termo:string):Promise<NonNullable<DB['diretorio']>>
  novoPin():void
  simularQueda():Promise<void>
  sincronizar():Promise<void>
  tentarSincronizar(opId:string):Promise<void>
  resolverPendencia(opId:string,motivo:string):Promise<void>
  db: DB
  modo: Modo
  sessao: Sessao | null
  carregando: boolean
  recarregar(): Promise<void>
}
const DBContext = createContext<Ctx | null>(null)

export function DBProvider({ children, repositorio }: { children: ReactNode; repositorio?: Repositorio }) {
  const modoAtual = repositorio?.modo ?? modo
  const [db, setDb] = useState<DB>(dbVazio)
  // Gravações em andamento: mostra "Salvando…" e impede o segundo clique na mesma ação (evita cadastro duplicado).
  const [salvando, setSalvando] = useState(0), emAndamento = useRef(new Set<string>())
  const [sessao, setSessao] = useState<Sessao | null>(null)
  const [carregando, setCarregando] = useState(true)
  const repo = useRef<Repositorio | null>(null)
  const controle=useRef<Controle|null>(null)
  const [contingencia,setContingencia]=useState<Situacao|null>(null)
  const carga = useRef(0)
  const toast = useToast()
  const recarregar = useCallback(async () => {
    const r=repo.current
    if (!r) return
    const atual=++carga.current,s=await r.sessao()
    if (atual!==carga.current) return
    setSessao(s)
    if(r.modo==='real'&&(!s||s.mfaPendente)) {setDb(dbVazio());setCarregando(false);return}
    const dados=await r.carregar(s)
    if(atual===carga.current) {setDb(dados);setCarregando(false)}
  }, [])
  useEffect(() => {
    let vivo = true
    let unsubscribe = () => {}
    let pararControle=()=>{}
    (repositorio ? Promise.resolve(repositorio) : abrirRepositorio()).then(async (base) => {
      if (!vivo) return
      const r=comContingencia(base)
      repo.current = r
      const c=controleDe(r)!;controle.current=c
      const parar=c.assinar(()=>{if(vivo)setContingencia(c.estado())});pararControle=()=>{parar();c.desligar()};setContingencia(c.estado())
      const s = await r.sessao()
      if (!vivo) return
      setSessao(s)
      unsubscribe = r.aoMudarSessao((nova) => { setSessao(nova); if(!nova&&r.modo==='real') {carga.current++;setDb(dbVazio())} void recarregar().catch(() => toast('Não foi possível atualizar os dados.', 'erro')) })
      await recarregar()
    }).catch(e => { if (vivo) { toast(e instanceof RuleError ? e.message : 'Não foi possível carregar os dados.', 'erro'); setCarregando(false) } })
    const atualizar = () => { if (document.visibilityState === 'visible') void recarregar().catch(() => toast('Não foi possível atualizar os dados.', 'erro')) }
    const storage = (e: StorageEvent) => { if (e.key === 'refugio-hospedagem:db') atualizar() }
    const timer = setInterval(atualizar, 30_000)
    const caiu=()=>{void recarregar().catch(()=>{})}
    window.addEventListener('offline',caiu)
    window.addEventListener('focus', atualizar)
    document.addEventListener('visibilitychange', atualizar)
    window.addEventListener('storage', storage)
    return () => { vivo = false; unsubscribe();pararControle(); clearInterval(timer); window.removeEventListener('offline',caiu);window.removeEventListener('focus', atualizar);document.removeEventListener('visibilitychange', atualizar); window.removeEventListener('storage', storage) }
  }, [recarregar, toast, repositorio])

  useEffect(()=>{
    if(carregando||modoAtual==='real'&&(!sessao||sessao.mfaPendente||!['GERENTE','RECEPCAO'].includes(sessao.papel))) return
    const posto=postoAtual(localStorage,modoAtual)
    if(!posto)return
    const id=posto.id
    const sinal=()=>{if(document.visibilityState==='visible') void repo.current?.sinalDeVida(id!, 'Recepção').catch(()=>{})}
    sinal();const timer=setInterval(sinal,60_000)
    return()=>clearInterval(timer)
  },[sessao,modoAtual,carregando])

  const acoes = useMemo(() => {
    const nomes = ['entrar', 'sair', 'primeiroAcesso', 'mfaRemover', 'mfaRecuperar', 'criarReserva', 'fazerCheckin', 'confirmarChegada', 'fazerCheckout', 'cancelarReserva', 'definirStatusQuarto', 'confirmarReservaPendente', 'sinalDeVida', 'revogarPosto', 'auditarLeitura', 'registrarPagamento', 'estornarPagamento', 'solicitarNotaEmpresa', 'solicitarNotaAvulsa', 'solicitarNotaDireta', 'emitirNota', 'consultarNota', 'gerarPdfNota', 'cancelarNotaAutomatica', 'marcarNotaEmitida', 'cancelarNota', 'fichaSalvar', 'desativarUsuario', 'desbloquearUsuario', 'salvarHotel', 'confirmarHotelCadastro', 'acomodacoesEmLote', 'removerEmpresa', 'removerHospede', 'salvarAcomodacao', 'removerAcomodacao', 'salvarEmpresa', 'salvarHospede', 'completarFicha', 'conferirCampo', 'salvarVinculo', 'removerVinculo', 'salvarEstadia', 'salvarNota', 'restaurar', 'zerar'] as const
    const executar = async (nome: keyof Acoes, args: unknown[]): Promise<boolean|ResultadoFicha> => {
      const silencioso = nome === 'auditarLeitura' || nome === 'sinalDeVida', travar = !silencioso && nome !== 'fichaSalvar'
      if (travar && emAndamento.current.has(nome)) { toast('Aguarde: ainda salvando a operação anterior.'); return false }
      if (travar) emAndamento.current.add(nome)
      if (!silencioso) setSalvando((n) => n + 1)
      try {
        const r = repo.current
        if (!r) throw new Error('Ainda carregando.')
        const acao = r[nome] as (...args: unknown[]) => Promise<unknown>
        const resultado=await acao(...args)
        if(nome==='fichaSalvar') return {ok:true,campos:[]}
        if(nome==='auditarLeitura'||nome==='sinalDeVida') return true
        if(resultado && typeof resultado==='object') setDb(atual=>mesclarResposta(atual,nome,resultado,args))
        await recarregar().catch(()=>toast('Salvo. Não foi possível atualizar a tela; tente recarregar.', 'erro'))
        return true
      } catch (e) {
        if(nome==='fichaSalvar') return {ok:false,mensagem:e instanceof RuleError?e.message:'Sem conexão. Nada foi salvo.',campos:e instanceof RuleError?e.camposFaltantes:[]}
        toast(e instanceof RuleError ? e.message : 'Sem conexão. Nada foi salvo.', 'erro')
        return false
      } finally {
        if (travar) emAndamento.current.delete(nome)
        if (!silencioso) setSalvando((n) => Math.max(0, n - 1))
      }
    }
    return Object.fromEntries(nomes.map((n) => [n, (...args: unknown[]) => executar(n, args)])) as AcoesStore
  }, [recarregar, toast])
  const leituras = useMemo(() => {
    const nomes = ['preverNota', 'preverNotaDireta', 'arquivoNota', 'funcionarioJaVinculado', 'listarConferencias', 'verificarLimites', 'linkFicha', 'fichaAbrir', 'listarUsuarios', 'criarUsuario', 'trocarSenhaUsuario', 'trocarMinhaSenha', 'enviarFotoQuarto', 'removerFotoQuarto', 'criarAcesso', 'novaSenhaAcesso', 'minhaArea', 'quartosParaFuncionario', 'empresaCadastrarFuncionario', 'equipeCadastrarFuncionario', 'convidarUsuario', 'novoLinkAcesso', 'reativarUsuario', 'mfaEstado', 'mfaCadastrar', 'mfaConfirmar', 'listarPostos', 'autorizarPosto'] as const
    return Object.fromEntries(nomes.map((nome) => [nome, async (...args: unknown[]) => {
      try {
        if (!repo.current) throw new Error('Ainda carregando.')
        const resultado = await (repo.current[nome] as (...args: unknown[]) => Promise<unknown>)(...args)
        if (['empresaCadastrarFuncionario', 'equipeCadastrarFuncionario', 'linkFicha', 'mfaConfirmar'].includes(nome)) await recarregar().catch(()=>toast('Concluído. Não foi possível atualizar a tela.', 'erro'))
        return resultado
      } catch (e) { toast(e instanceof RuleError ? e.message : 'Sem conexão. Nada foi salvo.', 'erro'); return null }
    }])) as LeiturasStore
  }, [recarregar, toast])
  const buscarReconhecimento=useCallback(async(termo:string)=>controle.current?.estado().pronto?controle.current.buscar(termo):[],[])
  const controlar=async(f:(c:Controle)=>Promise<void>)=>{try{if(!controle.current)return;await f(controle.current);await recarregar()}catch(e){toast(e instanceof RuleError?e.message:'Não foi possível sincronizar. A fila está preservada.','erro')}}
  return <DBContext.Provider value={{ db, modo: modoAtual, sessao, carregando, recarregar,contingencia,buscarReconhecimento,definirPin:(p,c)=>controlar(x=>x.definirPin(p,c)),abrirPin:p=>controlar(x=>x.abrirPin(p)),novoPin:()=>controle.current?.novoPin(),simularQueda:()=>controlar(c=>c.simular()),sincronizar:()=>controlar(c=>c.sincronizar()),tentarSincronizar:id=>controlar(c=>c.tentarNovamente(id)),resolverPendencia:(id,motivo)=>controlar(c=>c.resolver(id,motivo)), ...acoes, ...leituras }}><PinContingencia />{!(contingencia?.offline&&contingencia.pin!=='nenhum')&&children}{salvando>0&&<div role="status" aria-live="polite" className="pointer-events-none fixed bottom-4 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-caption font-semibold text-white shadow-lg">Salvando…</div>}</DBContext.Provider>
}

function mesclarResposta(db:DB,nome:string,resultado:object,args:unknown[]):DB {
  const valor=resultado as Record<string,unknown>
  if(nome==='salvarHotel') return {...db,hotel:resultado as DB['hotel']}
  const tabela=(nome==='salvarHospede'||nome==='completarFicha')?'hospedes':nome==='salvarEmpresa'?'empresas':nome==='salvarVinculo'?'vinculos':nome==='salvarAcomodacao'||nome==='definirStatusQuarto'?'acomodacoes':'entrada' in valor?'estadias':'snapshot' in valor?'notas':'forma' in valor?'pagamentos':null
  if(!tabela||!valor.id) return db
  let nova=resultado
  if(tabela==='estadias'&&!(valor.hospedeIds as string[])?.length) {
    const anterior=db.estadias.find(e=>e.id===valor.id)
    const reserva=args[0] as {hospedeIds?:string[]}|undefined
    nova={...valor,hospedeIds:anterior?.hospedeIds??reserva?.hospedeIds??[]}
  }
  return {...db,[tabela]:[...db[tabela].filter(r=>r.id!==valor.id),nova]}
}

export function useDB() {
  const c = useContext(DBContext)
  if (!c) throw new Error('useDB fora do DBProvider')
  return c
}

/* ---------- Leituras derivadas ---------- */

export type StatusQuarto = 'LIVRE' | 'OCUPADO' | 'RESERVADO' | 'LIMPEZA' | 'MANUTENCAO'

/** Status real do quarto hoje: estadia ativa manda; senão vale o status manual. */
export function statusQuarto(db: DB, a: Acomodacao): { status: StatusQuarto; estadia?: Estadia } {
  const ativa = db.estadias.find((e) => e.acomodacaoId === a.id && e.status === 'HOSPEDADO')
  if (ativa) return { status: 'OCUPADO', estadia: ativa }
  if (a.status === 'MANUTENCAO') return { status: 'MANUTENCAO' }
  const hoje = hojeISO()
  const reserva = db.estadias
    .filter((e) => e.acomodacaoId === a.id && e.status === 'RESERVADA' && e.saida > hoje)
    .sort((x, y) => x.entrada.localeCompare(y.entrada))[0]
  if (a.status === 'LIMPEZA') return { status: 'LIMPEZA',estadia:reserva }
  if (reserva && reserva.entrada <= hoje) return { status: 'RESERVADO', estadia: reserva }
  return { status: 'LIVRE', estadia: reserva }
}

export function tarifaPara(db: DB, a: Acomodacao, empresaId: string | null) {
  if (!empresaId) return a.tarifaBalcao
  const emp = db.empresas.find((e) => e.id === empresaId)
  return emp?.tarifas[a.tipo] ?? a.tarifaBalcao
}
