// Monitoramento de tarefas encaminhadas ao QS no Redmine e geracao de notificacoes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const redmine = require('./redmine');
const mergePendentes = require('./merge_pendentes');
const preferencias = require('./preferencias');

const ESTADO_PATH = path.join(__dirname, 'qs-monitor.json');
const MAX_NOTIFICACOES = 100;
const TTL_CACHE_MS = 30 * 1000;
const MARGEM_NOVA_CONCLUIDA_MS = 10 * 60 * 1000;

const STATUS_ATIVOS_QS = ['Nova', 'Em andamento', 'Interrompida', 'Interrompida para analise'];
const STATUS_CONCLUIDOS_ABERTOS_QS = ['Teste OK', 'Teste NOK'];
const STATUS_CONCLUIDOS_FECHADOS_QS = ['Teste OK - Fechada', 'Teste NOK - Fechada'];

const CF_RESULTADO_OK = 59;
const CF_RESULTADO_NOK = 60;
const CF_CATEGORIA_NOK = 61;
const CF_VERSAO_TESTE = 35;
const CF_SISTEMA = 27;

let logger = () => {};
const ouvintes = new Set();

let cacheDados = null;
let cacheEm = 0;
let verificacaoEmAndamento = null;
let timerAgendador = null;
let usuarioCache = null;

function definirLogger(fn) {
    logger = typeof fn === 'function' ? fn : () => {};
}

function registrarOuvinte(fn) {
    if (typeof fn !== 'function') return () => {};
    ouvintes.add(fn);
    return () => ouvintes.delete(fn);
}

function emitirEvento(tipo, dados) {
    for (const fn of [...ouvintes]) {
        try {
            fn(tipo, dados);
        } catch (_) {
            // Isola falhas de clientes SSE individuais
        }
    }
}

function normalizarTexto(texto) {
    return String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
}

function normalizarFiltro(filtro = {}) {
    const escopoBruto = String(filtro?.escopo || 'meu').trim().toLowerCase();
    const escopo = ['meu', 'todos', 'pessoas', 'projeto'].includes(escopoBruto) ? escopoBruto : 'meu';
    let pessoasBrutas = filtro?.pessoas;
    if (typeof pessoasBrutas === 'string') pessoasBrutas = pessoasBrutas.split(',');
    const pessoas = [...new Set(
        (Array.isArray(pessoasBrutas) ? pessoasBrutas : [])
            .map(nome => String(nome || '').trim())
            .filter(Boolean)
    )];
    const projeto = String(filtro?.projeto || '').trim();

    if (escopo === 'pessoas' && pessoas.length === 0) {
        throw new Error('Selecione pelo menos uma pessoa para filtrar.');
    }
    if (escopo === 'projeto' && !projeto) {
        throw new Error('Selecione um projeto para filtrar.');
    }

    return { escopo, pessoas, projeto };
}

function montarParametrosIndicadores({ statuses, etapas, pessoas, projeto } = {}) {
    const campos = [];
    const params = {};
    if (Array.isArray(statuses) && statuses.length > 0) {
        campos.push('status_qs');
        params['op[status_qs]'] = '=';
        params['v[status_qs][]'] = statuses;
    }
    if (Array.isArray(etapas) && etapas.length > 0) {
        campos.push('etapa_atual');
        params['op[etapa_atual]'] = '=';
        params['v[etapa_atual][]'] = etapas;
    }
    if (Array.isArray(pessoas) && pessoas.length > 0) {
        campos.push('atribuido_para');
        params['op[atribuido_para]'] = '=';
        params['v[atribuido_para][]'] = pessoas;
    }
    if (projeto) {
        campos.push('projeto');
        params['op[projeto]'] = '=';
        params['v[projeto][]'] = [projeto];
    }
    params['f[]'] = campos;
    return params;
}

function classificarStatusQs(status) {
    const norm = normalizarTexto(status);
    if (!norm) return 'aguardando_envio';
    if (norm.startsWith('teste ok') || norm === 'fechada') return 'aprovada';
    if (norm.startsWith('teste nok')) return 'reprovada';
    if (norm === 'cancelada') return 'cancelada';
    if (norm === 'em andamento') return 'em_teste';
    if (norm.startsWith('interrompida') || norm.startsWith('continua')) return 'interrompida';
    if (norm === 'nova') return 'aguardando';
    return 'aguardando';
}

function ehStatusAtivoQs(classificacao) {
    return classificacao === 'aguardando' || classificacao === 'em_teste' || classificacao === 'interrompida';
}

function ehStatusFinalizadoQs(classificacao) {
    return classificacao === 'aprovada' || classificacao === 'reprovada' || classificacao === 'cancelada';
}

function valorCampoPorId(issue, id, nomeFallback = '') {
    const campos = issue?.custom_fields || [];
    const campo = campos.find(item => Number(item.id) === Number(id))
        || (nomeFallback ? campos.find(item => item.name === nomeFallback) : null);
    return campo && campo.value != null ? String(campo.value).trim() : '';
}

function extrairSistema(sistemaInformado, assunto) {
    const informado = String(sistemaInformado || '').trim();
    if (informado) return informado;
    const texto = String(assunto || '').trim();
    const match = texto.match(/^(SkyAtendimento|SkyBoletos|SkyCore|SkyCloud(?:\.\w+)?|Financeiro\s+DLL|Financeiro|Im[oó]veis|Civil|Notas|Protesto|T[ií]tulos)\b/i);
    if (!match) return '';
    return match[1].replace(/\s+/g, ' ');
}

function resumirTexto(texto, limite = 200) {
    const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
    if (!limpo) return '';
    if (limpo.length <= limite) return limpo;
    return `${limpo.slice(0, limite - 1).trimEnd()}…`;
}

