// Cliente da API do Redmine usado pelas telas web.
// A API key fica em server/config.json (mesma configuração da tela de pendentes).
const { lerConfigRedmine } = require('./merge_pendentes');

const STATUS = { NOVA: 1, EM_ANDAMENTO: 2, RESOLVIDA: 3, FECHADA: 5, INTERROMPIDA: 7 };
const PROJECT_QS_ID = 99;
const ATIVIDADE_DESENVOLVIMENTO = 11;
const CF_SKYRMTT_ID = 12;

function configuracao() {
    const config = lerConfigRedmine();
    if (!config.apiKey) throw new Error('API key do Redmine não configurada. Abra /config.');
    return config;
}

function dataLocal(data = new Date()) {
    return data.toLocaleDateString('en-CA');
}

async function requisitar(caminho, opcoes = {}) {
    const { url, apiKey } = configuracao();
    const headers = { 'X-Redmine-API-Key': apiKey, ...(opcoes.headers || {}) };
    if (opcoes.body) headers['Content-Type'] = 'application/json';

    const resposta = await fetch(`${url}${caminho}`, { ...opcoes, headers });
    if (!resposta.ok) {
        const texto = await resposta.text().catch(() => '');
        throw new Error(`Redmine ${resposta.status} em ${caminho}${texto ? `: ${texto.slice(0, 200)}` : ''}`);
    }
    if (resposta.status === 204) return null;
    return resposta.json();
}

async function listarPaginado(caminho, chave, parametros = {}) {
    const itens = [];

    for (let offset = 0; ;) {
        const busca = new URLSearchParams({ ...parametros, limit: '100', offset: String(offset) });
        const dados = await requisitar(`${caminho}?${busca}`);
        const lote = dados[chave] || [];
        itens.push(...lote);
        offset += lote.length;

        if (lote.length < 100 || itens.length >= (dados.total_count || 0)) break;
    }

    return itens;
}

function obterIssue(id) {
    return requisitar(`/issues/${id}.json`).then(dados => dados.issue);
}

function obterRelacoes(id) {
    return requisitar(`/issues/${id}/relations.json`).then(dados => dados.relations || []);
}

async function obterIndicador(id) {
    const dados = await requisitar(`/issues/${id}/indicadores.json`);
    return (dados.indicadores || [])[0] || null;
}

async function listarIndicadores(parametros = {}, limiteTotal = 100) {
    const maximo = Math.max(1, Math.min(Number(limiteTotal) || 100, 500));
    const itens = [];

    for (let offset = 0; itens.length < maximo;) {
        const loteMax = Math.min(100, maximo - itens.length);
        const busca = new URLSearchParams();
        for (const [chave, valor] of Object.entries(parametros)) {
            if (Array.isArray(valor)) {
                for (const item of valor) busca.append(chave, String(item));
            } else if (valor !== undefined && valor !== null) {
                busca.append(chave, String(valor));
            }
        }
        busca.set('limit', String(loteMax));
        busca.set('offset', String(offset));
        const dados = await requisitar(`/indicadores.json?${busca}`);
        const lote = dados.indicadores || [];
        itens.push(...lote);
        offset += lote.length;
        if (lote.length < loteMax || itens.length >= (dados.total_count || 0)) break;
    }

    return itens;
}

async function listarTarefasQsPorAutor(limite = 50) {
    const maximo = Math.max(1, Math.min(Number(limite) || 50, 100));
    const busca = new URLSearchParams({
        project_id: String(PROJECT_QS_ID),
        author_id: 'me',
        status_id: '*',
        sort: 'updated_on:desc',
        limit: String(maximo)
    });
    const dados = await requisitar(`/issues.json?${busca}`);
    return dados.issues || [];
}

function obterUsuarioAtual() {
    return requisitar('/users/current.json').then(dados => dados.user);
}

function listarProjetos() {
    return requisitar('/projects.json?limit=100&status=active').then(dados => dados.projects || []);
}

