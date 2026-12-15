const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const qsMonitor = require('./qs_monitor');

function tempStatePath(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sky-qs-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return path.join(dir, 'qs-monitor.json');
}

function tarefaFake(overrides = {}) {
    return {
        chave: 'qs:96897',
        qsId: 96897,
        devId: 96332,
        assunto: 'SkyAtendimento - Migracao e modernizacao para o Delphi 10.2 Tokyo',
        sistema: 'SkyAtendimento',
        statusQs: 'Nova',
        classificacao: 'aguardando',
        responsavelQs: '',
        resultadoOk: '',
        resultadoNok: '',
        categoriaNok: '',
        dataResolvidaQs: null,
        atualizadoEm: '2026-12-15T12:00:00.000Z',
        urlQs: 'https://redmine.example/issues/96897',
        urlDev: 'https://redmine.example/issues/96332',
        ...overrides
    };
}

test('classificarStatusQs classifica corretamente todos os status do projeto QS', () => {
    assert.equal(qsMonitor.classificarStatusQs('Nova'), 'aguardando');
    assert.equal(qsMonitor.classificarStatusQs('Em andamento'), 'em_teste');
    assert.equal(qsMonitor.classificarStatusQs('Interrompida'), 'interrompida');
    assert.equal(qsMonitor.classificarStatusQs('Interrompida para analise'), 'interrompida');
    assert.equal(qsMonitor.classificarStatusQs('Continua proxima sprint'), 'interrompida');
    assert.equal(qsMonitor.classificarStatusQs('Teste OK'), 'aprovada');
    assert.equal(qsMonitor.classificarStatusQs('Teste OK - Fechada'), 'aprovada');
    assert.equal(qsMonitor.classificarStatusQs('Teste NOK'), 'reprovada');
    assert.equal(qsMonitor.classificarStatusQs('Teste NOK - Fechada'), 'reprovada');
    assert.equal(qsMonitor.classificarStatusQs('Cancelada'), 'cancelada');
    assert.equal(qsMonitor.classificarStatusQs(''), 'aguardando_envio');
});

test('extrairSistema infere sistema a partir do assunto quando campo personalizado está vazio', () => {
    assert.equal(qsMonitor.extrairSistema('', 'SkyAtendimento - Migracao para D10.2'), 'SkyAtendimento');
    assert.equal(qsMonitor.extrairSistema('Financeiro DLL', 'SkyAtendimento - Algo'), 'Financeiro DLL');
    assert.equal(qsMonitor.extrairSistema('', 'Financeiro - Ajustes no recibo'), 'Financeiro');
});

test('detectarMudancas não dispara notificações na primeira execução (baseline)', () => {
    const estadoInicial = { inicializado: false, ultimaVerificacao: null, snapshot: {}, notificacoes: [] };
    const tarefas = [
        tarefaFake({ qsId: 96897, devId: 96332, statusQs: 'Nova', classificacao: 'aguardando' }),
        tarefaFake({ qsId: 95682, devId: 94907, statusQs: 'Teste OK', classificacao: 'aprovada' })
    ];

    const { novoSnapshot, novasNotificacoes } = qsMonitor.detectarMudancas(estadoInicial, tarefas);
    assert.equal(novasNotificacoes.length, 0);
    assert.equal(novoSnapshot['qs:96897'].statusQs, 'Nova');
    assert.equal(novoSnapshot['qs:95682'].classificacao, 'aprovada');
});

