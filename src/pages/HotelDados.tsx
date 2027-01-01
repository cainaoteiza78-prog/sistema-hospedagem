import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, Search } from 'lucide-react'
import { useState } from 'react'
import { EnderecoFields } from '../components/EnderecoFields'
import { Badge, Button, Card, Field, Grid, PageHeader, Section, useToast } from '../components/ui'
import { REGIMES } from '../data/dominios'
import { useDB } from '../data/store'
import type { Hotel } from '../data/types'
import { buscarCnpj, cnpjValido, digits, maskCnpj, maskFone } from '../lib/br'

export function HotelDados() {
  const { db, modo, salvarHotel, restaurar, confirmarHotelCadastro } = useDB()
  const toast = useToast()
  const [h, setH] = useState<Hotel>(db.hotel)
  const [buscando, setBuscando] = useState(false)
  const set = (p: Partial<Hotel>) => setH((x) => ({ ...x, ...p }))
  const alterado = JSON.stringify(db.hotel) !== JSON.stringify(h)

  const faltaNfse = [
    !cnpjValido(h.cnpj) && 'CNPJ',
    !h.razaoSocial.trim() && 'Razão social',
    !h.inscricaoMunicipal.trim() && 'Inscrição municipal',
    !h.aliquotaIss && h.regime !== 'SIMPLES' && h.regime !== 'MEI' && 'Alíquota de ISS',
    !/^\d{7}$/.test(h.endereco.cidadeIbge) && 'Município (IBGE)',
    !h.certificadoA1 && 'Certificado digital A1',
  ].filter(Boolean) as string[]
  const faltaFnrh = [!h.cadastur.trim() && 'Nº do Cadastur', !cnpjValido(h.cnpj) && 'CNPJ'].filter(Boolean) as string[]

  async function consultar() {
    setBuscando(true)
    const r = await buscarCnpj(h.cnpj)
    setBuscando(false)
    if (!r) return toast('CNPJ não encontrado na Receita.')
    setH((x) => ({
      ...x,
      razaoSocial: r.razaoSocial || x.razaoSocial,
      nomeFantasia: r.nomeFantasia || x.nomeFantasia,
      telefone: x.telefone || r.telefone,
      email: x.email || r.email,
      regime: r.simples === true ? 'SIMPLES' : x.regime,
      cnae: r.cnae ? `${r.cnae.slice(0, 4)}-${r.cnae.slice(4, 5)}/${r.cnae.slice(5)}` : x.cnae,
      endereco: { cep: r.cep, logradouro: r.logradouro, numero: r.numero, complemento: r.complemento, bairro: r.bairro, cidade: r.cidade, uf: r.uf, cidadeIbge: r.ibge },
    }))
    toast('Dados da Receita preenchidos.')
  }

  return (
    <>
      <PageHeader
        eyebrow="Configuração"
        title="Dados do hotel"
        desc="O hotel é o prestador na nota fiscal de serviço (NFS-e) e o responsável pelo registro dos hóspedes na FNRH."
        actions={<Button disabled={!alterado} onClick={async () => { if (await salvarHotel(h)) toast('Dados do hotel salvos.') }}>Salvar</Button>}
      />

      {modo==='real'&&!db.hotel.cadastroConferidoEm&&<Card className="mb-5"><p className="mb-3 text-caption">Confira os dados abaixo e salve as alterações antes de confirmar.</p><Button disabled={alterado} onClick={async()=>{if(await confirmarHotelCadastro())toast('Dados do hotel conferidos.')}}>Confirmar dados conferidos</Button></Card>}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-5">
          <Section title="Empresa (prestador)">
            <Grid cols={3}>
              <Field label="CNPJ" required error={digits(h.cnpj).length === 14 && !cnpjValido(h.cnpj) ? 'CNPJ inválido' : undefined}>
                <div className="flex gap-2">
                  <input className="field tnum" value={h.cnpj} onChange={(e) => set({ cnpj: maskCnpj(e.target.value) })} placeholder="00.000.000/0000-00" />
                  <Button variant="secondary" className="shrink-0 px-3" disabled={!cnpjValido(h.cnpj) || buscando} onClick={consultar} aria-label="Buscar na Receita">
                    {buscando ? <Loader2 size={17} className="animate-spin" /> : <Search size={17} />}
                  </Button>
                </div>
              </Field>
              <Field label="Razão social" required className="sm:col-span-2"><input className="field" value={h.razaoSocial} onChange={(e) => set({ razaoSocial: e.target.value })} /></Field>
              <Field label="Nome fantasia"><input className="field" value={h.nomeFantasia} onChange={(e) => set({ nomeFantasia: e.target.value })} /></Field>
              <Field label="Inscrição municipal" required hint="Prefeitura de Piedade"><input className="field tnum" value={h.inscricaoMunicipal} onChange={(e) => set({ inscricaoMunicipal: e.target.value })} /></Field>
              <Field label="Inscrição estadual" hint="Restaurante/conveniência (NF-e de produto)"><input className="field tnum" value={h.inscricaoEstadual} onChange={(e) => set({ inscricaoEstadual: e.target.value })} /></Field>
              <Field label="Regime tributário" required>
                <select className="field" value={h.regime} onChange={(e) => set({ regime: e.target.value as Hotel['regime'] })}>{REGIMES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
              </Field>
              <Field label="CNAE da hospedagem" hint="5510-8/01 = hotéis"><input className="field tnum" value={h.cnae} onChange={(e) => set({ cnae: e.target.value })} /></Field>
              <Field label="Telefone"><input className="field tnum" value={h.telefone} onChange={(e) => set({ telefone: maskFone(e.target.value) })} /></Field>
              <Field label="E-mail"><input className="field" type="email" value={h.email} onChange={(e) => set({ email: e.target.value })} /></Field>
              <Field label="Site / Instagram" className="sm:col-span-2"><input className="field" value={h.site} onChange={(e) => set({ site: e.target.value })} /></Field>
            </Grid>
            <EnderecoFields required value={h.endereco} onChange={(endereco) => set({ endereco })} />
          </Section>

          <Section title="Nota fiscal de serviço (NFS-e)" desc="Piedade/SP emite pelo padrão nacional (DPS). Confirme alíquota e códigos com o contador.">
            <Grid cols={3}>
              <Field label="Item LC 116/2003" hint="09.01 — hospedagem em hotéis"><input className="field tnum" value={h.itemLc116} onChange={(e) => set({ itemLc116: e.target.value })} /></Field>
              <Field label="Cód. tributação nacional" hint="090101"><input className="field tnum" value={h.codTributacaoNacional} onChange={(e) => set({ codTributacaoNacional: digits(e.target.value) })} /></Field>
              <Field label="Código NBS" hint="Confirmar com o contador"><input className="field tnum" value={h.codNbs} onChange={(e) => set({ codNbs: e.target.value })} /></Field>
              <Field label="Alíquota ISS (%)" hint={h.regime === 'SIMPLES' || h.regime === 'MEI' ? 'No Simples vem da faixa do DAS' : 'Alíquota do município'}><input className="field tnum" inputMode="decimal" value={h.aliquotaIss} onChange={(e) => set({ aliquotaIss: e.target.value })} /></Field>
              <Field label="Tributos do Simples (%)"><input className="field tnum" inputMode="decimal" value={h.percentualTributosSimples??'2.01'} onChange={e=>set({percentualTributosSimples:e.target.value})} /></Field>
              <Field label="Série da DPS"><input className="field tnum" value={h.serieDps} onChange={(e) => set({ serieDps: digits(e.target.value) })} /></Field>
              <Field label="Próximo nº da DPS"><input className="field tnum" value={h.proximoNumeroDps} onChange={(e) => set({ proximoNumeroDps: digits(e.target.value) })} /></Field>
              <Field label="Ambiente">
                <select className="field" value={h.ambienteNfse} onChange={(e) => set({ ambienteNfse: e.target.value as Hotel['ambienteNfse'] })}><option value="HOMOLOGACAO">Homologação (testes)</option><option value="PRODUCAO">Produção</option></select>
              </Field>
              <Field label="Certificado digital A1" className="sm:col-span-2" hint="Arquivo .pfx + senha. No MVP só registramos se existe; o arquivo vai para cofre no servidor.">
                <select className="field" value={h.certificadoA1} onChange={(e) => set({ certificadoA1: e.target.value })}>
                  <option value="">Ainda não temos</option>
                  <option value="PENDENTE_ENVIO">Temos — falta enviar</option>
                  <option value="INSTALADO">Instalado</option>
                </select>
              </Field>
            </Grid>
            <Grid>
              <Field label="Contador (nome)"><input className="field" value={h.contadorNome} onChange={(e) => set({ contadorNome: e.target.value })} /></Field>
              <Field label="Contador (e-mail)" hint="Recebe cópia do XML das notas"><input className="field" type="email" value={h.contadorEmail} onChange={(e) => set({ contadorEmail: e.target.value })} /></Field>
            </Grid>
          </Section>

          <Section title="Registro de hóspedes (FNRH Digital)" desc="A chave de API é gratuita, emitida em nome do hotel — exige Cadastur ativo.">
            <Grid cols={3}>
              <Field label="Nº do Cadastur" required><input className="field tnum" value={h.cadastur} onChange={(e) => set({ cadastur: e.target.value })} /></Field>
              <Field label="Validade do Cadastur"><input className="field" type="date" value={h.cadasturValidade} onChange={(e) => set({ cadasturValidade: e.target.value })} /></Field>
              <Field label="Chave da API SNRHos" hint="Entra no servidor, nunca no navegador"><input className="field" disabled placeholder="configurada no backend" /></Field>
            </Grid>
          </Section>

          <Section title="Recebimento e operação">
            <Grid cols={4}>
              <Field label="Banco"><input className="field" value={h.banco} onChange={(e) => set({ banco: e.target.value })} /></Field>
              <Field label="Agência"><input className="field tnum" value={h.agencia} onChange={(e) => set({ agencia: e.target.value })} /></Field>
              <Field label="Conta"><input className="field tnum" value={h.conta} onChange={(e) => set({ conta: e.target.value })} /></Field>
              <Field label="Chave Pix"><input className="field" value={h.chavePix} onChange={(e) => set({ chavePix: e.target.value })} /></Field>
              <Field label="Horário de check-in"><input className="field tnum" type="time" value={h.horarioCheckin} onChange={(e) => set({ horarioCheckin: e.target.value })} /></Field>
              <Field label="Horário de check-out"><input className="field tnum" type="time" value={h.horarioCheckout} onChange={(e) => set({ horarioCheckout: e.target.value })} /></Field>
            </Grid>
          </Section>
          <Field label="WhatsApp do parceiro emissor"><input className="field" value={h.emissorTelefone} onChange={(e) => set({ emissorTelefone: maskFone(e.target.value) })} /></Field>
          <div className="flex justify-end"><Button size="lg" disabled={!alterado} onClick={async () => { if (await salvarHotel(h)) toast('Dados do hotel salvos.') }}>Salvar</Button></div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <div data-tour="pendencias-hotel" className="space-y-4">
          <Card>
            <p className="eyebrow mb-2 text-graphite">Emitir NFS-e</p>
            {faltaNfse.length ? <><Badge tone="ambar"><AlertTriangle size={12} /> Faltam {faltaNfse.length}</Badge><ul className="mt-3 space-y-1 text-caption text-ink-2">{faltaNfse.map((f) => <li key={f}>• {f}</li>)}</ul></> : <Badge tone="mata"><CheckCircle2 size={12} /> Pronto</Badge>}
          </Card>
          <Card>
            <p className="eyebrow mb-2 text-graphite">Enviar à FNRH</p>
            {faltaFnrh.length ? <><Badge tone="ambar"><AlertTriangle size={12} /> Faltam {faltaFnrh.length}</Badge><ul className="mt-3 space-y-1 text-caption text-ink-2">{faltaFnrh.map((f) => <li key={f}>• {f}</li>)}</ul></> : <Badge tone="mata"><CheckCircle2 size={12} /> Pronto</Badge>}
          </Card>
          </div>
          {modo === 'demo' && <Card tour="restaurar-demo">
            <p className="eyebrow mb-1 text-graphite">Demonstração</p>
            <p className="mb-3 text-caption text-muted">Os dados ficam só neste navegador. Volte ao exemplo inicial quando quiser.</p>
            <Button size="sm" variant="secondary" className="w-full" icon={<RotateCcw size={15} />} onClick={async () => { if (confirm('Apagar tudo o que foi cadastrado e voltar aos dados de exemplo?')) { if (await restaurar()) location.reload() } }}>Restaurar dados de exemplo</Button>
          </Card>}
        </aside>
      </div>
    </>
  )
}