function listarMinhasTarefas() {
    return listarPaginado('/issues.json', 'issues', {
        assigned_to_id: 'me',
        status_id: 'open',
        sort: 'fixed_version:desc,id:asc'
    });
}

function obterIssues(ids) {
    const unicos = [...new Set((ids || []).map(id => String(id).replace(/\D/g, '')).filter(Boolean))];
    if (unicos.length === 0) return Promise.resolve([]);
    const lotes = [];
    for (let i = 0; i < unicos.length; i += 80) {
        lotes.push(unicos.slice(i, i + 80));
    }
    return Promise.all(
        lotes.map(lote =>
            listarPaginado('/issues.json', 'issues', {
                issue_id: lote.join(','),
                status_id: '*'
            })
        )
    ).then(resultados => resultados.flat());
}

function somarHoras(entradas) {
    return (entradas || []).reduce((total, entrada) => total + (Number(entrada.hours) || 0), 0);
}

async function obterHorasHoje(taskId) {
    const entradas = await listarPaginado('/time_entries.json', 'time_entries', {
        issue_id: String(taskId),
        user_id: 'me',
        spent_on: dataLocal()
    });
    return somarHoras(entradas);
}

function obterEntradasHoje() {
    return listarPaginado('/time_entries.json', 'time_entries', {
        user_id: 'me',
        spent_on: dataLocal()
    });
}

function agruparHorasPorTarefa(entradas) {
    const porTarefa = new Map();

    for (const entrada of entradas || []) {
        const id = entrada.issue && entrada.issue.id;
        if (!id) continue;
        porTarefa.set(String(id), (porTarefa.get(String(id)) || 0) + (Number(entrada.hours) || 0));
    }

    return porTarefa;
}

async function obterTotalHorasHoje() {
    const entradas = await listarPaginado('/time_entries.json', 'time_entries', {
        user_id: 'me',
        spent_on: dataLocal()
    });
    return somarHoras(entradas);
}

// Agrupa horas lancadas por dia (chave YYYY-MM-DD).
function agruparHorasPorDia(entradas) {
    const porDia = new Map();

    for (const entrada of entradas || []) {
        const dia = entrada.spent_on;
        if (!dia) continue;
        porDia.set(dia, (porDia.get(dia) || 0) + (Number(entrada.hours) || 0));
    }

    return [...porDia.entries()]
        .map(([dia, horas]) => ({ dia, horas }))
        .sort((a, b) => b.dia.localeCompare(a.dia));
}

function preencherDiasSemHoras(horasPorDia, quantidade, hoje = new Date()) {
    const totalDias = Math.max(1, Math.floor(Number(quantidade) || 10));
    const horas = new Map(horasPorDia.map(item => [item.dia, item.horas]));
    const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - (totalDias - 1));
    const resultado = [];

    for (let indice = 0; indice < totalDias; indice++) {
        const data = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + indice);
        const dia = dataLocal(data);
        resultado.push({ dia, horas: horas.get(dia) || 0 });
    }

    return resultado.reverse();
}

async function obterHorasPorDia(dias = 10) {
    const hoje = new Date();
    const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - (dias - 1));

    const entradas = await listarPaginado('/time_entries.json', 'time_entries', {
        user_id: 'me',
        from: dataLocal(inicio),
        to: dataLocal(hoje)
    });

    return preencherDiasSemHoras(agruparHorasPorDia(entradas), dias, hoje);
}