function diasDecorridos(inicioIso, fimIso = null, agora = new Date()) {
    if (!inicioIso) return null;
    const inicio = new Date(inicioIso);
    if (Number.isNaN(inicio.getTime())) return null;
    const fim = fimIso ? new Date(fimIso) : agora;
    if (Number.isNaN(fim.getTime())) return null;
    return Math.max(0, Math.floor((fim.getTime() - inicio.getTime()) / (24 * 60 * 60 * 1000)));
}

function estadoPadrao() {
    return {
        inicializado: false,
        ultimaVerificacao: null,
        usuario: null,
        observadas: [],
        snapshot: {},
        notificacoes: []
    };
}

function lerEstado(caminho = ESTADO_PATH) {
    try {
        const bruto = JSON.parse(fs.readFileSync(caminho, 'utf8'));
        if (!bruto || typeof bruto !== 'object') return estadoPadrao();
        return {
            inicializado: Boolean(bruto.inicializado),
            ultimaVerificacao: bruto.ultimaVerificacao || null,
            usuario: bruto.usuario && typeof bruto.usuario === 'object' ? bruto.usuario : null,
            observadas: Array.isArray(bruto.observadas)
                ? [...new Set(bruto.observadas.map(n => Number(n)).filter(n => Number.isInteger(n) && n > 0))]
                : [],
            snapshot: bruto.snapshot && typeof bruto.snapshot === 'object' && !Array.isArray(bruto.snapshot)
                ? bruto.snapshot
                : {},
            notificacoes: Array.isArray(bruto.notificacoes) ? bruto.notificacoes : []
        };
    } catch (_) {
        return estadoPadrao();
    }
}

