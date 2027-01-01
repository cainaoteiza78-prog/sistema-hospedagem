// Leitura dos anexos no navegador, sem enviar nada a terceiros (grátis, pedido do dono 03/12/2026).
import { unzipSync, strFromU8 } from 'fflate'
import { dadosDoCartao, lerCsv, linhasDaPlanilha, linhasDoXlsx, type CartaoCnpj, type PlanilhaLida } from './anexos-nota'
import { buscarCep, buscarCnpj, hojeISO, maskCep, maskFone, type CnpjInfo } from './br'

export async function lerCartaoCnpj(arquivo: File): Promise<CartaoCnpj> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }), doc = await tarefa.promise
  try {
    let texto = ''
    for (let p = 1; p <= Math.min(doc.numPages, 3); p++) texto += (await (await doc.getPage(p)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' ') + '\n'
    return dadosDoCartao(texto)
  } finally { await tarefa.destroy() }
}

export async function lerPlanilha(arquivo: File): Promise<PlanilhaLida> {
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  if (/\.csv$/i.test(arquivo.name) || arquivo.type === 'text/csv') return linhasDaPlanilha(lerCsv(new TextDecoder().decode(bytes)), hojeISO())
  const zip = unzipSync(bytes, { filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name) })
  return linhasDaPlanilha(linhasDoXlsx(Object.fromEntries(Object.entries(zip).map(([k, v]) => [k, strFromU8(v)]))), hojeISO())
}

/** Cartão lido → dados da empresa. A Receita (BrasilAPI) traz o código IBGE e preenche o que o cartão não trouxe;
 *  sem internet ou sem resposta, vale o próprio cartão e o IBGE sai do CEP. O e-mail do cartão tem preferência. */
export async function empresaDoCartao(c: CartaoCnpj): Promise<CnpjInfo & { fonte: 'receita' | 'cartao' }> {
  const doCartao: CnpjInfo = {
    razaoSocial: c.razaoSocial, nomeFantasia: c.nomeFantasia, cep: c.cep ? maskCep(c.cep) : '', logradouro: c.logradouro, numero: c.numero, complemento: c.complemento,
    bairro: c.bairro, cidade: c.cidade, uf: c.uf, ibge: '', telefone: c.telefone ? maskFone(c.telefone) : '', email: c.email, situacao: c.situacao, cnae: '', simples: null,
  }
  const r = await buscarCnpj(c.cnpj)
  const m: CnpjInfo = r ? { ...r } : doCartao
  if (r) for (const k of Object.keys(doCartao) as (keyof CnpjInfo)[]) if (!m[k] && doCartao[k]) (m as unknown as Record<string, unknown>)[k] = doCartao[k]
  if (c.email) m.email = c.email
  if (!/^\d{7}$/.test(m.ibge) && m.cep) {
    const cep = await buscarCep(m.cep)
    if (cep) { m.ibge = cep.ibge; m.cidade ||= cep.cidade; m.uf ||= cep.uf; m.bairro ||= cep.bairro; m.logradouro ||= cep.logradouro }
  }
  return { ...m, fonte: r ? 'receita' : 'cartao' }
}