async function obterLancamentosPorDia(data) {
    const entradas = await listarPaginado('/time_entries.json', 'time_entries', {
        user_id: 'me',
        spent_on: data
    });
    const idsTarefas = [...new Set(entradas.map(entrada => entrada.issue?.id).filter(Boolean))];
    const tarefas = await obterIssues(idsTarefas);
    const porId = new Map(tarefas.map(tarefa => [String(tarefa.id), tarefa]));
    const { url } = configuracao();

    return entradas.map(entrada => {
        const issueId = entrada.issue?.id;
        const tarefa = porId.get(String(issueId));
        return {
            id: entrada.id,
            taskId: issueId,
            projeto: entrada.project?.name || '',
            assunto: tarefa?.subject || '',
            urlTarefa: tarefa ? `${url}/issues/${tarefa.id}` : '',
            horas: Number(entrada.hours) || 0,
            comentario: entrada.comments || '',
            atividadeId: entrada.activity?.id || ATIVIDADE_DESENVOLVIMENTO,
            atividade: entrada.activity?.name || '',
            data: entrada.spent_on
        };
    }).sort((a, b) => Number(a.id) - Number(b.id));
}

let cacheAtividadesTempo = null;
let expiraCacheAtividades = 0;

async function obterAtividadesTempo(forcarAtualizacao = false) {
    const agora = Date.now();
    if (!forcarAtualizacao && cacheAtividadesTempo && agora < expiraCacheAtividades) {
        return cacheAtividadesTempo;
    }
    const dados = await requisitar('/enumerations/time_entry_activities.json');
    const atividades = (dados.time_entry_activities || [])
        .filter(atividade => atividade.active !== false)
        .map(atividade => ({
            id: Number(atividade.id),
            nome: atividade.name || '',
            padrao: Boolean(atividade.is_default)
        }));
    cacheAtividadesTempo = atividades;
    expiraCacheAtividades = agora + 10 * 60 * 1000;
    return atividades;
}

async function obterLancamentoTempo(id) {
    const dados = await requisitar(`/time_entries/${id}.json`);
    return dados.time_entry;
}

function atualizarLancamentoTempo(id, { horas, comentario, atividadeId, data, skyrmtt = '1' }) {
    return requisitar(`/time_entries/${id}.json`, {
        method: 'PUT',
        body: JSON.stringify({
            time_entry: {
                hours: horas,
                comments: comentario || '',
                spent_on: data,
                ...(atividadeId == null ? {} : { activity_id: atividadeId }),
                custom_fields: [
                    { id: CF_SKYRMTT_ID, value: String(skyrmtt || '1') }
                ]
            }
        })
    });
}

function registrarTempo({ taskId, horas, comentario, atividade = ATIVIDADE_DESENVOLVIMENTO, data = dataLocal(), skyrmtt = '1' }) {
    const payload = {
        time_entry: {
            issue_id: Number(taskId),
            hours: horas,
            comments: comentario || '',
            activity_id: atividade,
            spent_on: data,
            custom_fields: [
                { id: CF_SKYRMTT_ID, value: String(skyrmtt || '1') }
            ]
        }
    };

    return requisitar('/time_entries.json', { method: 'POST', body: JSON.stringify(payload) });
}

function atualizarTarefa(id, payload) {
    return requisitar(`/issues/${id}.json`, {
        method: 'PUT',
        body: JSON.stringify({ issue: payload })
    });
}

function normalizarTextoSimples(texto) {
    return String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
}

// Categorias de painel do SkyRMTT: apenas 1 tarefa "Em andamento" por categoria.
function categoriaTrackerSkyRMTT(trackerNome) {
    const norm = normalizarTextoSimples(trackerNome);
    if (norm.includes('suporte')) return 'suporte';
    if (norm.includes('planejamento')) return 'planejamento';
    return 'desenvolvimento';
}

