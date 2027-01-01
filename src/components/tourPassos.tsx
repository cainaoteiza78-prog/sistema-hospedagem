import { clicar, type TourStep } from './Tour'

export const TOUR_RECEPCAO = 'refugio-tour-recepcao:v2'
export const TOUR_PORTAL = 'refugio-tour-portal:v2'
export const TOUR_FICHA = 'refugio-tour-ficha:v2'

const b = (t: string) => <b className="text-ink">{t}</b>

/** Hóspede e empresa do exemplo usados para mostrar as telas de cadastro */
const HOSPEDE_EXEMPLO = '/cadastros/hospedes/h5'
const EMPRESA_EXEMPLO = '/cadastros/empresas/e1'

export const PASSOS_RECEPCAO: TourStep[] = [
  {
    route: '/',
    title: 'Bem-vindo ao sistema do Hotel Demo',
    body: <>
      <p>Em poucos minutos mostramos como o sistema funciona e como usar cada tela. Use os botões ou as setas do teclado.</p>
      <p>A ideia central: a {b('empresa')} cadastra os funcionários e paga no fim do mês; o {b('funcionário')} preenche a ficha pelo celular antes de viajar; a {b('recepção')} só confirma a chegada pelo CPF.</p>
      <p>Os dados são de exemplo — pode clicar e cadastrar à vontade.</p>
    </>,
  },

  // ---------- Quartos ----------
  {route:'/',target:'offline-demo',title:'Quando a internet do hotel cair',body:<p>Use {b('Simular queda de internet')} para demonstrar. A equipe do posto continua chegada, check-in, walk-in completo e check-out. A faixa mostra a fila; ao reconectar, ela é enviada em ordem. Conflitos ficam em {b('Pendências da sincronização')}, sem perder operações.</p>},
  { route: '/', target: 'nav-/', title: 'Aba Quartos', body: <p>A tela inicial: o mapa de todos os quartos, com a situação de cada um agora.</p> },
  { route: '/', target: 'resumo', title: 'Resumo do dia', body: <p>Total de quartos, quantas pessoas estão hospedadas agora e a {b('ocupação')}: quartos ocupados divididos pelo total.</p> },
  {
    route: '/',
    target: 'kpis',
    title: 'Situação dos quartos',
    body: <>
      <p>{b('Livre')}: pronto para receber hóspede. {b('Ocupado')}: hóspede já fez check-in. {b('Chega hoje')}: reservado para alguém que ainda não chegou.</p>
      <p>{b('Limpeza')}: acabou de ter check-out; volta a Livre quando a arrumação termina. {b('Manutenção')}: fora de uso.</p>
      <p>Clique num quadro para ver só os quartos daquela situação; clique de novo para ver todos.</p>
    </>,
  },
  {
    route: '/',
    target: 'quarto',
    title: 'Cartão do quarto',
    body: <>
      <p>A {b('faixa colorida')} no topo mostra a situação. Embaixo: quem está, quem paga e até quando.</p>
      <p>Clique no quarto para ver os detalhes e fazer o que a situação pede. Vamos abrir um ocupado.</p>
    </>,
  },
  {
    route: '/',
    modal: 'quarto-OCUPADO',
    target: 'quarto-estadia',
    title: 'Quem está no quarto',
    body: <>
      <p>Hóspedes, quem paga, período, diária e total previsto. O {b('código')} é o que o hóspede recebeu para usar na chegada.</p>
      <p>A linha {b('FNRH')} confirma que o registro obrigatório do hóspede foi registrado em simulação no check-in.</p>
    </>,
  },
  {
    route: '/',
    modal: 'quarto-OCUPADO',
    target: 'modal-rodape',
    title: 'Ações do quarto',
    body: <>
      <p>{b('Fazer check-out')}: se é de empresa, a estadia vai para a fatura dela; se é avulso, cobre no balcão. A nota pode ser solicitada em Notas fiscais. O quarto passa para {b('Limpeza')}.</p>
      <p>Em cada situação aparecem os botões certos: num quarto Livre, {b('Fazer check-in')} ou {b('Reservar')}; em Limpeza, {b('Quarto arrumado — liberar')}.</p>
    </>,
  },

  // ---------- Nova reserva ----------
  { route: '/', target: 'btn-reserva', title: 'Nova reserva', body: <p>Guarda um quarto para uma data, em nome do hóspede e de quem vai pagar. Vamos abrir para ver os campos.</p> },
  {
    route: '/',
    modal: 'btn-reserva',
    target: 'checkin-quarto',
    title: 'Quarto e datas',
    body: <p>Só aparecem os quartos livres. O número de diárias é calculado pelas datas de entrada e saída.</p>,
  },
  {
    route: '/',
    modal: 'btn-reserva',
    target: 'checkin-hospedes',
    title: 'Hóspedes',
    body: <>
      <p>Busque pelo nome ou CPF — dá para colocar mais de uma pessoa no mesmo quarto. Se a pessoa trabalha para uma empresa, o pagador já vem preenchido.</p>
      <p>O selo mostra se a ficha está completa. A reserva pode ser feita com ficha incompleta; o {b('check-in')} não, porque o registro no governo é obrigatório.</p>
    </>,
  },
  {
    route: '/',
    modal: 'btn-reserva',
    target: 'checkin-pagador',
    title: 'Quem paga e diária',
    body: <>
      <p>{b('Empresa')}: a diária sai pela tarifa negociada com ela e vai para a fatura. {b('Avulso')}: tarifa de balcão, paga na hora.</p>
      <p>O sistema avisa se a diária passar do teto do funcionário, se ele não estiver na lista da empresa ou se estourar o limite de crédito — sem precisar ligar para ninguém.</p>
    </>,
  },
  {
    route: '/',
    modal: 'btn-reserva',
    target: 'modal-rodape',
    title: 'Criar reserva',
    body: <p>Gera um {b('código de 6 letras')} para o hóspede usar na chegada. O check-in direto, para quem chega sem reserva, usa este mesmo formulário.</p>,
  },

  // ---------- Chegada ----------
  { route: '/', target: 'btn-chegada', title: 'Registrar chegada', body: <p>Atalho para a tela de chegada, a mais usada na recepção. Vamos até ela.</p> },
  { route: '/chegada', target: 'nav-/chegada', title: 'Aba Chegada', body: <p>Onde o hóspede é recebido — inclusive de madrugada, depois de horas na estrada.</p> },
  {
    route: '/chegada',
    target: 'busca-chegada',
    title: 'CPF ou código',
    body: <>
      <p>Digite o {b('CPF')} ou o {b('código')} que o hóspede recebeu. Funciona mesmo se ele estiver sem celular ou sem bateria.</p>
      <p>Se ninguém tiver esse CPF, o sistema oferece cadastrar ali mesmo.</p>
    </>,
  },
  {
    route: '/chegada',
    target: 'chegam-hoje',
    title: 'Chegam hoje',
    body: <p>As reservas esperadas para hoje, com aviso quando falta algum dado na ficha. Clicar numa delas faz a busca por você — vamos clicar na primeira.</p>,
  },
  {
    route: '/chegada',
    antes: clicar('chegada-exemplo'),
    target: 'resultado-chegada',
    title: 'Reserva encontrada',
    body: <>
      <p>Nome, placa, quarto, quem paga e período, tudo numa tela. Com a ficha completa, {b('Liberar quarto')} confirma a chegada e registra a FNRH em simulação.</p>
      <p>Se faltar algum dado, o sistema diz qual e o botão fica travado até completar.</p>
    </>,
  },

  { route: '/cadastros/quartos', target: 'nav-/cadastros', title: 'Área de Cadastros', body: <p>O cadastro fica separado da operação do dia. Aqui estão quartos, empresas, funcionários e hóspedes.</p> },
  { route: '/cadastros/quartos', target: 'cadastros-abas', title: 'Quatro abas', body: <p>O gerente cadastra os quartos pessoalmente; a recepção administra empresas, funcionários e hóspedes.</p> },
  { route: '/cadastros/funcionarios', target: 'funcionarios-lista', title: 'Funcionários de todas as empresas', body: <p>Uma linha por vínculo, documento mascarado, limites de reserva e situação da ficha. Use os filtros para ver uma empresa ou os desligados.</p> },

  // ---------- Hóspedes ----------
  { route: '/cadastros/hospedes', target: 'nav-/cadastros/hospedes', title: 'Aba Hóspedes', body: <p>Um cadastro por pessoa (pelo CPF), mesmo que ela viaje por empresas diferentes. Tem todos os campos exigidos pela Ficha Nacional de Registro de Hóspedes (FNRH).</p> },
  { route: '/cadastros/hospedes', target: 'filtros-hospedes', title: 'Busca e filtros', body: <p>Ache pelo nome, CPF ou {b('placa do caminhão')}. O filtro {b('Ficha incompleta')} mostra quem ainda precisa completar dados antes de chegar.</p> },
  { route: '/cadastros/hospedes', target: 'ficha', title: 'Situação da ficha', body: <p>Quanto da ficha já está preenchido. {b('Verde')} = pronto para o check-in. Em laranja, o sistema diz quantos campos faltam.</p> },
  { route: '/cadastros/hospedes', target: 'link-ficha', title: 'Link para o celular', body: <p>Copia um link para o hóspede completar a ficha sozinho, pelo WhatsApp. Na próxima viagem ele só confirma os dados.</p> },
  {
    route: HOSPEDE_EXEMPLO,
    target: 'hospede-ficha',
    title: 'Cadastro do hóspede',
    body: <>
      <p>Clicando no nome, abre o cadastro completo. Este quadro lista {b('exatamente o que falta')} para o check-in — aqui, de um motorista que a empresa cadastrou só com o básico.</p>
      <p>Logo abaixo ficam o link da ficha e o histórico de estadias.</p>
    </>,
  },
  {
    route: HOSPEDE_EXEMPLO,
    target: 'hospede-identificacao',
    title: 'Campos da FNRH',
    body: <p>Os campos com a etiqueta {b('FNRH')} vão para o registro do governo; os demais são só do hotel. Asterisco = obrigatório.</p>,
  },
  {
    route: HOSPEDE_EXEMPLO,
    target: 'hospede-vinculos',
    title: 'Empresas que pagam',
    body: <p>Uma pessoa pode trabalhar para mais de uma empresa. Em cada vínculo ficam as regras: se pode reservar sozinho, teto por diária e máximo de diárias no mês. Quando ele sai da empresa, basta desligar o vínculo.</p>,
  },

  // ---------- Empresas ----------
  { route: '/cadastros/empresas', target: 'nav-/cadastros/empresas', title: 'Aba Empresas', body: <p>Quem paga a hospedagem dos funcionários: dados para a nota fiscal, forma de cobrança, limite de crédito e tarifa negociada.</p> },
  { route: '/cadastros/empresas', target: 'empresa', title: 'Cartão da empresa', body: <p>Funcionários cadastrados, quantos estão na casa agora e como a empresa paga. A barra mostra quanto do {b('limite de crédito')} ainda está livre.</p> },
  { route: '/cadastros/empresas', target: 'portal', title: 'Portal da empresa', body: <p>Cada empresa tem um link próprio para cadastrar os funcionários. Ela vê quem dormiu e quanto custou, mas {b('não')} vê os documentos deles (LGPD).</p> },
  {
    route: EMPRESA_EXEMPLO,
    target: 'empresa-fiscal',
    title: 'Cadastro da empresa',
    body: <p>Digite o CNPJ e clique na lupa: razão social e endereço vêm da {b('Receita Federal')}. São os dados de quem recebe a nota fiscal.</p>,
  },
  {
    route: EMPRESA_EXEMPLO,
    target: 'empresa-cobranca',
    title: 'Cobrança e crédito',
    body: <>
      <p>Forma de pagamento (boleto, transferência, Pix), fechamento mensal, quinzenal ou por estadia, e o {b('limite de crédito')}: acima dele, a recepção é avisada na hora de reservar.</p>
      <p>Se a empresa atrasar, mude a situação para {b('Bloqueada')} — ela deixa de aparecer como pagadora.</p>
    </>,
  },
  { route: EMPRESA_EXEMPLO, target: 'empresa-tarifas', title: 'Tarifa negociada', body: <p>O preço combinado com a empresa por tipo de quarto. É ele que entra automaticamente nas reservas dela; em branco, vale o preço de balcão.</p> },
  { route: EMPRESA_EXEMPLO, target: 'empresa-faturar', title: 'Pronta para faturar?', body: <p>Mostra o que ainda falta para emitir a nota fiscal dessa empresa. Com tudo verde, ela pode ser faturada.</p> },

  // ---------- Notas fiscais ----------
  { route: '/notas', target: 'nav-/notas', title: 'Aba Notas fiscais', body: <p>Onde a hospedagem vira nota fiscal de serviço: uma por empresa no fechamento, uma por estadia para o hóspede avulso.</p> },
  { route: '/notas', target: 'notas-a-emitir', title: 'O que falta solicitar', body: <p>As estadias encerradas que ainda não têm nota. Em {b('Solicitar nota')}, o sistema congela os dados do pedido. Abra o pedido, confira o snapshot e use Emitir nota. O status acompanha o envio; depois baixe PDF e XML. Se a emissão automática estiver desligada ou houver recusa definitiva, copie a mensagem ou abra o WhatsApp e confirme a nota manual com número e chave. Só o gerente com segundo fator cancela uma nota automática; as estadias só são liberadas após a confirmação fiscal. Na demo tudo é simulado.</p> },

  // ---------- Acomodações ----------
  {
    route: '/cadastros/quartos',
    target: 'tabela-quartos',
    title: 'Aba Acomodações',
    body: <>
      <p>Cadastro dos quartos: tipo, camas, capacidade, comodidades e {b('preço de balcão')}. Clique numa linha para editar, ou em {b('Novo quarto')}.</p>
      <p>Quarto que não será mais usado pode ser desativado: some do mapa, mas o histórico fica.</p>
    </>,
  },

  // ---------- Dados do hotel ----------
  { route: '/hotel', target: 'nav-/hotel', title: 'Aba Dados do hotel', body: <p>CNPJ, inscrição municipal e códigos da nota fiscal de serviço, além do {b('Cadastur')} — exigido para registrar hóspedes na FNRH.</p> },
  { route: '/hotel', target: 'pendencias-hotel', title: 'O que ainda falta', body: <p>Estes quadros mostram o que falta para emitir nota fiscal e para enviar os registros à FNRH. Preencha junto com o contador.</p> },
  { route: '/hotel', target: 'restaurar-demo', title: 'Voltar ao exemplo', body: <p>Nesta demonstração, tudo fica salvo só neste navegador. Este botão apaga o que foi testado e volta aos dados de exemplo.</p> },

  // ---------- Fim ----------
  { route: '/', target: 'ver-como', title: 'Ver como a empresa e o hóspede', body: <p>Abre, em outra aba, as telas que a empresa e o hóspede usam no celular. Cada uma tem a própria explicação.</p> },
  {route:'/postos',target:'postos',title:'Computador autorizado',body:<p>O gerente autoriza somente o PC da recepção com senha do Windows e criptografia de disco. Este exemplo já está autorizado. Os demais navegadores funcionam online, sem guardar cópia offline.</p>},
  { route: '/', target: 'tour-botao', title: 'Rever este tour', body: <p>Clique em {b('Como funciona')} quando quiser ver a explicação de novo.</p> },
]

