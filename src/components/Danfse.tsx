/**
 * DANFSe — Documento Auxiliar da NFS-e, no desenho do padrão nacional (blocos emitente, tomador,
 * serviço, tributação e totais). Nesta demonstração a nota é fictícia e leva a tarja "sem valor fiscal".
 */
import type { ReactNode } from 'react'
import type { Hotel, NotaFiscal } from '../data/types'
import { brl, digits, maskCep, maskCnpj, maskCpf, maskFone } from '../lib/br'
import { cx } from './ui'

const doc = (v: string) => { const d = digits(v); return d.length === 14 ? maskCnpj(d) : d.length === 11 ? maskCpf(d) : v || '-' }
const ou = (v?: string) => (v && v.trim() ? v : '-')
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const valor = (n: number) => brl(n).replace(/ /g, ' ')

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="border-t border-black">
      <h3 className="bg-[#e9e9e9] px-2 py-0.5 text-[0.62rem] font-bold tracking-wide">{titulo}</h3>
      {children}
    </section>
  )
}

/** Uma linha de campos; cada campo ocupa `span` colunas de 12 */
function Linha({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-12 border-t border-[#bdbdbd] first:border-t-0">{children}</div>
}
function C({ l, v, span = 3, forte }: { l: string; v: ReactNode; span?: number; forte?: boolean }) {
  const cols: Record<number, string> = { 2: 'col-span-6 sm:col-span-2', 3: 'col-span-6 sm:col-span-3', 4: 'col-span-12 sm:col-span-4', 6: 'col-span-12 sm:col-span-6', 8: 'col-span-12 sm:col-span-8', 9: 'col-span-12 sm:col-span-9', 12: 'col-span-12' }
  return (
    <div className={cx(cols[span], 'min-w-0 border-l border-[#bdbdbd] px-2 py-0.5 first:border-l-0')}>
      <p className="text-[0.56rem] font-semibold uppercase leading-tight text-[#555]">{l}</p>
      <p className={cx('break-words text-[0.62rem] leading-tight', forte && 'font-bold')}>{v}</p>
    </div>
  )
}

/** QR de aparência: o real aponta para a consulta pública da NFS-e pela chave. Este não é lido. */
function QrFicticio({ semente }: { semente: string }) {
  const n = 25
  let h = 2166136261
  for (const ch of semente || 'previa') h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const bits: boolean[] = []
  for (let i = 0; i < n * n; i++) { h = Math.imul(h ^ (h >>> 13), 1274126177); bits.push((h >>> 7) % 2 === 0) }
  const marco = (x: number, y: number) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([a, b]) => x >= a && x < a + 7 && y >= b && y < b + 7)
  const noMarco = (x: number, y: number) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([a, b]) => {
    const dx = x - a, dy = y - b
    if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return false
    return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4)
  })
  return (
    <svg viewBox={`-1 -1 ${n + 2} ${n + 2}`} className="size-[84px]" shapeRendering="crispEdges" aria-label="QR code de consulta (ilustrativo)">
      <rect x={-1} y={-1} width={n + 2} height={n + 2} fill="#fff" />
      {bits.map((b, i) => {
        const x = i % n, y = Math.floor(i / n)
        const preto = marco(x, y) ? noMarco(x, y) : b
        return preto ? <rect key={i} x={x} y={y} width={1} height={1} fill="#000" /> : null
      })}
    </svg>
  )
}

