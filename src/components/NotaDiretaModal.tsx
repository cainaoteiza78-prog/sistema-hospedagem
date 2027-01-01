import { FileUp, Loader2, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDB } from '../data/store'
import type { Endereco, SnapshotNota } from '../data/types'
import { brl, buscarCnpj, cnpjValido, dataBR, digits, hojeISO, maskCnpj } from '../lib/br'
import type { CartaoCnpj } from '../lib/anexos-nota'
import { diasInclusivos, valorLinha, type LinhaDireta, type NotaDiretaDados } from '../lib/nota-direta'
import { EnderecoFields } from './EnderecoFields'
import { Button, Field, Modal, useToast } from './ui'

type Linha = { de: string; ate: string; hospedes: string; diaria: string; dias: string }
const vazioEnd: Endereco = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', cidadeIbge: '', uf: '' }
const linhaNova = (base?: Linha): Linha => base ? { ...base, hospedes: '1' } : { de: '', ate: '', hospedes: '1', diaria: '', dias: '' }
const numero = (v: string) => Number(v.replace(/\./g, '').replace(',', '.'))
const converter = (l: Linha): LinhaDireta => ({ de: l.de, ate: l.ate, hospedes: Math.trunc(numero(l.hospedes)), diaria: numero(l.diaria), dias: Math.trunc(numero(l.dias)) })

