// Senha do login guardada só em memória desta aba, para proteger a cópia offline
// com a mesma senha (pedido do dono, 03/12/2026: um código só para a equipe).
// Nunca vai para localStorage/IndexedDB; some ao recarregar ou sair.
let senha=''
export const guardarSenhaSessao=(s:string)=>{senha=s}
export const senhaSessao=()=>senha
export const esquecerSenhaSessao=()=>{senha=''}
