const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cronometro = require('./cronometro');
const preferencias = require('./preferencias');

function arquivoTemp() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sky-crono-test-'));
    return path.join(dir, 'cronometro-estado.json');
}

function criarClienteFake() {
    const acumulados = [];
    const sincronizacoes = [];
    let falharGravacao = false;

    return {
        acumulados,
        sincronizacoes,
        setFalharGravacao: valor => { falharGravacao = valor; },
        obterIssue: async id => ({
            id: Number(id),
            subject: `Tarefa simulada #${id}`,
            project: { id: 10, name: 'Equipe Financeiro' },
            tracker: { id: 1, name: 'Defeito' },
            fixed_version: { id: 3, name: '2026-25 (07/12 a 18/12)' },
            status: { id: 2, name: 'Em andamento', is_closed: false },
            estimated_hours: 10,
            spent_hours: 2,
            done_ratio: 20
        }),
        obterAtividadesTempo: async () => [
            { id: 11, nome: 'Desenvolvimento', padrao: true },
            { id: 9, nome: 'Suporte', padrao: false }
        ],
        obterEntradasHoje: async () => [
            { id: 100, issue: { id: 93555 }, hours: 1.5, spent_on: '2026-12-22' }
        ],
        obterTotalHorasHoje: async () => 1.5,
        sincronizarInicioTarefaSkyRMTT: async id => {
            sincronizacoes.push(Number(id));
            return { atualizada: true, interrompidas: [90001] };
        },
        acumularTempoSkyRMTT: async payload => {
            if (falharGravacao) throw new Error('Redmine indisponível');
            acumulados.push(payload);
            return {
                modo: acumulados.length > 1 ? 'acumulado' : 'novo',
                entryId: 777,
                horasLancadas: payload.horas,
                horasAcumuladasEntrada: payload.horas,
                atividadeId: payload.atividadeId || 11
            };
        },
        atualizarProgressoTarefaSkyRMTT: async () => ({ atualizado: true, doneRatio: 30 }),
        listarTarefasEmAndamento: async () => [{ id: 93555 }]
    };
}

test('avaliarJornada identifica turnos, intervalo de almoço, fim de semana e Limbo com tolerância', () => {
    const prefs = preferencias.valoresPadrao(); // 08:30-12:00 e 13:30-18:00, tolerância 3 min
    const estadoVazio = cronometro.lerEstado('/caminho/inexistente.json');

    // Terça-feira 22/12/2026 às 08:15 -> antes do expediente (sem limbo)
    const antes = cronometro.avaliarJornada(estadoVazio, prefs, new Date(2026, 11, 22, 8, 15, 0));
    assert.equal(antes.fase, 'antes_expediente');
    assert.equal(antes.emTurno, false);
    assert.equal(antes.emLimbo, false);

    // Terça-feira às 08:31 -> dentro da tolerância de 3 min (sem limbo ainda)
    const tolerancia = cronometro.avaliarJornada(estadoVazio, prefs, new Date(2026, 11, 22, 8, 31, 0));
    assert.equal(tolerancia.fase, 'turno_manha');
    assert.equal(tolerancia.emTurno, true);
    assert.equal(tolerancia.minutosSemRegistro, 1);
    assert.equal(tolerancia.emLimbo, false);

    // Terça-feira às 08:45 -> 15 min sem tarefa ativa -> EM LIMBO ATIVO!
    const emLimbo = cronometro.avaliarJornada(estadoVazio, prefs, new Date(2026, 11, 22, 8, 45, 0));
    assert.equal(emLimbo.fase, 'turno_manha');
    assert.equal(emLimbo.emLimbo, true);
    assert.equal(emLimbo.emLimboAtivo, true);
    assert.equal(emLimbo.minutosSemRegistro, 15);

    // Terça-feira às 12:30 -> horário de almoço -> NÃO está em limbo
    const almoco = cronometro.avaliarJornada(estadoVazio, prefs, new Date(2026, 11, 22, 12, 30, 0));
    assert.equal(almoco.fase, 'intervalo_almoco');
    assert.equal(almoco.emTurno, false);
    assert.equal(almoco.emLimbo, false);

    // Terça-feira às 18:10 -> após expediente -> NÃO está em limbo
    const apos = cronometro.avaliarJornada(estadoVazio, prefs, new Date(2026, 11, 22, 18, 10, 0));
    assert.equal(apos.fase, 'apos_expediente');
    assert.equal(apos.emLimbo, false);

    // Sábado 26/12/2026 às 10:00 -> fim de semana -> NÃO está em limbo
    const sabado = cronometro.avaliarJornada(estadoVazio, prefs, new Date(2026, 11, 26, 10, 0, 0));
    assert.equal(sabado.fase, 'fim_de_semana');
    assert.equal(sabado.emLimbo, false);
});

