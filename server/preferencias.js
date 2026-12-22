const fs = require('fs');
const path = require('path');

const PREFERENCIAS_PATH = path.join(__dirname, 'preferencias.json');
const HORARIO_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const SECOES = [
    {
        id: 'jornadaHoras',
        titulo: 'Jornada de trabalho, cronômetro e alertas de Limbo',
        descricao: 'Defina os horários exatos do seu expediente (padrão SkyRMTT) e receba avisos claros sempre que estiver trabalhando sem registrar horas em nenhuma tarefa.',
        configuracoes: [
            {
                id: 'jornadaAlertaLimbo',
                tipo: 'switch',
                titulo: 'Alertar quando eu estiver no "Limbo" (sem registrar horas)',
                descricao: 'Exibe banner de destaque em todas as telas e aviso na aba quando estiver em horário de trabalho sem cronômetro ativo.',
                padrao: true
            },
            {
                id: 'jornadaNotificacaoWindows',
                tipo: 'switch',
                titulo: 'Notificações nativas no Windows para Limbo e turnos',
                descricao: 'Exibe alertas persistentes na área de trabalho do Windows ao ficar sem tarefa ativa, iniciar ou encerrar turnos.',
                padrao: true
            },
            {
                id: 'jornadaManhaInicio',
                tipo: 'time',
                titulo: 'Início da jornada (turno da manhã)',
                descricao: 'Horário em que seu expediente começa pela manhã.',
                padrao: '08:30'
            },
            {
                id: 'jornadaManhaFim',
                tipo: 'time',
                titulo: 'Saída para intervalo (almoço)',
                descricao: 'Fim do turno da manhã. Durante o almoço, os alertas de Limbo ficam suspensos.',
                padrao: '12:00'
            },
            {
                id: 'jornadaTardeInicio',
                tipo: 'time',
                titulo: 'Retorno do intervalo (turno da tarde)',
                descricao: 'Horário em que o turno da tarde se inicia.',
                padrao: '13:30'
            },
            {
                id: 'jornadaTardeFim',
                tipo: 'time',
                titulo: 'Fim da jornada de trabalho',
                descricao: 'Horário de encerramento do expediente diário.',
                padrao: '18:00'
            },
            {
                id: 'jornadaToleranciaLimboMin',
                tipo: 'select',
                titulo: 'Tolerância antes de alertar o Limbo',
                descricao: 'Tempo sem cronômetro ativo dentro do turno antes de entrar oficialmente em estado de Limbo.',
                padrao: 3,
                opcoes: [
                    { valor: 0, rotulo: 'Imediatamente (sem tolerância)' },
                    { valor: 1, rotulo: 'Após 1 minuto' },
                    { valor: 3, rotulo: 'Após 3 minutos' },
                    { valor: 5, rotulo: 'Após 5 minutos' },
                    { valor: 10, rotulo: 'Após 10 minutos' },
                    { valor: 15, rotulo: 'Após 15 minutos' }
                ]
            },
            {
                id: 'jornadaIntervaloAlertaLimboMin',
                tipo: 'select',
                titulo: 'Repetir notificação de Limbo no Windows a cada',
                descricao: 'Frequência com que o lembrete do Windows será reenviado enquanto você continuar sem tarefa ativa.',
                padrao: 10,
                opcoes: [
                    { valor: 1, rotulo: 'A cada 1 minuto' },
                    { valor: 5, rotulo: 'A cada 5 minutos' },
                    { valor: 10, rotulo: 'A cada 10 minutos' },
                    { valor: 15, rotulo: 'A cada 15 minutos' },
                    { valor: 30, rotulo: 'A cada 30 minutos' }
                ]
            },
            {
                id: 'jornadaAlertaSonoro',
                tipo: 'switch',
                titulo: 'Sinal sonoro discreto ao disparar alerta de Limbo',
                descricao: 'Toca um aviso sonoro curto no navegador quando um lembrete de Limbo for emitido.',
                padrao: false
            },
            {
                id: 'jornadaAutoFinalizarTurno',
                tipo: 'switch',
                titulo: 'Salvar horas e pausar automaticamente no fim de cada turno',
                descricao: 'Igual ao SkyRMTT: ao atingir o horário de almoço ou o fim do expediente, grava o tempo acumulado no Redmine e pausa o cronômetro.',
                padrao: true
            },
            {
                id: 'jornadaAutoIniciarTurno',
                tipo: 'switch',
                titulo: 'Retomar tarefa automaticamente no início de cada turno',
                descricao: 'Ao iniciar o turno da manhã ou da tarde, retoma automaticamente a última tarefa do dia ou a tarefa "Em andamento" no Redmine.',
                padrao: false
            },
            {
                id: 'jornadaAutoSaveMinutos',
                tipo: 'select',
                titulo: 'Auto-salvamento periódico no Redmine (modo SkyRMTT)',
                descricao: 'Acumula o tempo decorrido na mesma entrada diária (CF 12 = SkyRMTT) periodicamente, evitando perda de horas.',
                padrao: 10,
                opcoes: [
                    { valor: 0, rotulo: 'Desativado (salvar somente ao pausar/parar)' },
                    { valor: 5, rotulo: 'A cada 5 minutos' },
                    { valor: 10, rotulo: 'A cada 10 minutos' },
                    { valor: 15, rotulo: 'A cada 15 minutos' },
                    { valor: 30, rotulo: 'A cada 30 minutos' }
                ]
            },
            {
                id: 'jornadaSincronizarStatusRedmine',
                tipo: 'switch',
                titulo: 'Sincronizar status "Em andamento", data de início e % concluído',
                descricao: 'Igual ao SkyRMTT: ao iniciar uma tarefa, marca-a como "Em andamento" (interrompendo outra ativa), define a data de início se vazia e atualiza o % concluído.',
                padrao: true
            }
        ]
    },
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

function horarioValido(valor) {
    return typeof valor === 'string' && HORARIO_RE.test(valor);
}

function horarioParaMinutos(valor) {
    if (!horarioValido(valor)) return NaN;
    const [horas, minutos] = valor.split(':').map(Number);
    return (horas * 60) + minutos;
}

function ordemJornadaValida(valores) {
    const mIni = horarioParaMinutos(valores.jornadaManhaInicio);
    const mFim = horarioParaMinutos(valores.jornadaManhaFim);
    const tIni = horarioParaMinutos(valores.jornadaTardeInicio);
    const tFim = horarioParaMinutos(valores.jornadaTardeFim);
    return Number.isFinite(mIni)
        && Number.isFinite(mFim)
        && Number.isFinite(tIni)
        && Number.isFinite(tFim)
        && mIni < mFim
        && mFim <= tIni
        && tIni < tFim;
}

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
    if (item.tipo === 'time') return horarioValido(valor);
    if (typeof valor !== typeof item.padrao) return false;
    if (item.tipo === 'select' && Array.isArray(item.opcoes)) {
        return item.opcoes.some(opcao => opcao.valor === valor);
    }
    return true;
}

