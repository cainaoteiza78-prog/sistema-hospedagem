/**
 * Ficha do hóspede no celular (pré-check-in). Chega por link (empresa ou recepção) ou pelo CPF.
 * Quatro passos curtos; na próxima viagem os dados já estão salvos e ele só confirma.
 */
import { ArrowLeft, ArrowRight, CheckCircle2, CircleHelp, Clock, MapPin, Pencil } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { BlocoConsentimento, BlocoContato, BlocoIdentificacao, BlocoViagem } from '../components/HospedeCampos'
import { Tour, tourVisto } from '../components/Tour'
import { PASSOS_FICHA, TOUR_FICHA } from '../components/tourPassos'
import { Button, Field, cx } from '../components/ui'
import { GENEROS, MEIOS_TRANSPORTE, MOTIVOS_VIAGEM, RACAS, label, nomePais } from '../data/dominios'
import { hospedeVazio, useDB } from '../data/store'
import type { FichaAberta } from '../data/repo/contrato'
import type { Hospede } from '../data/types'
import { cpfValido, dataBR, digits, maskCpf } from '../lib/br'
import { nascimentoValido, AVISO_NASCIMENTO } from '../lib/nascimento'
import { pendenciasFnrh } from '../lib/fnrh'

const PASSOS = [
  { titulo: 'Sobre você', campos: ['nome', 'nomeSocial', 'dataNascimento', 'numeroDocumento', 'nacionalidade', 'genero', 'raca', 'deficiencia', 'tipoDeficiencia', 'responsavelTipoDoc', 'responsavelNome', 'responsavelDocumento'] },
  { titulo: 'Onde você mora', campos: ['telefone', 'email', 'paisResidencia', 'endereco.cep', 'endereco.uf', 'endereco.cidade', 'endereco.cidadeIbge', 'endereco.logradouro', 'endereco.numero', 'endereco.complemento', 'endereco.bairro'] },
  { titulo: 'Sua viagem', campos: ['motivoViagem', 'meioTransporte'] },
  { titulo: 'Confirmar', campos: ['consentimentoEm'] },
]

function Moldura({ children, hotelNome }: { children: ReactNode; hotelNome?: string }) {
  const { db,modo } = useDB()
  const [tour, setTour] = useState(() => modo==='demo'&&!tourVisto(TOUR_FICHA))
  const endereco=[db.hotel.endereco.logradouro,db.hotel.endereco.numero].filter(Boolean).join(', ')
  const cidade=[db.hotel.endereco.cidade,db.hotel.endereco.uf].filter(Boolean).join('/')
  const local=[endereco,cidade].filter(Boolean).join(' · ')
  return (
    <div className="neblina min-h-dvh">
      <header className="bg-ink px-4 py-4">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <img src="/logo-neutral-hotel.svg" alt="" className="size-10 rounded-md bg-white" />
          <div className="leading-tight">
            <p className="text-[0.9rem] font-extrabold tracking-wide text-brand">{hotelNome || 'Hotel Demonstração NA NEBLINA'}</p>
            {local&&<p className="flex items-center gap-1 text-[0.6875rem] text-faint"><MapPin size={11} /> {local}</p>}
          </div>
          <button data-tour="tour-botao" onClick={() => setTour(true)} className="ml-auto grid size-10 shrink-0 place-items-center rounded-md text-surface hover:bg-white/8" aria-label="Como funciona" title="Como funciona"><CircleHelp size={20} /></button>
        </div>
      </header>
      <main data-tour="ficha-pagina" className="mx-auto max-w-xl px-4 py-6">{children}</main>
      <Tour steps={PASSOS_FICHA} open={tour} onClose={() => setTour(false)} chave={TOUR_FICHA} />
    </div>
  )
}

