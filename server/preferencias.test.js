const test = require('node:test');
const assert = require('node:assert/strict');
const { valoresPadrao, normalizar } = require('./preferencias');

test('preferências padrão mantêm fins de semana visíveis e monitor QS configurado', () => {
    assert.deepEqual(valoresPadrao(), {
        exibirFimDeSemana: true,
        qsMonitorAtivo: true,
        qsNotificacaoNavegador: true,
        qsNotificarInicio: false,
        qsIntervaloMinutos: 2
    });
});

test('normalizar altera somente preferências conhecidas e tipadas', () => {
    assert.deepEqual(normalizar({ exibirFimDeSemana: false, qsIntervaloMinutos: '5' }), {
        exibirFimDeSemana: false,
        qsMonitorAtivo: true,
        qsNotificacaoNavegador: true,
        qsNotificarInicio: false,
        qsIntervaloMinutos: 5
    });
    assert.throws(() => normalizar({ exibirFimDeSemana: 'false' }), /Valor inválido/);
    assert.throws(() => normalizar({ qsIntervaloMinutos: 999 }), /Valor inválido/);
    assert.throws(() => normalizar({ novaOpcao: true }), /desconhecida/);
});