export function Danfse({ nota, hotel, previa }: { nota: NotaFiscal; hotel: Hotel; previa?: boolean }) {
  const p=nota.snapshot.prestador,s=nota.snapshot.servico,fiscal=nota.snapshot.fiscal
  const h={...hotel,razaoSocial:p.razao_social,nomeFantasia:p.nome_fantasia,cnpj:p.cnpj,inscricaoMunicipal:p.inscricao_municipal,regime:p.regime,telefone:p.telefone,email:p.email,endereco:{...p.endereco,cidadeIbge:p.endereco.cidade_ibge},codTributacaoNacional:s.cod_tributacao_nacional,aliquotaIss:s.aliquota_iss}
  const simples = h.regime === 'SIMPLES' || h.regime === 'MEI'
  const homolog = nota.ambiente !== 'PRODUCAO'
  const end = nota.tomadorEndereco
  const emissao = previa || !nota.emitidaEm ? 'Na emissão' : dataHora(nota.emitidaEm)
  const competencia = s.competencia.split('-').reverse().join('/')
  const issRetido = nota.issRetido
  const liquido = nota.valor

  return (
    <div className="danfse-demo relative mx-auto flex min-h-[270mm] w-full max-w-[210mm] flex-col overflow-hidden border border-black bg-white font-[Arial,Helvetica,sans-serif] text-black">
      {/* tarja da demonstração */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
        <p className="rotate-[-28deg] text-center text-[2.6rem] font-extrabold leading-tight tracking-wider text-[#c0392b]/15 sm:text-[3.6rem]">
          {previa ? 'PRÉVIA' : 'SIMULAÇÃO'}<br />SEM VALOR FISCAL
        </p>
      </div>

      <header className="grid grid-cols-12 items-center gap-2 bg-[#eee] px-2 py-1">
        <div className="col-span-4 flex items-center gap-1"><span className="shrink-0 whitespace-nowrap text-[1.4rem] sm:text-[1.7rem] font-extrabold text-[#398b69]">NFS<span className="text-[#527fa5]">e</span></span><span className="text-[0.48rem] leading-tight">Nota Fiscal de<br/>Serviço eletrônica</span></div>
        <div className="col-span-4 text-center leading-tight"><p className="text-[0.72rem] font-extrabold">DANFSe v2.0</p><p className="text-[0.62rem] font-bold">Documento Auxiliar da NFS-e</p></div>
        <div className="col-span-4 text-[0.54rem] leading-tight"><p>Município: {h.endereco.cidade} - {h.endereco.uf}</p><p>Ambiente gerador: 2</p><p>Tipo de ambiente: {homolog?'2 · Homologação':'1'}</p></div>
      </header>
      <div className="grid grid-cols-12 border-t border-black">
        <div className="col-span-9">
          <Linha><C span={12} l="Chave de acesso da NFS-e" v={<span className="font-mono tracking-tight">{nota.chave || 'gerada na autorização'}</span>}/></Linha>
          <Linha><C span={4} l="Número da NFS-e" v={nota.numero || '-'} forte/><C span={4} l="Competência da NFS-e" v={competencia}/><C span={4} l="Data e hora da emissão da NFS-e" v={emissao}/></Linha>
          <Linha><C span={4} l="Número da DPS" v={nota.numeroDps||'-'}/><C span={4} l="Série da DPS" v={nota.serie}/><C span={4} l="Data e hora da emissão da DPS" v={emissao}/></Linha>
          <Linha><C span={4} l="Emitente da NFS-e" v="Prestador"/><C span={4} l="Situação da NFS-e" v={nota.status==='CANCELADA'?'Cancelada':'Simulação'}/><C span={4} l="Finalidade" v="NFS-e regular"/></Linha>
        </div>
        <div className="col-span-3 flex flex-col items-center justify-center border-l border-[#bdbdbd] p-1"><QrFicticio semente={nota.chave}/><p className="text-center text-[0.48rem] font-bold text-[#c0392b]">{nota.status==='CANCELADA'?'CANCELADA · ':''}SIMULAÇÃO<br/>SEM VALOR FISCAL</p></div>
      </div>

      <Bloco titulo="PRESTADOR / FORNECEDOR">
        <Linha>
          <C l="Prestador do serviço" v="Emitente" />
          <C l="CNPJ / CPF / NIF" v={doc(h.cnpj)} forte />
          <C l="Inscrição municipal" v={ou(h.inscricaoMunicipal)} />
          <C l="Telefone" v={h.telefone ? maskFone(h.telefone) : '-'} />
        </Linha>
        <Linha>
          <C span={6} l="Nome / Nome empresarial" v={h.razaoSocial.toUpperCase()} forte />
          <C span={6} l="E-mail" v={ou(h.email)} />
        </Linha>
        <Linha>
          <C span={6} l="Endereço" v={[h.endereco.logradouro, h.endereco.numero, h.endereco.bairro].filter(Boolean).join(', ').toUpperCase() || '-'} />
          <C l="Município" v={`${h.endereco.cidade} - ${h.endereco.uf}`.toUpperCase()} />
          <C l="CEP" v={h.endereco.cep ? maskCep(h.endereco.cep) : '-'} />
        </Linha>
        <Linha>
          <C span={6} l="Simples Nacional na data de competência" v={simples ? 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)' : 'Não optante'} />
          <C span={6} l="Regime de apuração tributária pelo SN" v={simples ? 'Regime de apuração dos tributos federais e municipal pelo SN' : '-'} />
        </Linha>
      </Bloco>

      <Bloco titulo="TOMADOR / ADQUIRENTE">
        <Linha>
          <C l="CNPJ / CPF / NIF" v={doc(nota.tomadorDoc)} forte />
          <C l="Inscrição municipal" v={ou(nota.tomadorIm)} />
          <C span={6} l="Telefone" v={nota.tomadorTelefone ? maskFone(nota.tomadorTelefone) : '-'} />
        </Linha>
        <Linha>
          <C span={6} l="Nome / Nome empresarial" v={nota.tomadorNome.toUpperCase()} forte />
          <C span={6} l="E-mail" v={ou(nota.tomadorEmail)} />
        </Linha>
        <Linha>
          <C span={6} l="Endereço" v={end ? [end.logradouro, end.numero, end.complemento, end.bairro].filter(Boolean).join(', ').toUpperCase() || '-' : '-'} />
          <C l="Município" v={end?.cidade ? `${end.cidade} - ${end.uf}`.toUpperCase() : '-'} />
          <C l="CEP" v={end?.cep ? maskCep(end.cep) : '-'} />
        </Linha>
      </Bloco>

      <Bloco titulo="DESTINATÁRIO E INTERMEDIÁRIO DA OPERAÇÃO">
        <p className="px-2 py-1 text-[0.66rem]">DESTINATÁRIO E INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADOS NA NFS-e</p>
      </Bloco>

      <Bloco titulo="SERVIÇO PRESTADO">
        <Linha>
          <C span={6} l="Código de tributação nacional" v={`${h.codTributacaoNacional.replace(/^(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3')} - Hospedagem em hotéis, apart-service condominiais, flat, apart-hotéis, hotéis residência, residence-service, suite service, hotelaria marítima, motéis, pensões e congêneres`} />
          <C l="Local da prestação" v={`${h.endereco.cidade} - ${h.endereco.uf}`.toUpperCase()} />
          <C l="País da prestação" v="-" />
        </Linha>
        <Linha>
          <C span={12} l="Descrição do serviço" v={<span className="whitespace-pre-line">{nota.descricao}</span>} />
        </Linha>
      </Bloco>

      <Bloco titulo="TRIBUTAÇÃO MUNICIPAL">
        <Linha>
          <C l="Tributação do ISSQN" v={fiscal?.tribISSQN?`Código ${fiscal.tribISSQN}`:'-'} />
          <C l="Município de incidência do ISSQN" v={`${h.endereco.cidade} - ${h.endereco.uf}`.toUpperCase()} />
          <C l="Regime especial de tributação" v="Nenhum" />
          <C l="Retenção do ISSQN" v={issRetido ? 'Retido pelo tomador' : 'Não retido'} />
        </Linha>
        <Linha>
          <C l="Valor do serviço" v={valor(nota.valor)} forte />
          <C l="Base de cálculo do ISSQN" v="-" />
          <C l="Alíquota aplicada" v={simples ? '-' : h.aliquotaIss ? `${h.aliquotaIss}%` : '-'} />
          <C l="ISSQN apurado" v="-" />
        </Linha>
      </Bloco>

      <Bloco titulo="TRIBUTAÇÃO FEDERAL (EXCETO CBS)">
        <Linha>
          <C l="IRRF" v="-" />
          <C l="Contribuição previdenciária - retida" v="-" />
          <C l="CSLL" v="-" />
          <C l="PIS / COFINS" v="-" />
        </Linha>
      </Bloco>

      <Bloco titulo="TRIBUTAÇÃO IBS/CBS">
        <Linha><C l="CST / cClassTrib" v="- / -"/><C span={9} l="Indicador de operação / Código IBGE incidência / Município incidência / Sigla UF" v="- / - / - / -"/></Linha>
        <Linha><C l="Exclusões e reduções da base de cálculo" v="-"/><C l="Base de cálculo após exclusões e reduções" v="-"/><C l="Red. alíquota IBS / Red. alíquota CBS" v="- / -"/><C l="Alíquota - IBS UF / IBS Mun" v="- / -"/></Linha>
        <Linha><C l="Alíquota efetiva municipal - IBS" v="-"/><C l="Valor apurado municipal - IBS" v="-"/><C l="Alíquota efetiva estadual - IBS" v="-"/><C l="Valor apurado estadual - IBS" v="-"/></Linha>
        <Linha><C l="Valor total apurado - IBS" v="-"/><C l="Alíquota - CBS" v="-"/><C l="Alíquota efetiva - CBS" v="-"/><C l="Valor total apurado - CBS" v="-"/></Linha>
      </Bloco>

      <Bloco titulo="VALOR TOTAL DA NFS-E">
        <Linha>
          <C l="Valor do serviço" v={valor(nota.valor)} />
          <C l="Desconto incondicionado" v="-" />
          <C l="ISSQN retido" v={issRetido ? 'Ver apuração do tomador' : '-'} />
          <C l="Valor líquido da NFS-e" v={valor(liquido)} forte />
        </Linha>
      </Bloco>

      <Bloco titulo="TOTAIS APROXIMADOS DOS TRIBUTOS">
        {fiscal?.pTotTribSN?<Linha><C span={12} l="Simples Nacional (%)" v={`${fiscal.pTotTribSN.replace('.',',')}%`}/></Linha>:<Linha>
          <C span={4} l="Federais" v="-" />
          <C span={4} l="Estaduais" v="-" />
          <C span={4} l="Municipais" v="-" />
        </Linha>}
      </Bloco>

      <div className="flex-1"><Bloco titulo="INFORMAÇÕES COMPLEMENTARES">
        <p className="px-2 py-1 text-[0.66rem] leading-snug">
          {nota.infoComplementar}{' '}
          {nota.status === 'CANCELADA' && <b>NFS-e cancelada{nota.motivoCancelamento ? `: ${nota.motivoCancelamento}` : ''}. </b>}
          Documento de demonstração gerado pelo sistema de hospedagem; número, chave e QR code são fictícios.
        </p>
      </Bloco></div>
      <div className="border-t border-black"><Linha><C l="Data de cientificação" v=" "/><C span={6} l="Identificação e assinatura" v=" "/><C l="Nº NFS-e / chave NFS-e" v={`${nota.numero||'-'} / ${nota.chave||'-'}`}/></Linha></div>
    </div>
  )
}