// Identifica a atividade de tempo adequada conforme o Tracker da tarefa (igual ao SkyRMTT).
function resolverAtividadePorTracker(trackerNome, atividades = [], preferidaId = null) {
    const lista = Array.isArray(atividades) ? atividades : [];
    const idPref = Number(preferidaId);
    if (Number.isInteger(idPref) && idPref > 0) {
        if (lista.length === 0 || lista.some(a => Number(a.id) === idPref)) {
            return idPref;
        }
    }

    const norm = normalizarTextoSimples(trackerNome);
    const buscarPorTermo = termo => lista.find(a => normalizarTextoSimples(a.nome).includes(termo));

    let escolhida = null;
    if (norm.includes('suporte')) {
        escolhida = buscarPorTermo('suporte');
    } else if (norm.includes('teste') && !norm.includes('retorno')) {
        escolhida = buscarPorTermo('teste');
    } else if (norm.includes('planejamento')) {
        escolhida = buscarPorTermo('planejamento');
    } else if (norm.includes('documenta')) {
        escolhida = buscarPorTermo('documenta');
    }

    if (!escolhida) {
        escolhida = buscarPorTermo('desenvolvimento')
            || lista.find(a => Number(a.id) === ATIVIDADE_DESENVOLVIMENTO)
            || lista.find(a => a.padrao)
            || lista[0]
            || null;
    }

    return escolhida ? Number(escolhida.id) : ATIVIDADE_DESENVOLVIMENTO;
}

// Fórmula idêntica ao UDFRedmine.pas (AtualizarPercentualConcluidoTarefa): múltiplos de 10.
function calcularPercentualConcluidoSkyRMTT(horasEstimadas, horasGastas) {
    const estimadas = Number(horasEstimadas) || 0;
    const gastas = Number(horasGastas) || 0;
    if (estimadas <= 0) return null;
    if (gastas >= estimadas) return 100;
    const pct = (gastas / estimadas) * 100;
    return pct > 10 ? Math.round(pct / 10) * 10 : 0;
}

function temFlagSkyRMTT(entrada) {
    const campos = entrada?.custom_fields;
    if (!Array.isArray(campos)) return false;
    return campos.some(cf => {
        if (Number(cf.id) !== CF_SKYRMTT_ID) return false;
        const val = String(cf.value ?? '').trim();
        return val !== '' && val !== '0';
    });
}

function obterEntradasTarefaDia(taskId, data = dataLocal()) {
    return listarPaginado('/time_entries.json', 'time_entries', {
        issue_id: String(taskId),
        user_id: 'me',
        spent_on: data
    });
}

// Acumula horas na mesma entrada diária marcada com CF_SKYRMTT_ID=12 (igual ao SkyRMTT),
// evitando múltiplos micro-lançamentos e preservando comentários existentes.
async function acumularTempoSkyRMTT({
    taskId,
    horas,
    comentario = '',
    atividadeId = null,
    tracker = '',
    data = dataLocal(),
    entradaPreferidaId = null,
    forcarNovo = false
}) {
    const horasAdd = Math.round((Number(horas) || 0) * 100) / 100;
    if (!Number.isFinite(horasAdd) || horasAdd <= 0) {
        throw new Error('Quantidade de horas para acumular deve ser maior que zero.');
    }

    const [atividades, entradasDia, issueFallback] = await Promise.all([
        obterAtividadesTempo().catch(() => []),
        forcarNovo ? Promise.resolve([]) : obterEntradasTarefaDia(taskId, data).catch(() => []),
        (!atividadeId && !tracker) ? obterIssue(taskId).catch(() => null) : Promise.resolve(null)
    ]);

    const idAtividade = resolverAtividadePorTracker(
        tracker || issueFallback?.tracker?.name || '',
        atividades,
        atividadeId
    );
    const comentarioLimpo = String(comentario || '').trim();

    const entradasSky = (entradasDia || [])
        .filter(e => (!e.spent_on || e.spent_on === data) && temFlagSkyRMTT(e))
        .sort((a, b) => Number(b.id) - Number(a.id));

    let alvo = null;
    if (!forcarNovo && entradasSky.length > 0) {
        const preferida = entradaPreferidaId
            ? entradasSky.find(e => Number(e.id) === Number(entradaPreferidaId))
            : null;
        const candidata = preferida || entradasSky[0];
        const comentarioExistente = String(candidata.comments || '').trim();
        const mesmaSessao = Boolean(preferida && Number(preferida.id) === Number(entradaPreferidaId));

        // Se já havia outro comentário diferente de sessão anterior e o usuário informou um novo,
        // cria entrada separada para não sobrescrever o histórico do lançamento anterior.
        if (comentarioExistente && comentarioLimpo && comentarioExistente !== comentarioLimpo && !mesmaSessao) {
            alvo = null;
        } else {
            alvo = candidata;
        }
    }

    if (alvo) {
        const horasAtuais = Number(alvo.hours) || 0;
        const novasHoras = Math.round((horasAtuais + horasAdd) * 100) / 100;
        const comentarioExistente = String(alvo.comments || '').trim();
        const comentarioFinal = comentarioLimpo || comentarioExistente;
        const atividadeAlvo = Number(alvo.activity?.id) || idAtividade;

        await atualizarLancamentoTempo(alvo.id, {
            horas: novasHoras,
            comentario: comentarioFinal,
            atividadeId: atividadeAlvo,
            data,
            skyrmtt: '1'
        });

        return {
            modo: 'acumulado',
            entryId: Number(alvo.id),
            horasLancadas: horasAdd,
            horasAcumuladasEntrada: novasHoras,
            atividadeId: atividadeAlvo,
            comentario: comentarioFinal,
            data
        };
    }

    const resp = await registrarTempo({
        taskId: Number(taskId),
        horas: horasAdd,
        comentario: comentarioLimpo,
        atividade: idAtividade,
        data,
        skyrmtt: '1'
    });

    return {
        modo: 'novo',
        entryId: Number(resp?.time_entry?.id) || null,
        horasLancadas: horasAdd,
        horasAcumuladasEntrada: horasAdd,
        atividadeId: idAtividade,
        comentario: comentarioLimpo,
        data
    };
}