function salvarEstado(estado, caminho = ESTADO_PATH) {
    const limpo = {
        inicializado: Boolean(estado.inicializado),
        ultimaVerificacao: estado.ultimaVerificacao || null,
        usuario: estado.usuario || null,
        observadas: [...new Set((estado.observadas || []).map(n => Number(n)).filter(n => Number.isInteger(n) && n > 0))],
        snapshot: estado.snapshot || {},
        notificacoes: (estado.notificacoes || []).slice(0, MAX_NOTIFICACOES)
    };
    const tmp = `${caminho}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(limpo, null, 2), 'utf8');
    fs.renameSync(tmp, caminho);
    return limpo;
}

function montarNotificacao(tipo, item, statusAnterior, agoraIso) {
    const idExibicao = item.devId ? `T#${item.devId}` : `QS #${item.qsId}`;
    const refQs = item.qsId ? ` (QS #${item.qsId})` : '';
    const testador = item.responsavelQs ? ` por ${item.responsavelQs}` : '';
    const assuntoCurto = resumirTexto(item.assunto, 110);

    let titulo = `Atualização no QS: ${idExibicao}`;
    let mensagem = `${assuntoCurto}${refQs}`;
    let resumoResultado = '';

    if (tipo === 'aprovada') {
        titulo = `QS aprovou ${idExibicao} (${item.statusQs})`;
        resumoResultado = resumirTexto(item.resultadoOk, 220);
        mensagem = `${assuntoCurto} · ${item.statusQs}${testador}.`;
    } else if (tipo === 'reprovada') {
        titulo = `QS reprovou ${idExibicao} (${item.statusQs})`;
        resumoResultado = resumirTexto(item.resultadoNok, 220);
        const cat = item.categoriaNok ? ` [${item.categoriaNok}]` : '';
        mensagem = `${assuntoCurto} · ${item.statusQs}${cat}${testador}.`;
    } else if (tipo === 'cancelada') {
        titulo = `Tarefa cancelada no QS: ${idExibicao}`;
        mensagem = `${assuntoCurto} foi marcada como Cancelada no QS${testador}.`;
    } else if (tipo === 'em_teste') {
        titulo = `QS iniciou testes: ${idExibicao}`;
        mensagem = `${assuntoCurto} entrou em andamento no QS${testador}.`;
    } else if (tipo === 'interrompida') {
        titulo = `Teste interrompido no QS: ${idExibicao}`;
        mensagem = `${assuntoCurto} mudou para ${item.statusQs}${testador}.`;
    } else if (tipo === 'encaminhada') {
        titulo = `Tarefa encaminhada ao QS: ${idExibicao}`;
        mensagem = `${assuntoCurto} entrou na fila do QS${refQs}.`;
    }

    return {
        id: `qs-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        tipo,
        titulo,
        mensagem,
        resumoResultado,
        categoriaNok: item.categoriaNok || '',
        devId: item.devId || null,
        qsId: item.qsId || null,
        assunto: item.assunto || '',
        sistema: item.sistema || '',
        statusAnterior: statusAnterior || '',
        statusNovo: item.statusQs || '',
        responsavelQs: item.responsavelQs || '',
        urlQs: item.urlQs || '',
        urlDev: item.urlDev || '',
        criadaEm: agoraIso,
        lida: false
    };
}

function encontrarAnteriorNoSnapshot(snapshot, item) {
    if (item.qsId && snapshot[`qs:${item.qsId}`]) return snapshot[`qs:${item.qsId}`];
    if (item.qsId && snapshot[String(item.qsId)]) return snapshot[String(item.qsId)];
    if (item.devId) {
        const porDev = Object.values(snapshot).find(
            entry => entry && Number(entry.devId) === Number(item.devId)
        );
        if (porDev) return porDev;
    }
    return null;
}

// Funcao pura para detectar transicoes entre snapshots sem gerar duplicatas ou spam inicial.
function detectarMudancas(estadoAnterior, tarefasAtuais, opcoes = {}) {
    const agora = opcoes.agora instanceof Date ? opcoes.agora : new Date();
    const agoraIso = agora.toISOString();
    const notificarInicio = Boolean(opcoes.notificarInicio);
    const snapshotAnterior = estadoAnterior?.snapshot || {};
    const jaInicializado = Boolean(estadoAnterior?.inicializado);
    const ultimaVerifMs = estadoAnterior?.ultimaVerificacao
        ? new Date(estadoAnterior.ultimaVerificacao).getTime()
        : null;

    const novoSnapshot = { ...snapshotAnterior };
    const novasNotificacoes = [];

    for (const item of tarefasAtuais) {
        const chave = item.qsId ? `qs:${item.qsId}` : `dev:${item.devId}`;
        const anterior = encontrarAnteriorNoSnapshot(snapshotAnterior, item);

        if (jaInicializado && item.qsId) {
            if (anterior) {
                const mudouStatus = normalizarTexto(anterior.statusQs) !== normalizarTexto(item.statusQs);
                const mudouClassificacao = anterior.classificacao !== item.classificacao;

                if (mudouStatus || mudouClassificacao) {
                    if (item.classificacao === 'aprovada' && anterior.classificacao !== 'aprovada') {
                        novasNotificacoes.push(montarNotificacao('aprovada', item, anterior.statusQs, agoraIso));
                    } else if (item.classificacao === 'reprovada' && anterior.classificacao !== 'reprovada') {
                        novasNotificacoes.push(montarNotificacao('reprovada', item, anterior.statusQs, agoraIso));
                    } else if (
                        item.classificacao === 'cancelada'
                        && anterior.classificacao !== 'cancelada'
                        && ehStatusAtivoQs(anterior.classificacao)
                    ) {
                        novasNotificacoes.push(montarNotificacao('cancelada', item, anterior.statusQs, agoraIso));
                    } else if (notificarInicio) {
                        if (item.classificacao === 'em_teste' && anterior.classificacao !== 'em_teste') {
                            novasNotificacoes.push(montarNotificacao('em_teste', item, anterior.statusQs, agoraIso));
                        } else if (
                            item.classificacao === 'interrompida'
                            && anterior.classificacao !== 'interrompida'
                            && !ehStatusFinalizadoQs(anterior.classificacao)
                        ) {
                            novasNotificacoes.push(montarNotificacao('interrompida', item, anterior.statusQs, agoraIso));
                        } else if (
                            anterior.classificacao === 'aguardando_envio'
                            && item.classificacao === 'aguardando'
                        ) {
                            novasNotificacoes.push(montarNotificacao('encaminhada', item, 'Aguardando envio', agoraIso));
                        }
                    }
                }
            } else if (
                (item.classificacao === 'aprovada' || item.classificacao === 'reprovada')
                && Number.isFinite(ultimaVerifMs)
            ) {
                const dataEventoIso = item.dataResolvidaQs || item.atualizadoEm;
                const dataEventoMs = dataEventoIso ? new Date(dataEventoIso).getTime() : NaN;
                if (Number.isFinite(dataEventoMs) && dataEventoMs >= (ultimaVerifMs - MARGEM_NOVA_CONCLUIDA_MS)) {
                    novasNotificacoes.push(montarNotificacao(item.classificacao, item, 'Nova', agoraIso));
                }
            }
        }

        // Remove entrada antiga de dev sem QS se agora ja possui tarefa no QS
        if (item.qsId && item.devId && novoSnapshot[`dev:${item.devId}`]) {
            delete novoSnapshot[`dev:${item.devId}`];
        }

        novoSnapshot[chave] = {
            qsId: item.qsId || null,
            devId: item.devId || null,
            statusQs: item.statusQs || '',
            classificacao: item.classificacao,
            responsavelQs: item.responsavelQs || '',
            atualizadoEm: item.atualizadoEm || agoraIso
        };
    }

    return {
        novoSnapshot,
        novasNotificacoes
    };
}

function nomeUsuario(usuario) {
    if (!usuario) return '';
    const composto = `${usuario.firstname || ''} ${usuario.lastname || ''}`.trim();
    return composto || usuario.name || usuario.login || '';
}

function montarItemQs({ indicador, issueQs, issueDev, urlRedmine, observadaManual = false, agora = new Date() }) {
    const qsId = Number(issueQs?.id || indicador?.id_ultima_tarefa_qs || indicador?.id_tarefa_qs) || null;
    const devId = Number(indicador?.id_ultima_tarefa || issueDev?.id || indicador?.id_tarefa) || null;
    const devIdOriginal = Number(indicador?.id_tarefa) || devId;

    const statusQs = issueQs?.status?.name || indicador?.status_qs || '';
    const classificacao = qsId ? classificarStatusQs(statusQs) : 'aguardando_envio';
    const assunto = issueQs?.subject || issueDev?.subject || (devId ? `Tarefa #${devId}` : `QS #${qsId}`);
    const versaoTeste = valorCampoPorId(issueQs, CF_VERSAO_TESTE, 'Versão teste')
        || valorCampoPorId(issueDev, CF_VERSAO_TESTE, 'Versão teste')
        || indicador?.versao_teste
        || '';
    const sistemaBruto = valorCampoPorId(issueQs, CF_SISTEMA, 'Sistema')
        || valorCampoPorId(issueDev, CF_SISTEMA, 'Sistema')
        || indicador?.sistema
        || '';
    const sistema = extrairSistema(sistemaBruto, assunto);

    const resultadoOk = valorCampoPorId(issueQs, CF_RESULTADO_OK, 'Resultado Teste OK');
    const resultadoNok = valorCampoPorId(issueQs, CF_RESULTADO_NOK, 'Resultado Teste NOK');
    const categoriaNok = valorCampoPorId(issueQs, CF_CATEGORIA_NOK, 'Categoria Teste NOK')
        || indicador?.categoria_teste_nok
        || '';

    const dataCriacaoQs = issueQs?.created_on || indicador?.data_criacao_qs || null;
    const dataResolvidaQs = indicador?.data_resolvida_qs
        || (ehStatusFinalizadoQs(classificacao) ? (issueQs?.closed_on || issueQs?.updated_on || null) : null);
    const atualizadoEm = issueQs?.updated_on || indicador?.updated_at || issueDev?.updated_on || null;

    return {
        chave: qsId ? `qs:${qsId}` : `dev:${devId}`,
        qsId,
        devId,
        devIdOriginal,
        assunto,
        projeto: indicador?.projeto || issueDev?.project?.name || issueQs?.project?.name || '',
        sistema,
        tracker: issueQs?.tracker?.name || issueDev?.tracker?.name || indicador?.tipo || '',
        statusDev: issueDev?.status?.name || indicador?.status || '',
        statusQs: qsId ? statusQs : 'Aguardando envio ao QS',
        classificacao,
        etapaAtual: indicador?.etapa_atual || '',
        equipeAtual: indicador?.equipe_responsavel_atual || '',
        responsavelDev: indicador?.atribuido_para || issueDev?.assigned_to?.name || '',
        responsavelQs: issueQs?.assigned_to?.name || indicador?.atribuido_para_qs || '',
        sprintDev: issueDev?.fixed_version?.name || indicador?.sprint_ultima_tarefa || '',
        sprintQs: issueQs?.fixed_version?.name || indicador?.sprint_ultima_tarefa_qs || '',
        progressoQs: Number(issueQs?.done_ratio) || 0,
        versaoTeste,
        versaoEstavel: indicador?.versao_estavel || '',
        resultadoOk,
        resultadoNok,
        categoriaNok,
        houveTesteNok: Boolean(indicador?.houve_teste_nok || classificacao === 'reprovada'),
        qtdRetornosQs: Number(indicador?.qtd_retorno_testes_qs) || 0,
        dataCriacaoQs,
        dataAndamentoQs: indicador?.data_andamento_qs || null,
        dataResolvidaQs,
        dataFechamentoQs: indicador?.data_fechamento_qs || null,
        atualizadoEm,
        diasNoQs: qsId ? diasDecorridos(dataCriacaoQs, dataResolvidaQs, agora) : diasDecorridos(indicador?.data_resolvida || issueDev?.updated_on, null, agora),
        urlQs: qsId && urlRedmine ? `${urlRedmine}/issues/${qsId}` : '',
        urlDev: devId && urlRedmine ? `${urlRedmine}/issues/${devId}` : '',
        observadaManual: Boolean(observadaManual)
    };
}

function ordenarTarefasQs(lista) {
    const grupo = classificacao => {
        if (classificacao === 'em_teste') return 1;
        if (classificacao === 'interrompida') return 2;
        if (classificacao === 'aguardando') return 3;
        if (ehStatusFinalizadoQs(classificacao)) return 4;
        return 5;
    };

    return [...lista].sort((a, b) => {
        const ga = grupo(a.classificacao);
        const gb = grupo(b.classificacao);
        if (ga !== gb) return ga - gb;
        const dataA = String(a.dataResolvidaQs || a.atualizadoEm || '');
        const dataB = String(b.dataResolvidaQs || b.atualizadoEm || '');
        return dataB.localeCompare(dataA) || (Number(b.qsId || b.devId) - Number(a.qsId || a.devId));
    });
}

async function obterUsuarioCached(cliente) {
    if (usuarioCache && cliente === redmine) return usuarioCache;
    const usuario = await cliente.obterUsuarioAtual();
    if (cliente === redmine) usuarioCache = usuario;
    return usuario;
}

async function coletarTarefasQs(cliente = redmine, opcoes = {}) {
    const config = opcoes.config || mergePendentes.lerConfigRedmine();
    if (!config.apiKey) {
        throw new Error('API key do Redmine não configurada. Abra /config.');
    }

    const urlRedmine = String(config.url || '').replace(/\/+$/, '');
    const agora = opcoes.agora instanceof Date ? opcoes.agora : new Date();
    const observadas = new Set((opcoes.observadas || []).map(n => Number(n)).filter(n => Number.isInteger(n) && n > 0));
    const filtro = normalizarFiltro(opcoes.filtro);

    const usuario = await obterUsuarioCached(cliente);
    const nome = nomeUsuario(usuario);

    let lotesIndicadores;
    let lotesEnvio;
    let qsAutor;

    if (filtro.escopo === 'meu') {
        // 1) Indicadores do usuario como desenvolvedor (ativos, concluidos recentes e aguardando envio)
        const baseFiltro = { atribuido_para: nome };
        const promessasIndicadores = [
            ...STATUS_ATIVOS_QS.map(status =>
                cliente.listarIndicadores({ ...baseFiltro, status_qs: status }, 100).catch(() => [])
            ),
            ...STATUS_CONCLUIDOS_ABERTOS_QS.map(status =>
                cliente.listarIndicadores({ ...baseFiltro, status_qs: status }, 50).catch(() => [])
            ),
            ...STATUS_CONCLUIDOS_FECHADOS_QS.map(status =>
                cliente.listarIndicadores({ ...baseFiltro, status_qs: status }, 25).catch(() => [])
            )
        ];

        const promessasAguardandoEnvio = [
            cliente.listarIndicadores({ ...baseFiltro, etapa_atual: 'E04_AGUARDA_ENCAMINHAR_QS' }, 40).catch(() => []),
            cliente.listarIndicadores({ ...baseFiltro, etapa_atual: 'E04_AGUARDA_ENCAMINHAR_QS_RT' }, 40).catch(() => [])
        ];

        [lotesIndicadores, lotesEnvio, qsAutor] = await Promise.all([
            Promise.all(promessasIndicadores),
            Promise.all(promessasAguardandoEnvio),
            cliente.listarTarefasQsPorAutor(50).catch(() => [])
        ]);
    } else {
        const base = {};
        if (filtro.escopo === 'pessoas') base.pessoas = filtro.pessoas;
        if (filtro.escopo === 'projeto') base.projeto = filtro.projeto;

        const [ativos, abertos, fechados, envio] = await Promise.all([
            cliente.listarIndicadores(
                montarParametrosIndicadores({ ...base, statuses: STATUS_ATIVOS_QS }),
                500
            ).catch(() => []),
            cliente.listarIndicadores(
                montarParametrosIndicadores({ ...base, statuses: STATUS_CONCLUIDOS_ABERTOS_QS }),
                100
            ).catch(() => []),
            cliente.listarIndicadores(
                montarParametrosIndicadores({ ...base, statuses: STATUS_CONCLUIDOS_FECHADOS_QS }),
                50
            ).catch(() => []),
            cliente.listarIndicadores(
                montarParametrosIndicadores({
                    ...base,
                    etapas: ['E04_AGUARDA_ENCAMINHAR_QS', 'E04_AGUARDA_ENCAMINHAR_QS_RT']
                }),
                100
            ).catch(() => [])
        ]);

        lotesIndicadores = [ativos, abertos, fechados];
        lotesEnvio = [envio];
        qsAutor = [];
    }

    const mapaRegistros = new Map(); // chave -> { indicador, issueQs, issueDev, observadaManual }
    const mapaDevParaChave = new Map();
    const mapaAguardandoEnvio = new Map(); // devId -> indicador

    function registrarIndicador(ind, observadaManual = false) {
        if (!ind) return;
        const qsId = Number(ind.id_ultima_tarefa_qs || ind.id_tarefa_qs) || null;
        const devId = Number(ind.id_ultima_tarefa || ind.id_tarefa) || null;
        if (!qsId && !devId) return;

        const chave = qsId ? `qs:${qsId}` : `dev:${devId}`;
        const atual = mapaRegistros.get(chave);
        const marcadoManual = Boolean(
            observadaManual
            || (qsId && observadas.has(qsId))
            || (devId && observadas.has(devId))
            || (ind.id_tarefa && observadas.has(Number(ind.id_tarefa)))
            || atual?.observadaManual
        );

        mapaRegistros.set(chave, {
            indicador: ind,
            issueQs: atual?.issueQs || null,
            issueDev: atual?.issueDev || null,
            observadaManual: marcadoManual
        });
        if (devId) mapaDevParaChave.set(devId, chave);
        if (ind.id_tarefa) mapaDevParaChave.set(Number(ind.id_tarefa), chave);
    }

    for (const lista of lotesIndicadores) {
        for (const ind of lista) {
            if (ind.id_ultima_tarefa_qs || ind.id_tarefa_qs) {
                registrarIndicador(ind);
            }
        }
    }

    for (const lista of lotesEnvio) {
        for (const ind of lista) {
            const devId = Number(ind.id_ultima_tarefa || ind.id_tarefa);
            if (devId && !mapaAguardandoEnvio.has(devId)) {
                mapaAguardandoEnvio.set(devId, ind);
            }
        }
    }

    // 2) Tarefas criadas/encaminhadas no projeto QS pelo proprio usuario (mesmo se outro dev for o responsavel)
    const limiteRecenteMs = agora.getTime() - (120 * 24 * 60 * 60 * 1000);
    const qsAutorSemIndicador = [];
    for (const issueQs of qsAutor) {
        const qsId = Number(issueQs.id);
        const chave = `qs:${qsId}`;
        if (mapaRegistros.has(chave)) {
            const reg = mapaRegistros.get(chave);
            reg.issueQs = issueQs;
            if (observadas.has(qsId)) reg.observadaManual = true;
            continue;
        }
        // Evita copias obsoletas de sprint anterior no QS que ja continuaram em outra tarefa
        if (normalizarTexto(issueQs.status?.name).startsWith('continua')) continue;
        const ehAberta = !issueQs.status?.is_closed;
        const updMs = issueQs.updated_on ? new Date(issueQs.updated_on).getTime() : 0;
        if (!ehAberta && !observadas.has(qsId) && updMs < limiteRecenteMs) continue;
        qsAutorSemIndicador.push(issueQs);
    }

    // Resolve indicador apenas para tarefas abertas ou recentes encaminhadas pelo usuario
    const extrasIndicador = await Promise.all(
        qsAutorSemIndicador.slice(0, 12).map(async issueQs => {
            const ind = await cliente.obterIndicador(issueQs.id).catch(() => null);
            return { issueQs, ind };
        })
    );

    for (const { issueQs, ind } of extrasIndicador) {
        if (ind && (ind.id_ultima_tarefa_qs || ind.id_tarefa_qs)) {
            const ultimaQs = Number(ind.id_ultima_tarefa_qs || ind.id_tarefa_qs);
            registrarIndicador(ind, observadas.has(issueQs.id) || observadas.has(ultimaQs));
            const reg = mapaRegistros.get(`qs:${ultimaQs}`);
            if (reg && ultimaQs === Number(issueQs.id)) reg.issueQs = issueQs;
        } else {
            const chave = `qs:${issueQs.id}`;
            mapaRegistros.set(chave, {
                indicador: null,
                issueQs,
                issueDev: null,
                observadaManual: observadas.has(Number(issueQs.id))
            });
        }
    }

    // 3) Tarefas observadas manualmente que ainda nao entraram nas fontes automaticas
    const idsObservadasFaltantes = [...observadas].filter(id => {
        if (mapaRegistros.has(`qs:${id}`)) {
            mapaRegistros.get(`qs:${id}`).observadaManual = true;
            return false;
        }
        if (mapaDevParaChave.has(id)) {
            const reg = mapaRegistros.get(mapaDevParaChave.get(id));
            if (reg) reg.observadaManual = true;
            return false;
        }
        return filtro.escopo === 'meu';
    });

    if (idsObservadasFaltantes.length > 0) {
        const resolvidas = await Promise.all(
            idsObservadasFaltantes.map(async id => {
                const [ind, issue] = await Promise.all([
                    cliente.obterIndicador(id).catch(() => null),
                    cliente.obterIssue(id).catch(() => null)
                ]);
                return { id, ind, issue };
            })
        );

        for (const { id, ind, issue } of resolvidas) {
            if (ind && (ind.id_ultima_tarefa_qs || ind.id_tarefa_qs)) {
                registrarIndicador(ind, true);
                const chave = `qs:${Number(ind.id_ultima_tarefa_qs || ind.id_tarefa_qs)}`;
                const reg = mapaRegistros.get(chave);
                if (reg && issue) {
                    if (Number(issue.project?.id) === redmine.PROJECT_QS_ID) reg.issueQs = issue;
                    else reg.issueDev = issue;
                }
            } else if (issue) {
                if (Number(issue.project?.id) === redmine.PROJECT_QS_ID) {
                    mapaRegistros.set(`qs:${issue.id}`, {
                        indicador: ind,
                        issueQs: issue,
                        issueDev: null,
                        observadaManual: true
                    });
                } else {
                    mapaRegistros.set(`dev:${issue.id}`, {
                        indicador: ind,
                        issueQs: null,
                        issueDev: issue,
                        observadaManual: true
                    });
                }
            }
        }
    }

    // 4) Busca em lote as issues reais do Redmine para status 100% em tempo real, assunto e pareceres (cf 59/60/61)
    const idsParaBuscar = new Set();
    for (const reg of mapaRegistros.values()) {
        const qsId = Number(reg.issueQs?.id || reg.indicador?.id_ultima_tarefa_qs || reg.indicador?.id_tarefa_qs) || null;
        const devId = Number(reg.issueDev?.id || reg.indicador?.id_ultima_tarefa || reg.indicador?.id_tarefa) || null;
        if (qsId && !reg.issueQs) idsParaBuscar.add(qsId);
        if (devId && !reg.issueDev) idsParaBuscar.add(devId);
    }
    for (const devId of mapaAguardandoEnvio.keys()) {
        idsParaBuscar.add(devId);
    }

    const issuesBuscadas = idsParaBuscar.size > 0
        ? await cliente.obterIssues([...idsParaBuscar]).catch(() => [])
        : [];
    const porId = new Map(issuesBuscadas.map(issue => [Number(issue.id), issue]));

    const tarefas = [];
    for (const reg of mapaRegistros.values()) {
        const qsId = Number(reg.issueQs?.id || reg.indicador?.id_ultima_tarefa_qs || reg.indicador?.id_tarefa_qs) || null;
        const devId = Number(reg.issueDev?.id || reg.indicador?.id_ultima_tarefa || reg.indicador?.id_tarefa) || null;
        const issueQs = reg.issueQs || (qsId ? porId.get(qsId) : null) || null;
        const issueDev = reg.issueDev || (devId ? porId.get(devId) : null) || null;

        tarefas.push(montarItemQs({
            indicador: reg.indicador,
            issueQs,
            issueDev,
            urlRedmine,
            observadaManual: reg.observadaManual,
            agora
        }));
    }

    const aguardandoEnvio = [];
    for (const [devId, ind] of mapaAguardandoEnvio.entries()) {
        const issueDev = porId.get(devId) || null;
        aguardandoEnvio.push(montarItemQs({
            indicador: ind,
            issueQs: null,
            issueDev,
            urlRedmine,
            observadaManual: observadas.has(devId),
            agora
        }));
    }
    aguardandoEnvio.sort((a, b) => String(b.atualizadoEm || '').localeCompare(String(a.atualizadoEm || '')));

    return {
        usuario: { id: usuario.id, login: usuario.login || '', nome },
        tarefas: ordenarTarefasQs(tarefas),
        aguardandoEnvio
    };
}

async function obterOpcoesFiltro(cliente = redmine) {
    const usuario = await obterUsuarioCached(cliente);
    const nomeAtual = nomeUsuario(usuario);
    const [ativos, abertos, fechados, projetos] = await Promise.all([
        cliente.listarIndicadores(montarParametrosIndicadores({ statuses: STATUS_ATIVOS_QS }), 500).catch(() => []),
        cliente.listarIndicadores(montarParametrosIndicadores({ statuses: STATUS_CONCLUIDOS_ABERTOS_QS }), 150).catch(() => []),
        cliente.listarIndicadores(montarParametrosIndicadores({ statuses: STATUS_CONCLUIDOS_FECHADOS_QS }), 150).catch(() => []),
        typeof cliente.listarProjetos === 'function' ? cliente.listarProjetos().catch(() => []) : Promise.resolve([])
    ]);

    const pessoas = new Set(nomeAtual ? [nomeAtual] : []);
    const nomesProjetos = new Set();
    for (const ind of [...ativos, ...abertos, ...fechados]) {
        const responsavel = String(ind?.atribuido_para || '').trim();
        const projeto = String(ind?.projeto || '').trim();
        if (responsavel) pessoas.add(responsavel);
        if (projeto) nomesProjetos.add(projeto);
    }
    for (const projeto of projetos || []) {
        const nomeProjeto = String(projeto?.name || '').trim();
        if (nomeProjeto && Number(projeto?.id) !== redmine.PROJECT_QS_ID) nomesProjetos.add(nomeProjeto);
    }

    const ordenar = lista => lista
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));

    return {
        pessoas: ordenar([...pessoas]),
        projetos: ordenar([...nomesProjetos])
    };
}

