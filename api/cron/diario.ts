import { criarHandler } from '../_lib/handlers.js'
import { dependencias } from '../_lib/db.js'

export const GET = criarHandler('cron/diario', dependencias)
