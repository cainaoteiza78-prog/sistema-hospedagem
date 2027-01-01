import test from 'node:test'
import assert from 'node:assert/strict'
import type { Dependencias } from '../api/_lib/contrato.js'
import { comSlots } from '../api/_lib/limite.js'
import { HttpError } from '../api/_lib/http.js'

test('slots: falha de liberação mantém resposta/erro original, libera as demais e loga sem segredo',async()=>{
  const original=console.info,logs:string[]=[]
  console.info=(...v)=>logs.push(v.join(' '))
  try {
    for(const falhar of [false,true]) {
      const liberadas:string[]=[]
      const d={rpc:async(nome:string,p:Record<string,unknown>)=>{if(nome==='limite_reservar')return true;liberadas.push(String(p.p_chave));if(liberadas.length===1)throw new Error('SEGREDO de teste');return null}} as unknown as Dependencias
      const erro=new HttpError(401,'E-mail ou senha incorretos.')
      const operacao=()=>comSlots(d,[{k:'chave-a',limite:10,janela:900},{k:'chave-b',limite:30,janela:900}],async()=>{if(falhar)throw erro;return new Response('original',{status:200})})
      if(falhar) await assert.rejects(operacao,e=>e===erro)
      else {const resposta=await operacao();assert.equal(resposta.status,200);assert.equal(await resposta.text(),'original')}
      assert.deepEqual(liberadas,['chave-a','chave-b'])
    }
    assert.equal(logs.length,2);assert.ok(logs.every(l=>JSON.parse(l).rota==='limite/liberar'));assert.ok(!logs.join('').includes('SEGREDO'));assert.ok(!logs.join('').includes('chave-a'))
  }finally{console.info=original}
})