function resumirEstado(estado, dados = null) {
    const prefs = preferencias.obterValores();
    const tarefas = dados?.tarefas || [];
    const naoLidas = (estado.notificacoes || []).filter(n => !n.lida).length;
    const ativasSnapshot = Object.values(estado.snapshot || {});
    const noQsAgora = dados
        ? tarefas.filter(t => ehStatusAtivoQs(t.classificacao)).length
        : ativasSnapshot.filter(t => ehStatusAtivoQs(t.classificacao)).length;
    const emTesteAgora = dados
        ? tarefas.filter(t => t.classificacao === 'em_teste').length
        : ativasSnapshot.filter(t => t.classificacao === 'em_teste').length;

    return {
        usuario: dados?.usuario || estado.usuario || null,
        naoLidas,
        noQsAgora,
        emTesteAgora,
        observadas: estado.observadas || [],
        notificacoes: estado.notificacoes || [],
        ultimaVerificacao: estado.ultimaVerificacao,
        monitorAtivo: Boolean(prefs.qsMonitorAtivo),
        notificarInicio: Boolean(prefs.qsNotificarInicio),
        notificacaoNavegador: Boolean(prefs.qsNotificacaoNavegador),
        intervaloMinutos: Number(prefs.qsIntervaloMinutos) || 2
    };
}