export function Ficha() {
  const { token } = useParams()
  const { fichaAbrir, carregando } = useDB()
  const [cpf, setCpf] = useState(''), [codigo, setCodigo] = useState(''), [nascimento, setNascimento] = useState('')
  const [aberta, setAberta] = useState<FichaAberta | null>(null), [falhou, setFalhou] = useState(false), [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!token || carregando) return
    let vivo = true
    fichaAbrir({ token }).then((f) => { if (vivo) { setAberta(f); setFalhou(!f) } })
    return () => { vivo = false }
  }, [token, carregando, fichaAbrir])
  async function entrar() {
    setBusy(true)
    const f = await fichaAbrir({ cpf: digits(cpf), codigo, nascimento })
    setAberta(f); setFalhou(!f); setBusy(false)
  }
  if (aberta) return <Moldura hotelNome={aberta.hotelNome}><Formulario inicial={hospedeVazio({ ...aberta.hospede, numeroDocumento: aberta.hospede.numeroDocumento || cpf })} acesso={aberta} /></Moldura>
  if (token) return <Moldura><p className="text-center text-section">{falhou ? 'Não encontramos uma reserva com esses dados. Confira ou peça o link à recepção.' : 'Abrindo sua ficha…'}</p></Moldura>
  return <Moldura><div className="space-y-5 rounded-lg border border-line bg-white p-6 shadow-card">
    <div><p className="eyebrow text-brand-ink">Pré-check-in</p><h1 className="text-title">Chegue e vá direto para o quarto</h1><p className="mt-1 text-body text-muted">Preencha sua ficha uma vez. Nas próximas viagens, é só confirmar.</p></div>
    <Field label="Seu CPF" tour="ficha-cpf" error={digits(cpf).length === 11 && !cpfValido(cpf) ? 'CPF inválido' : undefined}><input autoFocus className="field h-14 text-[1.2rem] font-bold tnum" inputMode="numeric" value={cpf} onChange={(e) => setCpf(maskCpf(e.target.value))} /></Field>
    <Field label="Código de chegada"><input className="field" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} /></Field>
    <Field label="Data de nascimento" hint="Obrigatória se já foi informada na ficha"><input type="date" className="field" value={nascimento} onChange={(e) => setNascimento(e.target.value)} /></Field>
    <Button size="lg" className="w-full" disabled={busy || !cpfValido(cpf) || codigo.length !== 6} onClick={entrar}>Continuar</Button>
    {falhou && <p className="text-caption text-danger">Não encontramos uma reserva com esses dados. Confira ou peça o link à recepção.</p>}
    <p className="text-center text-micro text-muted">Estrangeiro? Peça o link à recepção para usar o passaporte.</p>
  </div></Moldura>
}

