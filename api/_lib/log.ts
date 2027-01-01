export interface Log { rota: string; status: number; duracaoMs: number; usuarioId?: string }
export function logSeguro(l: Log) {
  console.info(JSON.stringify({ rota: l.rota, status: l.status, duracaoMs: l.duracaoMs, ...(l.usuarioId ? { usuarioId: l.usuarioId } : {}) }))
}