function listarTarefasEmAndamento() {
    return listarPaginado('/issues.json', 'issues', {
        assigned_to_id: 'me',
        status_id: String(STATUS.EM_ANDAMENTO),
        sort: 'updated_on:desc'
    });
}

// Coloca a tarefa "Em andamento" (status 2), preenche start_date se vazio e interrompe (status 7)
// outras tarefas em andamento da mesma categoria (Desenvolvimento / Suporte / Planejamento).
async function sincronizarInicioTarefaSkyRMTT(taskId, { interromperOutras = true, hoje = dataLocal() } = {}) {
    const issue = await obterIssue(taskId);
    const categoriaAlvo = categoriaTrackerSkyRMTT(issue?.tracker?.name);

    const [emAndamento, usuario] = await Promise.all([
        interromperOutras ? listarTarefasEmAndamento().catch(() => []) : Promise.resolve([]),
        obterUsuarioAtual().catch(() => null)
    ]);

    const interrompidas = [];
    if (interromperOutras) {
        for (const outra of emAndamento) {
            if (Number(outra.id) === Number(taskId)) continue;
            if (categoriaTrackerSkyRMTT(outra.tracker?.name) !== categoriaAlvo) continue;
            try {
                await atualizarTarefa(outra.id, { status_id: STATUS.INTERROMPIDA });
                interrompidas.push(Number(outra.id));
            } catch (_) {
                // Ignora bloqueios de workflow específicos de outros projetos
            }
        }
    }

    const campos = {};
    if (!issue?.status?.is_closed && Number(issue?.status?.id) !== STATUS.EM_ANDAMENTO) {
        campos.status_id = STATUS.EM_ANDAMENTO;
        if (usuario?.id && Number(issue?.assigned_to?.id) !== Number(usuario.id)) {
            campos.assigned_to_id = Number(usuario.id);
        }
    }
    if (!issue?.start_date) {
        campos.start_date = hoje;
    }

    let atualizada = false;
    if (Object.keys(campos).length > 0) {
        try {
            await atualizarTarefa(taskId, campos);
            atualizada = true;
        } catch (_) {
            // Se o workflow do projeto bloquear status/data, não impede o cronômetro de rodar
        }
    }

    return { issue, atualizada, campos, interrompidas };
}

