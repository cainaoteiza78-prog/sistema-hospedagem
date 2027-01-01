// Synthetic audit fixture generated from public-safe schema, not copied from original seed.
import type { DB } from "./types"
import { dbVazio } from "./vazio"
export function dbInicial(): DB {
const db = dbVazio()
db.hotel.nomeFantasia = "Hotel Demonstração"
db.hotel.razaoSocial = "Estabelecimento Fictício"
db.hotel.email = "contato@example.invalid"
db.acomodacoes.push({id:"demo-room-1",numero:"101",bloco:"Demo",tipo:"SOLTEIRO",capacidade:1,camasCasal:0,camasSolteiro:1,comodidades:["Wi-Fi"],tarifaBalcao:100,status:"DISPONIVEL",observacoes:"",ativo:true,nome:"Quarto Demo",extras:{}})
return db
}