function Formulario({ inicial, acesso }: { inicial: Hospede; acesso: FichaAberta }) {
  const { fichaSalvar } = useDB()
  const [h, setH] = useState<Hospede>(inicial)
  const completoDeInicio = pendenciasFnrh(inicial).length === 0 && !!inicial.consentimentoEm
  const [passo, setPasso] = useState(completoDeInicio ? -1 : 0) // -1 = já está em dia
  const [tentou, setTentou] = useState(false)
  const [erroSalvar,setErroSalvar]=useState('')
  const set = (p: Partial<Hospede>) => {setErroSalvar('');setH((x) => ({ ...x, ...p }))}
  useEffect(() => { window.scrollTo(0, 0); setTentou(false) }, [passo])

  const empresa = acesso.empresaNome ? { nomeFantasia: acesso.empresaNome } : null
  const proxima = acesso.proxima
  const primeiroNome = (h.nomeSocial || h.nome).split(' ')[0]

  const pendentesDoPasso = (i: number) => {
    const todos = [...pendenciasFnrh(h), ...(h.dataNascimento && !nascimentoValido(h.dataNascimento) ? [{ campo: 'dataNascimento', label: AVISO_NASCIMENTO }] : []), ...(digits(h.telefone).length < 10 ? [{ campo: 'telefone', label: 'Celular' }] : []), ...(!h.consentimentoEm ? [{ campo: 'consentimentoEm', label: 'Autorização' }] : [])]
    return todos.filter((p) => PASSOS[i].campos.includes(p.campo))
  }

  async function salvarFicha() {
    const { id: _id, tipoDocumento: _tipo, numeroDocumento: _doc, origem: _origem, observacoes: _obs, criadoPorEmpresaId: _empresa, tokenFicha: _token, criadoEm: _criado, atualizadoEm: _atualizado, ...dados } = h
    const resultado=await fichaSalvar(acesso.token, { ...dados, telefone:digits(dados.telefone),endereco:{...dados.endereco,cep:digits(dados.endereco.cep)},responsavelDocumento:dados.responsavelTipoDoc==='CPF'?digits(dados.responsavelDocumento):dados.responsavelDocumento,consentimentoVersao: '1' })
    if(!resultado.ok){
      const campos=resultado.campos.map(c=>c.replace(/^hospede\./,''))
      const destino=PASSOS.findIndex(p=>campos.some(c=>p.campos.includes(c)))
      if(destino>=0)setPasso(destino)
      const rotulos:Record<string,string>={nome:'Nome',nomeSocial:'Nome social',dataNascimento:'Data de nascimento',nacionalidade:'Nacionalidade',genero:'Gênero',raca:'Raça/cor',deficiencia:'Deficiência',tipoDeficiencia:'Tipo de deficiência',responsavelDocumento:'Documento do responsável',telefone:'Celular',email:'E-mail',paisResidencia:'País de residência','endereco.cep':'CEP','endereco.uf':'Estado','endereco.cidade':'Cidade','endereco.cidadeIbge':'Cidade','endereco.logradouro':'Endereço','endereco.numero':'Número','endereco.bairro':'Bairro','endereco.complemento':'Complemento',motivoViagem:'Motivo da viagem',meioTransporte:'Meio de transporte',consentimentoEm:'Autorização'}
      setErroSalvar(campos.length?`Confira: ${[...new Set(campos.map(c=>rotulos[c]??'Dados da ficha'))].join(', ')}.`:resultado.mensagem??'Não foi possível salvar a ficha.')
    }
    return resultado.ok
  }
  async function avancar() {
    const pend = pendentesDoPasso(passo)
    if (pend.length) { setTentou(true); return }
    if (passo === PASSOS.length - 1) {
      if (!await salvarFicha()) return
      setPasso(99)
    } else setPasso(passo + 1)
  }

  if (passo === 99) {
    return (
      <div className="space-y-4 rounded-lg border border-line bg-white p-8 text-center shadow-card">
        <CheckCircle2 size={52} className="mx-auto text-mata" />
        <h1 className="text-title">Tudo pronto, {primeiroNome}!</h1>
        <p className="text-body text-muted">Na chegada, diga seu <b className="text-ink">CPF</b> na recepção — funciona mesmo sem celular.</p>
        {proxima && (
          <div className="rounded-md bg-brand-50 p-4">
            <p className="text-caption text-muted">Sua reserva · entrada {dataBR(proxima.entrada)}</p>
            <p className="text-[1.75rem] font-extrabold tracking-[0.2em] text-brand-ink tnum">{proxima.codigo}</p>
            <p className="text-micro text-muted">código de chegada</p>
          </div>
        )}
        <p className="flex items-center justify-center gap-1.5 text-micro text-muted"><Clock size={13} /> Check-in a partir das {acesso.proxima?.horarioCheckin || '12:00'}</p>
      </div>
    )
  }

  if (passo === -1) {
    return (
      <div className="space-y-5">
        <div>
          <p className="eyebrow text-brand-ink">Bem-vindo de volta</p>
          <h1 className="text-title">Olá, {primeiroNome}. Seus dados estão em dia.</h1>
          <p className="mt-1 text-body text-muted">Confira se algo mudou desde a última viagem.</p>
        </div>
        {erroSalvar&&<p role="alert" className="rounded-md bg-ambar-50 p-3 text-caption font-semibold text-ambar">{erroSalvar}</p>}
        <Resumo h={h} onEditar={(i) => setPasso(i)} />
        <Button size="lg" className="w-full" onClick={async () => { if (await salvarFicha()) setPasso(99) }}>Está tudo certo</Button>
      </div>
    )
  }

  const pend = tentou ? pendentesDoPasso(passo) : []
  return (
    <div className="space-y-5">
      {passo === 0 && (
        <div>
          <p className="eyebrow text-brand-ink">Pré-check-in</p>
          <h1 className="text-title">{h.nome ? `Olá, ${primeiroNome}!` : 'Vamos começar'}</h1>
          <p className="mt-1 text-body text-muted">
            {empresa ? <>A <b className="text-ink">{empresa.nomeFantasia}</b> reservou sua hospedagem. </> : null}
            Preencha sua ficha agora (uns 2 minutos) e na chegada é só informar o CPF.
          </p>
        </div>
      )}

      <ol data-tour="ficha-progresso" className="flex gap-1.5" aria-label="Progresso">
        {PASSOS.map((p, i) => <li key={p.titulo} className={cx('h-1.5 flex-1 rounded-full', i <= passo ? 'bg-brand' : 'bg-line')} title={p.titulo} />)}
      </ol>

      <section data-tour="ficha-passo" className="space-y-4 rounded-lg border border-line bg-white p-5 shadow-card">
        {erroSalvar&&<p role="alert" className="rounded-md bg-ambar-50 p-3 text-caption font-semibold text-ambar">{erroSalvar}</p>}
        <div className="flex items-baseline justify-between">
          <h2 className="text-section">{PASSOS[passo].titulo}</h2>
          <span className="text-micro font-bold text-muted">{passo + 1} de {PASSOS.length}</span>
        </div>
        {passo === 0 && <BlocoIdentificacao h={h} set={set} compacto travarDocumento />}
        {passo === 1 && <BlocoContato h={h} set={set} />}
        {passo === 2 && <BlocoViagem h={h} set={set} compacto />}
        {passo === 3 && (
          <div className="space-y-4">
            <Resumo h={h} onEditar={(i) => setPasso(i)} />
            <BlocoConsentimento h={h} set={set} quem="hospede" />
          </div>
        )}
        {pend.length > 0 && <p className="rounded-md bg-ambar-50 p-3 text-caption font-semibold text-ambar">Falta preencher: {pend.map((p) => p.label).join(', ')}.</p>}
      </section>

      <div className="flex gap-3">
        {passo > 0 && <Button variant="secondary" size="lg" icon={<ArrowLeft size={18} />} onClick={() => setPasso(passo - 1)}>Voltar</Button>}
        <Button size="lg" className="flex-1" onClick={avancar}>{passo === PASSOS.length - 1 ? 'Concluir ficha' : <>Continuar <ArrowRight size={18} /></>}</Button>
      </div>
    </div>
  )
}

