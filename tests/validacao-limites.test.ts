import test from 'node:test'
import assert from 'node:assert/strict'
import {z} from 'zod'
import {body,HttpError} from '../api/_lib/http'
test('segurança: coleção acima do limite é recusada antes de ampliar erros por item',async()=>{
 const r=new Request('http://localhost/api/local',{method:'POST',body:JSON.stringify({ids:Array(1000).fill('')})})
 await assert.rejects(body(r,z.object({ids:z.array(z.string().uuid()).max(200)})),(e:unknown)=>e instanceof HttpError&&e.status===400&&e.campos?.length===1&&e.campos[0]==='ids')
})