/** Nota sem estadias: o hotel digita o CNPJ do cliente e as linhas da planilha (período, hóspedes, diária, dias). */
export function NotaDiretaModal({ onClose, onCriada }: { onClose: () => void; onCriada: (cnpj: string) => void }) {
  const { db, solicitarNotaDireta, preverNotaDireta } = useDB(), toast = useToast()
  const [cnpj, setCnpj] = useState(''), [razao, setRazao] = useState(''), [email, setEmail] = useState(''), [telefone, setTelefone] = useState(''), [im, setIm] = useState(''), [fantasia, setFantasia] = useState('')
  const [end, setEnd] = useState<Endereco>(vazioEnd), [buscando, setBuscando] = useState(false), [aviso, setAviso] = useState('')
  const [linhas, setLinhas] = useState<Linha[]>([linhaNova()]), [compra, setCompra] = useState(''), [info, setInfo] = useState(''), [retido, setRetido] = useState(false)
  const [previa, setPrevia] = useState<SnapshotNota | null>(null), [busy, setBusy] = useState(false), busca = useRef(0)
  const [lendo, setLendo] = useState(false), [lidos, setLidos] = useState<{ nome: string; ok: boolean; texto: string }[]>([])

  // Anexos: cartão CNPJ (PDF) preenche o cliente; planilha (Excel/CSV) preenche as linhas. Tudo lido aqui no navegador.
  async function anexar(arquivos: File[]) {
    if (!arquivos.length) return
    setLendo(true); const res: typeof lidos = []
    const { lerCartaoCnpj, lerPlanilha } = await import('../lib/anexos-leitor')
    for (const f of arquivos) {
      try {
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
          const c = await lerCartaoCnpj(f)
          if (!c.cnpj) { res.push({ nome: f.name, ok: false, texto: 'Não achei um CNPJ neste PDF. Ele é o cartão CNPJ da Receita? Se for digitalizado (foto), digite o CNPJ.' }); continue }
          await onCnpj(c.cnpj, c)
          res.push({ nome: f.name, ok: true, texto: `Cartão CNPJ lido: ${maskCnpj(c.cnpj)}.` })
        } else if (/\.(xlsx|csv)$/i.test(f.name)) {
          const p = await lerPlanilha(f)
          if (p.linhas.length) setLinhas(p.linhas)
          const soma = p.linhas.reduce((s, l) => s + (valorLinha(converter(l)) || 0), 0)
          res.push({ nome: f.name, ok: p.linhas.length > 0 && !p.avisos.length, texto: [p.linhas.length ? `Planilha lida: ${p.linhas.length} linha(s), total ${brl(soma)}.` : '', ...p.avisos].filter(Boolean).join(' ') })
        } else if (/\.xls$/i.test(f.name)) res.push({ nome: f.name, ok: false, texto: 'Excel antigo (.xls): abra no Excel e salve como .xlsx, ou preencha à mão.' })
        else if (f.type.startsWith('image/')) res.push({ nome: f.name, ok: false, texto: 'Foto ou print não é lido automaticamente. Envie o arquivo Excel (.xlsx) ou preencha as linhas à mão.' })
        else res.push({ nome: f.name, ok: false, texto: 'Tipo de arquivo não aceito. Use o PDF do cartão CNPJ e a planilha em .xlsx ou .csv.' })
      } catch { res.push({ nome: f.name, ok: false, texto: 'Não consegui ler este arquivo. Confira se ele abre normalmente ou preencha à mão.' }) }
    }
    setLidos(res); setLendo(false)
  }

  async function onCnpj(v: string, cartao?: CartaoCnpj) {
    const m = maskCnpj(v), mudou = digits(m) !== digits(cnpj); setCnpj(m); setAviso('')
    // CNPJ trocado: nada do cliente anterior pode ir para a nota ou para o cadastro novo.
    if (mudou) { setRazao(''); setFantasia(''); setEmail(''); setTelefone(''); setIm(''); setRetido(false); setEnd(vazioEnd); setBuscando(false); busca.current++ }
    if (digits(m).length !== 14) return
    if (!cnpjValido(m)) return setAviso('CNPJ inválido.')
    // Já cadastrada: usa o cadastro do hotel (endereço, e-mail, ISS retido) e não consulta a Receita.
    const ja = db.empresas.find((e) => digits(e.cnpj) === digits(m))
    if (ja) {
      setRazao(ja.razaoSocial); setFantasia(ja.nomeFantasia); setEmail(ja.emailNfe); setTelefone(ja.telefone); setIm(ja.inscricaoMunicipal); setRetido(ja.retemIss)
      setEnd({ ...ja.endereco }); return
    }
    const minha = ++busca.current
    // Com o cartão em mãos, ele completa o que a Receita não trouxer (ou tudo, se ela não responder).
    setBuscando(true); const r = cartao ? await (await import('../lib/anexos-leitor')).empresaDoCartao(cartao) : await buscarCnpj(m)
    if (minha !== busca.current) return // resposta de um CNPJ que já foi trocado
    setBuscando(false)
    if (!r) return setAviso('Não achei este CNPJ na Receita. Preencha os dados à mão.')
    setRazao(r.razaoSocial); setFantasia(r.nomeFantasia); setEmail(r.email); setTelefone(r.telefone)
    setEnd({ cep: r.cep, logradouro: r.logradouro, numero: r.numero, complemento: r.complemento, bairro: r.bairro, cidade: r.cidade, cidadeIbge: r.ibge, uf: r.uf })
    if (r.situacao && r.situacao.toUpperCase() !== 'ATIVA') setAviso(`Situação na Receita: ${r.situacao}.`)
  }
  const setLinha = (i: number, p: Partial<Linha>) => setLinhas((ls) => ls.map((l, j) => {
    if (j !== i) return l
    const n = { ...l, ...p }
    // Dias seguem o período (23 a 29 = 7), mas podem ser trocados à mão.
    if (('de' in p || 'ate' in p) && n.de && n.ate) { const d = diasInclusivos(n.de, n.ate); if (d) n.dias = String(d) }
    return n
  }))

  const dados: NotaDiretaDados = { tomador: { cnpj: digits(cnpj), razao_social: razao, nome_fantasia: fantasia, email, telefone, inscricao_municipal: im, endereco: { cep: digits(end.cep), logradouro: end.logradouro, numero: end.numero, complemento: end.complemento, bairro: end.bairro, cidade: end.cidade, cidade_ibge: end.cidadeIbge, uf: end.uf } }, linhas: linhas.map(converter), pedidoCompra: compra, info, issRetido: retido }
  const cadastrada = digits(cnpj).length === 14 ? db.empresas.find((e) => digits(e.cnpj) === digits(cnpj)) : undefined
  // Sem CNPJ completo não há como ligar a nota à empresa; bloqueada continua na lista porque ainda pode ter hospedagem a faturar.
  const empresas = db.empresas.filter((e) => cnpjValido(e.cnpj)).map((e) => ({ ...e, nome: e.nomeFantasia || e.razaoSocial })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  const total = dados.linhas.reduce((s, l) => s + (Number.isFinite(valorLinha(l)) ? valorLinha(l) : 0), 0)
  const chave = JSON.stringify(dados)
  useEffect(() => { setPrevia(null) }, [chave])

  async function conferir() { setBusy(true); const s = await preverNotaDireta(dados); setBusy(false); if (s) setPrevia(s) }
  async function criar() {
    setBusy(true)
    try { const ok = await solicitarNotaDireta(dados); if (ok) { toast(cadastrada ? 'Pedido criado. Confira e clique em Emitir nota.' : 'Pedido criado e empresa cadastrada. Confira e clique em Emitir nota.'); onCriada(digits(cnpj)) } }
    finally { setBusy(false) }
  }

  return <Modal open wide onClose={onClose} title="Nova nota" footer={<>
    <Button variant="secondary" onClick={onClose}>Voltar</Button>
    {!previa ? <Button disabled={busy || buscando || !total} onClick={conferir}>Conferir nota</Button> : <Button disabled={busy || buscando} onClick={criar}>Criar pedido de nota</Button>}
  </>}>
    <div className="space-y-6">
      <section className="space-y-3 rounded-md border border-dashed border-line p-4">
        <h3 className="eyebrow text-graphite">Arquivos</h3>
        <label className="flex cursor-pointer flex-wrap items-center gap-3">
          <span className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line bg-surface px-4 font-bold">{lendo ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} />}{lendo ? 'Lendo…' : 'Anexar arquivos'}</span>
          <span className="text-caption text-muted">Cartão CNPJ (PDF) e planilha (Excel .xlsx ou .csv). Preenche a nota sozinho; confira antes de emitir.</span>
          <input type="file" multiple className="sr-only" accept=".pdf,.xlsx,.csv,application/pdf" disabled={lendo} onChange={(e) => { const lista = Array.from(e.target.files ?? []); e.target.value = ''; void anexar(lista) }} />
        </label>
        {lidos.length > 0 && <ul className="space-y-1 text-caption" role="status">{lidos.map((l, i) => <li key={i} className={l.ok ? 'text-mata' : 'text-danger'}><b>{l.nome}:</b> {l.texto}</li>)}</ul>}
      </section>
      <section className="space-y-4">
        <h3 className="eyebrow text-graphite">Cliente</h3>
        <div className="grid gap-4 sm:grid-cols-6">
          {empresas.length > 0 && <Field label="Empresa cadastrada" className="sm:col-span-6"><select className="field" value={cadastrada?.id ?? ''} disabled={lendo} onChange={(e) => void onCnpj(empresas.find((x) => x.id === e.target.value)?.cnpj ?? '')}>
            <option value="">Selecione…</option>
            {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome} · {maskCnpj(e.cnpj)}{e.status === 'BLOQUEADA' ? ' (bloqueada)' : ''}</option>)}
          </select></Field>}
          <Field label="CNPJ" required className="sm:col-span-2" error={aviso} hint="Preenche os dados pela Receita">
            <div className="relative"><input className="field tnum" inputMode="numeric" placeholder="00.000.000/0000-00" value={cnpj} onChange={(e) => onCnpj(e.target.value)} />{buscando && <Loader2 size={16} className="absolute top-1/2 right-3 -translate-y-1/2 animate-spin text-muted" />}</div>
          </Field>
          <Field label="Razão social" required className="sm:col-span-4"><input className="field" value={razao} maxLength={150} onChange={(e) => setRazao(e.target.value)} /></Field>
          <Field label="E-mail para a nota" className="sm:col-span-3"><input className="field" type="email" value={email} maxLength={80} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Telefone" className="sm:col-span-2"><input className="field tnum" value={telefone} onChange={(e) => setTelefone(e.target.value)} /></Field>
          <Field label="Inscrição municipal" className="sm:col-span-1"><input className="field tnum" value={im} maxLength={15} onChange={(e) => setIm(e.target.value)} /></Field>
        </div>
        {digits(cnpj).length === 14 && cnpjValido(cnpj) && <p role="status" className="text-caption">{cadastrada ? <>Empresa já cadastrada: <b>{cadastrada.nomeFantasia || cadastrada.razaoSocial}</b>. A nota fica ligada a ela; o cadastro não muda.</> : 'Empresa nova: será cadastrada automaticamente ao criar o pedido.'}</p>}
        <EnderecoFields value={end} onChange={setEnd} required />
      </section>

      <section className="space-y-3">
        <h3 className="eyebrow text-graphite">Hospedagem</h3>
        {linhas.map((l, i) => { const v = valorLinha(converter(l)); return <div key={i} className="grid items-end gap-3 rounded-md border border-line p-3 sm:grid-cols-12">
          <Field label="De" className="sm:col-span-3"><input className="field" type="date" max={hojeISO()} value={l.de} onChange={(e) => setLinha(i, { de: e.target.value })} /></Field>
          <Field label="Até" className="sm:col-span-3"><input className="field" type="date" max={hojeISO()} value={l.ate} onChange={(e) => setLinha(i, { ate: e.target.value })} /></Field>
          <Field label="Hóspedes" className="sm:col-span-2"><input className="field tnum" inputMode="numeric" value={l.hospedes} onChange={(e) => setLinha(i, { hospedes: e.target.value.replace(/\D/g, '') })} /></Field>
          <Field label="Diária (R$)" className="sm:col-span-2"><input className="field tnum" inputMode="decimal" placeholder="0,00" value={l.diaria} onChange={(e) => setLinha(i, { diaria: e.target.value.replace(/[^\d,.]/g, '') })} /></Field>
          <Field label="Dias" className="sm:col-span-2"><input className="field tnum" inputMode="numeric" value={l.dias} onChange={(e) => setLinha(i, { dias: e.target.value.replace(/\D/g, '') })} /></Field>
          <p className="text-caption text-muted sm:col-span-10">Total da linha: <b className="text-graphite tnum">{Number.isFinite(v) && v > 0 ? brl(v) : '—'}</b></p>
          <div className="sm:col-span-2 sm:text-right">{linhas.length > 1 && <Button size="sm" variant="secondary" icon={<Trash2 size={15} />} onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}>Tirar</Button>}</div>
        </div> })}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button size="sm" variant="secondary" icon={<Plus size={15} />} onClick={() => setLinhas((ls) => [...ls, linhaNova(ls.at(-1))])}>Adicionar linha</Button>
          <p className="text-section tnum">Total {brl(total)}</p>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <Field label="Pedido de compra"><input className="field" value={compra} maxLength={60} onChange={(e) => setCompra(e.target.value)} /></Field>
        <Field label="ISS retido pelo cliente"><select className="field" value={retido ? '1' : '0'} onChange={(e) => setRetido(e.target.value === '1')}><option value="0">Não</option><option value="1">Sim</option></select></Field>
        <Field label="Informações complementares" className="sm:col-span-2"><textarea className="field" value={info} maxLength={2000} onChange={(e) => setInfo(e.target.value)} /></Field>
      </section>

      {previa && <dl className="divide-y divide-line rounded-md border border-line px-3">{[['Tomador', `${previa.tomador.nome} · CNPJ ${maskCnpj(previa.tomador.documento)}`], ['Serviço', previa.servico.descricao], ['Competência', dataBR(previa.servico.competencia)], ['Valor', brl(previa.servico.valor_total)], ['ISS retido', previa.servico.iss_retido ? 'Sim' : 'Não']].map(([k, v]) => <div key={k} className="py-2"><dt className="text-micro text-muted">{k}</dt><dd className="text-caption font-semibold whitespace-pre-wrap break-words">{v}</dd></div>)}</dl>}
    </div>
  </Modal>
}
