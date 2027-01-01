import type {DB} from '../types'
import type {Operacao} from './ponte'
import {rotulosPermitidos} from './rotulos'

type Destino='quarto'|'ficha'|'manual'|'repetir'
const m=(ocorreu:string,fazer:string,destino:Destino='manual')=>({ocorreu,fazer,destino})
export const mensagens:Record<string,ReturnType<typeof m>>={
 NFSE_CANCELAMENTO_EM_ANDAMENTO:m('O cancelamento da nota aguarda confirmação.','Aguarde o gerente confirmar o cancelamento antes de registrar este pagamento.'),
 SEM_PERMISSAO:m('Sua conta não pode aplicar esta operação.','Entre com uma conta autorizada.'),
 SESSAO_MFA:m('Falta confirmar o segundo fator do gerente.','Entre novamente e confirme o código do autenticador.'),
 POSTO_NAO_AUTORIZADO:m('Este computador não está autorizado.','Peça ao gerente para reautorizar este mesmo posto antes de sincronizar.'),
 OPERACAO_INVALIDA:m('Os dados da operação não foram aceitos.','Peça ao gerente para conferir o ID antes de resolver manualmente.'),
 OPERACAO_REPETIDA_DIFERENTE:m('O mesmo ID já foi usado com outros dados.','Confira a operação recebida no servidor; não crie outro ID.'),
 ID_JA_UTILIZADO:m('O cadastro já pertence a outra operação.','Confira o cadastro online antes de resolver manualmente.'),
 PRAZO_72H:m('A operação ultrapassou o prazo de 72 horas.','Confira o ocorrido online e registre a resolução manual.'),
 MOTIVO_INVALIDO:m('A justificativa está incompleta.','Informe de 10 a 2000 caracteres para registrar a resolução.'),
 FICHA_INCOMPLETA:m('A ficha do hóspede está incompleta.','Complete os campos indicados na ficha e tente novamente.','ficha'),
 CONSENTIMENTO_OBRIGATORIO:m('Falta o aceite LGPD.','Abra a ficha e recolha o aceite antes de tentar novamente.','ficha'),
 ENTRADA_PASSADA:m('A reserva tem entrada no passado.','Confira a data com a equipe e resolva manualmente.'),
 DATAS_INVALIDAS:m('A saída não vem depois da entrada.','Confira as datas com a equipe antes de resolver manualmente.'),
 SAIDA_PREVISTA_IMUTAVEL:m('A saída prevista original é preservada.','Confira a estadia online e registre a resolução manual.'),
 RESERVA_FUTURA:m('A reserva começa em outra data.','Confira a data no quarto antes de repetir.','quarto'),
 EMPRESA_INATIVA:m('A empresa está bloqueada.','Peça ao gerente para conferir a empresa e depois tente novamente.'),
 EMPRESA_NAO_ENCONTRADA:m('A empresa não foi encontrada.','Peça ao gerente para conferir o cadastro online.'),
 PAGAMENTO_PELA_NOTA:m('O pagamento da empresa pertence à nota.','Confira o financeiro online e resolva manualmente.'),
 ESTADIA_COM_NOTA:m('A estadia já pertence a outra nota.','Confira a nota existente antes de resolver manualmente.'),
 ESTADIA_NAO_ENCONTRADA:m('A estadia não foi encontrada.','Confira o quarto online e resolva manualmente.','quarto'),
 DADOS_FISCAIS_INCOMPLETOS:m('Faltam dados para preparar a nota.','Confira o cadastro fiscal online antes de repetir.'),
 QUARTO_OCUPADO:m('O quarto ainda está ocupado.','Confira a saída anterior no quarto e tente novamente.','quarto'),
 HOSPEDE_COM_ESTADIA:m('O hóspede já tem outra estadia nessas datas.','Confira a ficha e a estadia existente antes de repetir.','ficha'),
 HOSPEDE_NAO_ENCONTRADO:m('O hóspede não foi encontrado.','Confira a ficha online antes de resolver manualmente.','ficha'),
 VINCULO_INATIVO:m('O vínculo do hóspede com a empresa está inativo.','Peça ao gerente para conferir o vínculo; só repita após a autorização.','ficha'),
 PAGAMENTO_DESTINO_INVALIDO:m('O pagamento está sem estadia ou nota válida.','Confira o financeiro online e resolva manualmente.'),
 NOTA_INVALIDA:m('A nota do pagamento não é válida.','Confira o financeiro online e resolva manualmente.'),
 LIMITE_EMPRESA:m('A operação ultrapassa um limite da empresa.','Peça ao gerente para conferir os limites e justificar a autorização.'),
 CONTRATO_FORA_DO_PRAZO:m('A estadia está fora da vigência do contrato.','Peça ao gerente para conferir o contrato antes de repetir.'),
 LIMITE_CREDITO:m('O limite de crédito da empresa foi atingido.','Peça ao gerente para conferir o saldo e autorizar antes de repetir.'),
 LIMITE_VALOR_DIARIA:m('O valor ultrapassa o teto da diária.','Peça ao gerente para conferir a tarifa e autorizar antes de repetir.'),
 LIMITE_DIARIAS:m('O hóspede atingiu o limite de diárias no mês.','Peça ao gerente para conferir e autorizar antes de repetir.','ficha'),
 SEM_ESTADIAS_FATURAVEIS:m('Não há estadias finalizadas para esta nota.','Confira as notas já preparadas antes de resolver manualmente.'),
 CODIGO_INDISPONIVEL:m('Não foi possível gerar o código de chegada.','Tente novamente com o mesmo ID.','repetir'),
 CHECKOUT_ANTERIOR:m('A saída ficou anterior ao check-in.','Confira os horários e registre a resolução manual.'),
 SNAPSHOT_CONGELADO:m('O pedido de nota já está congelado.','Confira o pedido online antes de resolver manualmente.'),
 CAPACIDADE_QUARTO:m('A quantidade de hóspedes não cabe no quarto.','Confira a ocupação antes de resolver manualmente.','quarto'),
 QUARTO_RESERVADO:m('O quarto já tem reserva nessas datas.','Confira a reserva online antes de resolver manualmente.','quarto'),
 PAGAMENTO_MAIOR_SALDO:m('O pagamento ultrapassa o saldo atual.','Confira os recebimentos online antes de resolver manualmente.'),
 QUARTO_INDISPONIVEL:m('O quarto está em limpeza ou manutenção.','Confira a situação e libere o quarto antes de tentar novamente.','quarto'),
 QUARTO_INATIVO:m('O quarto está indisponível ou inativo.','Confira o cadastro do quarto antes de resolver manualmente.','quarto'),
 QUARTO_NAO_ENCONTRADO:m('O quarto não foi encontrado.','Confira o cadastro online antes de resolver manualmente.'),
 RESERVA_NAO_ENCONTRADA:m('A reserva não foi encontrada.','Confira o quarto online antes de resolver manualmente.','quarto'),
 ESTADIA_AVULSA_INVALIDA:m('A estadia avulsa ainda não pode ser faturada.','Confira a saída no quarto antes de repetir.','quarto'),
 STATUS_QUARTO_INVALIDO:m('A situação informada do quarto é inválida.','Confira a situação online e resolva manualmente.','quarto'),
 ESTADIA_NAO_HOSPEDADA:m('A estadia já não está hospedada.','Confira a saída online antes de resolver manualmente.','quarto'),
 RESERVA_JA_INICIADA:m('A reserva já foi iniciada ou cancelada.','Confira a situação online antes de resolver manualmente.','quarto'),
 RESERVA_NAO_CONFIRMAVEL:m('A reserva já foi iniciada ou cancelada.','Confira a chegada online antes de resolver manualmente.','quarto'),
 TAMANHO_CODIGO_INVALIDO:m('Não foi possível gerar o código de chegada.','Peça ao gerente para conferir esta operação.'),
 TARIFA_INVALIDA:m('A tarifa não é válida.','Peça ao gerente para conferir a tarifa cadastrada.'),
 PAGAMENTO_INVALIDO:m('O pagamento tem valor inválido.','Confira o financeiro online e resolva manualmente.'),
}
export function codigoSeguro(valor:string|undefined){return valor&&/^[A-Z][A-Z_0-9]{0,63}$/.test(valor)&&!/[0-9]{5}/.test(valor)?valor:'DESCONHECIDO'}
export function mensagemPendencia(op:Operacao,db:DB){
 const codigo=codigoSeguro(op.codigo),regra=mensagens[codigo]
 const hs=(op.dependencias??[]).filter(x=>x.startsWith('h:')).map(x=>x.slice(2))
 const qid=op.dependencias?.find(x=>x.startsWith('q:'))?.slice(2),quarto=db.acomodacoes.find(q=>q.id===qid)
 const h=db.hospedes.find(h=>hs.includes(h.id))??db.diretorio?.find(h=>hs.includes(h.id))
 const textoSeguro=(v:string)=>v.replace(/\b\d[\d.\-/ ]{7,}\d\b/g,'[dado omitido]').slice(0,120)
 const contexto=[h?textoSeguro(h.nome):'',quarto?'quarto '+textoSeguro(quarto.numero):''].filter(Boolean).join(' · ')
 const campos=(op.camposFaltantes??[]).filter(x=>rotulosPermitidos.has(x))
 const ocorreu=(regra?.ocorreu??'O servidor não confirmou esta operação.')+(contexto?' '+contexto+'.':'')+(campos.length?' Campos: '+campos.join(', ')+'.':'')
 const quando='Aconteceu em '+new Date(op.ocorridoEm).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+'.'
 const fazer=regra?.fazer??`Informe ao gerente o código ${codigo} e o ID ${op.opId} para conferir e resolver manualmente.`
 const destino=regra?.destino??'manual'
 return {ocorreu,quando,fazer,codigo,href:destino==='ficha'&&h?'/cadastros/hospedes/'+h.id:destino==='quarto'&&quarto?'/quartos?quarto='+encodeURIComponent(quarto.id):undefined,botao:destino==='ficha'&&h?'Abrir ficha de '+textoSeguro(h.nome):destino==='quarto'&&quarto?'Abrir quarto '+textoSeguro(quarto.numero):destino==='repetir'?'Tentar de novo':'Resolver manualmente'}
}
