const test = require('node:test');
const assert = require('node:assert/strict');
const { valoresPadrao, normalizar, horarioValido } = require('./preferencias');

test('preferências padrão incluem jornada SkyRMTT, alertas de Limbo, exibição e monitor QS', () => {
    assert.deepEqual(valoresPadrao(), {
        jornadaAlertaLimbo: true,
        jornadaNotificacaoWindows: true,
        jornadaManhaInicio: '08:30',
        jornadaManhaFim: '12:00',
        jornadaTardeInicio: '13:30',
        jornadaTardeFim: '18:00',
        jornadaToleranciaLimboMin: 3,
        jornadaIntervaloAlertaLimboMin: 10,
        jornadaAlertaSonoro: false,
        jornadaAutoFinalizarTurno: true,
        jornadaAutoIniciarTurno: false,
        jornadaAutoSaveMinutos: 10,
        jornadaSincronizarStatusRedmine: true,
        exibirFimDeSemana: true,
        qsMonitorAtivo: true,
        qsNotificacaoNavegador: true,
        qsNotificarInicio: false,
        qsIntervaloMinutos: 2
    });
});

test('normalizar altera somente preferências conhecidas, valida horários e ordem dos turnos', () => {
    const atualizado = normalizar({
        exibirFimDeSemana: false,
        qsIntervaloMinutos: '5',
        jornadaManhaInicio: '08:00',
        jornadaManhaFim: '12:00',
        jornadaTardeInicio: '13:00',
        jornadaTardeFim: '17:30'
    });

    assert.equal(atualizado.exibirFimDeSemana, false);
    assert.equal(atualizado.qsIntervaloMinutos, 5);
    assert.equal(atualizado.jornadaManhaInicio, '08:00');
    assert.equal(atualizado.jornadaTardeFim, '17:30');

    // Permite turno contínuo sem intervalo (manhaFim === tardeInicio)
    const continuo = normalizar({
        jornadaManhaInicio: '09:00',
        jornadaManhaFim: '12:00',
        jornadaTardeInicio: '12:00',
        jornadaTardeFim: '17:00'
    });
    assert.equal(continuo.jornadaManhaFim, '12:00');
    assert.equal(continuo.jornadaTardeInicio, '12:00');

    assert.equal(horarioValido('08:30'), true);
    assert.equal(horarioValido('24:00'), false);
    assert.equal(horarioValido('8:30'), false);

    assert.throws(() => normalizar({ exibirFimDeSemana: 'false' }), /Valor inválido/);
    assert.throws(() => normalizar({ qsIntervaloMinutos: 999 }), /Valor inválido/);
    assert.throws(() => normalizar({ jornadaManhaInicio: '25:99' }), /Valor inválido/);
    assert.throws(() => normalizar({
        jornadaManhaInicio: '12:30',
        jornadaManhaFim: '12:00'
    }), /Horários da jornada inválidos/);
    assert.throws(() => normalizar({
        jornadaManhaFim: '14:00',
        jornadaTardeInicio: '13:30'
    }), /Horários da jornada inválidos/);
    assert.throws(() => normalizar({ novaOpcao: true }), /desconhecida/);
});
