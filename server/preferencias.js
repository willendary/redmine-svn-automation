const fs = require('fs');
const path = require('path');

const PREFERENCIAS_PATH = path.join(__dirname, 'preferencias.json');

const SECOES = [
    {
        id: 'exibicao',
        titulo: 'Exibição',
        descricao: 'Ajuste como os dados aparecem nas telas.',
        configuracoes: [
            {
                id: 'exibirFimDeSemana',
                tipo: 'switch',
                titulo: 'Exibir sábado e domingo',
                descricao: 'Mostra ou oculta fins de semana na tabela dos últimos 10 dias.',
                padrao: true
            }
        ]
    },
    {
        id: 'notificacoesQs',
        titulo: 'Monitoramento e notificações do QS',
        descricao: 'Controle como o workspace monitora suas tarefas encaminhadas ao QS e emite alertas.',
        configuracoes: [
            {
                id: 'qsMonitorAtivo',
                tipo: 'switch',
                titulo: 'Monitorar tarefas no QS automaticamente',
                descricao: 'Consulta o Redmine periodicamente em segundo plano para detectar testes concluídos pelo QS.',
                padrao: true
            },
            {
                id: 'qsNotificacaoNavegador',
                tipo: 'switch',
                titulo: 'Notificações na área de trabalho (Windows)',
                descricao: 'Exibe alertas nativos do sistema operacional pelo navegador quando o QS finalizar um teste.',
                padrao: true
            },
            {
                id: 'qsNotificarInicio',
                tipo: 'switch',
                titulo: 'Notificar também início ou pausa dos testes',
                descricao: 'Além de Teste OK e Teste NOK, avisa quando uma tarefa entrar em andamento ou for interrompida no QS.',
                padrao: false
            },
            {
                id: 'qsIntervaloMinutos',
                tipo: 'select',
                titulo: 'Intervalo de verificação do QS',
                descricao: 'Frequência da verificação automática no Redmine.',
                padrao: 2,
                opcoes: [
                    { valor: 1, rotulo: 'A cada 1 minuto' },
                    { valor: 2, rotulo: 'A cada 2 minutos' },
                    { valor: 5, rotulo: 'A cada 5 minutos' },
                    { valor: 10, rotulo: 'A cada 10 minutos' },
                    { valor: 15, rotulo: 'A cada 15 minutos' }
                ]
            }
        ]
    }
];

function definicoes() {
    return SECOES.flatMap(secao => secao.configuracoes);
}

function valoresPadrao() {
    return Object.fromEntries(definicoes().map(item => [item.id, item.padrao]));
}

function lerArquivo() {
    try {
        const valores = JSON.parse(fs.readFileSync(PREFERENCIAS_PATH, 'utf8'));
        return valores && typeof valores === 'object' && !Array.isArray(valores) ? valores : {};
    } catch (erro) {
        return {};
    }
}

function valorValidoParaItem(item, valor) {
    if (typeof valor !== typeof item.padrao) return false;
    if (item.tipo === 'select' && Array.isArray(item.opcoes)) {
        return item.opcoes.some(opcao => opcao.valor === valor);
    }
    return true;
}

function obterValores() {
    const salvos = lerArquivo();
    return Object.fromEntries(definicoes().map(item => [
        item.id,
        valorValidoParaItem(item, salvos[item.id]) ? salvos[item.id] : item.padrao
    ]));
}

function normalizar(valores, atuais = valoresPadrao()) {
    if (!valores || typeof valores !== 'object' || Array.isArray(valores)) {
        throw new Error('Preferências inválidas.');
    }

    const configuracoes = definicoes();
    const idsConhecidos = new Set(configuracoes.map(item => item.id));
    const desconhecida = Object.keys(valores).find(id => !idsConhecidos.has(id));
    if (desconhecida) throw new Error(`Preferência desconhecida: ${desconhecida}.`);

    const resultado = { ...atuais };
    for (const item of configuracoes) {
        if (!Object.prototype.hasOwnProperty.call(valores, item.id)) continue;
        const valor = item.tipo === 'select' && typeof item.padrao === 'number'
            ? Number(valores[item.id])
            : valores[item.id];
        if (!valorValidoParaItem(item, valor)) {
            throw new Error(`Valor inválido para “${item.titulo}”.`);
        }
        resultado[item.id] = valor;
    }

    return resultado;
}

function listarSecoes() {
    const valores = obterValores();
    return SECOES.map(secao => ({
        ...secao,
        configuracoes: secao.configuracoes.map(item => ({
            ...item,
            valor: valores[item.id]
        }))
    }));
}

function salvar(valores) {
    const resultado = normalizar(valores, obterValores());
    fs.writeFileSync(PREFERENCIAS_PATH, JSON.stringify(resultado, null, 2), 'utf8');
    return resultado;
}

module.exports = {
    PREFERENCIAS_PATH,
    valoresPadrao,
    obterValores,
    normalizar,
    listarSecoes,
    salvar
};
