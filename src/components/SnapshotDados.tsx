import type { SnapshotNota } from '../data/types'
import { brl, dataBR } from '../lib/br'
import { Button, useToast } from './ui'
import {FORMAS_COBRANCA,REGIMES,label} from '../data/dominios'

export function SnapshotDados({ s, copiar = false }: { s: SnapshotNota; copiar?: boolean }) {
  const toast = useToast()
  const endereco = (e: SnapshotNota['tomador']['endereco']) => [e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.uf, e.cep, e.cidade_ibge].filter(Boolean).join(' · ')
  const campos: [string, string][] = [
    ['Prestador', s.prestador.razao_social], ['Nome fantasia', s.prestador.nome_fantasia], ['CNPJ do hotel', s.prestador.cnpj], ['IM do hotel', s.prestador.inscricao_municipal], ['Regime', label(REGIMES,s.prestador.regime)], ['Endereço do hotel', endereco(s.prestador.endereco)], ['Contato do hotel', [s.prestador.telefone, s.prestador.email].filter(Boolean).join(' · ')],
    ['Tomador', s.tomador.nome], ['Documento', s.tomador.documento], ['IM do tomador', s.tomador.inscricao_municipal], ['IE do tomador', s.tomador.inscricao_estadual], ['Endereço', endereco(s.tomador.endereco)], ['E-mail da nota', s.tomador.email],
    ['Serviço', s.servico.descricao], ['Competência', dataBR(s.servico.competencia)], ['Valor', brl(s.servico.valor_total)], ['ISS retido', s.servico.iss_retido ? 'Sim' : 'Não'], ['Item LC116', s.servico.item_lc116], ['Tributação nacional', s.servico.cod_tributacao_nacional], ['NBS', s.servico.cod_nbs], ['CNAE', s.servico.cnae], ['Alíquota ISS', s.servico.aliquota_iss], ['Município do serviço', s.servico.municipio_ibge], ['Pedido de compra', s.servico.pedido_compra], ['Observações', [s.servico.observacoes_nota, s.servico.info_complementar].filter(Boolean).join(' ')],
    ['Vencimento', dataBR(s.cobranca.vencimento)], ['Cobrança', label(FORMAS_COBRANCA,s.cobranca.forma)], ['Banco / agência / conta', [s.cobranca.banco, s.cobranca.agencia, s.cobranca.conta].filter(Boolean).join(' / ')], ['Chave Pix', s.cobranca.chave_pix],
  ]
  return <dl className="divide-y divide-line">{campos.filter(([, v]) => v).map(([label, v]) => <div key={label} className="flex items-center gap-3 py-2"><div className="min-w-0 flex-1"><dt className="text-micro text-muted">{label}</dt><dd className="whitespace-pre-wrap break-words text-caption font-semibold">{v}</dd></div>{copiar && <Button size="sm" variant="secondary" onClick={async () => { try { await navigator.clipboard.writeText(v); toast('Campo copiado.') } catch { toast('Não foi possível copiar.', 'erro') } }} aria-label={`Copiar ${label}`}>Copiar</Button>}</div>)}</dl>
}
