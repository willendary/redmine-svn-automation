// Motor do cronômetro compatível com SkyRMTT, controle de jornada por turnos e detector de "Limbo".
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const redmine = require('./redmine');
const mergePendentes = require('./merge_pendentes');
const preferencias = require('./preferencias');

const ESTADO_PATH = path.join(__dirname, 'cronometro-estado.json');
const CACHE_HORAS_HOJE_TTL_MS = 3 * 60 * 1000;
const TICK_INTERVALO_MS = 15 * 1000;

let logger = () => {};
const ouvintes = new Set();
let timerTick = null;
let operacaoEmAndamento = Promise.resolve();

function definirLogger(fn) {
    logger = typeof fn === 'function' ? fn : () => {};
}

function registrarOuvinte(fn) {
    if (typeof fn !== 'function') return () => {};
    ouvintes.add(fn);
    return () => ouvintes.delete(fn);
}

function emitirEvento(tipo, payload) {
    for (const fn of [...ouvintes]) {
        try {
            fn(tipo, payload);
        } catch (_) {
            // Isola falhas de conexões SSE individuais
        }
    }
}

function estadoPadrao() {
    return {
        ativa: null,
        ultimaTarefa: null,
        ultimaAtividadeEm: null,
        ultimaAtividadeData: null,
        faseAnterior: null,
        dataFaseAnterior: null,
        ultimoAlertaLimboEm: null,
        lembreteFimDiaData: null,
        silenciadoAte: null,
        encerradoHojeData: null,
        pendentesOffline: [],
        horasHojeCache: {
            data: null,
            totalHoras: 0,
            atualizadoEm: null
        }
    };
}

function lerEstado(caminho = ESTADO_PATH) {
    try {
        const bruto = JSON.parse(fs.readFileSync(caminho, 'utf8'));
        if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return estadoPadrao();
        return {
            ...estadoPadrao(),
            ...bruto,
            ativa: bruto.ativa && typeof bruto.ativa === 'object' ? { ...bruto.ativa } : null,
            ultimaTarefa: bruto.ultimaTarefa && typeof bruto.ultimaTarefa === 'object' ? { ...bruto.ultimaTarefa } : null,
            pendentesOffline: Array.isArray(bruto.pendentesOffline) ? bruto.pendentesOffline : [],
            horasHojeCache: bruto.horasHojeCache && typeof bruto.horasHojeCache === 'object'
                ? { ...estadoPadrao().horasHojeCache, ...bruto.horasHojeCache }
                : { ...estadoPadrao().horasHojeCache }
        };
    } catch (_) {
        return estadoPadrao();
    }
}

