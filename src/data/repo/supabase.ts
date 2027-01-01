import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Acomodacao, DB, Empresa, Estadia, Hospede, Hotel, NotaFiscal, Usuario, Vinculo, SnapshotNota } from '../types'
import type { NotaDiretaDados } from '../../lib/nota-direta'
import { dbVazio } from '../vazio'
import { hospedeVazio } from '../vazios'
import { hojeISO } from '../../lib/br'
import {postoAtual,guardarPosto} from '../offline/posto'
import {registrarPonte} from '../offline/ponte'
import {rotulosPermitidos} from '../offline/rotulos'
import { RuleError, type Repositorio, type Sessao, type OpcoesOperacao, type NovaReserva } from './contrato'
import { acomodacaoDeLinha,acomodacaoParaLinha,empresaDeLinha,empresaParaLinha,hospedeDeLinha,hospedeParaLinha,fichaParcialParaLinha,hotelDeLinha,hotelParaLinha,hotelProjetadoDeLinha,vinculoDeLinha,vinculoParaLinha,estadiaDeLinha,notaDeLinha,pagamentoDeLinha,usuarioDeLinha,sessaoDeLinha,portalVinculoDeLinha,fichaDeResposta,type Linha } from './mapa'

interface ErroBanco { code?: string; message: string;hint?:string;details?:string }
interface Resposta { data: unknown; error: ErroBanco | null }
const rede = (e: unknown) => e instanceof TypeError || e instanceof Error && /fetch|network|connection|conexão/i.test(e.message)
function conferir(e: ErroBanco | null) {
  if (!e) return
  if (['P0001','42501'].includes(e.code ?? '')) throw new RuleError(e.message,e.hint,e.hint==='FICHA_INCOMPLETA'?(e.details??'').split(', ').filter(x=>rotulosPermitidos.has(x)):[])
  if (!e.code && rede(new Error(e.message))) throw new TypeError('Sem conexão.')
  if (e.code === '23505') throw new RuleError('Já existe um cadastro com esses dados.')
  if (['23503','23001'].includes(e.code ?? '')) throw new RuleError('Este cadastro tem vínculos ou estadias. Desative-o em vez de remover.')
  throw new RuleError('Não foi possível salvar. Confira os dados e tente novamente.')
}
export async function executarRPC(chamar: (nome: string, p: Linha) => PromiseLike<Resposta>, nome: string, params: Linha, o: OpcoesOperacao = {}) {
  const p = { ...params, p_op_id: o.opId ?? crypto.randomUUID() }
  for (let tentativa=0; ;tentativa++) {
    try { const { data,error }=await chamar(nome,p);conferir(error);return data as Linha }
    catch(e) { if(tentativa===0 && rede(e)) continue;throw e }
  }
}
export function criarRepoSupabase(sb?: SupabaseClient): Repositorio {
  const url=import.meta.env?.VITE_SUPABASE_URL,key=import.meta.env?.VITE_SUPABASE_ANON_KEY
  if (!sb && (!url || !key)) throw new RuleError('Configure a URL e a chave pública do sistema real.')
  const client=sb??createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}})
  const storage='refugio:logado-em',callbacks=new Set<(s:Sessao|null)=>void>()
  const mfaErro=()=>new RuleError('Não foi possível confirmar o segundo fator. Confira o código do aplicativo autenticador.')
  async function mfaEstado() {
    const {data,error}=await client.auth.mfa.listFactors()
    if(error) throw mfaErro()
    const fatores=data.totp.map(f=>({id:f.id,nome:f.friendly_name??'Aplicativo autenticador'}))
    if(!fatores.length) return {fatores,pendente:false}
    const a=await client.auth.mfa.getAuthenticatorAssuranceLevel()
    if(a.error) throw mfaErro()
    return {fatores,pendente:a.data.currentLevel!=='aal2'}
  }
  async function sessao():Promise<Sessao|null> {
    const {data,error}=await client.auth.getSession()
    if(error || !data.session) return null
    const inicio=Number(localStorage.getItem(storage))
    if (!inicio || Date.now()-inicio>=12*3600_000) {await client.auth.signOut({scope:'local'});localStorage.removeItem(storage);return null}
    const {data:p,error:e}=await client.from('perfis').select('id,nome,papel,empresa_id,hospede_id,ativo').eq('id',data.session.user.id).maybeSingle()
    if(e) {conferir(e);return null}
    if(!p?.ativo) {await client.auth.signOut({scope:'local'});localStorage.removeItem(storage);return null}
    const s=sessaoDeLinha(p)
    if((await mfaEstado()).pendente) s.mfaPendente=true
    return s
  }
  client.auth.onAuthStateChange((_evento,s)=>{ if(!s) {localStorage.removeItem(storage);callbacks.forEach(cb=>cb(null))}else {setTimeout(()=>{void sessao().then(p=>callbacks.forEach(cb=>cb(p))).catch(()=>{})},0)} })
  async function api<T>(rota:string,body:unknown):Promise<T> {
    const {data}=await client.auth.getSession()
    const r=await fetch(`/api/${rota}`,{method:'POST',headers:{'content-type':'application/json',...(data.session?{Authorization:`Bearer ${data.session.access_token}`}:{})},body:JSON.stringify(body)})
    const b=await r.json()
    if(!r.ok) {if(r.status===401 && rota!=='auth/entrar') await client.auth.signOut({scope:'local'});throw new RuleError(b.error??'Não foi possível concluir.',b.codigo??'',Array.isArray(b.campos)?b.campos:[])}
    return b as T
  }
  async function login(tokens:{access_token:string;refresh_token:string}) {
    localStorage.setItem(storage,String(Date.now()))
    const {error}=await client.auth.setSession(tokens);if(error) throw new RuleError('Não foi possível entrar.')
    const s=await sessao();if(!s) throw new RuleError('Acesso inválido. Entre novamente.')
    callbacks.forEach(cb=>cb(s));return s
  }
  async function ler(tabela:string) {
    const linhas:Linha[]=[]
    const ordenacao=tabela==='empresa_tarifas'?['empresa_id','tipo']:tabela==='estadia_hospedes'?['estadia_id','ordem']:tabela==='dps_sequencia'?['serie']:['id']
    for(let inicio=0;;inicio+=500) {
      let q=client.from(tabela).select('*').range(inicio,inicio+499)
      for(const coluna of ordenacao) q=q.order(coluna)
      const {data,error}=await q;conferir(error)
      linhas.push(...(data??[]) as Linha[])
      if(!data || data.length<500) return linhas
    }
  }
  async function rpc<T=any>(nome:string,p:Linha={}):Promise<T> {const {data,error}=await client.rpc(nome,p);conferir(error);return data as T}
  // Toda gravação passa por este ponto. Cadastro usa RLS; estado recebe op_id estável.
  async function executar(nome:string,p:Linha,o:OpcoesOperacao={}) {
    if(nome.startsWith('cadastro:')) {
      const [,tabela,acao]=nome.split(':')
      const q=client.from(tabela)
      let resultado:Resposta
      if(acao==='remover') resultado=await q.delete().eq('id',p.id)
      else {
        resultado=await q.update(p).eq('id',p.id).select().maybeSingle()
        if(!resultado.error && !resultado.data) resultado=await q.insert(p).select().single()
      }
      conferir(resultado.error);return resultado.data as Linha
    }
    if(nome==='salvar_empresa_cadastro') return rpc(nome,p) as Promise<Linha>
    if(nome==='sinal_de_vida') {await rpc(nome,p);return {}}
    return executarRPC((n,args)=>client.rpc(n,args),nome,p,o)
  }
  const reserva=(n:NovaReserva)=>({p_acomodacao:n.acomodacaoId,p_hospedes:n.hospedeIds,p_empresa:n.empresaId,p_tarifa:n.tarifa,p_saida:n.saida,p_observacoes:n.observacoes,p_justificativa:n.justificativa,p_id:n.id??crypto.randomUUID()})
  const estadia=async(nome:string,p:Linha,o?:OpcoesOperacao)=>estadiaDeLinha(await executar(nome,p,o))
  const nota=async(nome:string,p:Linha,o?:OpcoesOperacao)=>notaDeLinha(await executar(nome,p,o))
  const direta=(d:NotaDiretaDados)=>({p_tomador:d.tomador,p_linhas:d.linhas,p_pedido_compra:d.pedidoCompra,p_info:d.info,p_iss_retido:d.issRetido})
  const pagamento=async(nome:string,p:Linha,o?:OpcoesOperacao)=>pagamentoDeLinha(await executar(nome,p,o))
  const notaAtual=async(id:string)=>{const {data,error}=await client.from('notas').select('*').eq('id',id).single();conferir(error);return notaDeLinha(data as Linha)}
  const acaoFiscal=async(rota:string,id:string,extra:Record<string,unknown>={})=>{await api('notas/'+rota,{notaId:id,...extra});return notaAtual(id)}
  const carregar=async(s:Sessao|null):Promise<DB>=>{
    const db=dbVazio();if(!s||s.mfaPendente) return db
    if(s.papel==='FUNCIONARIO') return db // a área do funcionário lê só os próprios dados por RPC (minhaArea)
    if(s.papel==='EMISSOR') {db.hotel=hotelProjetadoDeLinha(await rpc('hotel_emissor'));db.notas=(await ler('notas')).map(notaDeLinha);return db}
    if(s.papel==='EMPRESA') {
      const [h,qs,es,tarifas,vs,estadias,notas,pagamentos]=await Promise.all([rpc('hotel_publico'),rpc('portal_acomodacoes'),ler('empresas'),ler('empresa_tarifas'),rpc('portal_funcionarios'),rpc('portal_estadias',{p_de:hojeISO(-400),p_ate:hojeISO(36500)}),ler('notas'),ler('pagamentos')])
      db.hotel=hotelProjetadoDeLinha(h);db.acomodacoes=(qs as Linha[]).map(r=>({...acomodacaoDeLinha(r),status:'DISPONIVEL'}));db.empresas=es.map(e=>empresaDeLinha(e,Object.fromEntries(tarifas.filter(t=>t.empresa_id===e.id).map(t=>[String(t.tipo),Number(t.valor)]))))
      db.vinculos=(vs as Linha[]).map(v=>portalVinculoDeLinha(v,s.empresaId!));db.hospedes=db.vinculos.map(v=>hospedeVazio({id:v.hospedeId,nome:v.nomeInformado,numeroDocumento:'',tokenFicha:'',criadoEm:'',atualizadoEm:'',nacionalidade:'',paisResidencia:'',origem:'EMPRESA'}))
      db.estadias=(estadias as Linha[]).map(e=>estadiaDeLinha(e));db.notas=notas.map(notaDeLinha);db.pagamentos=pagamentos.map(pagamentoDeLinha);return db
    }
    const [hotels,qs,es,tarifas,hs,vs,estadias,sh,notas,pagamentos,fnrhs,sequencia]=await Promise.all(['hotel','acomodacoes','empresas','empresa_tarifas','hospedes','vinculos','estadias','estadia_hospedes','notas','pagamentos','fnrh_envios','dps_sequencia'].map(t=>ler(t)))
    if(hotels[0]) db.hotel={...hotelDeLinha(hotels[0]),proximoNumeroDps:String(sequencia[0]?.proximo??'1')}
    db.acomodacoes=qs.map(acomodacaoDeLinha);db.empresas=es.map(e=>empresaDeLinha(e,Object.fromEntries(tarifas.filter(t=>t.empresa_id===e.id).map(t=>[String(t.tipo),Number(t.valor)]))))
    db.hospedes=hs.map(hospedeDeLinha);db.vinculos=vs.map(vinculoDeLinha)
    const faturadas=new Set(notas.filter(n=>n.status!=='CANCELADA').flatMap(n=>(n.snapshot as NotaFiscal['snapshot']).servico.linhas.map(l=>l.estadia_id)))
    db.estadias=estadias.filter(e=>['RESERVADA','HOSPEDADO'].includes(String(e.status))||String(e.saida)>=hojeISO(-400)||e.status==='FINALIZADA'&&!faturadas.has(String(e.id))).map(e=>{
      const envio=fnrhs.filter(x=>x.estadia_id===e.id&&['SIMULADO','ENVIADO'].includes(String(x.status))).sort((a,b)=>String(b.criado_em).localeCompare(String(a.criado_em)))[0]
      return estadiaDeLinha(e,sh.filter(x=>x.estadia_id===e.id).sort((a,b)=>Number(a.ordem)-Number(b.ordem)).map(x=>String(x.hospede_id)),String(envio?.enviado_em||envio?.criado_em||''))
    })
    db.notas=notas.map(notaDeLinha);db.pagamentos=pagamentos.map(pagamentoDeLinha);return db
  }
  const r:Repositorio={emitirNota:id=>acaoFiscal('emitir',id),consultarNota:id=>acaoFiscal('consultar',id),gerarPdfNota:id=>acaoFiscal('pdf',id),arquivoNota:(id,formato)=>api('notas/arquivo',{notaId:id,formato}),cancelarNotaAutomatica:(id,codigo,justificativa)=>acaoFiscal('cancelar',id,{codigo,justificativa}),modo:'real',sessao,carregar,aoMudarSessao(cb){callbacks.add(cb);return()=>callbacks.delete(cb)},
    async entrar(usuario,senha){return login(await api('auth/entrar',{usuario:usuario.trim().toLowerCase(),senha}))},
    async sair(todos=false){const {error}=await client.auth.signOut({scope:todos?'global':'local'});if(error) throw new RuleError('Não foi possível sair. Tente novamente.');localStorage.removeItem(storage);callbacks.forEach(cb=>cb(null))},
    async primeiroAcesso(t,senha){const {data,error}=await client.auth.verifyOtp({token_hash:t,type:'magiclink'});if(error||!data.session) throw new RuleError('Link inválido ou expirado. Peça um novo link ao gerente.');localStorage.setItem(storage,String(Date.now()));await api('auth/senha',{senha})
      // Definir a senha pelo admin encerra a sessão aberta pelo link; entra de novo com a senha nova.
      const email=data.session.user.email??''
      try {return await login(await api('auth/entrar',{usuario:email.trim().toLowerCase(),senha}))}
      catch {await client.auth.signOut({scope:'local'}).catch(()=>{});localStorage.removeItem(storage);if(typeof location!=='undefined') location.hash='#/login';throw new RuleError('Senha definida. Entre com a nova senha.','SENHA_DEFINIDA')}},
    mfaEstado,
    async mfaCadastrar(){
      const fatores=await client.auth.mfa.listFactors();if(fatores.error) throw mfaErro()
      for(const f of fatores.data.all) if(f.factor_type==='totp'&&f.status==='unverified') {
        if((await client.auth.mfa.unenroll({factorId:f.id})).error) throw mfaErro()
      }
      const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Hotel Demonstração — aplicativo autenticador'})
      if(error) throw new RuleError('Não foi possível iniciar o segundo fator. Cancele um cadastro pendente ou tente novamente.')
      return {id:data.id,qr:data.totp.qr_code,segredo:data.totp.secret}
    },
    async mfaConfirmar(factorId,code){
      if(!/^\d{6}$/.test(code)) throw mfaErro()
      const {error}=await client.auth.mfa.challengeAndVerify({factorId,code})
      if(error) throw mfaErro()
      const s=await sessao();if(!s||s.mfaPendente) throw mfaErro()
      callbacks.forEach(cb=>cb(s));return s
    },
    async mfaRemover(factorId,code){
      const estado=await mfaEstado()
      if(estado.fatores.some(f=>f.id===factorId)) await r.mfaConfirmar(factorId,code)
      const {error}=await client.auth.mfa.unenroll({factorId});if(error) throw mfaErro()
      const refresh=await client.auth.refreshSession();if(refresh.error) throw mfaErro()
      const s=await sessao();callbacks.forEach(cb=>cb(s))
    },
    async mfaRecuperar(usuarioId){await api('usuarios/mfa-recuperar',{usuarioId})},
    async salvarHotel(h:Hotel){return hotelDeLinha(await executar('cadastro:hotel:salvar',{id:true,...hotelParaLinha(h)}))},
    async salvarAcomodacao(a:Acomodacao){return acomodacaoDeLinha(await executar('cadastro:acomodacoes:salvar',acomodacaoParaLinha(a)))},
    async confirmarHotelCadastro(){await rpc('confirmar_hotel_cadastro')},
    async acomodacoesEmLote(quartos,o){await executar('acomodacoes_em_lote',{p_dados:quartos.map(acomodacaoParaLinha)},o)},
    async equipeCadastrarFuncionario(i,o){const result=await executar('equipe_cadastrar_funcionario',{p_empresa:i.empresaId,p_tipo:i.tipoDocumento,p_documento:i.documento,p_nome:i.nome,p_telefone:i.telefone,p_email:i.email,p_vinculo:vinculoParaLinha(i.vinculo as Vinculo)},o);return {vinculoId:String(result)}},
    async removerEmpresa(id){await executar('cadastro:empresas:remover',{id})},
    async removerHospede(id){await executar('cadastro:hospedes:remover',{id})},
    async removerAcomodacao(id){await executar('cadastro:acomodacoes:remover',{id})},
    async enviarFotoQuarto(quartoId,foto){
      if(!/^[\w-]{1,64}$/.test(quartoId))throw new RuleError('Quarto inválido para a foto.')
      const caminho=`${quartoId}/${crypto.randomUUID()}.jpg`
      const {error}=await client.storage.from('quartos').upload(caminho,foto,{contentType:'image/jpeg',upsert:false,cacheControl:'31536000'})
      if(error)throw new RuleError('Não foi possível enviar a foto. Confira a internet e tente de novo.')
      return caminho
    },
    async removerFotoQuarto(caminho){if(/^[\w-]{1,64}\/[\w-]{36}\.jpg$/.test(caminho))await client.storage.from('quartos').remove([caminho])},
    async salvarEmpresa(e:Empresa){return empresaDeLinha(await executar('salvar_empresa_cadastro',{p_empresa:empresaParaLinha(e),p_tarifas:e.tarifas}),e.tarifas)},
    async completarFicha(h,o){return hospedeDeLinha(await executar('completar_ficha_contingencia',{p_hospede:h.id,p_campos:fichaParcialParaLinha(h)},o))},
    async listarConferencias(){return rpc('listar_contingencia_conferir')},
    async conferirCampo(id){await rpc('conferir_contingencia',{p_id:id})},
    async salvarHospede(h:Hospede){return hospedeDeLinha(await executar('cadastro:hospedes:salvar',hospedeParaLinha(h)))},
    async salvarVinculo(v:Vinculo){return vinculoDeLinha(await executar('cadastro:vinculos:salvar',vinculoParaLinha(v)))},
    async removerVinculo(id){await executar('cadastro:vinculos:remover',{id})},
    async verificarLimites(n){const tarifa=n.tarifa??Number(await rpc('tarifa_para',{p_acomodacao:n.acomodacaoId,p_empresa:n.empresaId}));return rpc('verificar_limites',{p_empresa:n.empresaId,p_hospedes:n.hospedeIds,p_entrada:n.entrada,p_saida:n.saida,p_tarifa:tarifa})},
    criarReserva:(n,o)=>estadia('criar_reserva',{...reserva(n),p_entrada:n.entrada},o),fazerCheckin:(n,o)=>estadia('fazer_checkin',{...reserva(n),p_ocorrido_em:o?.ocorridoEm??null},o),
    confirmarChegada:(id,o)=>estadia('confirmar_chegada',{p_estadia:id,p_ocorrido_em:o?.ocorridoEm??null},o),fazerCheckout:(id,o)=>estadia('fazer_checkout',{p_estadia:id,p_ocorrido_em:o?.ocorridoEm??null},o),cancelarReserva:(id,motivo,o)=>estadia('cancelar_reserva',{p_estadia:id,p_motivo:motivo},o),
    async definirStatusQuarto(id,status,o){return acomodacaoDeLinha(await executar('definir_status_quarto',{p_acomodacao:id,p_status:status},o))},confirmarReservaPendente:(id,o)=>estadia('confirmar_reserva_pendente',{p_estadia:id},o),async sinalDeVida(id,nome,segredo){await rpc('sinal_de_vida',{p_posto:id,p_nome:nome,p_segredo:segredo??postoAtual()?.segredo??''})},
    listarPostos:()=>rpc('listar_postos',{}),
    async autorizarPosto(nome,requisitos){const p=await rpc<{id:string;segredo:string}>('autorizar_posto',{p_posto:postoAtual()?.id??localStorage.getItem('refugio:posto')??null,p_nome:nome,p_requisitos:requisitos});guardarPosto(p);return p},
    async revogarPosto(id){await rpc('revogar_posto',{p_posto:id})},
    registrarPagamento:(p,o)=>pagamento('registrar_pagamento',{p_estadia:p.estadiaId??null,p_nota:p.notaId??null,p_valor:p.valor,p_forma:p.forma,p_recebido_em:p.recebidoEm,p_observacao:p.observacao,p_id:p.id??crypto.randomUUID(),p_ocorrido_em:o?.ocorridoEm??null},o),estornarPagamento:(id,motivo,o)=>pagamento('estornar_pagamento',{p_id:id,p_motivo:motivo},o),
    async preverNota(empresaId,estadiaId,ate,pedidoCompra,info){return await rpc('prever_nota',{p_empresa:empresaId,p_estadia:estadiaId,p_ate:ate,p_pedido_compra:pedidoCompra,p_info:info}) as SnapshotNota},
    solicitarNotaEmpresa:(id,ate,pedido,info,o)=>nota('solicitar_nota_empresa',{p_empresa:id,p_ate:ate,p_pedido_compra:pedido,p_info:info},o),solicitarNotaAvulsa:(id,info,o)=>nota('solicitar_nota_avulsa',{p_estadia:id,p_info:info},o),
    async preverNotaDireta(d){return await rpc('prever_nota_direta',direta(d)) as SnapshotNota},solicitarNotaDireta:(d,o)=>nota('solicitar_nota_direta',direta(d),o),marcarNotaEmitida:(id,numero,chave,o)=>nota('marcar_nota_emitida',{p_nota:id,p_numero_nota:numero,p_chave_acesso:chave},o),cancelarNota:(id,motivo,o)=>nota('cancelar_nota',{p_nota:id,p_motivo:motivo},o),
    async empresaCadastrarFuncionario(i,o){const v=i.vinculo;const result=await executar('empresa_cadastrar_funcionario',{p_tipo_doc:i.tipoDocumento,p_documento:i.documento,p_nome:i.nome,p_telefone:i.telefone,p_email:i.email,p_matricula:v.matricula??'',p_cargo:v.cargo??'',p_centro_custo:v.centroCusto??'',p_pode_reservar_sozinho:v.podeReservarSozinho??false,p_teto_diaria:v.tetoDiaria??0,p_teto_diarias_mes:v.tetoDiariasMes??0},o);return {vinculoId:String(result)}},
    async funcionarioJaVinculado(tipo,documento,empresaId){return await rpc('funcionario_ja_vinculado',{p_tipo:tipo,p_documento:documento,p_empresa:empresaId}) as boolean},
    async linkFicha(hospedeId){return (await api<{link:string}>('ficha/link',{hospedeId})).link},async fichaAbrir(a){return fichaDeResposta(await api<Linha>('ficha/abrir',a))},async fichaSalvar(token,hospede){await api('ficha/salvar',{token,hospede})},
    async auditarLeitura(acao,registroId){await api('auditoria/leitura',{acao,registroId:registroId??null})},
    async listarUsuarios():Promise<Usuario[]>{
      const usuarios=(await ler('perfis')).map(usuarioDeLinha)
      for(let i=0;i<usuarios.length;i+=200) {
        const lote=usuarios.slice(i,i+200)
        const bloqueios=await api<{usuarioId:string;bloqueadoAte:string}[]>('usuarios/bloqueios',{usuarioIds:lote.map(u=>u.id)})
        for(const b of bloqueios) {const u=lote.find(u=>u.id===b.usuarioId);if(u)u.bloqueadoAte=b.bloqueadoAte}
      }
      return usuarios
    },convidarUsuario:i=>api('usuarios/convidar',i),novoLinkAcesso:usuarioId=>api('usuarios/link',{usuarioId}),criarUsuario:i=>api('usuarios/criar',i),criarAcesso:a=>api('acessos/criar',a),novaSenhaAcesso:perfilId=>api('acessos/senha',{perfilId}),
    async minhaArea(){const lista=(x:unknown)=>(Array.isArray(x)?x:x?[x]:[]) as Linha[];const [v,e]=await Promise.all([rpc('funcionario_vinculos'),rpc('funcionario_estadias')]);return {vinculos:lista(v).map(r=>({empresaId:String(r.empresa_id),empresa:String(r.empresa??''),podeReservar:!!r.pode_reservar,tetoDiaria:Number(r.teto_diaria??0),tetoDiariasMes:Number(r.teto_diarias_mes??0)})),estadias:lista(e).map(r=>({id:String(r.id),codigo:String(r.codigo??''),status:String(r.status),entrada:String(r.entrada),saida:String(r.saida),quartoNumero:String(r.quarto_numero??''),quartoNome:String(r.quarto_nome??''),quartoTipo:String(r.quarto_tipo??''),empresa:String(r.empresa??''),aguardandoConfirmacao:!!r.aguardando_confirmacao}))}},
    async quartosParaFuncionario(empresaId){const r=await rpc('funcionario_acomodacoes',{p_empresa:empresaId});return ((Array.isArray(r)?r:r?[r]:[]) as Linha[]).map(r=>({id:String(r.id),numero:String(r.numero),nome:String(r.nome??''),tipo:String(r.tipo),capacidade:Number(r.capacidade),tarifa:Number(r.tarifa)}))},trocarSenhaUsuario:(usuarioId,senha)=>api('usuarios/senha',{usuarioId,senha}),trocarMinhaSenha:(usuario,senhaAtual,senhaNova)=>api('auth/trocar',{usuario,senhaAtual,senhaNova}),async desbloquearUsuario(usuarioId){await api('usuarios/desbloquear',{usuarioId})},async desativarUsuario(usuarioId){await api('usuarios/desativar',{usuarioId})},reativarUsuario:usuarioId=>api('usuarios/reativar',{usuarioId}),
    async restaurar(){throw new RuleError('Disponível somente na demo.')},async zerar(){throw new RuleError('Disponível somente na demo.')},async salvarEstadia(_e:Estadia){throw new RuleError('Use as ações de reserva, chegada e check-out.')},async salvarNota(_n:NotaFiscal){throw new RuleError('Use o fluxo manual de pedido de nota.')},
  }
  registrarPonte(r,{
    async resolver(op,posto,motivo){await rpc('resolver_pendencia_contingencia',{p_posto:posto,p_op_id:op.opId,p_rpc:op.rpc,p_motivo:motivo,p_segredo:postoAtual()?.segredo??''})},
    usuarioAtual(){
      const k=(client.auth as unknown as {storageKey:string}).storageKey
      try {
        const s=JSON.parse(localStorage.getItem(k)??'null')
        const payload=String(s?.access_token).split('.')[1].replace(/-/g,'+').replace(/_/g,'/')
        const claims=JSON.parse(atob(payload))
        if(claims.sub!==s?.user?.id)return null
        if(s?.user?.factors?.some((f:{factor_type:string;status:string})=>f.factor_type==='totp'&&f.status==='verified')) {
          if(claims.aal!=='aal2')return null
        }
        return s?.user?.id??null
      }catch{return null}
    },
    async sairOffline(){const k=(client.auth as unknown as {storageKey:string}).storageKey;localStorage.removeItem(k);localStorage.removeItem(k+'-user');localStorage.removeItem(k+'-code-verifier');localStorage.removeItem(storage);callbacks.forEach(cb=>cb(null))},
    async chaves(){const p=postoAtual();if(!p)throw new RuleError('Posto não autorizado.','POSTO_NAO_AUTORIZADO');return api<{chave:string;diretorio:string}>('contingencia/abrir',{posto:p.id,segredo:p.segredo})},
    async enviar(op,posto){const params=op.rpc==='salvarHospede'?[hospedeParaLinha(op.params[0] as Hospede)]:op.rpc==='completarFicha'?[fichaParcialParaLinha(op.params[0] as Partial<Hospede>&{id:string})]:op.params;return rpc('sincronizar_contingencia',{p_posto:posto,p_rpc:op.rpc,p_params:params,p_ocorrido_em:op.ocorridoEm,p_op_id:op.opId,p_segredo:postoAtual()?.segredo??''})},
  })
  return r
}