test('fluxo completo: recupera minutos do Limbo, faz auto-save e encerra turno automaticamente às 12:00', async t => {
    const prevKey = process.env.REDMINE_API_KEY;
    process.env.REDMINE_API_KEY = 'chave-teste-cronometro';
    t.after(() => {
        if (prevKey === undefined) delete process.env.REDMINE_API_KEY;
        else process.env.REDMINE_API_KEY = prevKey;
    });

    const caminhoEstado = arquivoTemp();
    const cliente = criarClienteFake();
    const prefs = { ...preferencias.valoresPadrao(), jornadaAutoSaveMinutos: 10 };

    // 1) Às 09:00 o usuário está há 30 min no Limbo (desde 08:30); processarCiclo dispara alerta de Limbo
    const t0900 = new Date(2026, 11, 22, 9, 0, 0);
    const cicloLimbo = await cronometro.processarCiclo({ cliente, caminhoEstado, prefs, agora: t0900 });
    assert.equal(cicloLimbo.jornada.emLimboAtivo, true);
    assert.equal(cicloLimbo.jornada.minutosSemRegistro, 30);
    assert.equal(cicloLimbo.alertasEmitidos.length, 1);
    assert.equal(cicloLimbo.alertasEmitidos[0].tipo, 'limbo');

    // 2) Repetir ciclo 2 minutos depois NÃO reenvia notificação (intervalo configurado = 10 min)
    const ciclo0902 = await cronometro.processarCiclo({
        cliente,
        caminhoEstado,
        prefs,
        agora: new Date(2026, 11, 22, 9, 2, 0)
    });
    assert.equal(ciclo0902.alertasEmitidos.length, 0);

    // 3) Usuário inicia T#93555 às 09:00 recuperando os 30 min (1800s = 0.5h) do Limbo!
    const iniciado = await cronometro.iniciar(
        { taskId: 93555, comentario: 'Ajuste conciliação', recuperarLimbo: true },
        { cliente, caminhoEstado, prefs, agora: t0900 }
    );
    assert.equal(iniciado.segundosRecuperados, 1800);
    assert.equal(iniciado.ativa.taskId, 93555);
    assert.equal(iniciado.jornada.emLimbo, false);
    assert.deepEqual(cliente.sincronizacoes, [93555]);

    // 4) Às 09:15 (30 min recuperados + 15 min trabalhados = 45 min = 0.75h >= autoSave 10 min) -> auto-save grava 0.75h
    const t0915 = new Date(2026, 11, 22, 9, 15, 0);
    await cronometro.processarCiclo({ cliente, caminhoEstado, prefs, agora: t0915 });
    assert.equal(cliente.acumulados.length, 1);
    assert.equal(cliente.acumulados[0].horas, 0.75);
    assert.equal(cliente.acumulados[0].comentario, 'Ajuste conciliação');

    // 5) Chega 12:00 (saída para almoço): encerra turno automaticamente, grava os 2h45m restantes (09:15->12:00 = 2.75h) e pausa!
    const t1201 = new Date(2026, 11, 22, 12, 1, 0);
    const cicloAlmoco = await cronometro.processarCiclo({ cliente, caminhoEstado, prefs, agora: t1201 });
    assert.equal(cicloAlmoco.ativa, null);
    assert.equal(cicloAlmoco.ultimaTarefa.taskId, 93555);
    assert.equal(cliente.acumulados.length, 2);
    assert.equal(cliente.acumulados[1].horas, 2.75); // Limitado exatamente às 12:00 (não contou 12:01!)
    assert.ok(cicloAlmoco.alertasEmitidos.some(a => a.tipo === 'fim_turno'));
});

test('parar empilha registro offline se Redmine falhar e processarCiclo reenvia ao reconectar', async t => {
    const prevKey = process.env.REDMINE_API_KEY;
    process.env.REDMINE_API_KEY = 'chave-teste-offline';
    t.after(() => {
        if (prevKey === undefined) delete process.env.REDMINE_API_KEY;
        else process.env.REDMINE_API_KEY = prevKey;
    });

    const caminhoEstado = arquivoTemp();
    const cliente = criarClienteFake();
    const prefs = preferencias.valoresPadrao();

    const t1400 = new Date(2026, 11, 22, 14, 0, 0);
    await cronometro.iniciar({ taskId: 93555 }, { cliente, caminhoEstado, prefs, agora: t1400 });

    // Simula queda do Redmine às 15:00 ao parar
    cliente.setFalharGravacao(true);
    const parado = await cronometro.parar(
        { comentario: 'Trabalho offline' },
        { cliente, caminhoEstado, prefs, agora: new Date(2026, 11, 22, 15, 0, 0) }
    );
    assert.equal(parado.ativa, null);
    assert.equal(parado.registro.offline, true);
    assert.equal(parado.pendentesOffline, 1);

    // Redmine volta às 15:05 -> ciclo reenvia automaticamente
    cliente.setFalharGravacao(false);
    const aposReenvio = await cronometro.processarCiclo({
        cliente,
        caminhoEstado,
        prefs,
        agora: new Date(2026, 11, 22, 15, 5, 0)
    });
    assert.equal(aposReenvio.pendentesOffline, 0);
    assert.equal(cliente.acumulados.length, 1);
    assert.equal(cliente.acumulados[0].horas, 1);
    assert.equal(cliente.acumulados[0].comentario, 'Trabalho offline');
});
