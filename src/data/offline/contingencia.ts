import type {DB,Hospede,NotaFiscal} from '../types'
import {guardarSenhaSessao,senhaSessao,esquecerSenhaSessao} from './senha-sessao'
import {criarRepoLocal,DB_KEY,type Armazenamento} from '../repo/motor'
import {RuleError,type Repositorio,type Sessao,type OpcoesOperacao} from '../repo/contrato'
import {pendenciasFnrh,aSolicitarNota,dataFechamento} from '../regras'
import {chaveDaSessao,cifrar,decifrar,indexedDBLocal,type Persistencia} from './cofre'
import {novoEnvelope,abrirPeloServidor,abrirPeloPin,trocarPin,type Envelope} from './envelope'
import {copiaComDiretorio} from './minimo'
import {buscarDiretorio} from './diretorio'
import {dependencias,bloqueios,trocarHospede} from './dependencias'
import {faltasComplemento} from './mesclagem'
import {codigoSeguro,mensagens} from './mensagens'
import {rotulosPermitidos} from './rotulos'
import {ponteDe,type Ponte,type Operacao} from './ponte'

interface Estado {db:DB;fila:Operacao[];atualizadoEm:string;sessao:Sessao;ate:number;revogado?:boolean;chaveDiretorio?:string}
export interface Situacao {pin:'nenhum'|'criar'|'abrir'|'bloqueado';pronto:boolean;offline:boolean;simulado:boolean;pendentes:number;sincronizando:boolean;atualizadoEm:string;erro:string;fila:Operacao[]}
export interface Controle {buscar(termo:string):Promise<NonNullable<DB['diretorio']>>;definirPin(pin:string,confirmacao:string):Promise<void>;abrirPin(pin:string):Promise<void>;novoPin():void;estado():Situacao;assinar(cb:()=>void):()=>void;desligar():void;simular():Promise<void>;sincronizar():Promise<void>;tentarNovamente(opId:string):Promise<void>;resolver(opId:string,motivo:string):Promise<void>}
const controles=new WeakMap<Repositorio,Controle>()
export const controleDe=(r:Repositorio)=>controles.get(r)
const nomes=['auditarLeitura','criarReserva','confirmarChegada','fazerCheckin','fazerCheckout','registrarPagamento','cancelarReserva','definirStatusQuarto','salvarHospede','completarFicha','solicitarNotaEmpresa','solicitarNotaAvulsa'] as const
type Nome=typeof nomes[number]
const contextoKey='refugio:contingencia:contexto'
interface Contexto {id:string;material?:string}
interface Ambiente {persistencia?:Persistencia;ponte?:Ponte;online?:()=>boolean;storage?:Storage;posto?:()=>string|null;sw?:boolean}

