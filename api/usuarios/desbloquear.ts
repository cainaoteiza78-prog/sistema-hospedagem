import { criarHandler } from '../_lib/handlers.js'
import { dependencias } from '../_lib/db.js'

export const POST = criarHandler('usuarios/desbloquear', dependencias)