// Atualiza automaticamente o done_ratio (múltiplos de 10) conforme horas gastas vs estimadas.
async function atualizarProgressoTarefaSkyRMTT(taskId) {
    const issue = await obterIssue(taskId);
    const atual = Number(issue?.done_ratio) || 0;

    let novoPct = null;
    if (Number(issue?.status?.id) === STATUS.RESOLVIDA) {
        novoPct = 100;
    } else {
        novoPct = calcularPercentualConcluidoSkyRMTT(issue?.estimated_hours, issue?.spent_hours);
    }

    if (novoPct === null || novoPct === atual) {
        return { atualizado: false, doneRatio: atual, issue };
    }

    try {
        await atualizarTarefa(taskId, { done_ratio: novoPct });
        return { atualizado: true, doneRatio: novoPct, issue };
    } catch (_) {
        return { atualizado: false, doneRatio: atual, issue };
    }
}

function obterInicioEFimDaSemana(data = new Date()) {
    const d = new Date(data);
    const day = d.getDay();
    const diffParaSegunda = (day === 0 ? -6 : 1) - day;
    const segunda = new Date(d);
    segunda.setDate(d.getDate() + diffParaSegunda);

    const dias = [];
    const nomes = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'];
    for (let i = 0; i < 5; i++) {
        const diaData = new Date(segunda);
        diaData.setDate(segunda.getDate() + i);
        dias.push({
            nome: nomes[i],
            dataIso: dataLocal(diaData),
            diaCurto: `${String(diaData.getDate()).padStart(2, '0')}/${String(diaData.getMonth() + 1).padStart(2, '0')}`
        });
    }

    const sexta = new Date(segunda);
    sexta.setDate(segunda.getDate() + 4);

    return { segunda, sexta, dias };
}

async function obterVisaoSemanal(dataRef = new Date()) {
    const { segunda, sexta, dias } = obterInicioEFimDaSemana(dataRef);
    const entradas = await listarPaginado('/time_entries.json', 'time_entries', {
        user_id: 'me',
        from: dataLocal(segunda),
        to: dataLocal(sexta)
    });

    const mapaHoras = new Map();
    for (const e of entradas) {
        const d = e.spent_on;
        mapaHoras.set(d, (mapaHoras.get(d) || 0) + (Number(e.hours) || 0));
    }

    const diasCompletos = dias.map(d => {
        const horas = Math.round((mapaHoras.get(d.dataIso) || 0) * 100) / 100;
        return {
            ...d,
            horas,
            meta: 7,
            atingiuMeta: horas >= 7
        };
    });

    const totalSemana = Math.round(somarHoras(entradas) * 100) / 100;
    const metaSemana = 35;
    const restanteSemana = Math.max(0, Math.round((metaSemana - totalSemana) * 100) / 100);

    return {
        inicio: dataLocal(segunda),
        fim: dataLocal(sexta),
        totalSemana,
        metaSemana,
        restanteSemana,
        percentualSemana: Math.min(100, Math.round((totalSemana / metaSemana) * 100)),
        dias: diasCompletos
    };
}

function parsearSprint(nome) {
    const texto = String(nome || '').trim();
    const match = texto.match(/^(\d{4})-(\d{1,2})\s*\((\d{2})\/(\d{2})\s+a\s+(\d{2})\/(\d{2})\)/i);
    if (!match) return null;

    const ano = Number(match[1]);
    const numero = Number(match[2]);
    const diaIni = match[3];
    const mesIni = match[4];
    const diaFim = match[5];
    const mesFim = match[6];
    const anoFim = Number(mesFim) < Number(mesIni) ? ano + 1 : ano;

    return {
        nome: texto,
        codigo: `${match[1]}-${match[2].padStart(2, '0')}`,
        ano,
        numero,
        inicio: `${ano}-${mesIni}-${diaIni}`,
        fim: `${anoFim}-${mesFim}-${diaFim}`
    };
}