async function verificarAgora({ forcar = true, cliente = redmine, caminhoEstado = ESTADO_PATH, filtro = null } = {}) {
    const filtroNormalizado = normalizarFiltro(filtro);

    if (filtroNormalizado.escopo !== 'meu') {
        const agora = new Date();
        const estadoAtual = lerEstado(caminhoEstado);
        const coletado = await coletarTarefasQs(cliente, {
            observadas: estadoAtual.observadas,
            agora,
            filtro: filtroNormalizado
        });
        return {
            ...resumirEstado(estadoAtual, coletado),
            tarefas: coletado.tarefas,
            aguardandoEnvio: coletado.aguardandoEnvio,
            novasNotificacoes: [],
            filtro: filtroNormalizado
        };
    }

    if (verificacaoEmAndamento && cliente === redmine && caminhoEstado === ESTADO_PATH) {
        return verificacaoEmAndamento;
    }

    const executar = async () => {
        const agora = new Date();
        const estadoAtual = lerEstado(caminhoEstado);
        const prefs = preferencias.obterValores();

        const coletado = await coletarTarefasQs(cliente, {
            observadas: estadoAtual.observadas,
            agora,
            filtro: filtroNormalizado
        });

        const { novoSnapshot, novasNotificacoes } = detectarMudancas(
            estadoAtual,
            coletado.tarefas,
            { notificarInicio: prefs.qsNotificarInicio, agora }
        );

        const notificacoesAtualizadas = [
            ...novasNotificacoes,
            ...(estadoAtual.notificacoes || [])
        ].slice(0, MAX_NOTIFICACOES);

        const novoEstado = salvarEstado({
            inicializado: true,
            ultimaVerificacao: agora.toISOString(),
            usuario: coletado.usuario,
            observadas: estadoAtual.observadas,
            snapshot: novoSnapshot,
            notificacoes: notificacoesAtualizadas
        }, caminhoEstado);

        const payload = {
            ...resumirEstado(novoEstado, coletado),
            tarefas: coletado.tarefas,
            aguardandoEnvio: coletado.aguardandoEnvio,
            novasNotificacoes
        };

        if (cliente === redmine && caminhoEstado === ESTADO_PATH) {
            cacheDados = payload;
            cacheEm = Date.now();
        }

        if (novasNotificacoes.length > 0) {
            logger('INFO', `[QS] ${novasNotificacoes.length} nova(s) notificação(ões) de teste detectada(s).`);
            for (const notif of novasNotificacoes) {
                emitirEvento('notificacao', notif);
            }
        }
        emitirEvento('atualizacao', resumirEstado(novoEstado, coletado));

        return payload;
    };

    if (cliente === redmine && caminhoEstado === ESTADO_PATH) {
        if (!forcar && cacheDados && (Date.now() - cacheEm) < TTL_CACHE_MS) {
            const estadoAtual = lerEstado(caminhoEstado);
            return {
                ...cacheDados,
                ...resumirEstado(estadoAtual, cacheDados),
                novasNotificacoes: []
            };
        }
        verificacaoEmAndamento = executar().finally(() => {
            verificacaoEmAndamento = null;
        });
        return verificacaoEmAndamento;
    }

    return executar();
}

