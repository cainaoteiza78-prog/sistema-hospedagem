import { BedDouble, Camera, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, Card, Check, Field, Grid, Modal, PageHeader, cx, useToast } from '../components/ui'
import { COMODIDADES, TIPOS_QUARTO, nomeTipo } from '../data/dominios'
import { acomodacaoVazia, useDB } from '../data/store'
import type { Acomodacao } from '../data/types'
import { MAX_FOTOS_QUARTO, erroQuarto, quartosDaFaixa, reduzirFoto, urlFotoQuarto } from '../lib/quartos-cadastro'
import { brl, uid } from '../lib/br'

const STATUS_LABEL: Record<Acomodacao['status'], string> = { DISPONIVEL: 'Disponível', LIMPEZA: 'Em limpeza', MANUTENCAO: 'Em manutenção' }

export function Acomodacoes() {
  const { db } = useDB()
  const [lote,setLote] = useState(false)
  const [edit, setEdit] = useState<Acomodacao | null>(null)
  const lista = [...db.acomodacoes].sort((a, b) => a.numero.localeCompare(b.numero, 'pt', { numeric: true }))
  const leitos = lista.filter((a) => a.ativo).reduce((s, a) => s + a.capacidade, 0)

  return (
    <>
      <PageHeader
        eyebrow="Cadastros"
        title="Quartos"
        desc={`${lista.filter((a) => a.ativo).length} quartos ativos · ${leitos} leitos`}
        actions={<><Button variant="secondary" onClick={()=>{setLote(true);setEdit(acomodacaoVazia())}}>Cadastrar vários de uma vez</Button><Button icon={<Plus size={18} />} onClick={() => {setLote(false);setEdit(acomodacaoVazia())}}>Novo quarto</Button></>}
      />
      <Card tour="tabela-quartos" pad={false} className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-caption">
          <thead className="border-b border-line bg-surface text-micro font-bold tracking-wide text-muted uppercase">
            <tr><th className="px-5 py-3">Quarto</th><th className="px-3">Tipo</th><th className="px-3">Camas</th><th className="px-3">Comodidades</th><th className="px-3 text-right">Balcão</th><th className="px-5">Situação</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lista.map((a) => (
              <tr key={a.id} onClick={() => {setLote(false);setEdit(a)}} className={cx('cursor-pointer hover:bg-brand-50/60', !a.ativo && 'opacity-50')}>
                <td className="px-5 py-3">{a.fotos?.[0] && <img src={urlFotoQuarto(a.fotos[0])} alt="" loading="lazy" className="mr-3 inline-block h-10 w-14 rounded border border-line object-cover align-middle" />}<span className="text-section tnum">{a.numero}</span>{a.nome&&<span className="ml-2 font-semibold">{a.nome}</span>}<span className="block text-micro text-muted">{[a.bloco,...Object.entries(a.extras??{}).map(([k,v])=>`${k}: ${v}`)].filter(Boolean).join(' · ')}</span></td>
                <td className="px-3">{nomeTipo(a.tipo)} · {a.capacidade}p</td>
                <td className="px-3">{[a.camasCasal && `${a.camasCasal} casal`, a.camasSolteiro && `${a.camasSolteiro} solt.`].filter(Boolean).join(' + ')}</td>
                <td className="max-w-72 px-3"><span className="line-clamp-1 text-muted">{a.comodidades.join(', ')}</span></td>
                <td className="px-3 text-right font-bold tnum">{brl(a.tarifaBalcao)}</td>
                <td className="px-5">{!a.ativo ? <Badge>Inativo</Badge> : <Badge tone={a.status === 'DISPONIVEL' ? 'mata' : a.status === 'LIMPEZA' ? 'ambar' : 'graphite'}>{STATUS_LABEL[a.status]}</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {edit && <QuartoForm lote={lote} inicial={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function QuartoForm({ inicial, onClose, lote=false }: { inicial: Acomodacao; onClose: () => void; lote?: boolean }) {
  const { db, sessao, modo, salvarAcomodacao, removerAcomodacao, acomodacoesEmLote, enviarFotoQuarto, removerFotoQuarto } = useDB()
  // Fotos enviadas nesta edição (apagadas se cancelar) e fotos já salvas que a pessoa tirou (apagadas só depois de salvar).
  const [novas, setNovas] = useState<string[]>([]), [removidas, setRemovidas] = useState<string[]>([]), [enviandoFotos, setEnviandoFotos] = useState(false)
  const podeExcluir = modo === 'demo' || sessao?.papel === 'GERENTE'
  const [novaInfo, setNovaInfo] = useState(''), [novaComodidade, setNovaComodidade] = useState('')
  const toast = useToast()
  const [a, setA] = useState(inicial)
  const [inicio,setInicio]=useState(''),[fim,setFim]=useState(''),[previa,setPrevia]=useState<Acomodacao[]>([]),[ocupado,setOcupado]=useState(false)
  const set = (p: Partial<Acomodacao>) => {setPrevia([]);setA((x) => ({ ...x, ...p }))}
  const existe = db.acomodacoes.some((x) => x.id === a.id)
  const numeroRepetido = db.acomodacoes.some((x) => x.id !== a.id && x.numero.trim() === a.numero.trim())
  const temHistorico = db.estadias.some((e) => e.acomodacaoId === a.id)
  const blocos = [...new Set(db.acomodacoes.map((x) => x.bloco).filter(Boolean))]
  // Informações e comodidades criadas em qualquer quarto aparecem em todos (a equipe cria novas aqui mesmo).
  const extras = a.extras ?? {}
  const infos = [...new Set(['Banheiros', ...db.acomodacoes.flatMap((x) => Object.keys(x.extras ?? {})), ...Object.keys(extras)])]
  const comodidades = [...new Set([...COMODIDADES, ...db.acomodacoes.flatMap((x) => x.comodidades), ...a.comodidades])]
  const setExtra = (k: string, v: string) => set({ extras: { ...extras, [k]: v } })
  function adicionarInfo() { const k = novaInfo.trim().replace(/\s+/g, ' ').slice(0, 40); if (!k) return; if (infos.some((x) => x.toLowerCase() === k.toLowerCase())) { toast('Essa informação já existe.'); return } setExtra(k, extras[k] ?? ''); setNovaInfo('') }
  function adicionarComodidade() { const c = novaComodidade.trim().replace(/\s+/g, ' ').slice(0, 40); if (!c) return; if (!a.comodidades.includes(c)) set({ comodidades: [...a.comodidades, c] }); setNovaComodidade('') }

  async function salvar() {
    const erro=erroQuarto({...a,numero:lote?'modelo':a.numero})
    if(erro)return toast(erro,'erro')
    if(lote) {
      if(!previa.length) {
        const quartos=quartosDaFaixa(inicio,fim,a)
        if(!quartos.length)return toast('Informe uma faixa crescente de até 100 quartos.','erro')
        const repetidos=quartos.filter(q=>db.acomodacoes.some(x=>x.numero.trim()===q.numero))
        if(repetidos.length)return toast('Número já usado: '+repetidos.map(q=>q.numero).join(', ')+'. Nenhum quarto foi cadastrado.','erro')
        setPrevia(quartos);return
      }
      setOcupado(true);try{if(await acomodacoesEmLote(previa)){toast(`${previa.length} quartos cadastrados.`);onClose()}}finally{setOcupado(false)}
      return
    }
    if (numeroRepetido) return toast('Já existe um quarto com esse número.')
    if (!await salvarAcomodacao(a)) return
    for (const f of removidas) void removerFotoQuarto(f)
    toast(`Quarto ${a.numero} salvo.`)
    onClose()
  }
  function fechar() { for (const f of novas) void removerFotoQuarto(f); onClose() }
  async function adicionarFotos(arquivos: FileList | null) {
    const lista = [...(arquivos ?? [])], vagas = MAX_FOTOS_QUARTO - (a.fotos?.length ?? 0)
    if (!lista.length) return
    if (lista.length > vagas) toast(`Cada quarto aceita até ${MAX_FOTOS_QUARTO} fotos. ${vagas > 0 ? `Vou enviar só as ${vagas} primeiras.` : ''}`, 'erro')
    setEnviandoFotos(true)
    try {
      for (const arquivo of lista.slice(0, Math.max(0, vagas))) {
        let foto: Blob
        try { foto = await reduzirFoto(arquivo) } catch (e) { toast((e as Error).message || 'Não foi possível ler a foto.', 'erro'); continue }
        const caminho = await enviarFotoQuarto(a.id, foto)
        if (!caminho) break
        setNovas((x) => [...x, caminho]); setA((x) => ({ ...x, fotos: [...(x.fotos ?? []), caminho] }))
      }
    } finally { setEnviandoFotos(false) }
  }
  // Remove pela posição: na demo duas fotos iguais têm o mesmo conteúdo.
  function tirarFoto(i: number) {
    const f = (a.fotos ?? [])[i]; if (f === undefined) return
    setA((x) => ({ ...x, fotos: (x.fotos ?? []).filter((_, j) => j !== i) }))
    const k = novas.indexOf(f)
    if (k >= 0) { setNovas((x) => x.filter((_, j) => j !== k)); if (!(a.fotos ?? []).some((y, j) => j !== i && y === f)) void removerFotoQuarto(f) } else setRemovidas((x) => [...x, f])
  }

  return (
    <Modal
      open
      wide
      onClose={fechar}
      title={lote?'Cadastrar vários quartos':existe ? `Quarto ${a.numero}` : 'Novo quarto'}
      footer={<>
        {existe && !temHistorico && podeExcluir && <Button variant="danger" className="mr-auto" icon={<Trash2 size={15} />} onClick={async () => { if (await removerAcomodacao(a.id)) onClose() }}>Excluir</Button>}
        <Button variant="secondary" onClick={fechar}>Cancelar</Button>
        {existe&&!lote&&<Button variant="secondary" onClick={()=>{setPrevia([]);setNovas([]);setRemovidas([]);setA({...a,id:uid(),numero:'',status:'DISPONIVEL',fotos:[]})}}>Duplicar quarto</Button>}
        <Button disabled={ocupado||enviandoFotos} onClick={salvar}>{lote?(previa.length?`Confirmar cadastro de ${previa.length} quartos`:'Ver prévia'):'Salvar'}</Button>
      </>}
    >
      <div className="space-y-4">
        {lote&&<Grid><Field label="Do número"><input className="field" inputMode="numeric" placeholder="01" value={inicio} onChange={e=>{setInicio(e.target.value);setPrevia([])}} /></Field><Field label="Até o número"><input className="field" inputMode="numeric" placeholder="06" value={fim} onChange={e=>{setFim(e.target.value);setPrevia([])}} /></Field></Grid>}
        {previa.length>0&&<div data-tour="quartos-previa" className="rounded bg-brand-50 p-4"><p className="font-bold">Confira antes de cadastrar</p><p className="text-caption">Quartos: {previa.map(q=>q.numero).join(', ')} · {nomeTipo(a.tipo)} · {a.capacidade} pessoas · {brl(a.tarifaBalcao)} por diária. Todos serão cadastrados juntos.</p></div>}
        {temHistorico&&<p className="text-caption text-muted">Este quarto tem histórico. Desmarque Quarto ativo para desativar; ele não pode ser excluído.</p>}
        <Grid cols={4}>
          <Field className={lote?'hidden':undefined} label="Número" required error={numeroRepetido ? 'Número já usado' : undefined}><input className="field tnum" value={a.numero} onChange={(e) => set({ numero: e.target.value })} /></Field>
          <Field label="Nome do quarto" hint="Opcional. Ex.: Suíte Serra"><input className="field" maxLength={80} value={a.nome ?? ''} onChange={(e) => set({ nome: e.target.value })} /></Field>
          <Field label="Bloco / andar">
            <input className="field" list="blocos" value={a.bloco} onChange={(e) => set({ bloco: e.target.value })} />
            <datalist id="blocos">{blocos.map((b) => <option key={b} value={b} />)}</datalist>
          </Field>
          <Field label="Tipo" required>
            <select className="field" value={a.tipo} onChange={(e) => set({ tipo: e.target.value as Acomodacao['tipo'] })}>{TIPOS_QUARTO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
          </Field>
          <Field label="Diária balcão (R$)" required><input className="field tnum" type="number" min={0.01} step="0.01" value={a.tarifaBalcao || ''} onChange={(e) => set({ tarifaBalcao: Number(e.target.value) })} /></Field>
          <Field label="Capacidade (pessoas)" required><input className="field tnum" type="number" min={1} value={a.capacidade} onChange={(e) => set({ capacidade: Number(e.target.value) })} /></Field>
          <Field label="Camas de casal"><input className="field tnum" type="number" min={0} value={a.camasCasal} onChange={(e) => set({ camasCasal: Number(e.target.value) })} /></Field>
          <Field label="Camas de solteiro"><input className="field tnum" type="number" min={0} value={a.camasSolteiro} onChange={(e) => set({ camasSolteiro: Number(e.target.value) })} /></Field>

        </Grid>
        {a.camasCasal * 2 + a.camasSolteiro < a.capacidade && <p className="text-micro font-semibold text-ambar">As camas cadastradas acomodam menos pessoas que a capacidade.</p>}
        <div>
          <p className="mb-2 text-caption font-semibold text-ink-2">Comodidades</p>
          <div className="flex flex-wrap gap-2">
            {comodidades.map((c) => {
              const on = a.comodidades.includes(c)
              return (
                <button key={c} type="button" aria-pressed={on} onClick={() => set({ comodidades: on ? a.comodidades.filter((x) => x !== c) : [...a.comodidades, c] })}
                  className={cx('rounded-full border px-3 py-1.5 text-caption font-semibold', on ? 'border-brand bg-brand-soft text-ink' : 'border-line bg-white text-muted hover:border-brand/50')}>
                  {c}
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Outra comodidade" className="min-w-52 flex-1"><input className="field" maxLength={40} placeholder="Ex.: Cofre, Varanda" value={novaComodidade} onChange={(e) => setNovaComodidade(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarComodidade() } }} /></Field>
          <Button variant="secondary" icon={<Plus size={16} />} onClick={adicionarComodidade} disabled={!novaComodidade.trim()}>Adicionar comodidade</Button>
        </div>
        <div data-tour="quarto-informacoes">
          <p className="mb-2 text-caption font-semibold text-ink-2">Outras informações</p>
          <Grid cols={4}>
            {infos.map((k) => <Field key={k} label={k}><input className="field" maxLength={120} value={extras[k] ?? ''} onChange={(e) => setExtra(k, e.target.value)} /></Field>)}
          </Grid>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <Field label="Nova informação" className="min-w-52 flex-1"><input className="field" maxLength={40} placeholder="Ex.: Vista, Andar, Tipo de chuveiro" value={novaInfo} onChange={(e) => setNovaInfo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarInfo() } }} /></Field>
            <Button variant="secondary" icon={<Plus size={16} />} onClick={adicionarInfo} disabled={!novaInfo.trim()}>Criar informação</Button>
          </div>
        </div>
        {!lote && <div data-tour="quarto-fotos">
          <p className="mb-2 text-caption font-semibold text-ink-2">Fotos <span className="font-normal text-muted">({a.fotos?.length ?? 0} de {MAX_FOTOS_QUARTO})</span></p>
          <div className="flex flex-wrap gap-2">
            {(a.fotos ?? []).map((f, i) => <div key={`${i}-${f.slice(-24)}`} className="relative">
              <img src={urlFotoQuarto(f)} alt={`Foto ${i + 1} do quarto`} className="h-24 w-32 rounded-md border border-line object-cover" />
              <button type="button" aria-label={`Remover foto ${i + 1}`} onClick={() => tirarFoto(i)} className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-ink/80 text-white hover:bg-danger"><X size={14} /></button>
            </div>)}
            {(a.fotos?.length ?? 0) < MAX_FOTOS_QUARTO && <label className={cx('grid h-24 w-32 cursor-pointer place-items-center rounded-md border-2 border-dashed border-line text-center text-caption text-muted hover:border-brand', enviandoFotos && 'pointer-events-none opacity-60')}>
              <span className="flex flex-col items-center gap-1"><Camera size={20} />{enviandoFotos ? 'Enviando…' : 'Adicionar fotos'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="sr-only" aria-label="Adicionar fotos do quarto" disabled={enviandoFotos} onChange={(e) => { void adicionarFotos(e.target.files); e.target.value = '' }} />
            </label>}
          </div>
        </div>}
        <Field label="Observações" hint="Aparece para a recepção (ex.: janela para a rodovia, chuveiro trocado em set/26)"><textarea className="field min-h-18" value={a.observacoes} onChange={(e) => set({ observacoes: e.target.value })} /></Field>
        <Check checked={a.ativo} onChange={(v) => set({ ativo: v })} label="Quarto ativo" desc="Inativos somem do mapa, mas o histórico fica." />
        <p className="flex items-center gap-2 text-micro text-muted"><BedDouble size={14} /> Fotos e descrição para venda online entram na fase do site de reservas.</p>
      </div>
    </Modal>
  )
}