export function comContingencia(base:Repositorio,amb:Ambiente={}):Repositorio {
  if(controles.has(base))return base
  const persistencia=amb.persistencia??indexedDBLocal(),storage=amb.storage??localStorage
  const ponte=amb.ponte??ponteDe(base),online=amb.online??(()=>navigator.onLine)
  const posto=amb.posto??(()=>localStorage.getItem('refugio:posto'))
  let estado:Estado|undefined,chave:CryptoKey|undefined,id='',simulado=false,sincronizando=false,erro='',revogado=false,ultimo:Sessao|null=null
  let envelope:Envelope|undefined,dadosPin:Estado|undefined,chavesServidor:{chave:string;diretorio:string}|undefined,pin:Situacao['pin']='nenhum',pendentesSelados=0
  const ouvintes=new Set<()=>void>(),avisar=()=>ouvintes.forEach(f=>f())
  const foraEquipe=()=>base.modo==='demo'&&typeof location!=='undefined'&&/^\/(portal|ficha|emissor|login|primeiro-acesso)(\/|$)/.test(location.hash.slice(1))
  const permitido=()=>!revogado&&!!chave&&!!estado&&!estado.revogado&&!estado.sessao.mfaPendente&&['GERENTE','RECEPCAO'].includes(estado.sessao.papel)&&!foraEquipe()&&Date.now()<estado.ate&&(!ponte?.usuarioAtual||ponte.usuarioAtual()===estado.sessao.usuarioId)
  const semRede=()=>simulado||!online()
  const exigir=()=>{if(!permitido()||!chave)throw new RuleError('Contingência indisponível. Entre online com a equipe num posto registrado antes da queda.')}
  const salvar=async(v:Estado)=>{if(!chave||!id)throw new RuleError('Cache indisponível.');if(!envelope)throw new RuleError('Entre de novo com sua senha antes de preparar o cofre.');await persistencia.gravar(id,{...await cifrar(chave,v),versao:2,envelope,pendentes:v.fila.length,ate:v.ate,revogado:v.revogado});estado=v;avisar()}
  const ler=async()=>{if(chave&&id){const b=await persistencia.ler(id);if(b){envelope=b.envelope??envelope;estado=await decifrar<Estado>(chave,b);for(const op of estado.fila)op.dependencias??=dependencias(estado.db,op.rpc,op.params);avisar()}}}
  const travar=<T>(f:()=>Promise<T>,identidade=id)=>typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('refugio:contingencia:'+identidade,f):f()
  const memoria=(dados:DB):Armazenamento=>{
    let raw=JSON.stringify(dados)
    return {getItem:k=>k===DB_KEY?raw:null,setItem:(k,v)=>{if(k===DB_KEY)raw=v}}
  }
  async function retomar(verificar=true) {
    if(estado)return
    const ctx=storage.getItem(contextoKey)
    if(!ctx)return
    const c=JSON.parse(ctx) as Contexto;id=c.id
    const blob=await persistencia.ler(id)
    if(!blob)return
    pendentesSelados=blob.pendentes??0;revogado=!!blob.revogado
    if(blob.versao!==2||!blob.envelope){pin='criar';erro='Reconecte e autorize este posto para proteger a cópia anterior com sua senha.';avisar();return}
    envelope=blob.envelope
    if(!chave){pin=envelope.falhas>=5?'bloqueado':'abrir';avisar();return}
    await ler()
    const recuperado=estado as Estado|undefined
    if(verificar&&recuperado&&Date.now()>=recuperado.ate)throw new RuleError('Sessão do posto venceu. Reconecte e entre novamente; a fila está preservada.')
  }
  async function registrarWorker() { /* Private candidate: service worker registration intentionally disabled; original worker retained outside audit. */ }
  async function habilitar(s:Sessao|null,p:string) {
    const pessoa=s??(base.modo==='demo'?{usuarioId:'equipe-demo',nome:'Recepção demo',papel:'GERENTE' as const,empresaId:null}:null)
    if(!pessoa||pessoa.mfaPendente||!['GERENTE','RECEPCAO'].includes(pessoa.papel)||foraEquipe())return
    const novoId=`${base.modo}:${pessoa.usuarioId}:${p}`
    await travar(async()=>{
      const ctx=storage.getItem(contextoKey),c=ctx?JSON.parse(ctx) as Contexto:null
      if(c?.id&&c.id!==novoId){const antigo=await persistencia.ler(c.id);if(antigo?.versao===1||(antigo?.pendentes??0)>0||estado?.fila.length)throw new RuleError('Há fila da sessão anterior. Entre com aquela conta para sincronizar; outra pessoa não recebe sua chave.');await persistencia.apagar(c.id);estado=undefined;chave=undefined;envelope=undefined}
      const material=base.modo==='demo'?{chave:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('refugio:exemplo:cofre:v2'))),b=>b.toString(16).padStart(2,'0')).join(''),diretorio:'d'.repeat(64)}:await ponte?.chaves()
      if(!material)throw new RuleError('Não foi possível preparar a contingência com esta sessão.')
      chavesServidor=material;id=novoId
      const blob=await persistencia.ler(id)
      if(blob?.versao===2&&blob.envelope){
        envelope={...blob.envelope,falhas:0};chave=await abrirPeloServidor(envelope,material.chave,id);await ler();envelope={...envelope!,falhas:0};pin='nenhum'
        // A cópia sempre fica trancada com a senha do último login neste computador.
        if(senhaSessao())envelope=await trocarPin(envelope,material.chave,senhaSessao(),id)
      }else if(blob&&c?.material&&c.id===id){
        // Importação só após validação online de sessão/posto; a fila não é apagada.
        estado=await decifrar<Estado>(await chaveDaSessao(c.material,id),blob)
      }
      const dados=await base.carregar(s),ate=base.modo==='real'?Number(localStorage.getItem('refugio:logado-em'))+12*3600_000:Date.now()+12*3600_000
      const v:Estado={db:estado?.fila.length?estado.db:await copiaComDiretorio(dados,estado?.chaveDiretorio??chavesServidor!.diretorio),fila:estado?.fila??[],atualizadoEm:new Date().toISOString(),sessao:pessoa,ate,revogado:false,chaveDiretorio:material.diretorio}
      if(chave&&envelope){await salvar(v);storage.setItem(contextoKey,JSON.stringify({id}));await registrarWorker()}
      else if(senhaSessao()){const novo=await novoEnvelope(material.chave,senhaSessao(),id);chave=novo.chave;envelope=novo.envelope;await salvar(v);storage.setItem(contextoKey,JSON.stringify({id}));pin='nenhum';await registrarWorker()}
      else {dadosPin=v;pin='criar';avisar()}
    },novoId)
  }
  async function definirPin(valor:string,confirmacao:string) {
    if(semRede()||!chavesServidor||!id)throw new RuleError('Reconecte com sua conta e num posto autorizado para preparar a cópia.')
    if(valor.length<6||valor!==confirmacao)throw new RuleError('Informe e confirme a mesma senha (mínimo de 6 caracteres).')
    await travar(async()=>{
      if(dadosPin){const novo=await novoEnvelope(chavesServidor!.chave,valor,id);chave=novo.chave;envelope=novo.envelope;await salvar(dadosPin);dadosPin=undefined}
      else {await ler();if(!envelope||!estado)throw new RuleError('Cofre indisponível.');envelope=await trocarPin(envelope,chavesServidor!.chave,valor,id);await salvar(estado)}
      storage.setItem(contextoKey,JSON.stringify({id}));pin='nenhum';erro='';pendentesSelados=0;await registrarWorker();avisar()
    })
  }
  async function abrirPin(valor:string) {
    await retomar(false)
    if(!id||!envelope)throw new RuleError('Este posto precisa ser preparado online antes da queda.')
    await travar(async()=>{
      const blob=await persistencia.ler(id);if(!blob?.envelope)throw new RuleError('Cofre indisponível.');envelope=blob.envelope
      try{chave=await abrirPeloPin(envelope,valor,id)}catch{
        envelope={...envelope,falhas:Math.min(5,envelope.falhas+1)};await persistencia.gravar(id,{...blob,envelope});pin=envelope.falhas>=5?'bloqueado':'abrir';avisar();throw new RuleError(envelope.falhas>=5?'Senha bloqueada nesta cópia. Reconecte para recuperar; a fila está preservada.':'Senha incorreta. Use a senha com que você entrou pela última vez neste computador; a fila está preservada.')
      }
      await ler();if(revogado&&estado){if(!estado.fila.length){await persistencia.apagar(id);storage.removeItem(contextoKey);chave=undefined;estado=undefined;envelope=undefined;pin='nenhum';avisar();throw new RuleError('Posto revogado. A cópia sem pendências foi removida.')}await salvar({...estado,revogado:true})}exigir();envelope={...envelope!,falhas:0};await salvar(estado!);pin='nenhum';erro='';pendentesSelados=0;avisar()
    })
  }
  async function suspenderPosto() {
    revogado=true;await retomar(false)
    await travar(async()=>{
      await ler()
      if(!chave&&id){const blob=await persistencia.ler(id);if(blob)await persistencia.gravar(id,{...blob,revogado:true})}
      else if(estado?.fila.length)await salvar({...estado,revogado:true})
      else if(id){await persistencia.apagar(id);storage.removeItem(contextoKey);estado=undefined;chave=undefined}
      if(typeof navigator!=='undefined'&&'serviceWorker' in navigator)for(const reg of await navigator.serviceWorker.getRegistrations())if(reg.scope===location.origin+'/')await reg.unregister()
      if('caches' in globalThis)for(const k of await caches.keys())if(k.startsWith('workbox-precache'))await caches.delete(k)
    })
  }
  async function atualizarCache(dados:DB) {
    if(!permitido())return
    await travar(async()=>{await ler();if(estado&&!estado.fila.length)await salvar({...estado,db:await copiaComDiretorio(dados,estado?.chaveDiretorio??chavesServidor!.diretorio),atualizadoEm:new Date().toISOString()})})
  }
  async function local(nome:Nome,args:unknown[],o:OpcoesOperacao) {
    exigir();await ler()
    const anterior=estado!,mem=memoria(anterior.db),repo=criarRepoLocal(mem,()=>anterior.sessao)
    let resultado:unknown
    if(anterior.fila.length>=1000)throw new RuleError('A fila deste posto atingiu o limite. Reconecte e sincronize antes de continuar.')
    if(nome==='auditarLeitura')resultado=undefined
    else if(nome==='completarFicha'){
      const p=args[0] as Partial<Hospede>&{id:string},h=anterior.db.hospedes.find(h=>h.id===p.id)
      if(!h)throw new RuleError('Hóspede não encontrado.');if(faltasComplemento(anterior.db,h,p).length)throw new RuleError('Preencha todos os campos faltantes antes de continuar.')
      resultado=await repo.completarFicha(p,o)
    }else if(nome==='salvarHospede') {
      const h=args[0] as Hospede
      if(anterior.db.hospedes.some(x=>x.id===h.id))throw new RuleError('Offline, cadastre somente um walk-in novo. Correções de fichas existentes precisam de internet.')
      if(pendenciasFnrh(h).length||!h.consentimentoEm)throw new RuleError('Complete a ficha e o aceite LGPD antes de guardar o walk-in.')
      args=[{...h,rg:'',rgOrgao:'',profissao:'',veiculoPlaca:'',veiculoModelo:'',observacoes:'',tokenFicha:''}]
      resultado=await repo.salvarHospede(args[0] as Hospede)
    }else if(nome==='solicitarNotaEmpresa'||nome==='solicitarNotaAvulsa') {
      const candidatas=aSolicitarNota(anterior.db).filter(e=>nome==='solicitarNotaEmpresa'?e.empresaId===args[0]&&dataFechamento(e)<=String(args[1]):e.id===args[0]&&!e.empresaId)
      if(!candidatas.length)throw new RuleError('Nenhuma estadia encerrada disponível para preparar o pedido.')
      if(anterior.fila.some(op=>op.rpc===nome&&op.params[0]===args[0]))throw new RuleError('Esse pedido já está aguardando sincronização.')
      // Pedido é intenção; snapshot fiscal só nasce após validação online.
      resultado=undefined as unknown as NotaFiscal
    }else resultado=await (repo[nome] as (...p:unknown[])=>Promise<unknown>)(...args,o)
    const nova=await repo.carregar(anterior.sessao)
    for(const e of nova.estadias)if(e.id===(resultado as {id?:string}|undefined)?.id){e.registradoOffline=true;if(nome==='criarReserva')e.aguardandoConfirmacao=true}
    for(const p of nova.pagamentos)if(p.id===(resultado as {id?:string}|undefined)?.id)p.registradoOffline=true
    await salvar({...anterior,db:nova,fila:[...anterior.fila,{opId:o.opId!,rpc:nome,params:args,ocorridoEm:o.ocorridoEm!,dependencias:dependencias(anterior.db,nome,args)}]})
    return resultado
  }
  async function enviar(op:Operacao) {
    if(base.modo==='real') {
      if(!ponte)throw new RuleError('Sincronização indisponível.')
      return ponte.enviar(op,posto()!)
    }
    const ack='refugio:demo:operacoes:v2',recebidas=JSON.parse(localStorage.getItem(ack)??'{}') as Record<string,unknown>
    if(Object.hasOwn(recebidas,op.opId))return recebidas[op.opId]
    const resultado=ponte?await ponte.enviar(op,posto()!):await (base[op.rpc as Nome] as (...p:unknown[])=>Promise<unknown>)(...op.params,{opId:op.opId,ocorridoEm:op.ocorridoEm})
    if(resultado&&typeof resultado==='object'&&'entrada' in resultado)await base.salvarEstadia({...resultado as DB['estadias'][number],registradoOffline:true})
    localStorage.setItem(ack,JSON.stringify({...recebidas,[op.opId]:resultado??null}));return resultado
  }
  async function sincronizar() {
    if(semRede()||!permitido()||sincronizando)return
    sincronizando=true;avisar()
    try {await travar(async()=>{
      await ler()
      for(const opId of estado?.fila.map(op=>op.opId)??[]) {
        if(!online()||simulado)break
        const op=estado!.fila.find(op=>op.opId===opId);if(!op||op.erro||bloqueios(estado!.fila).has(opId))continue
        let resultado:unknown
        try {resultado=await enviar(op)}
        catch(e) {
          if(e instanceof TypeError||!online()){erro='Conexão interrompida. A fila está preservada.';break}
          op.codigo=codigoSeguro(e instanceof RuleError?e.codigo:'')
          op.erro=mensagens[op.codigo]?.ocorreu??'O servidor não confirmou esta operação.'
          op.camposFaltantes=e instanceof RuleError?e.camposFaltantes.filter(x=>rotulosPermitidos.has(x)):[]
          await salvar(estado!);continue
        }
        const seguinte=structuredClone(estado!),r=resultado as {mesclado?:boolean;idOffline?:string;id?:string}|undefined
        seguinte.fila=seguinte.fila.filter(op=>op.opId!==opId)
        if(r?.mesclado&&r.idOffline&&r.id)trocarHospede(seguinte.db,seguinte.fila,r.idOffline,r.id)
        await salvar(seguinte)
      }
      if(estado&&!estado.fila.length){const dados=await base.carregar(ultimo);await salvar({...estado,db:await copiaComDiretorio(dados,estado?.chaveDiretorio??chavesServidor!.diretorio),atualizadoEm:new Date().toISOString()});erro=''}
    })}finally{sincronizando=false;avisar()}
  }
  async function resolver(opId:string,motivo:string) {
    exigir()
    if(semRede()||motivo.trim().length<10)throw new RuleError('Reconecte e registre como a equipe resolveu a pendência, com pelo menos 10 caracteres.')
    await travar(async()=>{
      await ler();const op=estado!.fila.find(op=>op.opId===opId)
      if(!op?.erro)throw new RuleError('Selecione uma operação recusada para registrar a resolução.')
      if(base.modo==='real'){if(!ponte?.resolver)throw new RuleError('Resolução indisponível.');await ponte.resolver(op,posto()!,motivo.trim())}
      else localStorage.setItem('refugio:demo:resolucao:'+opId,JSON.stringify({rpc:op.rpc,motivo:motivo.trim(),em:new Date().toISOString()}))
      await salvar({...estado!,fila:estado!.fila.filter(op=>op.opId!==opId)})
    })
    await sincronizar()
  }
  const conectado=()=>{avisar();void (async()=>{const p=posto();if(p)await r.sinalDeVida(p,'Recepção');else await sincronizar()})().catch(()=>{erro='Não foi possível preparar ou sincronizar este posto. A fila está preservada.';avisar()})}
  const estadoPublico=():Situacao=>{const bloqueadas=bloqueios(estado?.fila??[]);return {pin,pronto:permitido(),offline:semRede(),simulado,pendentes:estado?.fila.length??pendentesSelados,sincronizando,atualizadoEm:estado?.atualizadoEm??'',erro,fila:estado?.fila.map(op=>({...op,bloqueadaPor:bloqueadas.get(op.opId),params:[]}))??[]}}
  const controle:Controle={async buscar(termo){exigir();return buscarDiretorio(estado!.db,estado!.chaveDiretorio!,termo)},definirPin,abrirPin,novoPin(){if(semRede()||!permitido())throw new RuleError('Reconecte para redefinir o PIN.');pin='criar';avisar()},resolver,estado:estadoPublico,assinar(cb){ouvintes.add(cb);return()=>ouvintes.delete(cb)},desligar(){if(typeof window!=='undefined'){window.removeEventListener('offline',avisar);window.removeEventListener('online',conectado)}ouvintes.clear()},async simular(){if(base.modo!=='demo')throw new RuleError('Simulação disponível somente na demo.');exigir();simulado=!simulado;avisar();if(!simulado)await sincronizar()},sincronizar,async tentarNovamente(opId){exigir();await travar(async()=>{await ler();const op=estado!.fila.find(op=>op.opId===opId);if(op)delete op.erro;await salvar(estado!)});await sincronizar()}}
  const r=new Proxy(base,{get(alvo,nome,receptor){
    if(nome==='aoMudarSessao')return base.aoMudarSessao.bind(base)
    if(nome==='sessao')return async()=>{
      if(semRede()){await retomar();if(!chave||!estado)return null;exigir();return base.modo==='demo'?null:estado!.sessao}
      const s=await base.sessao();ultimo=s;return s
    }
    if(nome==='carregar')return async(s:Sessao|null)=>{
      ultimo=s
      if(semRede()){await retomar();if(!chave&&(pin==='abrir'||pin==='bloqueado'))throw new RuleError('Digite sua senha para abrir esta cópia sem internet.','PIN_REQUERIDO');exigir();return travar(async()=>{await ler();return structuredClone(estado!.db)})}
      if(estado?.fila.length&&permitido()){await sincronizar();if(estado.fila.length)return structuredClone(estado.db)}
      const dados=await base.carregar(s)
      if(permitido()&&Date.now()-Date.parse(estado!.atualizadoEm)>=60_000)await travar(async()=>{await ler();if(!estado!.fila.length)await salvar({...estado!,db:await copiaComDiretorio(dados,estado?.chaveDiretorio??chavesServidor!.diretorio),atualizadoEm:new Date().toISOString()})})
      return dados
    }
    if(nome==='sinalDeVida')return async(p:string,n:string)=>{if(semRede())return;try{await base.sinalDeVida(p,n);revogado=false;await habilitar(await base.sessao(),p);erro='';await sincronizar()}catch(e){if(e instanceof RuleError&&e.codigo==='POSTO_NAO_AUTORIZADO'){await suspenderPosto();erro=estado?.fila.length?'Este posto foi revogado. A fila está preservada em Pendências. Peça ao gerente para reautorizar este computador antes de sincronizar.':'Este navegador funciona online. Para contingência, peça ao gerente para autorizar este computador em Postos.'}else erro='Não foi possível preparar a contingência. Confira a conexão.';avisar();throw e}}
    if(nome==='autorizarPosto')return async(n:string,requisitos:boolean)=>{if(semRede())throw new RuleError('Autorizar posto precisa de internet.');const p=await base.autorizarPosto(n,requisitos);revogado=false;await base.sinalDeVida(p.id,n,p.segredo);await habilitar(await base.sessao(),p.id);erro='';return p}
    if(nome==='revogarPosto')return async(p:string)=>{if(semRede())throw new RuleError('Revogar posto precisa de internet.');await base.revogarPosto(p);if(p===posto()){await suspenderPosto();erro='Posto revogado. Novas operações offline estão bloqueadas; eventuais pendências ficam preservadas.';avisar()}}
    if(nome==='entrar')return async(usuario:string,senha:string)=>{guardarSenhaSessao(senha);try{return await base.entrar(usuario,senha)}catch(e){esquecerSenhaSessao();throw e}}
    if(nome==='trocarMinhaSenha')return async(usuario:string,atual:string,nova:string)=>{
      const r=await base.trocarMinhaSenha(usuario,atual,nova);guardarSenhaSessao(nova)
      if(chave&&envelope&&chavesServidor&&id)await travar(async()=>{await ler();if(envelope&&estado){envelope=await trocarPin(envelope,chavesServidor!.chave,nova,id);await salvar(estado)}})
      return r
    }
    if(nome==='sair')return async(todos=false)=>{
      if(todos&&!online())throw new RuleError('Reconecte para sair de todos os aparelhos. Sem internet, use Sair para encerrar somente este posto.')
      await retomar(false)
      return travar(async()=>{
        await ler()
        if(!chave&&id&&await persistencia.ler(id))throw new RuleError('Abra a cópia com sua senha ou reconecte com sua conta antes de sair; a fila está preservada.');
        if(estado?.fila.length||pendentesSelados>0)throw new RuleError('Há operações aguardando envio. Sincronize ou resolva as pendências antes de sair; nada será apagado em silêncio.')
        if(!online()&&base.modo==='real'){if(!ponte?.sairOffline)throw new RuleError('Reconecte para encerrar a sessão deste posto.');await ponte.sairOffline()}else await base.sair(todos)
        if(id)await persistencia.apagar(id)
        storage.removeItem(contextoKey);estado=undefined;chave=undefined;envelope=undefined;chavesServidor=undefined;dadosPin=undefined;pin='nenhum';id='';simulado=false;esquecerSenhaSessao();avisar()
        if('serviceWorker' in navigator){for(const reg of await navigator.serviceWorker.getRegistrations())if(reg.scope===location.origin+'/')await reg.unregister()}
        if('caches' in globalThis)for(const k of await caches.keys())if(k.startsWith('workbox-precache'))await caches.delete(k)
      })
    }
    if(typeof nome==='string'&&nomes.includes(nome as Nome))return async(...args:unknown[])=>{
      const n=nome as Nome,index=n==='auditarLeitura'||n==='cancelarReserva'||n==='definirStatusQuarto'?2:n==='solicitarNotaEmpresa'?4:n==='solicitarNotaAvulsa'?2:1
      const o={...(args[index] as OpcoesOperacao|undefined),opId:(args[index] as OpcoesOperacao|undefined)?.opId??crypto.randomUUID(),ocorridoEm:(args[index] as OpcoesOperacao|undefined)?.ocorridoEm??new Date().toISOString()}
      const p=Array.from({length:index},(_,i)=>args[i])
      if(n==='criarReserva'||n==='fazerCheckin'||n==='registrarPagamento')p[0]={...(p[0] as object),id:(p[0] as {id?:string}).id??crypto.randomUUID()}
      if(!semRede()&&!estado?.fila.length) {
        let resultado:unknown,salvou=false
        try{resultado=await (base[n] as (...p:unknown[])=>Promise<unknown>)(...p,o);salvou=true}
        catch(e){if(e instanceof RuleError||n==='salvarHospede')throw e;await retomar()}
        if(salvou){if(permitido()&&n!=='auditarLeitura')try{await atualizarCache(await base.carregar(ultimo))}catch{chave=undefined;erro='Salvo online; não foi possível atualizar o cache. Prepare o posto novamente antes de operar offline.';avisar()}return resultado}
      }
      return travar(()=>local(n,p,o))
    }
    const v=Reflect.get(alvo,nome,receptor)
    if(typeof v==='function')return async(...args:unknown[])=>{
      if(semRede()) {
        if(nome==='verificarLimites'){exigir();return criarRepoLocal(memoria(estado!.db),()=>estado!.sessao).verificarLimites(args[0] as Parameters<Repositorio['verificarLimites']>[0])}
        throw new RuleError('Esta ação precisa de internet. Na contingência use chegada, check-in, check-out, pagamento, cancelamento, situação do quarto ou preparar pedido de nota.')
      }
      const resultado=await v(...args)
      if(['restaurar','zerar','salvarHotel','salvarEmpresa','salvarVinculo','salvarAcomodacao','removerEmpresa','removerHospede','removerVinculo','removerAcomodacao','acomodacoesEmLote','equipeCadastrarFuncionario','estornarPagamento','emitirNota','consultarNota','gerarPdfNota','cancelarNotaAutomatica','cancelarNota','marcarNotaEmitida','confirmarReservaPendente'].includes(String(nome)))await atualizarCache(await base.carregar(ultimo))
      return resultado
    }
    return v
  }})
  controles.set(r,controle)
  if(typeof window!=='undefined') {
    window.addEventListener('offline',avisar)
    window.addEventListener('online',conectado)
  }
  return r
}