function obterResumoNotificacoes(caminhoEstado = ESTADO_PATH) {
    const estado = lerEstado(caminhoEstado);
    return resumirEstado(estado, cacheDados);
}

function marcarNotificacoesComoLidas({ id = null, todas = false } = {}, caminhoEstado = ESTADO_PATH) {
    const estado = lerEstado(caminhoEstado);
    let alteradas = 0;

    for (const notif of estado.notificacoes) {
        if (todas || (id && notif.id === id)) {
            if (!notif.lida) {
                notif.lida = true;
                alteradas++;
            }
        }
    }

    const salvo = salvarEstado(estado, caminhoEstado);
    const resumo = resumirEstado(salvo, cacheDados);
    if (cacheDados) {
        cacheDados = { ...cacheDados, ...resumo };
    }
    emitirEvento('atualizacao', resumo);
    return { ...resumo, alteradas };
}

function limparNotificacoes({ id = null } = {}, caminhoEstado = ESTADO_PATH) {
    const estado = lerEstado(caminhoEstado);
    estado.notificacoes = id
        ? estado.notificacoes.filter(n => n.id !== id)
        : [];
    const salvo = salvarEstado(estado, caminhoEstado);
    const resumo = resumirEstado(salvo, cacheDados);
    if (cacheDados) {
        cacheDados = { ...cacheDados, ...resumo };
    }
    emitirEvento('atualizacao', resumo);
    return resumo;
}

