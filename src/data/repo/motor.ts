import {erroChaveNfseManual} from '../../lib/chave-nfse-manual'
import {pendenciasDaCopia} from '../offline/diretorio'
import {completarLocal} from '../offline/mesclagem'
import {postoAtual,guardarPosto} from '../offline/posto'
import { erroQuarto } from '../../lib/quartos-cadastro'
import { dbVazio, DB_VERSAO } from '../vazio'
import type { DB, Estadia, Hospede, NotaFiscal, Pagamento } from '../types'
import { RuleError, type Repositorio, type NovaReserva, type OpcoesOperacao, type Sessao } from './contrato'

import { codigoCurto, cpfValido, digits, hojeISO, uid } from '../../lib/br'
import { CAMPOS_FICHA, aSolicitarNota, dataFechamento, montarSnapshotNota, pendenciasNota, saldo, valorEstadia, violacoesLimite } from '../regras'
import { empresaVazia, hospedeVazio, vinculoNovo } from '../vazios'
import {montarDpsSnapshot,DadosFiscaisError} from '../../../api/_lib/nfse/dps'
import {permiteManual,recusaDefinitiva} from '../../lib/nfse-interface'
import {pendenciasDireta,snapshotNotaDireta} from '../../lib/nota-direta'

export const DB_KEY = 'refugio-hospedagem:db'
export interface Armazenamento { getItem(key: string): string | null; setItem(key: string, value: string): void }

export function carregarLocal(storage: Armazenamento,inicial:()=>DB=dbVazio): DB {
  try {
    const raw = storage.getItem(DB_KEY)
    if (raw) {
      const db = JSON.parse(raw) as DB
      if (db.versao === DB_VERSAO) return { ...db, notas: db.notas ?? [], pagamentos: db.pagamentos ?? [] }
    }
  } catch { /* Um blob inválido restaura o exemplo. */ }
  return structuredClone(inicial())
}