function contarDiasUteis(inicioIso, fimIso) {
    if (!inicioIso || !fimIso || inicioIso > fimIso) return 0;
    const [anoIni, mesIni, diaIni] = inicioIso.split('-').map(Number);
    const [anoFim, mesFim, diaFim] = fimIso.split('-').map(Number);
    const cursor = new Date(anoIni, mesIni - 1, diaIni);
    const fim = new Date(anoFim, mesFim - 1, diaFim);
    let total = 0;

    while (cursor <= fim) {
        const diaSemana = cursor.getDay();
        if (diaSemana !== 0 && diaSemana !== 6) total++;
        cursor.setDate(cursor.getDate() + 1);
    }

    return total;
}

async function obterDadosSprintAtual() {
    const tarefas = await listarMinhasTarefas();
    const tarefaComSprint = tarefas.find(t => t.fixed_version && t.fixed_version.name);
    const sprintNome = tarefaComSprint ? tarefaComSprint.fixed_version.name : '';

    if (!sprintNome) {
        return { sprint: null, totalHoras: 0, totalEstimadas: 0, tarefasNaSprint: 0 };
    }

    const parsed = parsearSprint(sprintNome);
    const from = parsed ? parsed.inicio : null;
    const to = parsed ? parsed.fim : null;

    const tarefasNaSprint = tarefas.filter(t => t.fixed_version?.name === sprintNome);
    const estimadas = tarefasNaSprint.reduce((acc, t) => acc + (Number(t.estimated_hours) || 0), 0);

    let totalHoras = 0;
    if (from && to) {
        const entradas = await listarPaginado('/time_entries.json', 'time_entries', {
            user_id: 'me',
            from,
            to
        });
        totalHoras = Math.round(somarHoras(entradas) * 100) / 100;
    }

    return {
        sprint: sprintNome,
        inicio: from,
        fim: to,
        totalHoras,
        totalEstimadas: Math.round(estimadas * 100) / 100,
        tarefasNaSprint: tarefasNaSprint.length
    };
}

