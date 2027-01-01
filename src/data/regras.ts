import type { DB, Endereco, Estadia, Hospede, SnapshotNota } from './types'
import { brl, cpfValido, cnpjValido, dataBR, digits, idade, noites } from '../lib/br'
import { montarPedido, snapshotPedido } from '../lib/nfse'
import type { NovaReserva } from './repo/contrato'

export interface Pendencia { campo: keyof Hospede | string; label: string }

export function pendenciasFnrh(h: Hospede): Pendencia[] {
  const p: Pendencia[] = []
  const falta = (cond: boolean, campo: string, label: string) => { if (cond) p.push({ campo, label }) }

  falta(!h.nome.trim() || h.nome.trim().split(/\s+/).length < 2, 'nome', 'Nome completo')
  falta(!h.nacionalidade, 'nacionalidade', 'Nacionalidade')
  falta(!h.genero, 'genero', 'Gênero')
  falta(!h.dataNascimento, 'dataNascimento', 'Data de nascimento')
  falta(!h.raca, 'raca', 'Raça/cor')
  falta(!h.deficiencia, 'deficiencia', 'Possui deficiência?')
  falta(h.deficiencia === 'SIM' && !h.tipoDeficiencia, 'tipoDeficiencia', 'Tipo de deficiência')
  if (h.tipoDocumento === 'CPF') falta(!cpfValido(h.numeroDocumento), 'numeroDocumento', 'CPF válido')
  else falta(digits(h.numeroDocumento).length < 5 && h.numeroDocumento.trim().length < 5, 'numeroDocumento', 'Número do passaporte')
  falta(!h.paisResidencia, 'paisResidencia', 'País de residência')
  if (h.paisResidencia === 'BR') {
    falta(!h.endereco.uf, 'endereco.uf', 'UF de residência')
    falta(!/^\d{7}$/.test(h.endereco.cidadeIbge), 'endereco.cidadeIbge', 'Cidade de residência (código IBGE)')
  }
  if (digits(h.endereco.cep)) {
    falta(!h.endereco.logradouro.trim(), 'endereco.logradouro', 'Logradouro')
    falta(!h.endereco.numero.trim(), 'endereco.numero', 'Número do endereço')
    falta(!h.endereco.bairro.trim(), 'endereco.bairro', 'Bairro')
  }
  const anos = idade(h.dataNascimento)
  if (anos !== null && anos < 18) {
    falta(!h.responsavelTipoDoc || !h.responsavelDocumento.trim(), 'responsavelDocumento', 'Documento do responsável (menor de 18)')
  }
  falta(!h.motivoViagem, 'motivoViagem', 'Motivo da viagem')
  falta(!h.meioTransporte, 'meioTransporte', 'Meio de transporte')
  return p
}

export const valorEstadia = (e: Pick<Estadia, 'tarifa' | 'entrada' | 'saida'>) => Math.round(e.tarifa * noites(e.entrada, e.saida) * 100) / 100
export const saldo = (valor: number, pagos: number[]) => Math.round((valor - pagos.reduce((s, v) => s + v, 0)) * 100) / 100
export const dataFechamento = (e: Pick<Estadia,'checkoutEm'|'saida'>) => e.checkoutEm
  ? new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(e.checkoutEm))
  : e.saida