test('detectarMudancas notifica conclusão Teste OK e Teste NOK e evita duplicata ao fechar', () => {
    const baseline = {
        inicializado: true,
        ultimaVerificacao: '2026-12-15T12:00:00.000Z',
        snapshot: {
            'qs:96897': { qsId: 96897, devId: 96332, statusQs: 'Nova', classificacao: 'aguardando' },
            'qs:96898': { qsId: 96898, devId: 96882, statusQs: 'Em andamento', classificacao: 'em_teste' }
        }
    };

    const rodada1 = [
        tarefaFake({
            qsId: 96897,
            devId: 96332,
            statusQs: 'Teste OK',
            classificacao: 'aprovada',
            responsavelQs: 'Diego Caetano',
            resultadoOk: 'Todos os cenários validados sem erros.'
        }),
        tarefaFake({
            qsId: 96898,
            devId: 96882,
            statusQs: 'Teste NOK',
            classificacao: 'reprovada',
            responsavelQs: 'Vanderleia Kleber',
            categoriaNok: 'Necessidade não atendida',
            resultadoNok: 'Erro ao salvar cadastro.'
        })
    ];

    const res1 = qsMonitor.detectarMudancas(baseline, rodada1);
    assert.equal(res1.novasNotificacoes.length, 2);
    assert.equal(res1.novasNotificacoes[0].tipo, 'aprovada');
    assert.match(res1.novasNotificacoes[0].titulo, /QS aprovou T#96332/);
    assert.match(res1.novasNotificacoes[0].resumoResultado, /cenários validados/);
    assert.equal(res1.novasNotificacoes[1].tipo, 'reprovada');
    assert.match(res1.novasNotificacoes[1].titulo, /QS reprovou T#96882/);
    assert.equal(res1.novasNotificacoes[1].categoriaNok, 'Necessidade não atendida');

    // Quando Teste OK vira Teste OK - Fechada, NÃO gera notificação duplicada
    const estadoPosRodada1 = {
        inicializado: true,
        ultimaVerificacao: '2026-12-15T12:05:00.000Z',
        snapshot: res1.novoSnapshot
    };
    const rodada2 = [
        tarefaFake({ qsId: 96897, devId: 96332, statusQs: 'Teste OK - Fechada', classificacao: 'aprovada' }),
        tarefaFake({ qsId: 96898, devId: 96882, statusQs: 'Teste NOK - Fechada', classificacao: 'reprovada' })
    ];
    const res2 = qsMonitor.detectarMudancas(estadoPosRodada1, rodada2);
    assert.equal(res2.novasNotificacoes.length, 0);
});

test('detectarMudancas acompanha mudança de ID da tarefa QS entre sprints pelo devId', () => {
    const estado = {
        inicializado: true,
        ultimaVerificacao: '2026-12-15T12:00:00.000Z',
        snapshot: {
            'qs:94606': { qsId: 94606, devId: 94907, statusQs: 'Continua proxima sprint', classificacao: 'interrompida' }
        }
    };

    const tarefas = [
        tarefaFake({ qsId: 95682, devId: 94907, statusQs: 'Teste OK', classificacao: 'aprovada', responsavelQs: 'Diego Caetano' })
    ];

    const res = qsMonitor.detectarMudancas(estado, tarefas);
    assert.equal(res.novasNotificacoes.length, 1);
    assert.equal(res.novasNotificacoes[0].tipo, 'aprovada');
    assert.equal(res.novasNotificacoes[0].qsId, 95682);
    assert.equal(res.novasNotificacoes[0].devId, 94907);
});

test('detectarMudancas respeita preferência notificarInicio para Em andamento', () => {
    const estado = {
        inicializado: true,
        ultimaVerificacao: '2026-12-15T12:00:00.000Z',
        snapshot: {
            'qs:96897': { qsId: 96897, devId: 96332, statusQs: 'Nova', classificacao: 'aguardando' }
        }
    };
    const tarefas = [
        tarefaFake({ qsId: 96897, devId: 96332, statusQs: 'Em andamento', classificacao: 'em_teste', responsavelQs: 'Diego Caetano' })
    ];

    const semInicio = qsMonitor.detectarMudancas(estado, tarefas, { notificarInicio: false });
    assert.equal(semInicio.novasNotificacoes.length, 0);

    const comInicio = qsMonitor.detectarMudancas(estado, tarefas, { notificarInicio: true });
    assert.equal(comInicio.novasNotificacoes.length, 1);
    assert.equal(comInicio.novasNotificacoes[0].tipo, 'em_teste');
});

test('normalizarFiltro interpreta escopos e valida pessoas e projeto', () => {
    assert.deepEqual(qsMonitor.normalizarFiltro(), { escopo: 'meu', pessoas: [], projeto: '' });
    assert.deepEqual(
        qsMonitor.normalizarFiltro({ escopo: 'pessoas', pessoas: 'Willian Oliveira, Jones Rosa, Willian Oliveira' }),
        { escopo: 'pessoas', pessoas: ['Willian Oliveira', 'Jones Rosa'], projeto: '' }
    );
    assert.deepEqual(
        qsMonitor.normalizarFiltro({ escopo: 'projeto', projeto: ' Equipe Financeiro ' }),
        { escopo: 'projeto', pessoas: [], projeto: 'Equipe Financeiro' }
    );
    assert.throws(() => qsMonitor.normalizarFiltro({ escopo: 'pessoas' }), /pelo menos uma pessoa/i);
    assert.throws(() => qsMonitor.normalizarFiltro({ escopo: 'projeto' }), /Selecione um projeto/i);
    assert.equal(qsMonitor.normalizarFiltro({ escopo: 'invalido' }).escopo, 'meu');
});

test('coletarTarefasQs filtra tarefas por múltiplas pessoas usando filtros avançados', async () => {
    const chamadas = [];
    const criarIndicador = (devId, qsId, nome, statusQs, projeto) => ({
        id_tarefa: devId,
        id_ultima_tarefa: devId,
        id_tarefa_qs: qsId,
        id_ultima_tarefa_qs: qsId,
        status_qs: statusQs,
        atribuido_para: nome,
        projeto,
        data_criacao_qs: '2026-12-01T00:00:00.000Z'
    });

    const clienteFake = {
        obterUsuarioAtual: async () => ({ id: 1, login: 'willian', firstname: 'Willian', lastname: 'Oliveira' }),
        listarIndicadores: async (params, limite) => {
            chamadas.push({ params, limite });
            const statuses = params['v[status_qs][]'] || [];
            const pessoas = params['v[atribuido_para][]'] || [];
            const encontrados = [];
            if (statuses.includes('Nova')) {
                if (pessoas.includes('Willian Oliveira')) {
                    encontrados.push(criarIndicador(96332, 96897, 'Willian Oliveira', 'Nova', 'Equipe Financeiro'));
                }
                if (pessoas.includes('Jones Rosa')) {
                    encontrados.push(criarIndicador(94907, 95682, 'Jones Rosa', 'Nova', 'Equipe Imóveis'));
                }
            }
            return encontrados;
        },
        listarTarefasQsPorAutor: async () => {
            throw new Error('Não deve consultar autor no filtro por pessoas');
        },
        obterIndicador: async () => null,
        obterIssue: async () => null,
        obterIssues: async ids => ids.map(id => {
            const numero = Number(id);
            if (numero === 96897 || numero === 95682) {
                return {
                    id: numero,
                    project: { id: 99, name: 'QS' },
                    subject: `Tarefa QS ${numero}`,
                    status: { name: 'Nova' },
                    updated_on: '2026-12-15T12:00:00.000Z',
                    custom_fields: []
                };
            }
            return {
                id: numero,
                project: { id: numero === 96332 ? 22 : 9, name: numero === 96332 ? 'Equipe Financeiro' : 'Equipe Imóveis' },
                subject: `Tarefa Dev ${numero}`,
                status: { name: 'Resolvida' },
                updated_on: '2026-12-10T12:00:00.000Z',
                custom_fields: []
            };
        })
    };

    const resultado = await qsMonitor.coletarTarefasQs(clienteFake, {
        config: { apiKey: 'teste', url: 'https://redmine.example' },
        filtro: { escopo: 'pessoas', pessoas: ['Willian Oliveira', 'Jones Rosa'] },
        observadas: []
    });

    assert.equal(resultado.tarefas.length, 2);
    assert.deepEqual(
        resultado.tarefas.map(t => t.responsavelDev).sort(),
        ['Jones Rosa', 'Willian Oliveira']
    );
    assert.ok(chamadas.some(c => Array.isArray(c.params['f[]']) && c.params['f[]'].includes('atribuido_para')));
    const chamadaPessoas = chamadas.find(c => c.params['v[atribuido_para][]']);
    assert.deepEqual(chamadaPessoas.params['v[atribuido_para][]'], ['Willian Oliveira', 'Jones Rosa']);
});

test('coletarTarefasQs filtra por projeto e verificarAgora não altera snapshot no escopo filtrado', async t => {
    const caminhoEstado = tempStatePath(t);
    const estadoInicial = {
        inicializado: true,
        ultimaVerificacao: '2026-12-15T12:00:00.000Z',
        usuario: { id: 130, nome: 'Willian Oliveira' },
        observadas: [],
        snapshot: { 'qs:96897': { qsId: 96897, devId: 96332, statusQs: 'Nova', classificacao: 'aguardando' } },
        notificacoes: []
    };
    fs.writeFileSync(caminhoEstado, JSON.stringify(estadoInicial), 'utf8');

    const clienteFake = {
        obterUsuarioAtual: async () => ({ id: 130, login: 'willian', firstname: 'Willian', lastname: 'Oliveira' }),
        listarIndicadores: async params => {
            if ((params['v[projeto][]'] || []).includes('Equipe Imóveis')
                && (params['v[status_qs][]'] || []).includes('Teste OK')) {
                return [{
                    id_tarefa: 94907,
                    id_ultima_tarefa: 94907,
                    id_tarefa_qs: 95682,
                    id_ultima_tarefa_qs: 95682,
                    status_qs: 'Teste OK',
                    atribuido_para: 'Jones Rosa',
                    projeto: 'Equipe Imóveis',
                    data_criacao_qs: '2026-11-01T00:00:00.000Z',
                    data_resolvida_qs: '2026-12-15T11:59:00.000Z'
                }];
            }
            return [];
        },
        listarTarefasQsPorAutor: async () => [],
        obterIndicador: async () => null,
        obterIssue: async () => null,
        obterIssues: async ids => ids.map(id => ({
            id: Number(id),
            project: { id: Number(id) === 95682 ? 99 : 9, name: Number(id) === 95682 ? 'QS' : 'Equipe Imóveis' },
            subject: `Tarefa ${id}`,
            status: { name: Number(id) === 95682 ? 'Teste OK' : 'Resolvida' },
            updated_on: '2026-12-15T11:59:00.000Z',
            custom_fields: []
        }))
    };

    const resultado = await qsMonitor.verificarAgora({
        forcar: true,
        cliente: clienteFake,
        caminhoEstado,
        filtro: { escopo: 'projeto', projeto: 'Equipe Imóveis' }
    });

    assert.equal(resultado.tarefas.length, 1);
    assert.equal(resultado.tarefas[0].projeto, 'Equipe Imóveis');
    assert.equal(resultado.novasNotificacoes.length, 0);

    const estadoDepois = JSON.parse(fs.readFileSync(caminhoEstado, 'utf8'));
    assert.deepEqual(estadoDepois, estadoInicial);
});

test('obterOpcoesFiltro reúne pessoas e projetos das tarefas do QS', async () => {
    const clienteFake = {
        obterUsuarioAtual: async () => ({ id: 1, firstname: 'Willian', lastname: 'Oliveira' }),
        listarIndicadores: async params => {
            if ((params['v[status_qs][]'] || []).includes('Nova')) {
                return [
                    { atribuido_para: 'Jones Rosa', projeto: 'Equipe Imóveis' },
                    { atribuido_para: 'Willian Oliveira', projeto: 'Equipe Financeiro' }
                ];
            }
            return [];
        },
        listarProjetos: async () => [
            { id: 99, name: 'QS' },
            { id: 22, name: 'Equipe Financeiro' },
            { id: 21, name: 'Equipe Notar' }
        ]
    };

    const opcoes = await qsMonitor.obterOpcoesFiltro(clienteFake);
    assert.deepEqual(opcoes.pessoas, ['Jones Rosa', 'Willian Oliveira']);
    assert.deepEqual(opcoes.projetos, ['Equipe Financeiro', 'Equipe Imóveis', 'Equipe Notar']);
});

test('fluxo completo verificarAgora detecta conclusão real, persiste e marca lidas', async t => {
    const caminhoEstado = tempStatePath(t);
    let statusAtualQs = 'Nova';
    let resultadoOkAtual = '';

    const clienteFake = {
        obterUsuarioAtual: async () => ({ id: 130, login: 'willian', firstname: 'Willian', lastname: 'Oliveira' }),
        listarIndicadores: async (params) => {
            if (params.status_qs === statusAtualQs) {
                return [{
                    id_tarefa: 96332,
                    id_ultima_tarefa: 96332,
                    id_tarefa_qs: 96897,
                    id_ultima_tarefa_qs: 96897,
                    status: 'Resolvida',
                    status_qs: statusAtualQs,
                    atribuido_para: 'Willian Oliveira',
                    atribuido_para_qs: statusAtualQs === 'Teste OK' ? 'Diego Caetano' : null,
                    sprint_ultima_tarefa_qs: 'Tarefas para testar',
                    versao_teste: '2026.10.21.100',
                    projeto: 'Equipe Financeiro',
                    etapa_atual: statusAtualQs === 'Teste OK' ? 'E07_AGUARDA_VERSAO' : 'E05_ESTOQUE_QS',
                    data_criacao_qs: '2026-10-21T00:00:00.000Z',
                    data_resolvida_qs: statusAtualQs === 'Teste OK' ? '2026-12-15T15:00:00.000Z' : null
                }];
            }
            return [];
        },
        listarTarefasQsPorAutor: async () => [],
        obterIndicador: async () => null,
        obterIssue: async (id) => ({ id: Number(id), project: { id: 22, name: 'Equipe Financeiro' }, subject: 'Extra', status: { name: 'Resolvida' } }),
        obterIssues: async (ids) => ids.map(id => {
            if (Number(id) === 96897) {
                return {
                    id: 96897,
                    project: { id: 99, name: 'QS' },
                    subject: 'SkyAtendimento - Migracao D10.2',
                    status: { name: statusAtualQs, is_closed: statusAtualQs !== 'Nova' },
                    assigned_to: statusAtualQs === 'Teste OK' ? { name: 'Diego Caetano' } : null,
                    fixed_version: { name: 'Tarefas para testar' },
                    done_ratio: statusAtualQs === 'Teste OK' ? 100 : 0,
                    created_on: '2026-10-21T13:49:01Z',
                    updated_on: '2026-12-15T15:00:00Z',
                    custom_fields: [
                        { id: 35, name: 'Versão teste', value: '2026.10.21.100' },
                        { id: 59, name: 'Resultado Teste OK', value: resultadoOkAtual }
                    ]
                };
            }
            return {
                id: 96332,
                project: { id: 22, name: 'Equipe Financeiro' },
                subject: 'SkyAtendimento - Migracao D10.2',
                status: { name: 'Resolvida', is_closed: true },
                updated_on: '2026-12-10T11:55:33Z',
                custom_fields: []
            };
        })
    };

    // 1. Primeira verificação cria baseline sem spam
    const r1 = await qsMonitor.verificarAgora({ forcar: true, cliente: clienteFake, caminhoEstado });
    assert.equal(r1.tarefas.length, 1);
    assert.equal(r1.noQsAgora, 1);
    assert.equal(r1.novasNotificacoes.length, 0);
    assert.equal(r1.naoLidas, 0);

    // 2. QS aprova a tarefa -> gera notificação não lida com parecer
    statusAtualQs = 'Teste OK';
    resultadoOkAtual = 'Testes executados com sucesso no SkyAtendimento.';
    const r2 = await qsMonitor.verificarAgora({ forcar: true, cliente: clienteFake, caminhoEstado });
    assert.equal(r2.novasNotificacoes.length, 1);
    assert.equal(r2.naoLidas, 1);
    assert.equal(r2.noQsAgora, 0);
    assert.equal(r2.novasNotificacoes[0].tipo, 'aprovada');
    assert.match(r2.novasNotificacoes[0].resumoResultado, /executados com sucesso/);

    // 3. Marca como lida
    const r3 = qsMonitor.marcarNotificacoesComoLidas({ todas: true }, caminhoEstado);
    assert.equal(r3.naoLidas, 0);
    assert.equal(r3.alteradas, 1);
});