async function obterHistoricoSprints(limite = 6, hoje = new Date()) {
    const maxSprints = Math.min(Math.max(Number(limite) || 6, 1), 24);
    const hojeIso = dataLocal(hoje);

    const tarefasAbertas = await listarMinhasTarefas().catch(() => []);
    const projetoIds = [...new Set(
        tarefasAbertas
            .map(t => t.project?.id)
            .filter(id => id != null)
    )];

    if (projetoIds.length === 0) {
        try {
            const dadosUsuario = await requisitar('/users/current.json?include=memberships');
            for (const m of dadosUsuario?.user?.memberships || []) {
                if (m.project?.id != null && !projetoIds.includes(m.project.id)) {
                    projetoIds.push(m.project.id);
                }
            }
        } catch (_) {
            // Ignora erro e tenta fallback via issues
        }
    }

    const versoesBrutas = [];
    if (projetoIds.length > 0) {
        const resultados = await Promise.all(
            projetoIds.map(id =>
                requisitar(`/projects/${id}/versions.json`)
                    .then(dados => dados.versions || [])
                    .catch(() => [])
            )
        );
        for (const lista of resultados) {
            versoesBrutas.push(...lista);
        }
    }

    if (versoesBrutas.length === 0) {
        try {
            const dadosIssues = await requisitar('/issues.json?assigned_to_id=me&status_id=*&sort=fixed_version:desc&limit=100');
            for (const issue of dadosIssues?.issues || []) {
                if (issue.fixed_version?.name) {
                    versoesBrutas.push({
                        id: issue.fixed_version.id,
                        name: issue.fixed_version.name,
                        status: null
                    });
                }
            }
        } catch (_) {
            // Sem fallback adicional
        }
    }

    const sprintsPorChave = new Map();
    for (const versao of versoesBrutas) {
        const parsed = parsearSprint(versao?.name);
        if (!parsed) continue;
        if (parsed.inicio > hojeIso) continue;

        const chave = `${parsed.inicio}|${parsed.fim}`;
        if (!sprintsPorChave.has(chave)) {
            sprintsPorChave.set(chave, {
                ...parsed,
                status: versao.status || null
            });
        }
    }

    const sprintsSelecionadas = [...sprintsPorChave.values()]
        .sort((a, b) => b.inicio.localeCompare(a.inicio) || b.fim.localeCompare(a.fim))
        .slice(0, maxSprints);

    if (sprintsSelecionadas.length === 0) {
        return [];
    }

    const menorInicio = sprintsSelecionadas.reduce((min, s) => (s.inicio < min ? s.inicio : min), sprintsSelecionadas[0].inicio);
    const maiorFim = sprintsSelecionadas.reduce((max, s) => (s.fim > max ? s.fim : max), sprintsSelecionadas[0].fim);

    const entradas = await listarPaginado('/time_entries.json', 'time_entries', {
        user_id: 'me',
        from: menorInicio,
        to: maiorFim
    });

    return sprintsSelecionadas.map(sprint => {
        const entradasSprint = entradas.filter(e => e.spent_on >= sprint.inicio && e.spent_on <= sprint.fim);
        const totalHoras = Math.round(somarHoras(entradasSprint) * 100) / 100;
        const diasComRegistro = new Set(
            entradasSprint
                .filter(e => (Number(e.hours) || 0) > 0 && e.spent_on)
                .map(e => e.spent_on)
        ).size;
        const diasUteis = contarDiasUteis(sprint.inicio, sprint.fim);
        const metaHoras = diasUteis * 7;
        const percentual = metaHoras > 0 ? Math.round((totalHoras / metaHoras) * 100) : 0;
        const diferencaHoras = Math.round((totalHoras - metaHoras) * 100) / 100;

        return {
            nome: sprint.nome,
            codigo: sprint.codigo,
            inicio: sprint.inicio,
            fim: sprint.fim,
            status: sprint.status,
            atual: hojeIso >= sprint.inicio && hojeIso <= sprint.fim,
            totalHoras,
            diasUteis,
            metaHoras,
            diasComRegistro,
            percentual,
            diferencaHoras
        };
    });
}

module.exports = {
    STATUS,
    PROJECT_QS_ID,
    ATIVIDADE_DESENVOLVIMENTO,
    dataLocal,
    requisitar,
    listarPaginado,
    somarHoras,
    obterIssue,
    obterRelacoes,
    obterIndicador,
    listarIndicadores,
    listarTarefasQsPorAutor,
    obterUsuarioAtual,
    listarProjetos,
    listarMinhasTarefas,
    obterIssues,
    obterHorasHoje,
    obterEntradasHoje,
    agruparHorasPorTarefa,
    obterTotalHorasHoje,
    agruparHorasPorDia,
    preencherDiasSemHoras,
    obterHorasPorDia,
    obterLancamentosPorDia,
    obterAtividadesTempo,
    obterLancamentoTempo,
    atualizarLancamentoTempo,
    registrarTempo,
    atualizarTarefa,
    obterInicioEFimDaSemana,
    obterVisaoSemanal,
    parsearSprint,
    contarDiasUteis,
    obterDadosSprintAtual,
    obterHistoricoSprints,
    CF_SKYRMTT_ID,
    categoriaTrackerSkyRMTT,
    resolverAtividadePorTracker,
    calcularPercentualConcluidoSkyRMTT,
    temFlagSkyRMTT,
    obterEntradasTarefaDia,
    acumularTempoSkyRMTT,
    listarTarefasEmAndamento,
    sincronizarInicioTarefaSkyRMTT,
    atualizarProgressoTarefaSkyRMTT
};