async function adicionarObservada(rawTaskId, { cliente = redmine, caminhoEstado = ESTADO_PATH } = {}) {
    const id = Number(String(rawTaskId || '').replace(/\D/g, ''));
    if (!Number.isInteger(id) || id <= 0) {
        throw new Error('Informe um número de tarefa válido (ex.: 96332 ou 96897).');
    }

    // Valida existencia no Redmine antes de salvar
    await cliente.obterIssue(id);

    const estado = lerEstado(caminhoEstado);
    if (!estado.observadas.includes(id)) {
        estado.observadas.push(id);
        salvarEstado(estado, caminhoEstado);
    }

    cacheEm = 0;
    return verificarAgora({ forcar: true, cliente, caminhoEstado });
}

async function removerObservada(rawTaskId, { cliente = redmine, caminhoEstado = ESTADO_PATH } = {}) {
    const id = Number(String(rawTaskId || '').replace(/\D/g, ''));
    if (!Number.isInteger(id) || id <= 0) {
        throw new Error('Número de tarefa inválido.');
    }

    const estado = lerEstado(caminhoEstado);
    estado.observadas = estado.observadas.filter(item => item !== id);
    salvarEstado(estado, caminhoEstado);
    cacheEm = 0;

    return verificarAgora({ forcar: true, cliente, caminhoEstado });
}