export function aSolicitarNota(db: DB) {
  const ligadas = new Set(db.notas.filter((n) => n.status !== 'CANCELADA').flatMap((n) => n.estadiaIds))
  return db.estadias.filter((e) => e.status === 'FINALIZADA' && !ligadas.has(e.id))
}
export function emAbertoEmpresa(db: DB, id: string) {
  const total = db.estadias.filter((e) => e.empresaId === id && e.status !== 'CANCELADA').reduce((v, e) => v + valorEstadia(e), 0)
  const notas = new Set(db.notas.filter((n) => n.empresaId === id && n.status !== 'CANCELADA').map((n) => n.id))
  return (db.limitesOffline?.credito[id]??0)+saldo(total, db.pagamentos.filter((p) => !p.estornadoEm && p.notaId && notas.has(p.notaId)).map((p) => p.valor))
}
function meses(entrada: string, saida: string) {
  const m = new Map<string, number>()
  for (let dia = new Date(entrada + 'T12:00:00Z'); dia.toISOString().slice(0, 10) < saida; dia.setUTCDate(dia.getUTCDate() + 1)) {
    const mes = dia.toISOString().slice(0, 7)
    m.set(mes, (m.get(mes) ?? 0) + 1)
  }
  return m
}
export function violacoesLimite(db: DB, n: NovaReserva): string[] {
  const emp = db.empresas.find((e) => e.id === n.empresaId)
  if (!emp) return []
  const r: string[] = []
  if (emp.contratoInicio && n.entrada < emp.contratoInicio || emp.contratoFim && n.saida > emp.contratoFim) r.push('Contrato fora da vigência')
  if (emp.limiteCredito > 0 && emAbertoEmpresa(db, emp.id) + valorEstadia({ ...n, tarifa: n.tarifa ?? 0 }) > emp.limiteCredito) r.push('Limite de crédito')
  for (const id of n.hospedeIds) {
    const v = db.vinculos.find((v) => v.empresaId === emp.id && v.hospedeId === id && v.ativo)
    if (!v) continue
    if (v.tetoDiaria > 0 && (n.tarifa ?? 0) > v.tetoDiaria) r.push('Teto de diária')
    if (v.tetoDiariasMes > 0) for (const [mes, qtd] of meses(n.entrada, n.saida)) {
      const atual = db.estadias.filter((e) => e.empresaId === emp.id && e.hospedeIds.includes(id) && e.status !== 'CANCELADA').reduce((s, e) => s + (meses(e.entrada, e.saida).get(mes) ?? 0), 0)
      if (atual + (db.limitesOffline?.diarias[`${emp.id}:${id}:${mes}`]??0) + qtd > v.tetoDiariasMes) { r.push('Teto de diárias no mês'); break }
    }
  }
  return [...new Set(r)]
}
export function montarSnapshotNota(db: DB, estadias: Estadia[], pedidoCompra = '', info = '', agora?: string): SnapshotNota {
  const empresa = db.empresas.find((e) => e.id === estadias[0]?.empresaId) ?? null
  return snapshotPedido(db.hotel, montarPedido(db, empresa, estadias), pedidoCompra, info, agora)
}
export function pendenciasNota(db: DB, estadias: Estadia[], pedidoCompra: string): string[] {
  const h = db.hotel, emp = db.empresas.find((x) => x.id === estadias[0]?.empresaId)
  const p: string[] = []
  const falta = (ok: boolean, label: string) => { if (!ok) p.push(label) }
  falta(digits(h.cnpj).length === 14, 'CNPJ do hotel'); falta(!!h.inscricaoMunicipal.trim(), 'Inscrição municipal do hotel')
  falta(!!h.itemLc116, 'Item LC116'); falta(!!h.codTributacaoNacional, 'Código de tributação nacional'); falta(/^\d{7}$/.test(h.endereco.cidadeIbge), 'Município do hotel')
  if (emp) {
    falta(cnpjValido(emp.cnpj), 'CNPJ da empresa'); falta(!!emp.razaoSocial.trim(), 'Razão social'); falta(!!emp.emailNfe.trim(), 'E-mail da nota')
    const e = emp.endereco
    falta(digits(e.cep).length === 8, 'CEP'); falta(!!e.logradouro.trim(), 'Logradouro'); falta(!!e.numero.trim(), 'Número'); falta(!!e.bairro.trim(), 'Bairro'); falta(/^\d{7}$/.test(e.cidadeIbge), 'Município IBGE'); falta(!!e.uf, 'UF')
    if (emp.exigePedidoCompra) falta(!!pedidoCompra.trim(), 'Pedido de compra')
  } else {
    const pessoa = db.hospedes.find((h) => h.id === estadias[0]?.hospedeIds[0])
    falta(!!pessoa && pessoa.nome.trim().split(/\s+/).length >= 2, 'Nome completo')
    falta(!!pessoa && (pessoa.tipoDocumento === 'CPF' ? cpfValido(pessoa.numeroDocumento) : pessoa.numeroDocumento.trim().length >= 5), 'Documento do titular')
  }
  return p
}
function enderecoTexto(e: Endereco | SnapshotNota['tomador']['endereco']) {
  return [`${e.logradouro}, ${e.numero}${e.complemento ? ' ' + e.complemento : ''}`, e.bairro, `${e.cidade}/${e.uf}`, e.cep ? 'CEP ' + e.cep : ''].filter(Boolean).join(' – ')
}
export function mensagemWhatsApp(n: SnapshotNota | { snapshot: SnapshotNota }, appUrl = ''): string {
  const s = 'snapshot' in n ? n.snapshot : n
  const { prestador: p, tomador: t, servico: v } = s
  return [
    `*Pedido de nota fiscal* · ${p.nome_fantasia}`,
    `Prestador: ${p.razao_social} · CNPJ ${p.cnpj} · IM ${p.inscricao_municipal}`,
    `Competência: ${v.competencia.slice(5, 7)}/${v.competencia.slice(0, 4)} · Valor: ${brl(v.valor_total)}`,
    `ISS retido pelo tomador: ${v.iss_retido ? 'Sim' : 'Não'}`, '', '*Tomador*', t.nome,
    `${t.tipo === 'PJ' ? 'CNPJ' : digits(t.documento).length === 11 ? 'CPF' : 'Passaporte'}: ${t.documento}${t.inscricao_municipal ? ' · IM ' + t.inscricao_municipal : ''}`,
    enderecoTexto(t.endereco), t.email ? `E-mail para a nota: ${t.email}` : '', '',
    `*Serviço* (item ${v.item_lc116} · cód. trib. ${v.cod_tributacao_nacional}${v.cod_nbs ? ' · NBS ' + v.cod_nbs : ''})`,
    ...v.linhas.map((l) => l.quantidade ? `Hospedagem ${dataBR(l.entrada)} a ${dataBR(l.saida)}: ${l.quantidade} hóspede${l.quantidade > 1 ? 's' : ''} x ${l.noites} diária${l.noites > 1 ? 's' : ''} de ${brl(l.tarifa)} — ${brl(l.valor)}` : `Hospedagem quarto ${l.quarto}, ${dataBR(l.entrada)} a ${dataBR(l.saida)} (${l.noites} diária${l.noites > 1 ? 's' : ''} de ${brl(l.tarifa)}) - ${l.hospedes.join(', ')} — ${brl(l.valor)}`),
    v.pedido_compra ? `Pedido de compra: ${v.pedido_compra}` : '',
    [v.observacoes_nota, v.info_complementar].filter(Boolean).length ? `Observações: ${[v.observacoes_nota, v.info_complementar].filter(Boolean).join(' ')}` : '',
    appUrl ? `Depois de emitir, marque como emitida: ${appUrl.replace(/\/$/, '')}/#/emissor` : '',
  ].filter((l) => l !== '').join('\n')
}
export const montarMensagemWhatsApp = mensagemWhatsApp


export const CAMPOS_FICHA = ['nome','nomeSocial','nacionalidade','genero','dataNascimento','raca','deficiencia','tipoDeficiencia','email','telefone','paisResidencia','endereco','responsavelTipoDoc','responsavelDocumento','responsavelNome','motivoViagem','meioTransporte','rg','rgOrgao','profissao','veiculoPlaca','veiculoModelo','ultimaProcedencia','proximoDestino','consentimentoEm','consentimentoVersao'] as const