function Resumo({ h, onEditar }: { h: Hospede; onEditar: (passo: number) => void }) {
  const linhas: [number, string, string][] = [
    [0, 'Nome', h.nome],
    [0, 'Documento', `${h.tipoDocumento} ${h.numeroDocumento}`],
    [0, 'Nascimento', dataBR(h.dataNascimento)],
    [0, 'Gênero · raça/cor', `${label(GENEROS, h.genero)} · ${label(RACAS, h.raca)}`],
    [1, 'Celular', h.telefone || '—'],
    [1, 'Mora em', h.paisResidencia === 'BR' ? `${h.endereco.cidade || '—'}/${h.endereco.uf}` : nomePais(h.paisResidencia)],
    [2, 'Viagem', `${label(MOTIVOS_VIAGEM, h.motivoViagem)} · ${label(MEIOS_TRANSPORTE, h.meioTransporte)}`],
    [2, 'Veículo', h.veiculoPlaca ? `${h.veiculoPlaca} ${h.veiculoModelo}` : '—'],
  ]
  return (
    <dl className="divide-y divide-line rounded-md border border-line bg-white">
      {linhas.map(([passo, k, v]) => (
        <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="min-w-0"><dt className="text-micro text-muted">{k}</dt><dd className="truncate text-caption font-semibold">{v}</dd></div>
          <button onClick={() => onEditar(passo)} className="grid size-8 shrink-0 place-items-center rounded text-brand-ink hover:bg-brand-50" aria-label={`Editar ${k}`}><Pencil size={15} /></button>
        </div>
      ))}
    </dl>
  )
}