function emitirNotificacaoTeste(caminhoEstado = ESTADO_PATH) {
    const estado = lerEstado(caminhoEstado);
    const exemplo = cacheDados?.tarefas?.[0] || null;
    const agoraIso = new Date().toISOString();

    const notif = {
        id: `qs-teste-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        tipo: 'aprovada',
        titulo: exemplo
            ? `[Teste] QS aprovou ${exemplo.devId ? `T#${exemplo.devId}` : `QS #${exemplo.qsId}`}`
            : '[Teste] QS aprovou tarefa acompanhada',
        mensagem: exemplo
            ? `${resumirTexto(exemplo.assunto, 100)} · Simulação de alerta de conclusão de teste.`
            : 'Seus alertas de conclusão de testes do QS estão funcionando corretamente!',
        resumoResultado: 'Notificação de teste disparada manualmente para confirmar os alertas no workspace e no Windows.',
        categoriaNok: '',
        devId: exemplo?.devId || null,
        qsId: exemplo?.qsId || null,
        assunto: exemplo?.assunto || 'Notificação de teste do monitor QS',
        sistema: exemplo?.sistema || 'Sky',
        statusAnterior: exemplo?.statusQs || 'Em andamento',
        statusNovo: 'Teste OK',
        responsavelQs: 'Simulação',
        urlQs: exemplo?.urlQs || '',
        urlDev: exemplo?.urlDev || '',
        criadaEm: agoraIso,
        lida: false,
        teste: true
    };

    estado.notificacoes = [notif, ...(estado.notificacoes || [])].slice(0, MAX_NOTIFICACOES);
    const salvo = salvarEstado(estado, caminhoEstado);
    const resumo = resumirEstado(salvo, cacheDados);
    if (cacheDados) {
        cacheDados = { ...cacheDados, ...resumo };
    }

    emitirEvento('notificacao', notif);
    emitirEvento('atualizacao', resumo);
    return { notificacao: notif, ...resumo };
}

function limparCache() {
    cacheDados = null;
    cacheEm = 0;
    usuarioCache = null;
}

function pararAgendador() {
    if (timerAgendador) {
        clearInterval(timerAgendador);
        timerAgendador = null;
    }
}

function iniciarAgendador({ executarInicial = true } = {}) {
    pararAgendador();
    const prefs = preferencias.obterValores();
    if (!prefs.qsMonitorAtivo) {
        logger('INFO', '[QS] Monitoramento automático pausado nas preferências.');
        return;
    }

    const intervaloMin = Math.max(1, Math.min(Number(prefs.qsIntervaloMinutos) || 2, 30));
    const intervaloMs = intervaloMin * 60 * 1000;

    const rodarSeguro = () => {
        const config = mergePendentes.lerConfigRedmine();
        if (!config.apiKey) return;
        verificarAgora({ forcar: true }).catch(erro => {
            logger('WARN', `[QS] Falha na verificação automática: ${erro.message}`);
        });
    };

    if (executarInicial) {
        setTimeout(rodarSeguro, 2500).unref?.();
    }

    timerAgendador = setInterval(rodarSeguro, intervaloMs);
    timerAgendador.unref?.();
    logger('INFO', `[QS] Monitoramento automático ativo (verificação a cada ${intervaloMin} min).`);
}

function reconfigurarAgendador() {
    iniciarAgendador({ executarInicial: false });
}

module.exports = {
    ESTADO_PATH,
    definirLogger,
    registrarOuvinte,
    classificarStatusQs,
    ehStatusAtivoQs,
    ehStatusFinalizadoQs,
    extrairSistema,
    resumirTexto,
    normalizarFiltro,
    montarParametrosIndicadores,
    detectarMudancas,
    coletarTarefasQs,
    obterOpcoesFiltro,
    verificarAgora,
    obterResumoNotificacoes,
    marcarNotificacoesComoLidas,
    limparNotificacoes,
    adicionarObservada,
    removerObservada,
    emitirNotificacaoTeste,
    limparCache,
    iniciarAgendador,
    reconfigurarAgendador,
    pararAgendador
};
