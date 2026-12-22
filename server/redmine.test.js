const test = require('node:test');
const assert = require('node:assert/strict');
const redmine = require('./redmine');

test('preencherDiasSemHoras inclui dias sem lançamentos na janela completa', () => {
    const hoje = new Date(2026, 10, 10);
    const resultado = redmine.preencherDiasSemHoras([
        { dia: '2026-11-09', horas: 5 }
    ], 3, hoje);

    assert.deepEqual(resultado, [
        { dia: '2026-11-10', horas: 0 },
        { dia: '2026-11-09', horas: 5 },
        { dia: '2026-11-08', horas: 0 }
    ]);
});

test('registrarTempo envia data escolhida como spent_on', async t => {
    const fetchOriginal = global.fetch;
    let requisicao;
    global.fetch = async (url, opcoes) => {
        requisicao = { url, opcoes };
        return new Response(JSON.stringify({ time_entry: { id: 10 } }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' }
        });
    };
    t.after(() => { global.fetch = fetchOriginal; });

    await redmine.registrarTempo({
        taskId: 93555,
        horas: 1.25,
        atividade: 11,
        data: '2026-11-06'
    });

    assert.equal(requisicao.opcoes.method, 'POST');
    assert.equal(JSON.parse(requisicao.opcoes.body).time_entry.spent_on, '2026-11-06');
    assert.deepEqual(JSON.parse(requisicao.opcoes.body).time_entry.custom_fields, [{ id: 12, value: '1' }]);
});

test('atualizarLancamentoTempo envia a nova data para o Redmine', async t => {
    const fetchOriginal = global.fetch;
    let requisicao;
    global.fetch = async (url, opcoes) => {
        requisicao = { url, opcoes };
        return new Response(null, { status: 204 });
    };
    t.after(() => { global.fetch = fetchOriginal; });

    await redmine.atualizarLancamentoTempo(272228, {
        horas: 2.5,
        comentario: 'Ajuste de data',
        atividadeId: 11,
        data: '2026-11-09'
    });

    assert.equal(requisicao.opcoes.method, 'PUT');
    assert.equal(JSON.parse(requisicao.opcoes.body).time_entry.spent_on, '2026-11-09');
    assert.deepEqual(JSON.parse(requisicao.opcoes.body).time_entry.custom_fields, [{ id: 12, value: '1' }]);
});

test('obterInicioEFimDaSemana calcula segunda a sexta corretamente', () => {
    // Quarta-feira 18/11/2026
    const quarta = new Date(2026, 10, 18);
    const { dias } = redmine.obterInicioEFimDaSemana(quarta);

    assert.equal(dias.length, 5);
    assert.equal(dias[0].nome, 'Segunda');
    assert.equal(dias[0].dataIso, '2026-11-16');
    assert.equal(dias[4].nome, 'Sexta');
    assert.equal(dias[4].dataIso, '2026-11-20');
});

test('parsearSprint extrai código e período inclusive quando cruza ano', () => {
    assert.deepEqual(redmine.parsearSprint('2026-22 (26/10 a 06/11)'), {
        nome: '2026-22 (26/10 a 06/11)',
        codigo: '2026-22',
        ano: 2026,
        numero: 22,
        inicio: '2026-10-26',
        fim: '2026-11-06'
    });

    assert.deepEqual(redmine.parsearSprint('2025-26 (22/12 a 02/01)'), {
        nome: '2025-26 (22/12 a 02/01)',
        codigo: '2025-26',
        ano: 2025,
        numero: 26,
        inicio: '2025-12-22',
        fim: '2026-01-02'
    });

    assert.equal(redmine.parsearSprint('Backlog geral'), null);
});

test('contarDiasUteis ignora sábados e domingos', () => {
    // 26/10/2026 (seg) a 06/11/2026 (sex) = 10 dias úteis
    assert.equal(redmine.contarDiasUteis('2026-10-26', '2026-11-06'), 10);
    // 07/11/2026 (sab) a 08/11/2026 (dom) = 0 dias úteis
    assert.equal(redmine.contarDiasUteis('2026-11-07', '2026-11-08'), 0);
});

