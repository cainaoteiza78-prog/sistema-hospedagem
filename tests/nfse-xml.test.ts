import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {lerXML,lerRetorno,xmlDoRetorno,erroRetorno,escalar} from '../api/_lib/nfse/xml.js'
test('N3: respostas XML, String escapada, JSON e gzip preservam o XML assinado sem reserializar',()=>{
 const xml='<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS123"><nNFSe>12</nNFSe><xNome>A &amp; B</xNome></infNFSe></NFSe>'
 for(const resposta of [xml,JSON.stringify({xml}),JSON.stringify({nfseXmlGZipB64:gzipSync(xml).toString('base64')}),'<String>'+xml.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</String>']){
  assert.equal(xmlDoRetorno(resposta),xml);assert.equal(escalar(lerRetorno(resposta),['nNFSe']),'12')
 }
})
test('N3: código original dentro do problem/JSON escapado e detalhes de schema são preservados',()=>{
 const interno=JSON.stringify({erros:[{Codigo:'E0037',Descricao:'Município sem convênio.',Complemento:'Ambiente restrito.'}]})
 const e=erroRetorno(JSON.stringify({title:'Erro na autorização',errors:[interno]}));assert.equal(e.codigo,'E0037');assert.match(e.original,/Município sem convênio/);assert.match(e.original,/Ambiente restrito/)
 const schema=erroRetorno('<problem><title>Schema inválido</title><errors><error>Campo ausente no XML</error></errors></problem>');assert.match(schema.original,/Campo ausente/)
})
test('N3: XML malformado e declaração de entidade são recusados sem carregar recursos externos',()=>{
 for(const xml of ['<NFSe><aberto></NFSe>','<!DOCTYPE x [<!ENTITY a SYSTEM "file:///segredo">]><NFSe>&a;</NFSe>'])assert.throws(()=>lerXML(xml))
})