function obterValores() {
    const salvos = lerArquivo();
    const padroes = valoresPadrao();
    const resultado = Object.fromEntries(definicoes().map(item => [
        item.id,
        valorValidoParaItem(item, salvos[item.id]) ? salvos[item.id] : item.padrao
    ]));

    if (!ordemJornadaValida(resultado)) {
        resultado.jornadaManhaInicio = padroes.jornadaManhaInicio;
        resultado.jornadaManhaFim = padroes.jornadaManhaFim;
        resultado.jornadaTardeInicio = padroes.jornadaTardeInicio;
        resultado.jornadaTardeFim = padroes.jornadaTardeFim;
    }

    return resultado;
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
        let valor = valores[item.id];
        if (item.tipo === 'select' && typeof item.padrao === 'number') {
            valor = Number(valor);
        } else if (item.tipo === 'time' && typeof valor === 'string') {
            valor = valor.trim();
        }
        if (!valorValidoParaItem(item, valor)) {
            throw new Error(`Valor inválido para “${item.titulo}”.`);
        }
        resultado[item.id] = valor;
    }

    if (!ordemJornadaValida(resultado)) {
        throw new Error('Horários da jornada inválidos: o início da manhã deve ser anterior ao intervalo, e o retorno da tarde deve ser anterior ao fim do expediente.');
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
    horarioValido,
    horarioParaMinutos,
    ordemJornadaValida,
    valoresPadrao,
    obterValores,
    normalizar,
    listarSecoes,
    salvar
};