function salvarEstado(estado, caminho = ESTADO_PATH) {
    const limpo = {
        ...estadoPadrao(),
        ...estado,
        pendentesOffline: Array.isArray(estado.pendentesOffline) ? estado.pendentesOffline.slice(0, 50) : []
    };
    const tmp = `${caminho}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(limpo, null, 2), 'utf8');
    fs.renameSync(tmp, caminho);
    return limpo;
}

function dataNoHorario(dataRef, horarioStr) {
    const min = preferencias.horarioParaMinutos(horarioStr);
    const horas = Math.floor(min / 60);
    const minutos = min % 60;
    return new Date(dataRef.getFullYear(), dataRef.getMonth(), dataRef.getDate(), horas, minutos, 0, 0);
}

function dataIsoComHorario(dataIso, horarioStr) {
    const [ano, mes, dia] = String(dataIso).split('-').map(Number);
    const min = preferencias.horarioParaMinutos(horarioStr);
    const horas = Math.floor(min / 60);
    const minutos = min % 60;
    return new Date(ano, mes - 1, dia, horas, minutos, 0, 0);
}

function formatarHorasCurta(horas) {
    const v = Number(horas) || 0;
    return `${v.toFixed(2).replace('.', ',')}h`;
}

function formatarDuracaoHumana(segundosTotais) {
    const seg = Math.max(0, Math.floor(Number(segundosTotais) || 0));
    const h = Math.floor(seg / 3600);
    const m = Math.floor((seg % 3600) / 60);
    if (h > 0) return `${h}h${String(m).padStart(2, '0')}m`;
    if (m > 0) return `${m} min`;
    return `${seg}s`;
}

function calcularTemposSessao(ativa, agora = new Date()) {
    if (!ativa) {
        return {
            segundosRodandoAgora: 0,
            segundosTotaisSessao: 0,
            segundosNaoSalvos: 0,
            horasSessao: 0,
            horasNaoSalvas: 0
        };
    }

    let segundosRodandoAgora = 0;
    if (!ativa.pausado && ativa.rodandoDesde) {
        const inicioMs = new Date(ativa.rodandoDesde).getTime();
        if (Number.isFinite(inicioMs)) {
            segundosRodandoAgora = Math.max(0, Math.floor((agora.getTime() - inicioMs) / 1000));
        }
    }

    const segundosTotaisSessao = Math.max(0, (Number(ativa.segundosAcumulados) || 0) + segundosRodandoAgora);
    const segundosSincronizados = Math.max(0, Number(ativa.segundosSincronizados) || 0);
    const segundosNaoSalvos = Math.max(0, segundosTotaisSessao - segundosSincronizados);
    const horasSessao = Math.round((segundosTotaisSessao / 3600) * 100) / 100;
    const horasNaoSalvas = Math.round((segundosNaoSalvos / 3600) * 100) / 100;

    return {
        segundosRodandoAgora,
        segundosTotaisSessao,
        segundosNaoSalvos,
        horasSessao,
        horasNaoSalvas
    };
}

// Função pura que avalia o turno atual e se o usuário está no "Limbo" (em expediente sem cronômetro ativo).
function avaliarJornada(estado, prefs = preferencias.valoresPadrao(), agora = new Date()) {
    const hojeIso = redmine.dataLocal(agora);
    const diaSemana = agora.getDay();
    const ehDiaUtil = diaSemana >= 1 && diaSemana <= 5;
    const agoraMin = (agora.getHours() * 60) + agora.getMinutes();

    const mIni = preferencias.horarioParaMinutos(prefs.jornadaManhaInicio || '08:30');
    const mFim = preferencias.horarioParaMinutos(prefs.jornadaManhaFim || '12:00');
    const tIni = preferencias.horarioParaMinutos(prefs.jornadaTardeInicio || '13:30');
    const tFim = preferencias.horarioParaMinutos(prefs.jornadaTardeFim || '18:00');
    const temIntervalo = tIni > mFim;

    let fase = 'fim_de_semana';
    if (ehDiaUtil) {
        if (agoraMin < mIni) fase = 'antes_expediente';
        else if (agoraMin < mFim) fase = 'turno_manha';
        else if (temIntervalo && agoraMin < tIni) fase = 'intervalo_almoco';
        else if (agoraMin < tFim) fase = 'turno_tarde';
        else fase = 'apos_expediente';
    }

    const emTurno = fase === 'turno_manha' || fase === 'turno_tarde';
    let turnoAtual = null;
    if (fase === 'turno_manha') {
        turnoAtual = {
            id: 'manha',
            nome: temIntervalo ? 'Turno da manhã' : 'Turno de trabalho',
            inicio: prefs.jornadaManhaInicio,
            fim: temIntervalo ? prefs.jornadaManhaFim : prefs.jornadaTardeFim,
            inicioMin: mIni,
            fimMin: temIntervalo ? mFim : tFim
        };
    } else if (fase === 'turno_tarde') {
        turnoAtual = {
            id: 'tarde',
            nome: temIntervalo ? 'Turno da tarde' : 'Turno de trabalho',
            inicio: temIntervalo ? prefs.jornadaTardeInicio : prefs.jornadaManhaInicio,
            fim: prefs.jornadaTardeFim,
            inicioMin: temIntervalo ? tIni : mIni,
            fimMin: tFim
        };
    }

    let proximoTurno = null;
    if (ehDiaUtil) {
        if (fase === 'antes_expediente') {
            proximoTurno = { rotulo: 'Início da manhã', horario: prefs.jornadaManhaInicio };
        } else if (fase === 'intervalo_almoco') {
            proximoTurno = { rotulo: 'Retorno do almoço', horario: prefs.jornadaTardeInicio };
        }
    }

    const gravandoAgora = Boolean(estado?.ativa && !estado.ativa.pausado);
    const pausadoAgora = Boolean(estado?.ativa && estado.ativa.pausado);
    const encerradoHoje = estado?.encerradoHojeData === hojeIso;
    const silenciadoAteMs = estado?.silenciadoAte ? new Date(estado.silenciadoAte).getTime() : 0;
    const silenciado = Number.isFinite(silenciadoAteMs) && silenciadoAteMs > agora.getTime();

    let segundosSemRegistro = 0;
    let minutosSemRegistro = 0;
    let limboDesde = null;
    let emLimbo = false;

    if (emTurno && !gravandoAgora && !encerradoHoje && turnoAtual) {
        const inicioTurnoMs = new Date(
            agora.getFullYear(),
            agora.getMonth(),
            agora.getDate(),
            Math.floor(turnoAtual.inicioMin / 60),
            turnoAtual.inicioMin % 60,
            0,
            0
        ).getTime();

        let referenciaMs = inicioTurnoMs;

        if (estado?.ativa?.pausado && estado.ativa.pausadoEm) {
            const pMs = new Date(estado.ativa.pausadoEm).getTime();
            if (Number.isFinite(pMs) && redmine.dataLocal(new Date(pMs)) === hojeIso && pMs > referenciaMs) {
                referenciaMs = pMs;
            }
        }
        if (estado?.ultimaAtividadeData === hojeIso && estado?.ultimaAtividadeEm) {
            const uMs = new Date(estado.ultimaAtividadeEm).getTime();
            if (Number.isFinite(uMs) && uMs > referenciaMs) {
                referenciaMs = uMs;
            }
        }

        if (referenciaMs > agora.getTime()) referenciaMs = agora.getTime();

        limboDesde = new Date(referenciaMs).toISOString();
        segundosSemRegistro = Math.max(0, Math.floor((agora.getTime() - referenciaMs) / 1000));
        minutosSemRegistro = Math.floor(segundosSemRegistro / 60);

        const toleranciaMin = Number(prefs.jornadaToleranciaLimboMin);
        const toleranciaSeg = (Number.isFinite(toleranciaMin) ? Math.max(0, toleranciaMin) : 3) * 60;

        if (prefs.jornadaAlertaLimbo !== false && segundosSemRegistro >= toleranciaSeg) {
            emLimbo = true;
        }
    }

    return {
        hojeIso,
        ehDiaUtil,
        fase,
        emTurno,
        temIntervalo,
        turnoAtual,
        proximoTurno,
        expediente: {
            manhaInicio: prefs.jornadaManhaInicio,
            manhaFim: prefs.jornadaManhaFim,
            tardeInicio: prefs.jornadaTardeInicio,
            tardeFim: prefs.jornadaTardeFim
        },
        gravandoAgora,
        pausadoAgora,
        encerradoHoje,
        silenciado,
        silenciadoAte: silenciado ? estado.silenciadoAte : null,
        emLimbo,
        emLimboAtivo: emLimbo && !silenciado,
        emLimboSilenciado: emLimbo && silenciado,
        limboDesde,
        segundosSemRegistro,
        minutosSemRegistro
    };
}

function montarPayloadEstado(estado, prefs = preferencias.obterValores(), agora = new Date()) {
    const hojeIso = redmine.dataLocal(agora);
    const tempos = calcularTemposSessao(estado.ativa, agora);
    const jornada = avaliarJornada(estado, prefs, agora);

    const totalSalvoHoje = estado.horasHojeCache?.data === hojeIso
        ? (Number(estado.horasHojeCache.totalHoras) || 0)
        : 0;
    const totalHojeComSessao = Math.round((totalSalvoHoje + (tempos.segundosNaoSalvos / 3600)) * 100) / 100;

    return {
        agora: agora.toISOString(),
        ativa: estado.ativa ? {
            ...estado.ativa,
            ...tempos,
            horasHojeTarefaEfetiva: Math.round(((Number(estado.ativa.horasJaSalvasHojeTarefa) || 0) + (tempos.segundosNaoSalvos / 3600)) * 100) / 100
        } : null,
        ultimaTarefa: estado.ultimaTarefa || null,
        pendentesOffline: (estado.pendentesOffline || []).length,
        totalHorasSalvasHoje: Math.round(totalSalvoHoje * 100) / 100,
        totalHorasHojeEfetivo: totalHojeComSessao,
        metaDiaria: 7,
        jornada,
        preferencias: {
            alertaLimbo: Boolean(prefs.jornadaAlertaLimbo),
            notificacaoWindows: Boolean(prefs.jornadaNotificacaoWindows),
            alertaSonoro: Boolean(prefs.jornadaAlertaSonoro),
            toleranciaLimboMin: Number(prefs.jornadaToleranciaLimboMin) ?? 3,
            intervaloAlertaLimboMin: Number(prefs.jornadaIntervaloAlertaLimboMin) || 10,
            autoFinalizarTurno: Boolean(prefs.jornadaAutoFinalizarTurno),
            autoIniciarTurno: Boolean(prefs.jornadaAutoIniciarTurno),
            autoSaveMinutos: Number(prefs.jornadaAutoSaveMinutos) ?? 10,
            sincronizarStatusRedmine: Boolean(prefs.jornadaSincronizarStatusRedmine)
        }
    };
}

function serializar(fn) {
    const promessa = operacaoEmAndamento.then(fn, fn);
    operacaoEmAndamento = promessa.catch(() => {});
    return promessa;
}

async function atualizarCacheHorasHoje(estado, { cliente = redmine, agora = new Date(), forcar = false } = {}) {
    const hojeIso = redmine.dataLocal(agora);
    const config = mergePendentes.lerConfigRedmine();
    if (!config.apiKey) return estado.horasHojeCache;

    const ultimaMs = estado.horasHojeCache?.atualizadoEm
        ? new Date(estado.horasHojeCache.atualizadoEm).getTime()
        : 0;
    const valido = !forcar
        && estado.horasHojeCache?.data === hojeIso
        && Number.isFinite(ultimaMs)
        && (agora.getTime() - ultimaMs) < CACHE_HORAS_HOJE_TTL_MS;

    if (valido) return estado.horasHojeCache;

    try {
        const total = await cliente.obterTotalHorasHoje();
        estado.horasHojeCache = {
            data: hojeIso,
            totalHoras: Math.round((Number(total) || 0) * 100) / 100,
            atualizadoEm: agora.toISOString()
        };
    } catch (_) {
        // Mantém valor em cache se Redmine oscilar
    }
    return estado.horasHojeCache;
}

async function processarFilaOffline(estado, { cliente = redmine } = {}) {
    if (!Array.isArray(estado.pendentesOffline) || estado.pendentesOffline.length === 0) {
        return { enviados: 0 };
    }
    const config = mergePendentes.lerConfigRedmine();
    if (!config.apiKey) return { enviados: 0 };

    const restantes = [];
    let enviados = 0;

    for (const item of estado.pendentesOffline) {
        try {
            await cliente.acumularTempoSkyRMTT({
                taskId: item.taskId,
                horas: item.horas,
                comentario: item.comentario || '',
                atividadeId: item.atividadeId || null,
                tracker: item.tracker || '',
                data: item.data
            });
            enviados++;
            logger('INFO', `[CRONÔMETRO] Registro offline reenviado: ${item.horas}h em T#${item.taskId} (${item.data}).`);
        } catch (_) {
            restantes.push(item);
        }
    }

    estado.pendentesOffline = restantes;
    return { enviados };
}

