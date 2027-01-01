import { AlertTriangle, ArrowLeft, CheckCircle2, Copy, ExternalLink, FileUp, Loader2, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { EnderecoFields } from '../components/EnderecoFields'
import { BotaoAcesso, useAcesso } from '../components/Acesso'
import { Badge, Button, Check, Field, Grid, PageHeader, Section, useToast } from '../components/ui'
import { CICLOS, FORMAS_COBRANCA, TIPOS_QUARTO } from '../data/dominios'
import { empresaVazia, useDB } from '../data/store'
import type { Empresa } from '../data/types'
import { brl, buscarCnpj, cnpjValido, digits, maskCnpj, maskFone, type CnpjInfo } from '../lib/br'
import { nivelFicha } from '../lib/fnrh'

export function EmpresaEditar() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const { db, salvarEmpresa,removerEmpresa,modo,sessao } = useDB()
  const acesso = useAcesso(), local = useLocation()
  const existente = db.empresas.find((e) => e.id === id)
  const somenteLeitura=modo==='real'&&!['GERENTE','RECEPCAO'].includes(sessao?.papel??'')
  const novo = !existente
  const [e, setE] = useState<Empresa>(() => existente ?? empresaVazia())
  const [buscando, setBuscando] = useState(false)
  const [situacao, setSituacao] = useState('')
  const set = (p: Partial<Empresa>) => setE((x) => ({ ...x, ...p }))

  const cnpjErro = digits(e.cnpj).length === 14 && !cnpjValido(e.cnpj) ? 'CNPJ inválido' : undefined
  const duplicada = digits(e.cnpj).length === 14 ? db.empresas.find((x) => x.id !== e.id && digits(x.cnpj) === digits(e.cnpj)) : undefined
  const faltando = [
    !cnpjValido(e.cnpj) && 'CNPJ',
    !e.razaoSocial.trim() && 'Razão social',
    !e.emailNfe.trim() && 'E-mail para NF',
    !/^\d{7}$/.test(e.endereco.cidadeIbge) && 'Município (IBGE)',
    !e.endereco.logradouro.trim() && 'Endereço',
    !e.financeiroEmail.trim() && !e.financeiroTelefone.trim() && 'Contato financeiro',
  ].filter(Boolean) as string[]
  const alterado = JSON.stringify(existente) !== JSON.stringify(e)
  const funcionarios = db.vinculos.filter((v) => v.empresaId === e.id).map((v) => ({ v, h: db.hospedes.find((h) => h.id === v.hospedeId)! })).filter((x) => x.h)

  // Dados da Receita ou do cartão: substituem os fiscais; contatos só entram onde está vazio.
  function aplicar(r: CnpjInfo, cnpj?: string) {
    setSituacao(r.situacao)
    setE((x) => ({
      ...x,
      cnpj: cnpj ? maskCnpj(cnpj) : x.cnpj,
      razaoSocial: r.razaoSocial || x.razaoSocial,
      nomeFantasia: r.nomeFantasia || x.nomeFantasia || r.razaoSocial,
      telefone: x.telefone || r.telefone,
      emailNfe: x.emailNfe || r.email,
      financeiroEmail: x.financeiroEmail || r.email,
      financeiroTelefone: x.financeiroTelefone || r.telefone,
      endereco: { cep: r.cep, logradouro: r.logradouro, numero: r.numero, complemento: r.complemento, bairro: r.bairro, cidade: r.cidade, uf: r.uf, cidadeIbge: r.ibge },
    }))
  }

  async function consultar() {
    setBuscando(true)
    const r = await buscarCnpj(e.cnpj)
    setBuscando(false)
    if (!r) return toast('Não achei esse CNPJ na Receita (BrasilAPI). Preencha manualmente.')
    aplicar(r)
    toast('Dados da Receita preenchidos. Confira e complete.')
  }

  // Cartão CNPJ em PDF: lido aqui no navegador (sem enviar a terceiros) e completado pela Receita quando há internet.
  const [lendoCartao, setLendoCartao] = useState(false), [arrastando, setArrastando] = useState(false)
  async function lerCartao(f?: File) {
    if (!f) return
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return toast(f.type.startsWith('image/') ? 'Foto ou print não é lido. Use o PDF do cartão CNPJ (baixado do site da Receita).' : 'Use o PDF do cartão CNPJ.')
    setLendoCartao(true)
    try {
      const { lerCartaoCnpj, empresaDoCartao } = await import('../lib/anexos-leitor')
      const c = await lerCartaoCnpj(f)
      if (!c.cnpj) return toast('Não achei um CNPJ neste PDF. Ele é o cartão CNPJ da Receita? Se for digitalizado, digite o CNPJ e clique na lupa.')
      const ja = db.empresas.find((x) => x.id !== e.id && digits(x.cnpj) === c.cnpj)
      if (ja) { toast(`Esta empresa já está cadastrada: ${ja.nomeFantasia || ja.razaoSocial}.`); return nav(`/cadastros/empresas/${ja.id}`) }
      if (!novo && digits(e.cnpj) && digits(e.cnpj) !== c.cnpj) return toast('O cartão é de outro CNPJ. Abra "Nova empresa" para cadastrá-lo.')
      const r = await empresaDoCartao(c)
      aplicar(r, c.cnpj)
      toast(r.fonte === 'receita' ? 'Cartão lido e conferido com a Receita. Confira e clique em Cadastrar.' : 'Cartão lido (Receita fora do ar). Confira o endereço e clique em Cadastrar.')
    } catch { toast('Não consegui ler este PDF. Confira se ele abre normalmente ou digite o CNPJ.') }
    finally { setLendoCartao(false) }
  }

  useEffect(() => {
    if (novo || !(local.state as { criarAcesso?: boolean } | null)?.criarAcesso) return
    nav(local.pathname, { replace: true, state: null })
    void acesso.abrir({ tipo: 'EMPRESA', empresaId: e.id }, e.nomeFantasia || e.razaoSocial, e.solicitanteTelefone || e.telefone)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [novo, local.state])
  async function salvar() {
    if (!e.razaoSocial.trim()) return toast('Informe ao menos a razão social.')
    if (duplicada) return toast('Já existe empresa com esse CNPJ.')
    if (!await salvarEmpresa(e)) return
    toast(faltando.length ? `Salvo. Para emitir nota ainda falta: ${faltando.join(', ')}.` : 'Empresa salva — pronta para faturar.')
    // Empresa nova ganha o login automaticamente (usuário = CNPJ): a página da empresa abre já mostrando o acesso.
    if (novo) nav(`/cadastros/empresas/${e.id}`, { replace: true, state: { criarAcesso: true } })
  }

  const portal = `${location.origin}${location.pathname}#/portal/${e.id}`

  return (
    <>
      {acesso.janela}
      <Link to="/cadastros/empresas" className="mb-3 inline-flex items-center gap-1.5 text-caption font-bold text-brand-ink hover:underline"><ArrowLeft size={16} /> Empresas</Link>
      {somenteLeitura&&<p className="mb-3 text-caption text-muted">Cadastro da empresa: alterações são feitas pelo gerente.</p>}
      <PageHeader
        eyebrow={novo ? 'Nova empresa pagadora' : 'Empresa pagadora'}
        title={e.nomeFantasia || e.razaoSocial || 'Nova empresa'}
        actions={<>
          {!novo&&(modo==='demo'||sessao?.papel==='GERENTE')&&<Button variant="danger" onClick={async()=>{if(confirm('Excluir esta empresa? Só é possível se não tiver histórico.'))if(await removerEmpresa(e.id))nav('/cadastros/empresas')}}>Excluir empresa</Button>}
          {!novo && <BotaoAcesso alvo={{ tipo: 'EMPRESA', empresaId: e.id }} nome={e.nomeFantasia || e.razaoSocial} telefone={e.solicitanteTelefone || e.telefone} />}
          {!novo && <a href={`#/portal/${e.id}`} target="_blank" rel="noreferrer"><Button variant="secondary" icon={<ExternalLink size={16} />}>Abrir portal</Button></a>}
          <Button onClick={salvar} disabled={somenteLeitura || (!alterado && !novo)}>{novo ? 'Cadastrar empresa' : 'Salvar'}</Button>
        </>}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-5">
          {!somenteLeitura && (
            <label data-tour="empresa-cartao"
              onDragOver={(ev) => { ev.preventDefault(); setArrastando(true) }} onDragLeave={() => setArrastando(false)}
              onDrop={(ev) => { ev.preventDefault(); setArrastando(false); void lerCartao(ev.dataTransfer.files[0]) }}
              className={`flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed p-4 transition-colors ${arrastando ? 'border-brand bg-brand-50' : 'border-line bg-white hover:border-brand'}`}>
              {lendoCartao ? <Loader2 size={22} className="shrink-0 animate-spin" /> : <FileUp size={22} className="shrink-0 text-brand-ink" />}
              <span className="text-caption"><b>{lendoCartao ? 'Lendo o cartão…' : 'Cartão CNPJ em PDF'}</b>{!lendoCartao && <> · arraste aqui ou clique para escolher. Preenche razão social, endereço, e-mail e telefone.</>}</span>
              <input type="file" className="sr-only" accept=".pdf,application/pdf" disabled={lendoCartao} onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; void lerCartao(f) }} />
            </label>
          )}
          <fieldset disabled={somenteLeitura}><Section tour="empresa-fiscal" title="Dados fiscais (tomador da NFS-e)" desc="Digite o CNPJ e busque: razão social e endereço vêm da Receita Federal.">
            <Grid cols={3}>
              <Field label="CNPJ" required error={cnpjErro || (duplicada ? `Já cadastrada: ${duplicada.nomeFantasia}` : undefined)} hint={situacao && `Situação na Receita: ${situacao}`}>
                <div className="flex gap-2">
                  <input className="field tnum" inputMode="numeric" aria-invalid={!!cnpjErro} value={e.cnpj} onChange={(ev) => set({ cnpj: maskCnpj(ev.target.value) })} />
                  <Button variant="secondary" className="shrink-0 px-3" disabled={!cnpjValido(e.cnpj) || buscando} onClick={consultar} aria-label="Buscar na Receita">
                    {buscando ? <Loader2 size={17} className="animate-spin" /> : <Search size={17} />}
                  </Button>
                </div>
              </Field>
              <Field label="Razão social" required className="sm:col-span-2"><input className="field" value={e.razaoSocial} onChange={(ev) => set({ razaoSocial: ev.target.value })} /></Field>
              <Field label="Nome fantasia"><input className="field" value={e.nomeFantasia} onChange={(ev) => set({ nomeFantasia: ev.target.value })} /></Field>
              <Field label="Inscrição estadual">
                <input className="field tnum" disabled={e.ieIsento} value={e.ieIsento ? 'ISENTO' : e.inscricaoEstadual} onChange={(ev) => set({ inscricaoEstadual: ev.target.value })} />
                <label className="mt-1 flex items-center gap-2 text-micro text-muted"><input type="checkbox" checked={e.ieIsento} onChange={(ev) => set({ ieIsento: ev.target.checked })} /> Isenta / não contribuinte</label>
              </Field>
              <Field label="Inscrição municipal" hint="Exigida quando o tomador retém ISS"><input className="field tnum" value={e.inscricaoMunicipal} onChange={(ev) => set({ inscricaoMunicipal: ev.target.value })} /></Field>
            </Grid>
            <EnderecoFields required value={e.endereco} onChange={(endereco) => set({ endereco })} />
          </Section></fieldset>

          <fieldset disabled={somenteLeitura}><Section title="Nota fiscal">
            <Grid>
              <Field label="E-mail para envio da NF" required hint="Pode separar vários por vírgula"><input className="field" type="email" value={e.emailNfe} onChange={(ev) => set({ emailNfe: ev.target.value })} /></Field>
              <Field label="Telefone"><input className="field tnum" value={e.telefone} onChange={(ev) => set({ telefone: maskFone(ev.target.value) })} /></Field>
            </Grid>
            <Grid>
              <Check checked={e.retemIss} onChange={(v) => set({ retemIss: v })} label="Retém ISS na fonte" desc="O tomador desconta o ISS e recolhe ao município." />
              <Check checked={e.exigePedidoCompra} onChange={(v) => set({ exigePedidoCompra: v })} label="Exige nº de pedido de compra na nota" desc="A recepção pede o nº da OC ao reservar." />
            </Grid>
            <Field label="Observações que saem na nota" hint="Ex.: nº do contrato, centro de custo padrão"><textarea className="field min-h-18" value={e.observacoesNota} onChange={(ev) => set({ observacoesNota: ev.target.value })} /></Field>
          </Section></fieldset>

          <fieldset disabled={somenteLeitura}><Section title="Contatos">
            <p className="text-caption font-bold text-ink-2">Financeiro (recebe fatura e boleto)</p>
            <Grid cols={3}>
              <Field label="Nome"><input className="field" value={e.financeiroNome} onChange={(ev) => set({ financeiroNome: ev.target.value })} /></Field>
              <Field label="E-mail" required><input className="field" type="email" value={e.financeiroEmail} onChange={(ev) => set({ financeiroEmail: ev.target.value })} /></Field>
              <Field label="Telefone"><input className="field tnum" value={e.financeiroTelefone} onChange={(ev) => set({ financeiroTelefone: maskFone(ev.target.value) })} /></Field>
            </Grid>
            <p className="pt-1 text-caption font-bold text-ink-2">Responsável pelas reservas (acessa o portal)</p>
            <Grid cols={3}>
              <Field label="Nome"><input className="field" value={e.solicitanteNome} onChange={(ev) => set({ solicitanteNome: ev.target.value })} /></Field>
              <Field label="E-mail"><input className="field" type="email" value={e.solicitanteEmail} onChange={(ev) => set({ solicitanteEmail: ev.target.value })} /></Field>
              <Field label="Telefone"><input className="field tnum" value={e.solicitanteTelefone} onChange={(ev) => set({ solicitanteTelefone: maskFone(ev.target.value) })} /></Field>
            </Grid>
          </Section></fieldset>

          <fieldset disabled={somenteLeitura}><Section tour="empresa-cobranca" title="Cobrança e crédito" desc="Faturar é conceder crédito: o limite e o prazo são decisão do hotel.">
            <Grid cols={3}>
              <Field label="Forma de cobrança" required>
                <select className="field" value={e.formaCobranca} onChange={(ev) => set({ formaCobranca: ev.target.value as Empresa['formaCobranca'] })}>{FORMAS_COBRANCA.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
              </Field>
              <Field label="Ciclo de faturamento" required>
                <select className="field" value={e.ciclo} onChange={(ev) => set({ ciclo: ev.target.value as Empresa['ciclo'] })}>{CICLOS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
              </Field>
              <Field label="Limite de crédito (R$)" hint="Em aberto acima disso, o sistema avisa"><input className="field tnum" type="number" min={0} value={e.limiteCredito || ''} onChange={(ev) => set({ limiteCredito: Number(ev.target.value) })} /></Field>
              <Field label="Dia de fechamento"><input className="field tnum" type="number" min={1} max={31} disabled={e.ciclo !== 'MENSAL'} value={e.diaFechamento} onChange={(ev) => set({ diaFechamento: Number(ev.target.value) })} /></Field>
              <Field label="Vencimento (dias após emissão)"><input className="field tnum" type="number" min={0} value={e.prazoVencimentoDias} onChange={(ev) => set({ prazoVencimentoDias: Number(ev.target.value) })} /></Field>
              <Field label="Situação">
                <select className="field" value={e.status} onChange={(ev) => set({ status: ev.target.value as Empresa['status'] })}><option value="ATIVA">Ativa</option><option value="BLOQUEADA">Bloqueada (inadimplente)</option></select>
              </Field>
              <Field label="Início do contrato"><input className="field" type="date" value={e.contratoInicio} onChange={(ev) => set({ contratoInicio: ev.target.value })} /></Field>
              <Field label="Fim do contrato" hint="Vazio = indeterminado"><input className="field" type="date" value={e.contratoFim} onChange={(ev) => set({ contratoFim: ev.target.value })} /></Field>
            </Grid>
            <Check checked={e.cafeIncluso} onChange={(v) => set({ cafeIncluso: v })} label="Café da manhã incluso na diária" />
          </Section></fieldset>

          <fieldset disabled={somenteLeitura}><Section tour="empresa-tarifas" title="Tarifa negociada" desc="Por tipo de quarto. Em branco, vale a tarifa de balcão.">
            <Grid cols={3}>
              {TIPOS_QUARTO.map((t) => {
                const balcao = db.acomodacoes.find((a) => a.tipo === t.id)?.tarifaBalcao
                return (
                  <Field key={t.id} label={t.label} hint={balcao ? `Balcão: ${brl(balcao)}` : undefined}>
                    <input className="field tnum" type="number" min={0} placeholder="—" value={e.tarifas[t.id] ?? ''} onChange={(ev) => set({ tarifas: { ...e.tarifas, [t.id]: ev.target.value === '' ? undefined : Number(ev.target.value) } })} />
                  </Field>
                )
              })}
            </Grid>
          </Section></fieldset>

          <div className="flex justify-end"><Button size="lg" onClick={salvar} disabled={somenteLeitura || (!alterado && !novo)}>{novo ? 'Cadastrar empresa' : 'Salvar'}</Button></div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <div data-tour="empresa-faturar" className="rounded-lg border border-line bg-white p-5 shadow-card">
            <p className="eyebrow mb-2 text-graphite">Pronta para faturar?</p>
            {faltando.length ? (
              <>
                <Badge tone="ambar"><AlertTriangle size={12} /> Faltam {faltando.length}</Badge>
                <ul className="mt-3 space-y-1 text-caption text-ink-2">{faltando.map((f) => <li key={f}>• {f}</li>)}</ul>
              </>
            ) : <Badge tone="mata"><CheckCircle2 size={12} /> Dados de NF completos</Badge>}
          </div>
          {!novo && (
            <div className="rounded-lg border border-line bg-white p-5 shadow-card">
              <p className="eyebrow mb-1 text-graphite">Funcionários · {funcionarios.filter((f) => f.v.ativo).length}</p>
              <p className="mb-3 text-caption text-muted">A empresa cadastra pelo portal; a equipe do hotel também pode administrar os vínculos.</p>
              <Link className="mb-3 block text-caption font-bold text-brand-ink" to={`/cadastros/funcionarios?empresa=${e.id}`}>Ver na aba Funcionários</Link>
              <ul className="mb-3 space-y-2">
                {funcionarios.map(({ v, h }) => {
                  const f = nivelFicha(h)
                  return (
                    <li key={v.id}>
                      <Link to={`/cadastros/hospedes/${h.id}`} className="flex items-center justify-between gap-2 text-caption hover:text-brand-ink">
                        <span className={v.ativo ? 'font-semibold' : 'text-muted line-through'}>{h.nome}</span>
                        {f.faltam ? <Badge tone="ambar">falta {f.faltam}</Badge> : <Badge tone="mata">ok</Badge>}
                      </Link>
                    </li>
                  )
                })}
              </ul>
              <Button size="sm" variant="secondary" className="w-full" icon={<Copy size={15} />} onClick={() => { navigator.clipboard?.writeText(portal); toast('Link do portal copiado.') }}>Copiar link do portal</Button>
            </div>
          )}
        </aside>
      </div>
    </>
  )
}