export function criarRepoLocal(storage: Armazenamento, contexto: () => Sessao | null = () => null,inicial:()=>DB=dbVazio): Repositorio {
  const erro = (msg: string,codigo=''): never => { throw new RuleError(msg,codigo) }
  const equipe = () => { const p = contexto()?.papel; if (p && p !== 'GERENTE' && p !== 'RECEPCAO') erro('Você não tem permissão para isso.') }
  const gerente = () => { const p = contexto()?.papel; if (p && p !== 'GERENTE') erro('Você não tem permissão para isso.') }
  const motivo = (s: string) => { if (s.trim().length < 10) erro('Informe um motivo com pelo menos 10 caracteres.') }
  const instante = (o?: OpcoesOperacao) => {
    const now = Date.now(), t = o?.ocorridoEm ? Date.parse(o.ocorridoEm) : now
    if (!Number.isFinite(t) || t > now + 120_000 || t < now - 72 * 3600_000) erro('Horário fora do permitido para registro atrasado.')
    return { iso: new Date(t).toISOString(), dia: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(t)), offline: Math.abs(now - t) > 300_000 }
  }
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')
  const ficha = (db: DB, id: string) => {
    const h = db.hospedes.find((h) => h.id === id) ?? erro('Hóspede não encontrado.')
    const p = pendenciasDaCopia(db,h).map(p=>p.label)
    if (p.length) throw new RuleError('Ficha incompleta — ' + h.nome + ': ' + p.join(', ') + '.','FICHA_INCOMPLETA',p)
  }
  const buscar = (db: DB, id: string) => db.estadias.find((e) => e.id === id) ?? erro('Estadia não encontrada.')
  const normalizar = (db: DB, n: NovaReserva): NovaReserva => {
    const ctx = contexto(), a = db.acomodacoes.find((a) => a.id === n.acomodacaoId) ?? erro('Quarto não encontrado.')
    const empresaId = ctx?.papel === 'EMPRESA' ? ctx.empresaId : n.empresaId
    const emp = db.empresas.find((e) => e.id === empresaId)
    const tarifa = ctx?.papel === 'EMPRESA' || n.tarifa === null ? emp?.tarifas[a.tipo] ?? a.tarifaBalcao : n.tarifa
    return { ...n, empresaId, tarifa }
  }
  const nova = (db: DB, dados: NovaReserva, checkin: boolean, o?: OpcoesOperacao): Estadia => {
    if (checkin) equipe()
    const ctx = contexto()
    if (!checkin && ctx && !['GERENTE','RECEPCAO','EMPRESA'].includes(ctx.papel)) erro('Você não tem permissão para isso.')
    const time = instante(checkin ? o : undefined)
    const n = normalizar(db, { ...dados, entrada: checkin ? time.dia : dados.entrada })
    const a = db.acomodacoes.find((a) => a.id === n.acomodacaoId)!
    if (!a.ativo) erro('Quarto desativado.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(n.entrada) || !/^\d{4}-\d{2}-\d{2}$/.test(n.saida) || n.saida <= n.entrada) erro('A saída precisa ser depois da entrada.')
    if (!checkin && n.entrada < hojeISO()) erro('A entrada não pode ser no passado.')
    if (!n.hospedeIds.length || n.hospedeIds.length > a.capacidade || new Set(n.hospedeIds).size !== n.hospedeIds.length) erro(`O quarto ${a.numero} comporta ${a.capacidade} pessoa(s).`)
    if (!Number.isFinite(n.tarifa) || n.tarifa! < 0) erro('Diária inválida.')
    const ativas = db.estadias.filter((e) => ['RESERVADA','HOSPEDADO'].includes(e.status))
    if (checkin && (a.status !== 'DISPONIVEL' || ativas.some((e) => e.acomodacaoId === a.id && e.status === 'HOSPEDADO'))) erro(`Quarto ${a.numero} está em limpeza, manutenção ou ocupado.`,a.status!=='DISPONIVEL'?'QUARTO_INDISPONIVEL':'QUARTO_OCUPADO')
    const cruzadas = ativas.filter((e) => e.entrada < n.saida && e.saida > n.entrada)
    if (cruzadas.some((e) => e.acomodacaoId === a.id)) erro(`O quarto ${a.numero} já está reservado nessas datas.`)
    for (const id of n.hospedeIds) {
      const h = db.hospedes.find((h) => h.id === id) ?? erro('Hóspede não encontrado.')
      if (cruzadas.some((e) => e.hospedeIds.includes(id))) erro(`${h.nome} já tem estadia nessas datas.`)
      if (checkin) ficha(db, id)
    }
    if (n.empresaId) {
      const emp = db.empresas.find((e) => e.id === n.empresaId) ?? erro('Empresa não encontrada.')
      if (emp.status === 'BLOQUEADA') erro('Empresa bloqueada. Fale com o gerente.')
      if (n.hospedeIds.some((h) => !db.vinculos.some((v) => v.hospedeId === h && v.empresaId === emp.id && v.ativo))) erro('Hóspede sem vínculo ativo com a empresa.','VINCULO_INATIVO')
      const itens = violacoesLimite(db, n)
      if (itens.length && (ctx?.papel === 'EMPRESA' || n.justificativa.trim().length < 10)) erro('Limite da empresa: ' + itens.join(', ') + '. Informe uma justificativa para seguir.')
    }
    const id = n.id ?? uid()
    if (db.estadias.some((e) => e.id === id)) erro('ID já utilizado por outra operação.')
    let codigo = codigoCurto()
    while (db.estadias.some((e) => e.codigo === codigo)) codigo = codigoCurto()
    const e: Estadia = { id, codigo, acomodacaoId: a.id, hospedeIds: [...n.hospedeIds], empresaId: n.empresaId, tarifa: n.tarifa!, entrada: n.entrada, saida: n.saida, saidaPrevista: n.saida, status: checkin ? 'HOSPEDADO' : 'RESERVADA', checkinEm: checkin ? time.iso : '', checkoutEm: '', fnrhEnviadaEm: checkin ? time.iso : '', observacoes: n.observacoes, criadoEm: new Date().toISOString(), canceladaEm: '', motivoCancelamento: '', registradoOffline: checkin && time.offline, aguardandoConfirmacao: false }
    db.estadias.push(e)
    return e
  }
  const notaNova = (db: DB, estadias: Estadia[], pedidoCompra: string, info: string): NotaFiscal => {
    equipe()
    if (!estadias.length) erro('Nenhuma estadia finalizada sem nota para esta empresa.')
    const p = pendenciasNota(db, estadias, pedidoCompra)
    if (p.length) erro('Faltam dados para pedir a nota: ' + p.join(', ') + '.')
    const snapshot = montarSnapshotNota(db, estadias, pedidoCompra, info)
    if (snapshot.servico.valor_total <= 0) erro('Valor da nota precisa ser maior que zero.')
    const n: NotaFiscal = { id: uid(), numero: '', serie: db.hotel.serieDps, numeroDps: '', chave: '', emitidaEm: '', empresaId: estadias[0].empresaId, tomadorNome: snapshot.tomador.nome, tomadorDoc: snapshot.tomador.documento, tomadorEmail: snapshot.tomador.email, tomadorEndereco: db.empresas.find((e) => e.id === estadias[0].empresaId)?.endereco ?? db.hospedes.find((h) => h.id === estadias[0].hospedeIds[0])!.endereco, estadiaIds: estadias.map((e) => e.id), descricao: snapshot.servico.descricao, valor: snapshot.servico.valor_total, issRetido: snapshot.servico.iss_retido, ambiente: db.hotel.ambienteNfse, status: 'SOLICITADA', canceladaEm: '', motivoCancelamento: '', xmlDps: '', snapshot, solicitadaEm: new Date().toISOString(), vencimento: snapshot.cobranca.vencimento, pedidoCompra }
    db.notas.push(n); return n
  }
  const alterar = <T>(f: (db: DB) => T): T => {
    const db = carregarLocal(storage,inicial)
    const resultado = f(db)
    try { storage.setItem(DB_KEY, JSON.stringify(db)) }
    catch { throw new RuleError('Não foi possível salvar neste navegador.') }
    return resultado
  }
  const upsert = <T extends { id: string }>(lista: T[], item: T): T => {
    const i = lista.findIndex((x) => x.id === item.id)
    if (i < 0) lista.push(structuredClone(item)); else lista[i] = structuredClone(item)
    return item
  }
  return {
    modo: 'demo',
    async auditarLeitura() {},
    sessao: async () => null,
    aoMudarSessao: () => () => {},
    carregar: async () => { const db = carregarLocal(storage,inicial); try { storage.setItem(DB_KEY, JSON.stringify(db)) } catch { /* A escrita da ação informa a falha de armazenamento. */ } return db },
    salvarHotel: async (h) => alterar((db) => (db.hotel = h)),
    salvarAcomodacao: async (a) => alterar((db) => {equipe();const falha=erroQuarto(a);if(falha)erro(falha);if(db.acomodacoes.some(q=>q.id!==a.id&&q.numero.trim()===a.numero.trim()))erro('Já existe um quarto com esse número.');const existente=db.acomodacoes.find(q=>q.id===a.id);return upsert(db.acomodacoes,{...a,numero:a.numero.trim(),status:existente?.status??'DISPONIVEL'})}),
    // Demo: a foto fica embutida no próprio quarto (navegador), sem servidor.
    enviarFotoQuarto: async (_quartoId, foto) => { equipe(); return await new Promise<string>((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => falha(new Error('Não foi possível ler a foto.')); r.readAsDataURL(foto) }) },
    removerFotoQuarto: async () => {},
    removerAcomodacao: async (id) => alterar((db) => { gerente();if(db.estadias.some(s=>s.acomodacaoId===id))erro('Quarto com histórico: desative em vez de excluir.');db.acomodacoes = db.acomodacoes.filter((a) => a.id !== id) }),
    salvarEmpresa: async (e) => alterar((db) => upsert(db.empresas, e)),
    completarFicha:async h=>alterar(db=>{equipe();return completarLocal(db,h.id,h)}),
    listarConferencias:async()=>{equipe();return carregarLocal(storage,inicial).conferencias?.filter(c=>!c.conferidoEm)??[]},
    conferirCampo:async id=>alterar(db=>{equipe();const c=db.conferencias?.find(c=>c.id===id);if(c&&!c.conferidoEm)c.conferidoEm=new Date().toISOString()}),
    salvarHospede: async (h) => alterar((db) => upsert(db.hospedes, { ...h, atualizadoEm: new Date().toISOString() })),
    salvarVinculo: async (v) => alterar((db) => upsert(db.vinculos, v)),
    removerVinculo: async (id) => alterar((db) => { db.vinculos = db.vinculos.filter((v) => v.id !== id) }),
    salvarEstadia: async (e) => alterar((db) => upsert(db.estadias, e)),
    salvarNota: async (n) => alterar((db) => upsert(db.notas, n)),
    entrar: async () => erro('A demo não exige login.'), sair: async () => {}, primeiroAcesso: async () => erro('A demo não exige login.'),
    verificarLimites: async (n) => violacoesLimite(carregarLocal(storage,inicial), normalizar(carregarLocal(storage,inicial), n)),
    criarReserva: async (n, o) => alterar((db) => nova(db, n, false, o)),
    fazerCheckin: async (n, o) => alterar((db) => nova(db, n, true, o)),
    confirmarChegada: async (id, o) => alterar((db) => {
      equipe(); const e = buscar(db, id), t = instante(o)
      if (e.status !== 'RESERVADA') erro('Só reserva ainda não iniciada pode ter chegada confirmada.')
      if (e.entrada > t.dia) erro('A reserva é para ' + e.entrada + '.')
      const a = db.acomodacoes.find((a) => a.id === e.acomodacaoId)!
      if (a.status !== 'DISPONIVEL') erro('Quarto está em limpeza ou manutenção.','QUARTO_INDISPONIVEL')
      if (db.estadias.some((x) => x.id !== e.id && x.acomodacaoId === e.acomodacaoId && x.status === 'HOSPEDADO')) erro('Faça o check-out da estadia anterior primeiro.')
      e.hospedeIds.forEach((id) => ficha(db, id))
      Object.assign(e, { status: 'HOSPEDADO', checkinEm: t.iso, fnrhEnviadaEm: t.iso, registradoOffline: t.offline, aguardandoConfirmacao: false }); return e
    }),
    fazerCheckout: async (id, o) => alterar((db) => {
      equipe(); const e = buscar(db, id), t = instante(o)
      if (e.status !== 'HOSPEDADO') erro('Só dá para fazer check-out de quem está hospedado.')
      const min = new Date(e.entrada + 'T12:00:00Z'); min.setUTCDate(min.getUTCDate() + 1)
      Object.assign(e, { status: 'FINALIZADA', saida: [t.dia, min.toISOString().slice(0, 10)].sort().at(-1), checkoutEm: t.iso, registradoOffline: e.registradoOffline || t.offline })
      db.acomodacoes.find((a) => a.id === e.acomodacaoId)!.status = 'LIMPEZA'; for (const h of db.hospedes.filter((h) => e.hospedeIds.includes(h.id))) h.tokenFicha = ''; return e
    }),
    cancelarReserva: async (id, m) => alterar((db) => {
      const e = buscar(db, id), ctx = contexto()
      if (ctx?.papel === 'EMPRESA') { if (e.empresaId !== ctx.empresaId) erro('Reserva não encontrada.') } else equipe()
      if (e.status !== 'RESERVADA') erro('Só reserva ainda não iniciada pode ser cancelada.')
      motivo(m); Object.assign(e, { status: 'CANCELADA', canceladaEm: new Date().toISOString(), motivoCancelamento: m.trim() })
      for (const h of db.hospedes.filter((h) => e.hospedeIds.includes(h.id))) h.tokenFicha = ''
      return e
    }),
    definirStatusQuarto: async (id, status) => alterar((db) => { equipe(); if (!['DISPONIVEL','LIMPEZA','MANUTENCAO'].includes(status)) erro('Situação inválida.'); const a = db.acomodacoes.find((a) => a.id === id) ?? erro('Quarto não encontrado.'); a.status = status; return a }),
    confirmarReservaPendente: async (id) => alterar((db) => { equipe(); const e = buscar(db, id); if (e.status !== 'RESERVADA') erro('Só reserva pendente pode ser confirmada.'); e.aguardandoConfirmacao = false; return e }),
    sinalDeVida: async () => {const raw=storage.getItem('refugio:demo:posto');if(raw&&!JSON.parse(raw).ativo)throw new RuleError('Posto não autorizado.','POSTO_NAO_AUTORIZADO')},
    listarPostos:async()=>{gerente();const p=postoAtual(storage as Storage,'demo')!;const raw=storage.getItem('refugio:demo:posto');return [{id:p.id,nome:raw?JSON.parse(raw).nome:'Recepção — exemplo',ativo:raw?JSON.parse(raw).ativo:true,ultimoSinalEm:new Date().toISOString(),autorizadoEm:new Date().toISOString(),revogadoEm:null}]},
    autorizarPosto:async(nome,requisitos)=>{gerente();if(!requisitos||nome.trim().length<3)erro('Informe o nome e confirme os requisitos do computador.');const p=postoAtual(storage as Storage,'demo')!;guardarPosto(p,storage as Storage);storage.setItem('refugio:demo:posto',JSON.stringify({nome,ativo:true}));return p},
    revogarPosto:async(id)=>{gerente();const p=postoAtual(storage as Storage,'demo')!;if(p.id!==id)erro('Posto não encontrado.');storage.setItem('refugio:demo:posto',JSON.stringify({nome:'Recepção — exemplo',ativo:false}))},
    registrarPagamento: async (p, o) => alterar((db) => {
      equipe(); const t = instante(o)
      if (!!p.estadiaId === !!p.notaId) erro('Informe exatamente uma estadia ou nota.')
      const e = p.estadiaId ? buscar(db, p.estadiaId) : null
      const n = p.notaId ? db.notas.find((n) => n.id === p.notaId) ?? erro('Nota não encontrada.') : null
      if (e && (e.empresaId || e.status === 'CANCELADA')) erro('Estadia de empresa é paga pela nota.')
      if (n && (!n.empresaId || n.status === 'CANCELADA')) erro('Só nota de empresa ativa recebe pagamento.')
      const formas = e ? ['DINHEIRO','PIX','CARTAO_CREDITO','CARTAO_DEBITO'] : ['BOLETO','PIX','TRANSFERENCIA']
      if (!formas.includes(p.forma)) erro('Forma de pagamento inválida para este pagador.')
      const pagos = db.pagamentos.filter((x) => !x.estornadoEm && (e ? x.estadiaId === e.id : x.notaId === n!.id))
      const restante = saldo(e ? valorEstadia(e) : n!.valor, pagos.map((p) => p.valor))
      if (!Number.isFinite(p.valor) || p.valor <= 0 || p.valor > restante) erro('Pagamento maior que o saldo ou valor inválido.')
      if (p.id && db.pagamentos.some((x) => x.id === p.id)) erro('ID já utilizado por outra operação.')
      const pg: Pagamento = { id: p.id ?? uid(), estadiaId: e?.id ?? null, notaId: n?.id ?? null, empresaId: n?.empresaId ?? null, valor: p.valor, forma: p.forma, recebidoEm: o?.ocorridoEm ? t.iso : p.recebidoEm, observacao: p.observacao, registradoPor: contexto()?.usuarioId ?? 'demo', registradoEm: new Date().toISOString(), estornadoEm: '', motivoEstorno: '', registradoOffline: t.offline }
      db.pagamentos.push(pg); return pg
    }),
    estornarPagamento: async (id, m) => alterar((db) => { gerente(); motivo(m); const p = db.pagamentos.find((p) => p.id === id) ?? erro('Pagamento não encontrado.'); if (p.estornadoEm) erro('Pagamento já estornado.'); p.estornadoEm = new Date().toISOString(); p.motivoEstorno = m; return p }),
    async preverNota(empresaId,estadiaId,ate,compra,info){
      equipe();const db=carregarLocal(storage,inicial),es=aSolicitarNota(db).filter(e=>empresaId?e.empresaId===empresaId&&dataFechamento(e)<=ate:e.id===estadiaId&&!e.empresaId)
      if(!es.length)erro('Nenhuma estadia finalizada sem nota para conferir.')
      const faltas=pendenciasNota(db,es,compra);if(faltas.length)erro('Faltam dados para pedir a nota: '+faltas.join(', ')+'.')
      return montarSnapshotNota(db,es,empresaId?compra:'',info)
    },
    solicitarNotaEmpresa: async (id, ate, compra, info) => alterar((db) => notaNova(db, aSolicitarNota(db).filter((e) => e.empresaId === id && dataFechamento(e) <= ate), compra, info)),
    async preverNotaDireta(d){equipe();const db=carregarLocal(storage,inicial),p=pendenciasDireta(db.hotel,d);if(p.length)erro('Faltam dados para pedir a nota: '+p.join(', ')+'.');return snapshotNotaDireta(db.hotel,d)},
    solicitarNotaDireta: async (d) => alterar((db) => { equipe(); const p = pendenciasDireta(db.hotel, d); if (p.length) erro('Faltam dados para pedir a nota: ' + p.join(', ') + '.'); const snapshot = snapshotNotaDireta(db.hotel, d), t = d.tomador.endereco, st = snapshot.tomador; let emp = db.empresas.find((e) => digits(e.cnpj) === st.documento); if (!emp) { emp = { ...empresaVazia(), cnpj: st.documento, razaoSocial: st.nome, nomeFantasia: (d.tomador.nome_fantasia ?? '').trim().slice(0, 150), inscricaoMunicipal: st.inscricao_municipal, telefone: st.telefone, emailNfe: st.email, retemIss: d.issRetido, endereco: { cep: st.endereco.cep, logradouro: st.endereco.logradouro, numero: st.endereco.numero, complemento: st.endereco.complemento, bairro: st.endereco.bairro, cidade: st.endereco.cidade, cidadeIbge: st.endereco.cidade_ibge, uf: st.endereco.uf } }; db.empresas.push(emp) } const n: NotaFiscal = { id: uid(), numero: '', serie: db.hotel.serieDps, numeroDps: '', chave: '', emitidaEm: '', empresaId: emp.id, tomadorNome: snapshot.tomador.nome, tomadorDoc: snapshot.tomador.documento, tomadorEmail: snapshot.tomador.email, tomadorEndereco: { cep: t.cep, logradouro: t.logradouro, numero: t.numero, complemento: t.complemento, bairro: t.bairro, cidade: t.cidade, cidadeIbge: t.cidade_ibge, uf: t.uf }, estadiaIds: [], descricao: snapshot.servico.descricao, valor: snapshot.servico.valor_total, issRetido: snapshot.servico.iss_retido, ambiente: db.hotel.ambienteNfse, status: 'SOLICITADA', canceladaEm: '', motivoCancelamento: '', xmlDps: '', snapshot, solicitadaEm: new Date().toISOString(), vencimento: '', pedidoCompra: snapshot.servico.pedido_compra }; db.notas.push(n); return n }),
    solicitarNotaAvulsa: async (id, info) => alterar((db) => { const e = aSolicitarNota(db).find((e) => e.id === id && !e.empresaId) ?? erro('Estadia já está em outra nota ou não está finalizada.'); return notaNova(db, [e], '', info) }),
    async emitirNota(id){
      const p=contexto()?.papel;if(p&&!['GERENTE','EMISSOR'].includes(p))erro('Você não tem permissão para isso.')
      const n=alterar(db=>{const n=db.notas.find(n=>n.id===id)??erro('Nota não encontrada.');if(n.status==='EMITIDA')return n;if(!['SOLICITADA','ERRO_EMISSAO'].includes(n.status))erro('Esta nota já está sendo emitida.');n.status='ENVIANDO';if(!n.numeroDps){n.numeroDps=db.hotel.proximoNumeroDps;db.hotel.proximoNumeroDps=String(BigInt(n.numeroDps)+1n)}n.serie=n.snapshot.fiscal?.serieDps??n.serie;n.ambiente='HOMOLOGACAO';return structuredClone(n)})
      if(n.status==='EMITIDA')return n
      await new Promise(r=>setTimeout(r,2500))
      return alterar(db=>{const atual=db.notas.find(n=>n.id===id)!;try{atual.xmlDps=montarDpsSnapshot(n.snapshot,{serie:n.serie,numero:n.numeroDps,ambiente:'sandbox'});atual.status='EMITIDA';atual.emitidaAutomaticamente=true;atual.emitidaEm=new Date().toISOString();atual.numero=n.numeroDps;atual.chave='3537800'+digits(n.snapshot.prestador.cnpj).padStart(14,'0')+n.numeroDps.padStart(29,'0');atual.danfseCaminho='simulacao';atual.ultimoErroCodigo='';atual.ultimoErroMensagem=''}catch(e){atual.status='ERRO_EMISSAO';atual.ultimoErroCodigo=e instanceof DadosFiscaisError?e.codigo:'DADOS_FISCAIS_INCOMPLETOS';atual.ultimoErroMensagem=e instanceof Error?e.message:'Confira os dados fiscais.'}return atual})
    },
    async consultarNota(id){return carregarLocal(storage,inicial).notas.find(n=>n.id===id)??erro('Nota não encontrada.')},
    async gerarPdfNota(id){return alterar(db=>{const n=db.notas.find(n=>n.id===id)??erro('Nota não encontrada.');if(!n.emitidaAutomaticamente)erro('Nota automática não encontrada.');n.danfseCaminho='simulacao';n.danfseErro='';return n})},
    async arquivoNota(id,formato){const n=carregarLocal(storage,inicial).notas.find(n=>n.id===id)??erro('Nota não encontrada.');if(!n.emitidaAutomaticamente||!['EMITIDA','CANCELADA'].includes(n.status))erro('Arquivo indisponível.');return {url:formato==='pdf'?`${location.pathname}#/nota/${n.id}`:URL.createObjectURL(new Blob([n.xmlDps],{type:'application/xml'}))}},
    async cancelarNotaAutomatica(id,codigo,justificativa){gerente();if(!['1','2','9'].includes(codigo)||justificativa.trim().length<15||justificativa.length>255)erro('Informe código e justificativa com pelo menos 15 caracteres.');return alterar(db=>{const n=db.notas.find(n=>n.id===id)??erro('Nota não encontrada.');if(n.status==='CANCELADA')return n;if(n.status!=='EMITIDA'||!n.emitidaAutomaticamente)erro('Nota automática não encontrada.');if(db.pagamentos.some(p=>p.notaId===id&&!p.estornadoEm))erro('Estorne os pagamentos antes de cancelar.');n.status='CANCELADA';n.canceladaEm=new Date().toISOString();n.motivoCancelamento=justificativa;n.cancelamentoStatus='CONFIRMADO';return n})},
    marcarNotaEmitida: async (id, numero,chave) => alterar((db) => { const ctx = contexto(); if (ctx && !['GERENTE','EMISSOR'].includes(ctx.papel)) erro('Você não tem permissão para isso.'); const n = db.notas.find((n) => n.id === id) ?? erro('Nota não encontrada.'); if (!permiteManual(n,false)) erro('Consulte a mesma DPS antes de confirmar emissão manual.');if(!numero.trim()||!/^\d{50}$/.test(chave))erro('Informe número e chave de acesso de 50 dígitos.');const erroChave=erroChaveNfseManual(chave,n.snapshot.prestador.cnpj);if(erroChave)erro(erroChave); n.status = 'EMITIDA'; n.emitidaEm = new Date().toISOString(); n.numero = numero.trim();n.chave=chave;n.emitidaAutomaticamente=false; return n }),
    cancelarNota: async (id, m) => alterar((db) => { motivo(m); const n = db.notas.find((n) => n.id === id) ?? erro('Nota não encontrada.'); if(contexto()?.papel!=='EMISSOR'||!recusaDefinitiva(n))equipe();if(n.resultadoIncerto||n.numeroDps&&n.status!=='EMITIDA'&&!recusaDefinitiva(n))erro('Consulte a mesma DPS antes de cancelar.'); if (n.status === 'CANCELADA') erro('Nota já cancelada.'); if (n.status === 'EMITIDA') gerente(); if (db.pagamentos.some((p) => p.notaId === id && !p.estornadoEm)) erro('Estorne os pagamentos antes de cancelar.'); n.status = 'CANCELADA'; n.canceladaEm = new Date().toISOString(); n.motivoCancelamento = m; return n }),
    confirmarHotelCadastro: async () => alterar(db=>{gerente();db.hotel.cadastroConferidoEm=new Date().toISOString()}),
    acomodacoesEmLote: async (quartos) => alterar(db=>{
      equipe();if(!quartos.length||quartos.length>100)erro('Informe de 1 a 100 quartos.')
      const numeros=new Set(db.acomodacoes.map(q=>q.numero.trim())),ids=new Set(db.acomodacoes.map(q=>q.id))
      for(const q of quartos){const falha=erroQuarto(q);if(falha)erro(falha);if(numeros.has(q.numero.trim())||ids.has(q.id))erro('Já existe um quarto com esse número. Nenhum quarto foi cadastrado.');numeros.add(q.numero.trim());ids.add(q.id)}
      db.acomodacoes.push(...quartos.map(q=>({...q,numero:q.numero.trim(),status:'DISPONIVEL' as const})))
    }),
    removerEmpresa: async id=>alterar(db=>{gerente();if(db.estadias.some(s=>s.empresaId===id)||db.notas.some(n=>n.empresaId===id)||db.vinculos.some(v=>v.empresaId===id))erro('Empresa com histórico ou funcionários: bloqueie em vez de excluir.');db.empresas=db.empresas.filter(e=>e.id!==id)}),
    removerHospede: async id=>alterar(db=>{gerente();if(db.estadias.some(s=>s.hospedeIds.includes(id)))erro('Hóspede com histórico não pode ser excluído.');db.hospedes=db.hospedes.filter(h=>h.id!==id);db.vinculos=db.vinculos.filter(v=>v.hospedeId!==id)}),
    funcionarioJaVinculado:async(tipo,documento,empresaId)=>{
      const ctx=contexto(),emp=ctx?.papel==='EMPRESA'?ctx.empresaId:empresaId
      if(ctx?.papel!=='EMPRESA')equipe()
      const db=carregarLocal(storage,inicial),doc=tipo==='CPF'?digits(documento):documento.trim().toUpperCase()
      const h=db.hospedes.find(h=>h.tipoDocumento===tipo&&(tipo==='CPF'?digits(h.numeroDocumento):h.numeroDocumento.toUpperCase())===doc)
      return !!h&&db.vinculos.some(v=>v.hospedeId===h.id&&v.empresaId===emp&&v.ativo)
    },
    equipeCadastrarFuncionario: async i=>alterar(db=>{
      equipe();if(!db.empresas.some(e=>e.id===i.empresaId))erro('Selecione a empresa.')
      const documento=i.tipoDocumento==='CPF'?digits(i.documento):i.documento.trim().toUpperCase()
      if(i.tipoDocumento==='CPF'?!cpfValido(documento):documento.length<5)erro('Documento inválido.')
      let h=db.hospedes.find(h=>h.tipoDocumento===i.tipoDocumento&&(i.tipoDocumento==='CPF'?digits(h.numeroDocumento):h.numeroDocumento)===documento)
      if(!h){if(!i.nome.trim())erro('Informe o nome.');h=hospedeVazio({nome:i.nome,tipoDocumento:i.tipoDocumento,numeroDocumento:documento,telefone:digits(i.telefone),email:i.email,origem:'RECEPCAO'});db.hospedes.push(h)}
      const antigo=db.vinculos.find(v=>v.hospedeId===h!.id&&v.empresaId===i.empresaId)
      if(antigo?.ativo)erro('Já está na sua equipe.')
      const v=vinculoNovo(h.id,i.empresaId,{...i.vinculo,nomeInformado:i.nome||h.nome,id:antigo?.id??uid()});upsert(db.vinculos,v);return {vinculoId:v.id}
    }),
    empresaCadastrarFuncionario: async (i) => alterar((db) => {
      const ctx = contexto(), empresaId = ctx?.empresaId ?? i.empresaId ?? erro('Empresa não encontrada.')
      if (ctx && ctx.papel !== 'EMPRESA') erro('Você não tem permissão para isso.')
      const documento = i.tipoDocumento === 'CPF' ? digits(i.documento) : i.documento.toUpperCase()
      if (i.tipoDocumento === 'CPF' ? !cpfValido(documento) : documento.length < 5) erro('Documento inválido.')
      let h = db.hospedes.find((h) => h.tipoDocumento === i.tipoDocumento && (i.tipoDocumento === 'CPF' ? digits(h.numeroDocumento) : h.numeroDocumento) === documento)
      if (!h) { h = hospedeVazio({ nome: i.nome, tipoDocumento: i.tipoDocumento, numeroDocumento: documento, telefone: i.telefone, email: i.email, origem: 'EMPRESA', criadoPorEmpresaId: empresaId }); db.hospedes.push(h) }
      const antigo = db.vinculos.find((v) => v.hospedeId === h!.id && v.empresaId === empresaId)
      if(antigo?.ativo)erro('Já está na sua equipe.')
      const v = { ...vinculoNovo(h.id, empresaId, i.vinculo), id: antigo?.id ?? uid(), nomeInformado: i.nome, hospedeId: h.id, empresaId }
      upsert(db.vinculos, v); return { vinculoId: v.id }
    }),
    linkFicha: async (id) => alterar((db) => {
      const h = db.hospedes.find((h) => h.id === id) ?? erro('Hóspede não encontrado.'), ctx = contexto()
      if (ctx?.papel === 'EMPRESA') { if (h.criadoPorEmpresaId !== ctx.empresaId || h.consentimentoEm) erro('Peça o link da ficha à recepção do hotel.') } else equipe()
      h.tokenFicha = token(); const reserva = db.estadias.filter((e) => e.hospedeIds.includes(h.id) && ['RESERVADA','HOSPEDADO'].includes(e.status)).sort((a,b) => a.entrada.localeCompare(b.entrada))[0]; Object.assign(h, { tokenExpiraEm: new Date(Math.min(Date.now() + 30 * 86400000, reserva ? Date.parse(reserva.saidaPrevista + 'T00:00:00-03:00') + 86400000 : Date.now() + 7 * 86400000)).toISOString() }); return (typeof location !== 'undefined' ? location.origin + location.pathname : 'http://localhost:5195/') + '#/ficha/' + h.tokenFicha
    }),
    fichaAbrir: async (a) => alterar((db) => {
      let h: Hospede | undefined
      if ('token' in a) h = db.hospedes.find((h) => h.tokenFicha && h.tokenFicha === a.token && Date.parse((h as Hospede & { tokenExpiraEm?: string }).tokenExpiraEm ?? new Date(Date.parse(h.criadoEm) + 7 * 86400000).toISOString()) > Date.now())
      else {
        h = db.hospedes.find((h) => h.tipoDocumento === 'CPF' && digits(h.numeroDocumento) === digits(a.cpf))
        const e = db.estadias.find((e) => e.codigo === a.codigo.toUpperCase() && e.status === 'RESERVADA' && h && e.hospedeIds.includes(h.id) && e.entrada >= hojeISO(-1) && e.entrada <= hojeISO(60))
        if (!e || h?.dataNascimento && h.dataNascimento !== a.nascimento) h = undefined
        if (h) { h.tokenFicha = token(); Object.assign(h, { tokenExpiraEm: new Date(Date.now() + 2 * 3600_000).toISOString() }) }
      }
      if (!h) erro('Não encontramos uma reserva com esses dados. Confira ou peça o link à recepção.')
      const pessoa = h!, e = db.estadias.filter((e) => e.hospedeIds.includes(pessoa.id) && e.status === 'RESERVADA').sort((a, b) => a.entrada.localeCompare(b.entrada))[0]
      const publica: Partial<Hospede> = Object.fromEntries([...CAMPOS_FICHA, 'tipoDocumento', 'numeroDocumento'].map((k) => [k, pessoa[k as keyof Hospede]]))
      return { token: pessoa.tokenFicha, hospede: !('token' in a) && !pessoa.dataNascimento ? { nome: pessoa.nome } : publica, hotelNome: db.hotel.nomeFantasia, empresaNome: db.empresas.find((x) => x.id === e?.empresaId)?.nomeFantasia ?? null, proxima: e ? { codigo: e.codigo, entrada: e.entrada, saida: e.saida, horarioCheckin: db.hotel.horarioCheckin } : null }
    }),
    fichaSalvar: async (tk, dados) => alterar((db) => {
      const h = db.hospedes.find((h) => h.tokenFicha && h.tokenFicha === tk && Date.parse((h as Hospede & { tokenExpiraEm?: string }).tokenExpiraEm ?? new Date(Date.parse(h.criadoEm) + 7 * 86400000).toISOString()) > Date.now()) ?? erro('Não encontramos uma reserva com esses dados. Confira ou peça o link à recepção.')
      for (const [k,v] of Object.entries(dados)) if ((CAMPOS_FICHA as readonly string[]).includes(k)) Object.assign(h, { [k]: v })
      h.atualizadoEm = new Date().toISOString()
    }),
    mfaEstado:async()=>({fatores:[],pendente:false}),mfaCadastrar:async()=>erro('Segundo fator disponível no modo real.'),mfaConfirmar:async()=>erro('Segundo fator disponível no modo real.'),mfaRemover:async()=>erro('Segundo fator disponível no modo real.'),mfaRecuperar:async()=>erro('Segundo fator disponível no modo real.'),
    listarUsuarios: async () => [], convidarUsuario: async () => erro('Gerencie usuários no modo real.'), novoLinkAcesso: async () => erro('Gerencie usuários no modo real.'), criarUsuario: async () => erro('Gerencie usuários no modo real.'), criarAcesso: async () => erro('O acesso automático funciona no modo real.'), novaSenhaAcesso: async () => erro('O acesso automático funciona no modo real.'), minhaArea: async () => ({ vinculos: [], estadias: [] }), quartosParaFuncionario: async () => [], trocarSenhaUsuario: async () => erro('Gerencie usuários no modo real.'), trocarMinhaSenha: async () => erro('Na demo não há login.'), desbloquearUsuario: async () => erro('Gerencie usuários no modo real.'), desativarUsuario: async () => erro('Gerencie usuários no modo real.'), reativarUsuario: async () => erro('Gerencie usuários no modo real.'),
    restaurar: async () => { storage.setItem(DB_KEY, JSON.stringify(inicial())) },
    zerar: async () => alterar((db) => { db.empresas = []; db.hospedes = []; db.vinculos = []; db.estadias = []; db.notas = []; db.pagamentos = [] }),
  }
}