export const PASSOS_PORTAL: TourStep[] = [
  {
    title: 'Portal da empresa',
    body: <>
      <p>Aqui a empresa cadastra a equipe que se hospeda no Hotel Demo e acompanha quem está hospedado e quanto está gastando.</p>
      <p>Cada funcionário é cadastrado uma vez. Depois, é só ele dizer o CPF na recepção — a hospedagem cai na fatura mensal da empresa.</p>
    </>,
  },
  { target: 'btn-cadastrar', title: 'Cadastrar funcionário', body: <p>Comece pelo CPF: se ele já se hospedou aqui, não precisa digitar mais nada. No modo {b('rápido')}, basta nome e celular — o funcionário recebe um link e completa os próprios dados.</p> },
  { target: 'kpis-portal', title: 'Resumo da equipe', body: <p>Funcionários ativos, quem já está {b('pronto para chegar')}, quem ainda precisa completar a ficha e o gasto do mês.</p> },
  { target: 'hospedados', title: 'Hospedados e reservas', body: <p>Quem da equipe está no hotel agora ou tem reserva, com o quarto, as datas e o valor.</p> },
  {
    target: 'equipe',
    title: 'Sua equipe',
    body: <>
      <p>{b('Pronto para chegar')}: basta o CPF na recepção. {b('Aguardando o funcionário')}: ele ainda não completou a ficha — reenvie o link pelo {b('WhatsApp')}.</p>
      <p>Clique no nome para ajustar as regras dele. Vamos abrir o primeiro.</p>
    </>,
  },
  {
    modal: 'funcionario',
    target: 'vinculo-limites',
    title: 'Regras sem aprovação',
    body: <>
      <p>A empresa reserva para funcionários com vínculo ativo. Os limites bloqueiam reservas acima do combinado.</p>
      <p>{b('Teto por diária')} e {b('máximo de diárias por mês')} controlam o gasto. Se passar, o hotel é avisado na hora.</p>
    </>,
  },
  {
    modal: 'funcionario',
    target: 'vinculo-ativo',
    title: 'Quando alguém sai da empresa',
    body: <p>Desmarque {b('Funcionário ativo')}: a partir desse momento as diárias dele deixam de cair na conta da empresa.</p>,
  },
  { target: 'lgpd', title: 'Proteção de dados', body: <p>Documentos e endereço dos funcionários ficam só com o hotel, que é o responsável pelo registro no governo. A empresa vê nome, status da ficha e hospedagens.</p> },
  { target: 'tour-botao', title: 'Rever este tour', body: <p>Clique aqui quando quiser ver a explicação de novo.</p> },
]

export const PASSOS_FICHA: TourStep[] = [
  {
    title: 'Ficha do hóspede',
    body: <>
      <p>Esta é a tela que o hóspede abre no celular, pelo link que recebe da empresa ou da recepção.</p>
      <p>Ele preenche a ficha {b('antes de viajar')}, em quatro passos curtos (uns 2 minutos). Na chegada, é só dizer o CPF na recepção.</p>
    </>,
  },
  { target: 'ficha-pagina', title: 'Acesso à própria ficha', body: <p>Use o link da recepção ou informe CPF, código de chegada e nascimento. Cada hóspede acessa somente a própria ficha.</p> },
  { target: 'ficha-pagina', title: 'Quatro passos', body: <p>Sobre você, onde mora, a viagem e a confirmação. O sistema não deixa avançar com campo obrigatório vazio e diz o que falta.</p> },
  { target: 'tour-botao', title: 'Rever este tour', body: <p>Clique aqui quando quiser ver a explicação de novo.</p> },
]