async function gravarDeltaSessaoNoRedmine(estado, {
    cliente = redmine,
    prefs = preferencias.obterValores(),
    agora = new Date(),
    forcarMinimo = false,
    empilharOfflineSeFalhar = false
} = {}) {
    const ativa = estado.ativa;
    if (!ativa) return { salvo: false, horas: 0 };

    const tempos = calcularTemposSessao(ativa, agora);
    let horas = tempos.horasNaoSalvas;
    if (forcarMinimo && horas <= 0 && tempos.segundosNaoSalvos >= 18) {
        horas = 0.01;
    }

    if (horas <= 0) {
        return { salvo: false, horas: 0, motivo: 'Tempo decorrido inferior a 0,01h (36 segundos).' };
    }

    const dataLancamento = ativa.dataSessao || redmine.dataLocal(agora);

    try {
        const res = await cliente.acumularTempoSkyRMTT({
            taskId: ativa.taskId,
            horas,
            comentario: ativa.comentario || '',
            atividadeId: ativa.atividadeId || null,
            tracker: ativa.tracker || '',
            data: dataLancamento,
            entradaPreferidaId: ativa.entryIdHoje || null
        });

        const segundosConsumidos = Math.min(tempos.segundosNaoSalvos, Math.round(horas * 3600));
        ativa.segundosSincronizados = (Number(ativa.segundosSincronizados) || 0) + segundosConsumidos;
        if (res.entryId) ativa.entryIdHoje = res.entryId;
        ativa.atividadeId = res.atividadeId || ativa.atividadeId;
        ativa.horasJaSalvasHojeTarefa = Math.round(((Number(ativa.horasJaSalvasHojeTarefa) || 0) + horas) * 100) / 100;
        ativa.ultimoAutoSaveEm = agora.toISOString();

        if (estado.horasHojeCache?.data === dataLancamento) {
            estado.horasHojeCache.totalHoras = Math.round(((Number(estado.horasHojeCache.totalHoras) || 0) + horas) * 100) / 100;
            estado.horasHojeCache.atualizadoEm = agora.toISOString();
        }

        if (prefs.jornadaSincronizarStatusRedmine) {
            const prog = await cliente.atualizarProgressoTarefaSkyRMTT(ativa.taskId).catch(() => null);
            if (prog && Number.isFinite(prog.doneRatio)) {
                ativa.doneRatio = prog.doneRatio;
            }
        }

        logger('INFO', `[CRONÔMETRO] ${horas}h (${res.modo}) registradas no Redmine em T#${ativa.taskId} [CF ${redmine.CF_SKYRMTT_ID}=1].`);
        return { salvo: true, horas, modo: res.modo, entryId: res.entryId };
    } catch (erro) {
        logger('WARN', `[CRONÔMETRO] Falha ao gravar ${horas}h em T#${ativa.taskId}: ${erro.message}`);
        if (empilharOfflineSeFalhar) {
            estado.pendentesOffline = [
                ...(estado.pendentesOffline || []),
                {
                    id: `off-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
                    taskId: ativa.taskId,
                    assunto: ativa.assunto || '',
                    horas,
                    comentario: ativa.comentario || '',
                    atividadeId: ativa.atividadeId || null,
                    tracker: ativa.tracker || '',
                    data: dataLancamento,
                    criadoEm: agora.toISOString()
                }
            ];
            const segundosConsumidos = Math.min(tempos.segundosNaoSalvos, Math.round(horas * 3600));
            ativa.segundosSincronizados = (Number(ativa.segundosSincronizados) || 0) + segundosConsumidos;
            return { salvo: false, offline: true, horas, erro: erro.message };
        }
        throw erro;
    }
}

function encerrarSessaoLocal(estado, agora = new Date()) {
    if (!estado.ativa) return null;
    const encerrada = { ...estado.ativa };
    const hojeIso = redmine.dataLocal(agora);
    estado.ultimaTarefa = {
        taskId: encerrada.taskId,
        assunto: encerrada.assunto || '',
        projeto: encerrada.projeto || '',
        tracker: encerrada.tracker || '',
        sprint: encerrada.sprint || '',
        url: encerrada.url || '',
        atividadeId: encerrada.atividadeId || null,
        data: encerrada.dataSessao || hojeIso,
        encerradoEm: agora.toISOString()
    };
    estado.ultimaAtividadeEm = agora.toISOString();
    estado.ultimaAtividadeData = hojeIso;
    estado.ativa = null;
    return encerrada;
}

function obterEstado({ caminhoEstado = ESTADO_PATH, prefs = preferencias.obterValores(), agora = new Date() } = {}) {
    const estado = lerEstado(caminhoEstado);
    return montarPayloadEstado(estado, prefs, agora);
}

async function iniciar({
    taskId,
    comentario = '',
    atividadeId = null,
    recuperarLimbo = false,
    minutosRetroativos = 0
} = {}, {
    cliente = redmine,
    caminhoEstado = ESTADO_PATH,
    prefs = preferencias.obterValores(),
    agora = new Date()
} = {}) {
    return serializar(async () => {
        const id = Number(String(taskId || '').replace(/\D/g, ''));
        if (!Number.isInteger(id) || id <= 0) {
            throw new Error('Informe um número de tarefa válido para iniciar o cronômetro.');
        }

        const config = mergePendentes.lerConfigRedmine();
        if (!config.apiKey) {
            throw new Error('API key do Redmine não configurada. Abra /config.');
        }

        const estado = lerEstado(caminhoEstado);
        const hojeIso = redmine.dataLocal(agora);

        // Calcula eventual tempo de limbo ANTES de alterar o estado ativo
        const jornadaAntes = avaliarJornada(estado, prefs, agora);
        let segundosRetroativos = 0;
        if (recuperarLimbo && jornadaAntes.segundosSemRegistro > 0) {
            segundosRetroativos = Math.min(8 * 3600, jornadaAntes.segundosSemRegistro);
        } else if (Number(minutosRetroativos) > 0) {
            segundosRetroativos = Math.min(10 * 3600, Math.round(Number(minutosRetroativos) * 60));
        }

        // Se já existe outra tarefa ativa, salva o saldo dela antes de trocar
        let tarefaAnteriorSalva = null;
        if (estado.ativa) {
            if (Number(estado.ativa.taskId) === id && !estado.ativa.pausado) {
                return montarPayloadEstado(estado, prefs, agora);
            }
            if (Number(estado.ativa.taskId) === id && estado.ativa.pausado) {
                estado.ativa.pausado = false;
                estado.ativa.pausadoEm = null;
                estado.ativa.rodandoDesde = agora.toISOString();
                if (comentario) estado.ativa.comentario = String(comentario);
                if (segundosRetroativos > 0) {
                    estado.ativa.segundosAcumulados = (Number(estado.ativa.segundosAcumulados) || 0) + segundosRetroativos;
                }
                estado.silenciadoAte = null;
                estado.encerradoHojeData = null;
                estado.ultimoAlertaLimboEm = null;
                salvarEstado(estado, caminhoEstado);
                const payload = montarPayloadEstado(estado, prefs, agora);
                emitirEvento('estado', payload);
                return payload;
            }

            const resAnterior = await gravarDeltaSessaoNoRedmine(estado, {
                cliente,
                prefs,
                agora,
                forcarMinimo: true,
                empilharOfflineSeFalhar: true
            });
            const ant = encerrarSessaoLocal(estado, agora);
            tarefaAnteriorSalva = { taskId: ant.taskId, ...resAnterior };
        }

        const [issue, atividades, entradasHoje] = await Promise.all([
            cliente.obterIssue(id),
            cliente.obterAtividadesTempo().catch(() => []),
            cliente.obterEntradasHoje().catch(() => [])
        ]);

        let interrompidas = [];
        if (prefs.jornadaSincronizarStatusRedmine) {
            const sync = await cliente.sincronizarInicioTarefaSkyRMTT(id, { hoje: hojeIso }).catch(() => null);
            if (sync?.interrompidas) interrompidas = sync.interrompidas;
        }

        const idAtividade = redmine.resolverAtividadePorTracker(
            issue?.tracker?.name || '',
            atividades,
            atividadeId
        );

        const porTarefa = redmine.agruparHorasPorTarefa(entradasHoje);
        const horasHojeTarefa = Math.round((porTarefa.get(String(id)) || 0) * 100) / 100;
        const totalHoje = Math.round(redmine.somarHoras(entradasHoje) * 100) / 100;

        estado.horasHojeCache = {
            data: hojeIso,
            totalHoras: totalHoje,
            atualizadoEm: agora.toISOString()
        };

        const urlRedmine = String(config.url || '').replace(/\/+$/, '');
        estado.ativa = {
            taskId: id,
            assunto: issue?.subject || `Tarefa #${id}`,
            projeto: issue?.project?.name || '',
            tracker: issue?.tracker?.name || '',
            sprint: issue?.fixed_version?.name || '',
            url: urlRedmine ? `${urlRedmine}/issues/${id}` : '',
            horasEstimadas: Number(issue?.estimated_hours) || 0,
            horasGastasTotal: Number(issue?.spent_hours) || 0,
            doneRatio: Number(issue?.done_ratio) || 0,
            atividadeId: idAtividade,
            comentario: String(comentario || ''),
            dataSessao: hojeIso,
            iniciadoEm: new Date(agora.getTime() - (segundosRetroativos * 1000)).toISOString(),
            rodandoDesde: agora.toISOString(),
            pausado: false,
            pausadoEm: null,
            segundosAcumulados: segundosRetroativos,
            segundosSincronizados: 0,
            horasJaSalvasHojeTarefa: horasHojeTarefa,
            entryIdHoje: null,
            ultimoAutoSaveEm: null
        };

        estado.ultimaTarefa = {
            taskId: id,
            assunto: estado.ativa.assunto,
            projeto: estado.ativa.projeto,
            tracker: estado.ativa.tracker,
            sprint: estado.ativa.sprint,
            url: estado.ativa.url,
            atividadeId: idAtividade,
            data: hojeIso,
            encerradoEm: null
        };
        estado.silenciadoAte = null;
        estado.encerradoHojeData = null;
        estado.ultimoAlertaLimboEm = null;

        salvarEstado(estado, caminhoEstado);
        logger('INFO', `[CRONÔMETRO] Iniciado em T#${id} (${estado.ativa.assunto})${segundosRetroativos > 0 ? ` recuperando ${formatarDuracaoHumana(segundosRetroativos)} do limbo` : ''}.`);

        const payload = montarPayloadEstado(estado, prefs, agora);
        emitirEvento('estado', payload);
        return {
            ...payload,
            segundosRecuperados: segundosRetroativos,
            tarefaAnteriorSalva,
            interrompidas
        };
    });
}

async function pausar({
    caminhoEstado = ESTADO_PATH,
    prefs = preferencias.obterValores(),
    agora = new Date()
} = {}) {
    return serializar(async () => {
        const estado = lerEstado(caminhoEstado);
        if (!estado.ativa) throw new Error('Nenhuma tarefa ativa no cronômetro.');
        if (!estado.ativa.pausado) {
            const tempos = calcularTemposSessao(estado.ativa, agora);
            estado.ativa.segundosAcumulados = tempos.segundosTotaisSessao;
            estado.ativa.rodandoDesde = null;
            estado.ativa.pausado = true;
            estado.ativa.pausadoEm = agora.toISOString();
            estado.ultimaAtividadeEm = agora.toISOString();
            estado.ultimaAtividadeData = redmine.dataLocal(agora);
            estado.ultimoAlertaLimboEm = null;
            salvarEstado(estado, caminhoEstado);
            logger('INFO', `[CRONÔMETRO] Pausado em T#${estado.ativa.taskId} (${formatarDuracaoHumana(tempos.segundosTotaisSessao)}).`);
        }
        const payload = montarPayloadEstado(estado, prefs, agora);
        emitirEvento('estado', payload);
        return payload;
    });
}

async function retomar({
    recuperarPausa = false
} = {}, {
    caminhoEstado = ESTADO_PATH,
    prefs = preferencias.obterValores(),
    agora = new Date()
} = {}) {
    return serializar(async () => {
        const estado = lerEstado(caminhoEstado);
        if (!estado.ativa) {
            if (estado.ultimaTarefa?.taskId) {
                // Se não havia ativa mas existe última tarefa, inicia novamente
                return null;
            }
            throw new Error('Nenhuma tarefa pausada para retomar.');
        }

        if (estado.ativa.pausado) {
            if (recuperarPausa && estado.ativa.pausadoEm) {
                const pausaSeg = Math.max(0, Math.floor((agora.getTime() - new Date(estado.ativa.pausadoEm).getTime()) / 1000));
                estado.ativa.segundosAcumulados = (Number(estado.ativa.segundosAcumulados) || 0) + Math.min(8 * 3600, pausaSeg);
            }
            estado.ativa.pausado = false;
            estado.ativa.pausadoEm = null;
            estado.ativa.rodandoDesde = agora.toISOString();
            estado.silenciadoAte = null;
            estado.encerradoHojeData = null;
            estado.ultimoAlertaLimboEm = null;
            salvarEstado(estado, caminhoEstado);
            logger('INFO', `[CRONÔMETRO] Retomado em T#${estado.ativa.taskId}.`);
        }

        const payload = montarPayloadEstado(estado, prefs, agora);
        emitirEvento('estado', payload);
        return payload;
    });
}

async function atualizarSessao({
    comentario,
    atividadeId
} = {}, {
    caminhoEstado = ESTADO_PATH,
    prefs = preferencias.obterValores(),
    agora = new Date()
} = {}) {
    return serializar(async () => {
        const estado = lerEstado(caminhoEstado);
        if (!estado.ativa) throw new Error('Nenhuma tarefa ativa no cronômetro.');

        if (comentario !== undefined) {
            estado.ativa.comentario = String(comentario || '');
        }
        if (atividadeId !== undefined && Number.isInteger(Number(atividadeId)) && Number(atividadeId) > 0) {
            estado.ativa.atividadeId = Number(atividadeId);
        }

        salvarEstado(estado, caminhoEstado);
        const payload = montarPayloadEstado(estado, prefs, agora);
        emitirEvento('estado', payload);
        return payload;
    });
}

async function salvarAgora({
    comentario
} = {}, {
    cliente = redmine,
    caminhoEstado = ESTADO_PATH,
    prefs = preferencias.obterValores(),
    agora = new Date()
} = {}) {
    return serializar(async () => {
        const estado = lerEstado(caminhoEstado);
        if (!estado.ativa) throw new Error('Nenhuma tarefa ativa no cronômetro.');
        if (comentario !== undefined) {
            estado.ativa.comentario = String(comentario || '');
        }

        const resultado = await gravarDeltaSessaoNoRedmine(estado, {
            cliente,
            prefs,
            agora,
            forcarMinimo: true,
            empilharOfflineSeFalhar: false
        });

        salvarEstado(estado, caminhoEstado);
        const payload = montarPayloadEstado(estado, prefs, agora);
        emitirEvento('estado', payload);
        return { ...payload, registro: resultado };
    });
}

async function parar({
    comentario,
    descartar = false
} = {}, {
    cliente = redmine,
    caminhoEstado = ESTADO_PATH,
    prefs = preferencias.obterValores(),
    agora = new Date()
} = {}) {
    return serializar(async () => {
        const estado = lerEstado(caminhoEstado);
        if (!estado.ativa) throw new Error('Nenhuma tarefa ativa no cronômetro.');

        if (comentario !== undefined) {
            estado.ativa.comentario = String(comentario || '');
        }

        let registro = { salvo: false, horas: 0, descartado: Boolean(descartar) };
        if (!descartar) {
            registro = await gravarDeltaSessaoNoRedmine(estado, {
                cliente,
                prefs,
                agora,
                forcarMinimo: true,
                empilharOfflineSeFalhar: true
            });
        }

        const encerrada = encerrarSessaoLocal(estado, agora);
        estado.ultimoAlertaLimboEm = null;
        salvarEstado(estado, caminhoEstado);
        logger('INFO', `[CRONÔMETRO] Encerrado em T#${encerrada.taskId}${descartar ? ' (tempo não salvo descartado)' : ''}.`);

        const payload = montarPayloadEstado(estado, prefs, agora);
        emitirEvento('estado', payload);
        return { ...payload, encerrada, registro };
    });
}

async function silenciarLimbo({
    minutos = 15,
    encerrarDia = false,
    reativar = false
} = {}, {
    caminhoEstado = ESTADO_PATH,
    prefs = preferencias.obterValores(),
    agora = new Date()
} = {}) {
    return serializar(async () => {
        const estado = lerEstado(caminhoEstado);
        const hojeIso = redmine.dataLocal(agora);

        if (reativar) {
            estado.silenciadoAte = null;
            estado.encerradoHojeData = null;
            estado.ultimoAlertaLimboEm = null;
        } else if (encerrarDia) {
            estado.encerradoHojeData = hojeIso;
            estado.silenciadoAte = null;
            logger('INFO', `[CRONÔMETRO] Alertas de Limbo encerrados pelo restante do dia (${hojeIso}).`);
        } else {
            const min = Math.max(1, Math.min(Number(minutos) || 15, 480));
            estado.silenciadoAte = new Date(agora.getTime() + (min * 60 * 1000)).toISOString();
            logger('INFO', `[CRONÔMETRO] Alertas de Limbo silenciados por ${min} min.`);
        }

        salvarEstado(estado, caminhoEstado);
        const payload = montarPayloadEstado(estado, prefs, agora);
        emitirEvento('estado', payload);
        return payload;
    });
}

function criarAlerta({ tipo, titulo, mensagem, requerInteracao = false, sonoro = false, url = '/minhas-tarefas', extra = {} }, agora = new Date()) {
    return {
        id: `crono-${tipo}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        tipo,
        titulo,
        mensagem,
        requerInteracao,
        sonoro,
        url,
        criadaEm: agora.toISOString(),
        ...extra
    };
}

// Executa 1 ciclo de verificação da jornada: turnos, auto-save, fila offline, lembrete de meta e alerta de Limbo.
async function processarCiclo({
    cliente = redmine,
    caminhoEstado = ESTADO_PATH,
    prefs = preferencias.obterValores(),
    agora = new Date()
} = {}) {
    return serializar(async () => {
        const estado = lerEstado(caminhoEstado);
        const hojeIso = redmine.dataLocal(agora);
        const alertasEmitidos = [];
        let mudou = false;

        // 1) Proteção contra sessão esquecida aberta de dia anterior (ex.: PC hibernou à noite)
        if (estado.ativa && estado.ativa.dataSessao && estado.ativa.dataSessao !== hojeIso && prefs.jornadaAutoFinalizarTurno) {
            const fimOntem = dataIsoComHorario(estado.ativa.dataSessao, prefs.jornadaTardeFim || '18:00');
            if (!estado.ativa.pausado && estado.ativa.rodandoDesde) {
                const iniMs = new Date(estado.ativa.rodandoDesde).getTime();
                const tetoMs = Math.max(iniMs, fimOntem.getTime());
                const segValidos = Math.max(0, Math.floor((Math.min(agora.getTime(), tetoMs) - iniMs) / 1000));
                estado.ativa.segundosAcumulados = (Number(estado.ativa.segundosAcumulados) || 0) + segValidos;
                estado.ativa.rodandoDesde = null;
                estado.ativa.pausado = true;
                estado.ativa.pausadoEm = fimOntem.toISOString();
            }
            await gravarDeltaSessaoNoRedmine(estado, {
                cliente,
                prefs,
                agora: fimOntem,
                forcarMinimo: false,
                empilharOfflineSeFalhar: true
            });
            const ant = encerrarSessaoLocal(estado, agora);
            logger('INFO', `[CRONÔMETRO] Sessão do dia anterior (${ant.dataSessao}) encerrada e salva até ${prefs.jornadaTardeFim}.`);
            mudou = true;
        }

        // 2) Reenvia pendentes offline e atualiza cache de horas de hoje
        const off = await processarFilaOffline(estado, { cliente });
        if (off.enviados > 0) mudou = true;
        await atualizarCacheHorasHoje(estado, { cliente, agora });

        const jornada = avaliarJornada(estado, prefs, agora);
        const faseAnterior = estado.dataFaseAnterior === hojeIso ? estado.faseAnterior : null;

        // 3) Fim automático de turno (saída para almoço ou encerramento do expediente)
        const saiuDoTurnoManha = estado.ativa && !estado.ativa.pausado && (
            (faseAnterior === 'turno_manha' && !jornada.emTurno)
            || (!jornada.emTurno && jornada.fase === 'intervalo_almoco' && estado.ativa.rodandoDesde
                && new Date(estado.ativa.rodandoDesde).getTime() < dataNoHorario(agora, prefs.jornadaManhaFim).getTime())
        );
        const saiuDoTurnoTarde = estado.ativa && !estado.ativa.pausado && (
            (faseAnterior === 'turno_tarde' && !jornada.emTurno)
            || (!jornada.emTurno && jornada.fase === 'apos_expediente' && estado.ativa.rodandoDesde
                && new Date(estado.ativa.rodandoDesde).getTime() < dataNoHorario(agora, prefs.jornadaTardeFim).getTime())
        );

        if ((saiuDoTurnoManha || saiuDoTurnoTarde) && prefs.jornadaAutoFinalizarTurno) {
            const horarioLimite = saiuDoTurnoManha ? prefs.jornadaManhaFim : prefs.jornadaTardeFim;
            const limiteDate = dataNoHorario(agora, horarioLimite);
            if (estado.ativa.rodandoDesde) {
                const iniMs = new Date(estado.ativa.rodandoDesde).getTime();
                const fimEfetivoMs = Math.max(iniMs, Math.min(agora.getTime(), limiteDate.getTime()));
                const segValidos = Math.max(0, Math.floor((fimEfetivoMs - iniMs) / 1000));
                estado.ativa.segundosAcumulados = (Number(estado.ativa.segundosAcumulados) || 0) + segValidos;
                estado.ativa.rodandoDesde = null;
                estado.ativa.pausado = true;
                estado.ativa.pausadoEm = limiteDate.toISOString();
            }

            const reg = await gravarDeltaSessaoNoRedmine(estado, {
                cliente,
                prefs,
                agora,
                forcarMinimo: true,
                empilharOfflineSeFalhar: true
            });
            const tarefaEncerrada = encerrarSessaoLocal(estado, agora);
            const rotuloFim = saiuDoTurnoManha
                ? `Intervalo de almoço (${prefs.jornadaManhaFim})`
                : `Fim da jornada (${prefs.jornadaTardeFim})`;
            const alerta = criarAlerta({
                tipo: 'fim_turno',
                titulo: `⏸ ${rotuloFim} — Cronômetro salvo`,
                mensagem: `T#${tarefaEncerrada.taskId} pausada automaticamente${reg.horas > 0 ? ` (${formatarHorasCurta(reg.horas)} registradas no Redmine)` : ''}.`,
                requerInteracao: false
            }, agora);
            alertasEmitidos.push(alerta);
            mudou = true;
        }

        // 4) Início automático de turno (se habilitado nas preferências)
        const entrouEmTurno = jornada.emTurno && faseAnterior !== jornada.fase;
        if (entrouEmTurno && !estado.ativa && prefs.jornadaAutoIniciarTurno) {
            const config = mergePendentes.lerConfigRedmine();
            if (config.apiKey) {
                let candidatoId = estado.ultimaTarefa?.data === hojeIso ? estado.ultimaTarefa.taskId : null;
                if (!candidatoId) {
                    const emAndamento = await cliente.listarTarefasEmAndamento().catch(() => []);
                    if (emAndamento.length > 0) candidatoId = emAndamento[0].id;
                }
                if (candidatoId) {
                    try {
                        const issue = await cliente.obterIssue(candidatoId);
                        const atividades = await cliente.obterAtividadesTempo().catch(() => []);
                        const idAtiv = redmine.resolverAtividadePorTracker(issue?.tracker?.name || '', atividades);
                        const urlRedmine = String(config.url || '').replace(/\/+$/, '');
                        estado.ativa = {
                            taskId: Number(candidatoId),
                            assunto: issue?.subject || `Tarefa #${candidatoId}`,
                            projeto: issue?.project?.name || '',
                            tracker: issue?.tracker?.name || '',
                            sprint: issue?.fixed_version?.name || '',
                            url: urlRedmine ? `${urlRedmine}/issues/${candidatoId}` : '',
                            horasEstimadas: Number(issue?.estimated_hours) || 0,
                            horasGastasTotal: Number(issue?.spent_hours) || 0,
                            doneRatio: Number(issue?.done_ratio) || 0,
                            atividadeId: idAtiv,
                            comentario: '',
                            dataSessao: hojeIso,
                            iniciadoEm: agora.toISOString(),
                            rodandoDesde: agora.toISOString(),
                            pausado: false,
                            pausadoEm: null,
                            segundosAcumulados: 0,
                            segundosSincronizados: 0,
                            horasJaSalvasHojeTarefa: 0,
                            entryIdHoje: null,
                            ultimoAutoSaveEm: null
                        };
                        const alerta = criarAlerta({
                            tipo: 'inicio_turno',
                            titulo: `▶ ${jornada.turnoAtual?.nome || 'Turno'} iniciado — T#${candidatoId}`,
                            mensagem: `Cronômetro retomado automaticamente em "${estado.ativa.assunto}".`,
                            requerInteracao: false
                        }, agora);
                        alertasEmitidos.push(alerta);
                        mudou = true;
                    } catch (erro) {
                        logger('WARN', `[CRONÔMETRO] Não foi possível auto-iniciar T#${candidatoId}: ${erro.message}`);
                    }
                }
            }
        }

        // 5) Auto-save periódico estilo SkyRMTT
        const autoSaveMin = Number(prefs.jornadaAutoSaveMinutos) || 0;
        if (estado.ativa && !estado.ativa.pausado && autoSaveMin > 0) {
            const tempos = calcularTemposSessao(estado.ativa, agora);
            if (tempos.segundosNaoSalvos >= autoSaveMin * 60) {
                try {
                    const reg = await gravarDeltaSessaoNoRedmine(estado, {
                        cliente,
                        prefs,
                        agora,
                        forcarMinimo: false,
                        empilharOfflineSeFalhar: false
                    });
                    if (reg.salvo) mudou = true;
                } catch (_) {
                    // Mantém segundos em memória para tentar no próximo ciclo
                }
            }
        }

        // Recalcula estado da jornada após eventuais mudanças de turno
        const jornadaAtual = avaliarJornada(estado, prefs, agora);

        // 6) Lembrete de reta final do expediente (30 min antes do fim da tarde)
        if (jornadaAtual.ehDiaUtil && jornadaAtual.fase === 'turno_tarde' && estado.lembreteFimDiaData !== hojeIso) {
            const tFimMin = preferencias.horarioParaMinutos(prefs.jornadaTardeFim || '18:00');
            const agoraMin = (agora.getHours() * 60) + agora.getMinutes();
            if (agoraMin >= (tFimMin - 30) && agoraMin < tFimMin) {
                const resumoAtual = montarPayloadEstado(estado, prefs, agora);
                if (resumoAtual.totalHorasHojeEfetivo < 6.9) {
                    estado.lembreteFimDiaData = hojeIso;
                    const faltam = Math.max(0, Math.round((7 - resumoAtual.totalHorasHojeEfetivo) * 100) / 100);
                    alertasEmitidos.push(criarAlerta({
                        tipo: 'reta_final',
                        titulo: `⏰ Reta final do expediente (${prefs.jornadaTardeFim})`,
                        mensagem: `Você tem ${formatarHorasCurta(resumoAtual.totalHorasHojeEfetivo)} registradas hoje (faltam ${formatarHorasCurta(faltam)} para a meta de 7,00h).`,
                        requerInteracao: true
                    }, agora));
                    mudou = true;
                }
            }
        }

        // 7) Detector e alerta periódico de LIMBO!
        if (jornadaAtual.emLimboAtivo) {
            const intervaloMin = Math.max(1, Number(prefs.jornadaIntervaloAlertaLimboMin) || 10);
            const intervaloMs = intervaloMin * 60 * 1000;
            const ultimoMs = estado.ultimoAlertaLimboEm ? new Date(estado.ultimoAlertaLimboEm).getTime() : 0;

            if (!ultimoMs || !Number.isFinite(ultimoMs) || (agora.getTime() - ultimoMs) >= intervaloMs) {
                estado.ultimoAlertaLimboEm = agora.toISOString();
                const resumoAtual = montarPayloadEstado(estado, prefs, agora);
                const duracao = formatarDuracaoHumana(jornadaAtual.segundosSemRegistro);
                const dicaTarefa = estado.ativa?.pausado
                    ? ` T#${estado.ativa.taskId} está PAUSADA.`
                    : (estado.ultimaTarefa?.taskId ? ` Última tarefa: T#${estado.ultimaTarefa.taskId}.` : '');

                alertasEmitidos.push(criarAlerta({
                    tipo: 'limbo',
                    titulo: `⚠️ LIMBO: ${duracao} sem registrar horas!`,
                    mensagem: `${jornadaAtual.turnoAtual?.nome || 'Expediente'} (${jornadaAtual.turnoAtual?.inicio}–${jornadaAtual.turnoAtual?.fim}) em andamento sem nenhuma tarefa ativa.${dicaTarefa} Hoje: ${formatarHorasCurta(resumoAtual.totalHorasHojeEfetivo)} / 7,00h.`,
                    requerInteracao: true,
                    sonoro: Boolean(prefs.jornadaAlertaSonoro),
                    extra: {
                        segundosSemRegistro: jornadaAtual.segundosSemRegistro,
                        minutosSemRegistro: jornadaAtual.minutosSemRegistro,
                        limboDesde: jornadaAtual.limboDesde,
                        ultimaTarefa: estado.ultimaTarefa || null
                    }
                }, agora));
                logger('WARN', `[LIMBO] Usuário há ${duracao} sem cronômetro ativo no ${jornadaAtual.turnoAtual?.nome || 'turno'}.`);
                mudou = true;
            }
        }

        if (estado.faseAnterior !== jornadaAtual.fase || estado.dataFaseAnterior !== hojeIso) {
            estado.faseAnterior = jornadaAtual.fase;
            estado.dataFaseAnterior = hojeIso;
            mudou = true;
        }

        if (mudou) {
            salvarEstado(estado, caminhoEstado);
        }

        const payload = montarPayloadEstado(estado, prefs, agora);
        for (const alerta of alertasEmitidos) {
            emitirEvento('alerta', alerta);
        }
        if (mudou || alertasEmitidos.length > 0) {
            emitirEvento('estado', payload);
        }

        return { ...payload, alertasEmitidos };
    });
}