test('obterHistoricoSprints soma horas das sprints atuais e anteriores ignorando futuras', async t => {
    const fetchOriginal = global.fetch;
    global.fetch = async url => {
        const u = String(url);
        if (u.includes('/issues.json')) {
            return new Response(JSON.stringify({
                issues: [{ id: 93555, project: { id: 10, name: 'Financeiro' }, fixed_version: { id: 3, name: '2026-23 (09/11 a 20/11)' } }],
                total_count: 1
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (u.includes('/projects/10/versions.json')) {
            return new Response(JSON.stringify({
                versions: [
                    { id: 1, name: '2026-21 (12/10 a 23/10)', status: 'closed' },
                    { id: 2, name: '2026-22 (26/10 a 06/11)', status: 'closed' },
                    { id: 3, name: '2026-23 (09/11 a 20/11)', status: 'open' },
                    { id: 4, name: '2026-24 (23/11 a 04/12)', status: 'open' },
                    { id: 5, name: 'Sem periodo', status: 'open' }
                ]
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (u.includes('/time_entries.json')) {
            return new Response(JSON.stringify({
                time_entries: [
                    { id: 1, spent_on: '2026-10-13', hours: 7 },
                    { id: 2, spent_on: '2026-10-14', hours: 6.5 },
                    { id: 3, spent_on: '2026-10-27', hours: 7 },
                    { id: 4, spent_on: '2026-10-28', hours: 7.5 },
                    { id: 5, spent_on: '2026-11-10', hours: 8 }
                ],
                total_count: 5
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        throw new Error('URL inesperada no teste: ' + u);
    };
    t.after(() => { global.fetch = fetchOriginal; });

    const hoje = new Date(2026, 10, 12); // 2026-11-12 (dentro da sprint 2026-23)
    const sprints = await redmine.obterHistoricoSprints(6, hoje);

    assert.equal(sprints.length, 3);
    assert.deepEqual(sprints.map(s => s.codigo), ['2026-23', '2026-22', '2026-21']);

    assert.equal(sprints[0].atual, true);
    assert.equal(sprints[0].totalHoras, 8);
    assert.equal(sprints[0].diasComRegistro, 1);
    assert.equal(sprints[0].diasUteis, 10);
    assert.equal(sprints[0].metaHoras, 70);

    assert.equal(sprints[1].atual, false);
    assert.equal(sprints[1].totalHoras, 14.5);
    assert.equal(sprints[1].diasComRegistro, 2);

    assert.equal(sprints[2].atual, false);
    assert.equal(sprints[2].totalHoras, 13.5);
    assert.equal(sprints[2].diasComRegistro, 2);
});

test('resolverAtividadePorTracker identifica atividade igual ao SkyRMTT sem confundir Retorno de Teste', () => {
    const atividades = [
        { id: 8, nome: 'Planejamento', padrao: false },
        { id: 9, nome: 'Suporte', padrao: false },
        { id: 11, nome: 'Desenvolvimento', padrao: true },
        { id: 14, nome: 'Testes', padrao: false }
    ];

    assert.equal(redmine.resolverAtividadePorTracker('Suporte', atividades), 9);
    assert.equal(redmine.resolverAtividadePorTracker('Teste', atividades), 14);
    assert.equal(redmine.resolverAtividadePorTracker('Defeito - Retorno de Teste', atividades), 11);
    assert.equal(redmine.resolverAtividadePorTracker('Funcionalidade', atividades), 11);
    assert.equal(redmine.resolverAtividadePorTracker('Planejamento', atividades), 8);
    assert.equal(redmine.resolverAtividadePorTracker('Funcionalidade', atividades, 9), 9);
});

test('calcularPercentualConcluidoSkyRMTT reproduz arredondamento em dezenas do Delphi', () => {
    assert.equal(redmine.calcularPercentualConcluidoSkyRMTT(0, 3), null);
    assert.equal(redmine.calcularPercentualConcluidoSkyRMTT(10, 0.5), 0); // 5% <= 10 -> 0
    assert.equal(redmine.calcularPercentualConcluidoSkyRMTT(10, 2.4), 20); // 24% -> 20
    assert.equal(redmine.calcularPercentualConcluidoSkyRMTT(10, 2.6), 30); // 26% -> 30
    assert.equal(redmine.calcularPercentualConcluidoSkyRMTT(8, 12), 100);
});

test('acumularTempoSkyRMTT acumula na mesma entrada diária com CF 12=1 e preserva comentário', async t => {
    const fetchOriginal = global.fetch;
    const chamadas = [];
    let entradasExistentes = [];

    global.fetch = async (url, opcoes = {}) => {
        const u = String(url);
        chamadas.push({ url: u, method: opcoes.method || 'GET', body: opcoes.body ? JSON.parse(opcoes.body) : null });

        if (u.includes('/enumerations/time_entry_activities.json')) {
            return new Response(JSON.stringify({
                time_entry_activities: [{ id: 11, name: 'Desenvolvimento', is_default: true }]
            }), { status: 200 });
        }
        if (u.includes('/time_entries.json') && (!opcoes.method || opcoes.method === 'GET')) {
            return new Response(JSON.stringify({
                time_entries: entradasExistentes,
                total_count: entradasExistentes.length
            }), { status: 200 });
        }
        if (u.includes('/time_entries.json') && opcoes.method === 'POST') {
            return new Response(JSON.stringify({ time_entry: { id: 5001 } }), { status: 201 });
        }
        if (u.includes('/time_entries/5001.json') && opcoes.method === 'PUT') {
            return new Response(null, { status: 204 });
        }
        throw new Error('URL inesperada: ' + u);
    };
    t.after(() => { global.fetch = fetchOriginal; });

    // 1) Primeira gravação do dia cria POST com CF 12 = "1"
    const r1 = await redmine.acumularTempoSkyRMTT({
        taskId: 93555,
        horas: 0.5,
        comentario: 'Implementação inicial',
        tracker: 'Defeito',
        data: '2026-12-22'
    });
    assert.equal(r1.modo, 'novo');
    assert.equal(r1.entryId, 5001);
    const post = chamadas.find(c => c.method === 'POST');
    assert.deepEqual(post.body.time_entry.custom_fields, [{ id: 12, value: '1' }]);

    // 2) Auto-save subsequente (sem comentário) acumula via PUT na entrada 5001 preservando o comentário
    entradasExistentes = [{
        id: 5001,
        hours: 0.5,
        comments: 'Implementação inicial',
        spent_on: '2026-12-22',
        activity: { id: 11, name: 'Desenvolvimento' },
        custom_fields: [{ id: 12, name: 'SkyRMTT', value: '1' }]
    }];

    const r2 = await redmine.acumularTempoSkyRMTT({
        taskId: 93555,
        horas: 0.25,
        comentario: '',
        tracker: 'Defeito',
        data: '2026-12-22'
    });
    assert.equal(r2.modo, 'acumulado');
    assert.equal(r2.horasAcumuladasEntrada, 0.75);
    const put = chamadas.find(c => c.method === 'PUT');
    assert.equal(put.body.time_entry.hours, 0.75);
    assert.equal(put.body.time_entry.comments, 'Implementação inicial');
    assert.deepEqual(put.body.time_entry.custom_fields, [{ id: 12, value: '1' }]);
});

test('sincronizarInicioTarefaSkyRMTT marca Em andamento, preenche start_date e interrompe apenas mesma categoria', async t => {
    const fetchOriginal = global.fetch;
    const puts = [];

    global.fetch = async (url, opcoes = {}) => {
        const u = String(url);
        if (opcoes.method === 'PUT') {
            puts.push({ url: u, body: JSON.parse(opcoes.body) });
            return new Response(null, { status: 204 });
        }
        if (u.includes('/issues/93555.json')) {
            return new Response(JSON.stringify({
                issue: {
                    id: 93555,
                    tracker: { id: 1, name: 'Defeito' },
                    status: { id: 1, name: 'Nova', is_closed: false },
                    assigned_to: { id: 130, name: 'Willian' },
                    start_date: null
                }
            }), { status: 200 });
        }
        if (u.includes('/issues.json')) {
            return new Response(JSON.stringify({
                issues: [
                    { id: 91111, tracker: { id: 2, name: 'Funcionalidade' }, status: { id: 2, name: 'Em andamento' } },
                    { id: 92222, tracker: { id: 9, name: 'Planejamento' }, status: { id: 2, name: 'Em andamento' } }
                ],
                total_count: 2
            }), { status: 200 });
        }
        if (u.includes('/users/current.json')) {
            return new Response(JSON.stringify({ user: { id: 130, login: 'willian' } }), { status: 200 });
        }
        throw new Error('URL inesperada: ' + u);
    };
    t.after(() => { global.fetch = fetchOriginal; });

    const sync = await redmine.sincronizarInicioTarefaSkyRMTT(93555, { hoje: '2026-12-22' });
    assert.deepEqual(sync.interrompidas, [91111]);
    assert.equal(sync.atualizada, true);
    assert.deepEqual(sync.campos, { status_id: 2, start_date: '2026-12-22' });
    assert.equal(puts.length, 2);
    assert.deepEqual(puts[0].body, { issue: { status_id: 7 } }); // Interrompeu 91111, preservou Planejamento 92222
    assert.deepEqual(puts[1].body, { issue: { status_id: 2, start_date: '2026-12-22' } });
});