function emitirAlertaTeste({
    caminhoEstado = ESTADO_PATH,
    prefs = preferencias.obterValores(),
    agora = new Date()
} = {}) {
    const estado = lerEstado(caminhoEstado);
    const resumo = montarPayloadEstado(estado, prefs, agora);
    const alerta = criarAlerta({
        tipo: 'limbo',
        titulo: '⚠️ [Teste] Você está no LIMBO (sem registrar horas)!',
        mensagem: `Simulação de alerta da jornada (${prefs.jornadaManhaInicio}–${prefs.jornadaManhaFim} e ${prefs.jornadaTardeInicio}–${prefs.jornadaTardeFim}). Hoje: ${formatarHorasCurta(resumo.totalHorasHojeEfetivo)} / 7,00h.`,
        requerInteracao: true,
        sonoro: Boolean(prefs.jornadaAlertaSonoro),
        extra: { teste: true }
    }, agora);

    emitirEvento('alerta', alerta);
    return { alerta, estado: resumo };
}

function pararAgendador() {
    if (timerTick) {
        clearInterval(timerTick);
        timerTick = null;
    }
}

function iniciarAgendador({ executarInicial = true } = {}) {
    pararAgendador();
    const rodar = () => {
        processarCiclo().catch(erro => {
            logger('WARN', `[CRONÔMETRO] Erro no ciclo da jornada: ${erro.message}`);
        });
    };

    if (executarInicial) {
        setTimeout(rodar, 1500).unref?.();
    }
    timerTick = setInterval(rodar, TICK_INTERVALO_MS);
    timerTick.unref?.();
    logger('INFO', '[CRONÔMETRO] Monitor de jornada e detector de Limbo ativo.');
}

function reconfigurarAgendador() {
    processarCiclo().catch(() => {});
    if (!timerTick) iniciarAgendador({ executarInicial: false });
}

module.exports = {
    ESTADO_PATH,
    definirLogger,
    registrarOuvinte,
    lerEstado,
    salvarEstado,
    calcularTemposSessao,
    avaliarJornada,
    montarPayloadEstado,
    obterEstado,
    iniciar,
    pausar,
    retomar,
    atualizarSessao,
    salvarAgora,
    parar,
    silenciarLimbo,
    processarCiclo,
    emitirAlertaTeste,
    iniciarAgendador,
    reconfigurarAgendador,
    pararAgendador
};
