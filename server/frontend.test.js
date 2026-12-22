const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, requestInterceptor, VirtualConsole } = require('jsdom');

const publicDir = path.join(__dirname, 'public');
const longSubject = 'Financeiro — Movimentação financeira com um título longo que deve aparecer integralmente, incluindo o final da descrição.';
const hojeIso = new Date().toLocaleDateString('en-CA');
const ontemDate = new Date();
ontemDate.setDate(ontemDate.getDate() - 1);
const ontemIso = ontemDate.toLocaleDateString('en-CA');

const task = { id: 93555, assunto: longSubject, sprint: '2026-23 (03/11 a 14/11)', projeto: 'Equipe Financeiro', status: 'Em andamento', horasHoje: 3.6, horasEstimadas: 8, horasGastas: 12, url: 'https://redmine.example/issues/93555' };
const preferences = { secoes: [{ id: 'exibicao', titulo: 'Exibição', configuracoes: [{ id: 'exibirFimDeSemana', titulo: 'Exibir sábado e domingo', descricao: 'Mostrar fins de semana', valor: true }] }] };
const revision = { revisao: 12345, mensagem: 'Correção <script>indesejado</script>', data: '2026-11-11T10:00:00Z', autor: 'dev', mesclada: false, subpastas: [] };
const revision2 = { revisao: 12399, mensagem: 'Ajuste boletos', data: '2026-11-15T12:00:00Z', autor: 'ana', mesclada: false, subpastas: [] };
const branch = { chave: 'branch-93555', taskId: 93555, sistema: 'financeiro', pastaBranch: '2026/11/T93555', versao: '2026.11', branchUrl: 'https://svn.example/branch', tarefa: { ...task, responsavel: 'Dev', versaoTeste: '2026.11.1' }, status: 'pendente', revisoes: [revision], pendentes: [revision], ultimaRevisao: revision, diasUltimaRevisao: 0 };
const branch2 = { chave: 'branch-81000', taskId: 81000, sistema: 'skyboletos', pastaBranch: '2026/11/T81000', versao: '2026.11', branchUrl: 'https://svn.example/branch-81000', tarefa: { ...task, id: 81000, assunto: 'Boleto bancário', responsavel: 'Ana', status: 'Resolvida', versaoTeste: '2026.11.2' }, status: 'pendente', revisoes: [revision2, revision], pendentes: [revision2, revision], ultimaRevisao: revision2, diasUltimaRevisao: 2 };

const qsTaskAtiva = {
  chave: 'qs:96897',
  qsId: 96897,
  devId: 96332,
  assunto: 'SkyAtendimento - Migracao e modernizacao para o Delphi 10.2 Tokyo',
  projeto: 'Equipe Financeiro',
  sistema: 'SkyAtendimento',
  statusQs: 'Nova',
  classificacao: 'aguardando',
  responsavelQs: '',
  sprintQs: 'Tarefas para testar',
  progressoQs: 0,
  versaoTeste: '2026.10.21.100',
  diasNoQs: 55,
  atualizadoEm: '2026-12-10T11:55:33Z',
  urlQs: 'https://redmine.example/issues/96897',
  urlDev: 'https://redmine.example/issues/96332',
  observadaManual: false
};
const qsTaskConcluida = {
  chave: 'qs:95682',
  qsId: 95682,
  devId: 94907,
  assunto: 'Financeiro - Procedures totalizadoras',
  projeto: 'Equipe Financeiro',
  sistema: 'Financeiro',
  statusQs: 'Teste OK',
  classificacao: 'aprovada',
  responsavelQs: 'Diego Caetano',
  sprintQs: '2026-19',
  progressoQs: 100,
  versaoTeste: '2026.08.10.100',
  resultadoOk: 'Cenários validados com sucesso.',
  resultadoNok: '',
  categoriaNok: '',
  dataResolvidaQs: '2026-09-21T12:25:49Z',
  atualizadoEm: '2026-09-21T12:25:49Z',
  urlQs: 'https://redmine.example/issues/95682',
  urlDev: 'https://redmine.example/issues/94907',
  observadaManual: false
};
const qsNotifFake = {
  id: 'qs-notif-1',
  tipo: 'aprovada',
  titulo: 'QS aprovou T#94907 (Teste OK)',
  mensagem: 'Financeiro - Procedures totalizadoras · Teste OK por Diego Caetano.',
  resumoResultado: 'Cenários validados com sucesso.',
  devId: 94907,
  qsId: 95682,
  statusAnterior: 'Em andamento',
  statusNovo: 'Teste OK',
  urlQs: 'https://redmine.example/issues/95682',
  urlDev: 'https://redmine.example/issues/94907',
  criadaEm: '2026-12-15T14:00:00Z',
  lida: false
};
const qsDadosDefault = {
  success: true,
  usuario: { id: 130, nome: 'Willian Oliveira' },
  tarefas: [qsTaskAtiva, qsTaskConcluida],
  aguardandoEnvio: [],
  notificacoes: [qsNotifFake],
  naoLidas: 1,
  noQsAgora: 1,
  emTesteAgora: 0,
  observadas: [],
  ultimaVerificacao: '2026-12-15T14:30:00Z',
  monitorAtivo: true,
  notificarInicio: false,
  notificacaoNavegador: true,
  intervaloMinutos: 2,
  novasNotificacoes: []
};

const cronoEstadoPadrao = {
  success: true,
  agora: '2026-12-22T21:15:00.000Z',
  ativa: null,
  ultimaTarefa: { taskId: 93555, assunto: longSubject, projeto: 'Equipe Financeiro', tracker: 'Defeito', sprint: '2026-23 (03/11 a 14/11)', atividadeId: 9, data: hojeIso },
  pendentesOffline: 0,
  totalHorasSalvasHoje: 3.6,
  totalHorasHojeEfetivo: 3.6,
  metaDiaria: 7,
  jornada: {
    hojeIso,
    ehDiaUtil: true,
    fase: 'apos_expediente',
    emTurno: false,
    temIntervalo: true,
    turnoAtual: null,
    proximoTurno: null,
    expediente: { manhaInicio: '08:30', manhaFim: '12:00', tardeInicio: '13:30', tardeFim: '18:00' },
    gravandoAgora: false,
    pausadoAgora: false,
    encerradoHoje: false,
    silenciado: false,
    silenciadoAte: null,
    emLimbo: false,
    emLimboAtivo: false,
    emLimboSilenciado: false,
    limboDesde: null,
    segundosSemRegistro: 0,
    minutosSemRegistro: 0
  },
  preferencias: {
    alertaLimbo: true,
    notificacaoWindows: true,
    alertaSonoro: false,
    toleranciaLimboMin: 3,
    intervaloAlertaLimboMin: 10,
    autoFinalizarTurno: true,
    autoIniciarTurno: false,
    autoSaveMinutos: 10,
    sincronizarStatusRedmine: true
  }
};

const routes = {
  '/config-redmine': { configurado: true, url: 'https://redmine.example' },
  '/preferencias': preferences,
  '/projetos': { success: true, projetos: [{ chave: 'financeiro', branch: 'Financeiro', tag: 'financeiro', padrao: true }] },
  '/cronometro/estado': cronoEstadoPadrao,
  '/cronometro/iniciar': { ...cronoEstadoPadrao, ativa: { taskId: 93555, assunto: longSubject, projeto: 'Equipe Financeiro', tracker: 'Defeito', sprint: '2026-23 (03/11 a 14/11)', atividadeId: 9, comentario: '', pausado: false, segundosTotaisSessao: 120, segundosNaoSalvos: 120, horasJaSalvasHojeTarefa: 3.6, horasHojeTarefaEfetiva: 3.63 }, jornada: { ...cronoEstadoPadrao.jornada, fase: 'turno_manha', emTurno: true, gravandoAgora: true } },
  '/cronometro/pausar': { ...cronoEstadoPadrao, ativa: { taskId: 93555, assunto: longSubject, pausado: true, segundosTotaisSessao: 120 } },
  '/cronometro/retomar': { ...cronoEstadoPadrao, ativa: { taskId: 93555, assunto: longSubject, pausado: false, segundosTotaisSessao: 120 } },
  '/cronometro/parar': cronoEstadoPadrao,
  '/cronometro/salvar-agora': cronoEstadoPadrao,
  '/cronometro/sessao': cronoEstadoPadrao,
  '/cronometro/silenciar': { ...cronoEstadoPadrao, jornada: { ...cronoEstadoPadrao.jornada, emLimbo: true, emLimboAtivo: false, emLimboSilenciado: true, silenciado: true, silenciadoAte: '2026-12-22T12:00:00.000Z' } },
  '/cronometro/testar-alerta': { success: true, alerta: { tipo: 'limbo', titulo: 'Teste Limbo', mensagem: 'Simulação' } },
  '/qs/notificacoes': { success: true, naoLidas: 1, noQsAgora: 1, emTesteAgora: 0, notificacoes: [qsNotifFake], notificacaoNavegador: true, ultimaVerificacao: '2026-12-15T14:30:00Z', monitorAtivo: true },
  '/qs/dados': qsDadosDefault,
  '/qs/verificar': qsDadosDefault,
  '/qs/filtros': { success: true, pessoas: ['Jones Rosa', 'Willian Oliveira'], projetos: ['Equipe Financeiro', 'Equipe Imóveis'] },
  '/qs/notificacoes/ler': { success: true, naoLidas: 0, noQsAgora: 1, emTesteAgora: 0, notificacoes: [{ ...qsNotifFake, lida: true }] },
  '/qs/notificacoes/limpar': { success: true, naoLidas: 0, notificacoes: [] },
  '/qs/observar': { ...qsDadosDefault, observadas: [96332] },
  '/qs/testar-notificacao': { success: true, notificacao: qsNotifFake, naoLidas: 2, notificacoes: [qsNotifFake] },
  '/minhas-tarefas/dados': { tarefas: [task], dias: [{ dia: '2026-11-11', horas: 3.6 }, { dia: '2026-11-10', horas: 7.5 }], totalHoje: 3.6, atividades: [{ id: 9, nome: 'Desenvolvimento', padrao: true }] },
  '/minhas-tarefas/visao-semanal': { semana: { totalSemana: 35, metaSemana: 35, dias: [{ nome: 'Segunda', dataIso: '2026-11-09', diaCurto: '09/11', horas: 7, atingiuMeta: true }, { nome: 'Terça', dataIso: '2026-11-10', diaCurto: '10/11', horas: 7, atingiuMeta: true }, { nome: 'Quarta', dataIso: '2026-11-11', diaCurto: '11/11', horas: 7, atingiuMeta: true }, { nome: 'Quinta', dataIso: '2026-11-12', diaCurto: '12/11', horas: 7, atingiuMeta: true }, { nome: 'Sexta', dataIso: '2026-11-13', diaCurto: '13/11', horas: 7, atingiuMeta: true }] }, sprint: { sprint: 'Sprint 2026.11', totalHoras: 35 } },
  '/minhas-tarefas/heatmap': { success: true, heatmap: [{ dia: hojeIso, horas: 3.6 }, { dia: ontemIso, horas: 7.5 }] },
  '/minhas-tarefas/sprints': {
    success: true,
    sprints: [
      { nome: '2026-23 (09/11 a 20/11)', codigo: '2026-23', inicio: '2026-11-09', fim: '2026-11-20', status: 'open', atual: true, totalHoras: 35, diasUteis: 10, metaHoras: 70, diasComRegistro: 5, percentual: 50, diferencaHoras: -35 },
      { nome: '2026-22 (26/10 a 06/11)', codigo: '2026-22', inicio: '2026-10-26', fim: '2026-11-06', status: 'closed', atual: false, totalHoras: 71.5, diasUteis: 10, metaHoras: 70, diasComRegistro: 10, percentual: 102, diferencaHoras: 1.5 }
    ]
  },
  '/atividades-tempo': { atividades: [{ id: 9, nome: 'Desenvolvimento', padrao: true }] },
  '/tarefa/93555/dados': { tarefa: task, branch: { encontrada: true, url: 'https://svn.example/branches/T93555' }, fluxo: [task] },
  '/merge-pendentes': { branches: [branch], responsaveis: ['Dev'], redmine: { configurado: true }, geradoEm: '2026-11-11T15:00:00Z' },
  '/branch-log': { success: true, commits: [{ revision: '12345', author: 'dev', date: '2026-11-11T10:00:00Z', message: 'Correção' }] },
  '/branch-diff': { success: true, branchUrl: branch.branchUrl, trunkUrl: 'https://svn.example/trunk', arquivos: [{ caminho: 'Financeiro/A.pas', situacao: 'modificado', tipo: 'file' }, { caminho: 'Financeiro/B.pas', situacao: 'adicionado', tipo: 'file' }] },
  '/branch-diff/arquivo': { success: true, binario: false, diff: 'Index: A.pas\n===================================================================\n--- A.pas (trunk)\n+++ A.pas (branch)\n@@ -1,2 +1,3 @@\n context\n-old value\n+new <script>text</script>\n+extra line\n' },
  '/time-entries': { lancamentos: [{ id: 1, taskId: 93555, assunto: longSubject, urlTarefa: task.url, atividade: 'Desenvolvimento', comentario: 'Análise e implementação completas', horas: 3.6, data: '2026-11-11', atividadeId: 9 }], atividades: [{ id: 9, nome: 'Desenvolvimento', padrao: true }] },
  '/logs/dados': { logs: ['[10:00:00] [INFO] SVN consulta concluída', '[10:01:00] [ERROR] Redmine indisponível'] }
};

const flush = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));

async function open(t, name, options = {}) {
  const errors = [];
  const requests = [];
  const copied = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error.message));
  let systemListener;

  const routeOverrides = options.routes || {};
  const initialPath = name === 'tarefa' ? '/tarefa/93555' : '/' + name;

  const dom = new JSDOM(fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8'), {
    url: 'http://localhost:3000' + initialPath,
    resources: {
      interceptors: [
        requestInterceptor(request => {
          const pathname = new URL(request.url).pathname.replace(/^\/+/, '');
          const filePath = path.join(publicDir, pathname);
          if (pathname.endsWith('.js') && fs.existsSync(filePath)) {
            return new Response(fs.readFileSync(filePath, 'utf8'), {
              headers: { 'Content-Type': 'application/javascript; charset=utf-8' }
            });
          }
          return new Response('', {
            headers: { 'Content-Type': pathname.endsWith('.css') ? 'text/css' : 'text/plain' }
          });
        })
      ]
    },
    runScripts: 'dangerously',
    virtualConsole,
    beforeParse(window) {
      if (options.savedTheme) window.localStorage.setItem('sky-interface-theme', options.savedTheme);
      window.matchMedia = () => ({ matches: !!options.systemDark, addEventListener: (_, fn) => { systemListener = fn; } });
      window.scrollTo = () => {};
      window.fetch = async (url, init = {}) => {
        const fullUrl = new URL(url, 'http://localhost:3000');
        const pathname = fullUrl.pathname;
        if (pathname.startsWith('/views/') && pathname.endsWith('.html')) {
          const viewPath = path.join(publicDir, pathname.replace(/^\/+/, ''));
          if (!fs.existsSync(viewPath)) return { ok: false, status: 404, text: async () => '' };
          return { ok: true, status: 200, text: async () => fs.readFileSync(viewPath, 'utf8') };
        }
        requests.push({ url: String(url), pathname, search: fullUrl.search, method: init.method || 'GET', body: init.body });
        if (options.fail === pathname) {
          return { ok: false, status: 503, json: async () => ({ error: 'Serviço temporariamente indisponível' }) };
        }
        const table = Object.hasOwn(routeOverrides, pathname) ? routeOverrides : routes;
        if (!Object.hasOwn(table, pathname)) throw new Error('API inesperada no teste: ' + pathname);
        return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(table[pathname])) };
      };
      Object.defineProperty(window.navigator, 'clipboard', {
        value: { writeText: async texto => { copied.push(texto); } }
      });
      window.addEventListener('error', event => errors.push(event.error?.message || event.message));
    }
  });

  t.after(() => dom.window.close());
  await new Promise(resolve => dom.window.addEventListener('load', resolve, { once: true }));
  await flush(60);
  assert.deepEqual(errors, [], 'Página deve carregar sem erros JavaScript');
  return {
    dom,
    window: dom.window,
    document: dom.window.document,
    errors,
    requests,
    copied,
    systemChange: dark => systemListener?.({ matches: dark })
  };
}

for (const name of ['pendentes', 'minhas-tarefas', 'qs', 'tarefa', 'config', 'logs']) {
  test(name + ': inicializa navegação SPA, mantém IDs únicos e alterna temas', async t => {
    const { document, window, errors } = await open(t, name);
    const ids = [...document.querySelectorAll('[id]')].map(el => el.id);
    assert.equal(ids.length, new Set(ids).size, 'IDs não podem se repetir');
    assert.equal(document.querySelectorAll('.nav-links a[aria-current="page"]').length, 1);
    assert.equal(document.documentElement.dataset.theme, 'light');
    const toggle = document.getElementById('theme-toggle');
    toggle.click();
    assert.equal(document.documentElement.dataset.theme, 'dark');
    assert.equal(window.localStorage.getItem('sky-interface-theme'), 'dark');
    assert.equal(toggle.getAttribute('aria-pressed'), 'true');
    assert.match(toggle.textContent, /Modo claro/);
    toggle.click();
    assert.equal(document.documentElement.dataset.theme, 'light');
    assert.equal(window.localStorage.getItem('sky-interface-theme'), 'light');
    assert.deepEqual(errors, []);
  });
}

test('SPA: navega entre todas as telas sem erros, atualiza menu ativo e desmonta timers', async t => {
  const { document, window, errors } = await open(t, 'pendentes');
  assert.ok(document.body.classList.contains('page-pendentes'));
  assert.equal(document.getElementById('bread-label').textContent, 'Pendentes de merge');

  // Navega para Minhas tarefas clicando no link da sidebar
  document.querySelector('.nav-links a[href="/minhas-tarefas"]').click();
  await flush(60);
  assert.equal(window.location.pathname, '/minhas-tarefas');
  assert.ok(document.body.classList.contains('page-minhas-tarefas'));
  assert.equal(document.getElementById('bread-label').textContent, 'Minhas tarefas');
  assert.equal(document.querySelector('.nav-links a[aria-current="page"]').getAttribute('href'), '/minhas-tarefas');
  assert.equal(document.getElementById('total-tarefas').textContent, '1');

  // Navega para Detalhes da tarefa clicando no link da tarefa
  document.querySelector('.task-link').click();
  await flush(60);
  assert.equal(window.location.pathname, '/tarefa/93555');
  assert.ok(document.body.classList.contains('page-task'));
  assert.match(document.getElementById('titulo').textContent, /T#93555/);

  // Navega para Configurações e Logs e volta para Pendentes (re-montagem sem colisão de scripts)
  document.querySelector('.nav-links a[href="/config"]').click();
  await flush(60);
  assert.equal(window.location.pathname, '/config');
  assert.ok(document.body.classList.contains('page-config'));
  assert.equal(document.querySelectorAll('main').length, 1, 'Não deve haver <main> aninhado');

  document.querySelector('.nav-links a[href="/logs"]').click();
  await flush(60);
  assert.equal(window.location.pathname, '/logs');
  assert.match(document.getElementById('logs').textContent, /SVN consulta concluída/);

  document.querySelector('.nav-links a[href="/pendentes"]').click();
  await flush(60);
  assert.equal(window.location.pathname, '/pendentes');
  assert.equal(document.getElementById('total-resultados').textContent, '1');
  assert.deepEqual(errors, []);
});

test('tema segue o sistema e respeita a preferência salva', async t => {
  const system = await open(t, 'config', { systemDark: true });
  assert.equal(system.document.documentElement.dataset.theme, 'dark');
  system.systemChange(false);
  assert.equal(system.document.documentElement.dataset.theme, 'light');
  const saved = await open(t, 'config', { systemDark: true, savedTheme: 'light' });
  assert.equal(saved.document.documentElement.dataset.theme, 'light');
  saved.systemChange(true);
  assert.equal(saved.document.documentElement.dataset.theme, 'light');
  const dark = await open(t, 'logs', { savedTheme: 'dark' });
  assert.equal(dark.document.documentElement.dataset.theme, 'dark');
});

test('tarefas: resumo, meta, heatmap carregam; busca funciona; histórico preserva todas as colunas', async t => {
  const { document, window, requests, errors } = await open(t, 'minhas-tarefas');
  assert.equal(document.getElementById('total-tarefas').textContent, '1');
  assert.equal(document.getElementById('meta-horas').textContent, '3,60h');
  assert.equal(document.getElementById('meta-progresso').value, 3.6);
  assert.equal(document.querySelectorAll('#resumo .chip').length, 4);
  assert.equal(document.querySelector('.task-subject').textContent, longSubject);

  // Verifica histórico de sprints carregado e seletor de quantidade
  const linhasSprints = document.querySelectorAll('#sprints-wrapper tbody tr');
  assert.equal(linhasSprints.length, 2);
  assert.ok(linhasSprints[0].classList.contains('sprint-row-atual'));
  assert.match(linhasSprints[0].textContent, /2026-23/);
  assert.match(linhasSprints[0].textContent, /Atual/);
  assert.match(linhasSprints[1].textContent, /2026-22/);
  assert.match(linhasSprints[1].textContent, /71,50h/);
  assert.match(document.getElementById('sprints-summary').textContent, /106,50h/);

  const limiteSprints = document.getElementById('sprints-limite');
  limiteSprints.value = '12';
  limiteSprints.dispatchEvent(new window.Event('change'));
  await flush(40);
  assert.ok(requests.some(r => r.pathname === '/minhas-tarefas/sprints' && r.search === '?limite=12'));

  // Verifica heatmap carregado automaticamente com os dias corretos
  const celulaHoje = document.querySelector(`.heatmap-cell[data-dia="${hojeIso}"]`);
  const celulaOntem = document.querySelector(`.heatmap-cell[data-dia="${ontemIso}"]`);
  assert.ok(celulaHoje, 'Heatmap deve conter célula do dia de hoje');
  assert.ok(celulaHoje.classList.contains('nivel-2'), '3.6h deve ser nível 2');
  assert.ok(celulaOntem, 'Heatmap deve conter célula de ontem');
  assert.ok(celulaOntem.classList.contains('nivel-4'), '7.5h deve ser nível 4');
  assert.match(document.getElementById('heatmap-summary').textContent, /11,10h/);

  // Trocar período do heatmap dispara nova consulta
  const periodo = document.getElementById('heatmap-periodo');
  periodo.value = '30';
  periodo.dispatchEvent(new window.Event('change'));
  await flush(40);
  assert.ok(requests.some(r => r.pathname === '/minhas-tarefas/heatmap' && r.search === '?dias=30'));

  const filter = document.getElementById('filtro');
  filter.value = 'nada-corresponde';
  filter.dispatchEvent(new window.Event('input'));
  assert.equal(document.getElementById('total-tarefas').textContent, '0');
  assert.match(document.getElementById('corpo').textContent, /Nenhuma tarefa/);
  filter.value = '93555';
  filter.dispatchEvent(new window.Event('input'));
  assert.equal(document.getElementById('total-tarefas').textContent, '1');
  document.querySelector('[data-dia-toggle]').click();
  await flush();
  const entry = document.querySelector('.tabela-lancamentos');
  assert.ok(entry.closest('.history-panel'));
  assert.equal(entry.querySelectorAll('thead th').length, 5);
  assert.equal(entry.querySelectorAll('tbody tr:first-child td').length, 5);
  assert.match(entry.textContent, /Análise e implementação completas/);
  assert.match(entry.textContent, /Alterar/);
  assert.match(entry.textContent, /3,60h/);
  assert.deepEqual(errors, []);
});

test('lançamentos: edição abre diálogo acessível e Escape restaura o foco sem gravar', async t => {
  const { document, window, requests } = await open(t, 'minhas-tarefas');
  document.querySelector('[data-dia-toggle]').click();
  await flush();
  const edit = document.querySelector('[data-acao-dia="editar"]');
  edit.focus();
  edit.click();
  await flush();
  const modal = document.querySelector('[role="dialog"]');
  assert.ok(modal);
  assert.equal(modal.getAttribute('aria-modal'), 'true');
  assert.ok(document.querySelector('.pagina').hasAttribute('inert'));
  assert.match(modal.textContent, /Alterar lançamento/);
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await flush();
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(document.activeElement, edit);
  assert.ok(!requests.some(request => request.method !== 'GET'));
});

test('lançamentos: modal de lançamento possui opções de atividade válidas mesmo sem expandir dia', async t => {
  const { document, window, errors } = await open(t, 'minhas-tarefas');
  const btnCompletar = document.getElementById('btn-completar-meta');
  assert.ok(btnCompletar);
  btnCompletar.click();
  await flush();
  const modal = document.querySelector('[role="dialog"]');
  assert.ok(modal);
  const select = modal.querySelector('#lancamento-atividade');
  assert.ok(select);
  assert.ok(select.options.length > 0, 'Select de atividades deve conter opções');
  assert.equal(select.value, '9');
  assert.equal(select.options[0].textContent, 'Desenvolvimento');
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await flush();
  assert.deepEqual(errors, []);
});

test('pendentes: filtros, métricas, restauração, estado vazio e modal de merge fora de .pagina', async t => {
  const { document, window, errors } = await open(t, 'pendentes');
  assert.equal(document.getElementById('total-resultados').textContent, '1');
  assert.equal(document.querySelectorAll('#resumo .chip').length, 4);

  // Modal de merge deve ficar fora de .pagina para não ficar inert ao abrir
  const modalMerge = document.getElementById('modal-merge');
  assert.ok(modalMerge);
  assert.equal(document.querySelector('.pagina').contains(modalMerge), false);
  document.querySelector('[data-acao="merge"]').click();
  await flush();
  assert.ok(!modalMerge.classList.contains('oculto'));
  assert.ok(document.querySelector('.pagina').hasAttribute('inert'));
  assert.equal(modalMerge.hasAttribute('inert'), false);
  document.getElementById('merge-fechar').click();
  await flush();
  assert.ok(modalMerge.classList.contains('oculto'));

  const system = document.getElementById('filtro-sistema');
  system.value = 'skyboletos';
  system.dispatchEvent(new window.Event('change'));
  assert.equal(document.getElementById('total-resultados').textContent, '0');
  assert.ok(!document.getElementById('vazio').classList.contains('oculto'));

  // Botão limpar filtros do estado vazio funciona
  document.getElementById('btn-vazio-limpar').click();
  await flush();
  assert.equal(document.getElementById('total-resultados').textContent, '1');
  assert.equal(document.getElementById('filtro-sistema').value, 'todos');
  assert.deepEqual(errors, []);
});

test('pendentes: ordenação preserva linhas de detalhe e seleção em lote + CSV funcionam', async t => {
  const { document, window, copied, errors } = await open(t, 'pendentes', {
    routes: {
      '/merge-pendentes': {
        branches: [branch, branch2],
        responsaveis: ['Dev', 'Ana'],
        redmine: { configurado: true },
        geradoEm: '2026-11-11T15:00:00Z'
      }
    }
  });

  // Ordenar por Tarefa (asc: 81000 antes de 93555)
  const thTarefa = document.querySelector('th[data-sort="taskId"]');
  thTarefa.click();
  assert.equal(thTarefa.dataset.dir, 'asc');
  let linhas = [...document.querySelectorAll('#corpo tr.linha')];
  assert.equal(linhas[0].dataset.chave, 'branch-81000');
  assert.equal(linhas[1].dataset.chave, 'branch-93555');
  assert.equal(linhas[0].nextElementSibling.dataset.detalhe, 'branch-81000');

  // Inverter ordenação (desc: 93555 antes de 81000)
  thTarefa.click();
  assert.equal(thTarefa.dataset.dir, 'desc');
  linhas = [...document.querySelectorAll('#corpo tr.linha')];
  assert.equal(linhas[0].dataset.chave, 'branch-93555');
  assert.equal(linhas[0].nextElementSibling.dataset.detalhe, 'branch-93555');

  // Seleção em lote
  const barra = document.getElementById('acoes-lote');
  assert.ok(barra.classList.contains('oculto'));
  const marcarTodos = document.getElementById('marcar-todos');
  marcarTodos.checked = true;
  marcarTodos.dispatchEvent(new window.Event('change'));
  assert.ok(!barra.classList.contains('oculto'));
  assert.equal(document.getElementById('lote-contagem').textContent, '2 selecionadas');

  // Copiar URLs em lote
  document.getElementById('btn-lote-copiar-urls').click();
  await flush();
  assert.equal(copied.length, 1);
  assert.match(copied[0], /https:\/\/svn\.example\/branch/);
  assert.match(copied[0], /https:\/\/svn\.example\/branch-81000/);

  // Gerar CSV válido
  const csv = window.SkyLote.gerarCsvBranches([branch, branch2], { financeiro: 'Financeiro', skyboletos: 'Sky Boletos' });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /T#93555/);
  assert.match(csv, /T#81000/);
  assert.doesNotMatch(csv, /<script>/);

  // Limpar seleção
  document.getElementById('btn-lote-limpar').click();
  assert.ok(barra.classList.contains('oculto'));
  assert.deepEqual(errors, []);
});

test('pendentes: diff abre arquivo e alterna entre unificado e lado a lado sem interpretar conteúdo', async t => {
  const { document, window, errors } = await open(t, 'pendentes');
  document.querySelector('[data-acao="diff"]').click();
  await flush();
  await flush();
  const painel = document.querySelector('.diff-modal');
  assert.ok(painel);
  assert.equal(painel.getAttribute('role'), 'dialog');
  assert.equal(painel.getAttribute('aria-modal'), 'true');
  assert.ok(document.querySelector('.pagina').hasAttribute('inert'));
  assert.equal(painel.querySelectorAll('[data-diff-indice]').length, 2, painel.innerHTML);
  assert.match(painel.textContent, /Comparação com o trunk/);
  assert.match(painel.querySelector('.diff-conteudo').textContent, /new <script>text<\/script>/);
  assert.equal(painel.querySelector('.diff-conteudo script'), null);
  painel.querySelector('[data-diff-modo="lado-a-lado"]').click();
  assert.ok(painel.querySelector('.diff-linha-lados'));
  assert.match(painel.querySelector('.diff-lados').textContent, /old value/);
  assert.match(painel.querySelector('.diff-lados').textContent, /new <script>text<\/script>/);
  painel.querySelectorAll('[data-diff-indice]')[1].click();
  await flush();
  assert.match(painel.querySelector('[data-diff-titulo]').textContent, /Financeiro\/B\.pas/);
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await flush();
  assert.equal(document.querySelector('.diff-modal'), null);
  assert.ok(!document.querySelector('.pagina').hasAttribute('inert'));
  assert.deepEqual(errors, []);
});

test('atalhos (?): abre modal de atalhos e fecha com Escape restaurando foco', async t => {
  const { document, window, errors } = await open(t, 'pendentes');
  const botao = document.getElementById('btn-atualizar');
  botao.focus();
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: '?', bubbles: true }));
  await flush();
  const modal = document.getElementById('atalhos-overlay');
  assert.ok(modal, 'Modal de atalhos deve abrir com tecla ?');
  assert.match(modal.textContent, /Atalhos do teclado/);
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await flush();
  assert.equal(document.getElementById('atalhos-overlay'), null, 'Escape deve fechar o modal de atalhos');
  assert.equal(document.activeElement, botao);
  assert.deepEqual(errors, []);
});

test('notificações empilháveis: exibe mensagem e fecha ao clicar no botão', async t => {
  const { document, window, errors } = await open(t, 'pendentes');
  window.mostrarToast('Primeira notificação', 'ok');
  window.mostrarToast('Segunda notificação', 'erro');
  const itens = document.querySelectorAll('.notificacoes .notificacao');
  assert.equal(itens.length, 2);
  assert.equal(itens[1].getAttribute('role'), 'alert');
  itens[0].querySelector('.notificacao-fechar').click();
  await flush(300);
  assert.equal(document.querySelectorAll('.notificacoes .notificacao').length, 1);
  assert.deepEqual(errors, []);
});

test('logs: busca, pausa e cancelamento da limpeza não alteram o servidor', async t => {
  const { document, window, requests } = await open(t, 'logs');
  const filter = document.getElementById('filtro-logs');
  filter.value = 'ERROR';
  filter.dispatchEvent(new window.Event('input'));
  assert.match(document.getElementById('logs').textContent, /Redmine/);
  assert.doesNotMatch(document.getElementById('logs').textContent, /consulta concluída/);
  const auto = document.getElementById('logs-auto');
  auto.checked = false;
  auto.dispatchEvent(new window.Event('change'));
  assert.match(document.getElementById('logs-status').textContent, /pausada/);
  document.getElementById('limpar').click();
  await flush();
  assert.ok(document.querySelector('[role="dialog"]'));
  document.querySelector('.modal-footer [data-fechar]').click();
  await flush();
  assert.ok(!requests.some(request => request.method !== 'GET'));
});

test('configurações: alterar preferência habilita salvar sem gravar automaticamente', async t => {
  const { document, requests } = await open(t, 'config');
  const save = document.getElementById('salvar-preferencias');
  assert.equal(save.disabled, true);
  document.querySelector('[data-preferencia]').click();
  assert.equal(save.disabled, false);
  assert.match(document.getElementById('status-preferencias').textContent, /não salvas/);
  assert.ok(!requests.some(request => request.method !== 'GET'));
});

test('falha de API é exibida com mensagem útil', async t => {
  const { document } = await open(t, 'minhas-tarefas', { fail: '/minhas-tarefas/dados' });
  assert.match(document.getElementById('aviso').textContent, /temporariamente indisponível/);
  assert.doesNotMatch(document.getElementById('corpo').textContent, /Carregando/);
  assert.doesNotMatch(document.getElementById('dias').textContent, /Carregando/);
});

test('minhas-tarefas: abas alternam painéis com teclado/clique e pagina tarefas, histórico e sprints', async t => {
  const muitasTarefas = Array.from({ length: 14 }, (_, i) => ({
    ...task,
    id: 90000 + i,
    assunto: `Tarefa paginada ${i + 1}`,
    sprint: i < 7 ? '2026-23 (09/11 a 20/11)' : '2026-22 (26/10 a 06/11)'
  }));
  const muitosDias = Array.from({ length: 10 }, (_, i) => ({
    dia: `2026-11-${String(20 - i).padStart(2, '0')}`,
    horas: i % 2 === 0 ? 7 : 4
  }));
  const muitasSprints = Array.from({ length: 8 }, (_, i) => ({
    nome: `2026-${23 - i} (01/11 a 14/11)`,
    codigo: `2026-${23 - i}`,
    inicio: '2026-11-01',
    fim: '2026-11-14',
    status: i === 0 ? 'open' : 'closed',
    atual: i === 0,
    totalHoras: 70 - i,
    diasUteis: 10,
    metaHoras: 70,
    diasComRegistro: 10,
    percentual: 100 - i,
    diferencaHoras: -i
  }));

  const { document, window, errors } = await open(t, 'minhas-tarefas', {
    routes: {
      '/minhas-tarefas/dados': { tarefas: muitasTarefas, dias: muitosDias, totalHoje: 3.6, atividades: [{ id: 9, nome: 'Desenvolvimento', padrao: true }] },
      '/minhas-tarefas/sprints': { success: true, sprints: muitasSprints }
    }
  });

  // Aba Tarefas ativa inicialmente, paginada em 10 por página
  assert.equal(document.getElementById('tab-tarefas').getAttribute('aria-selected'), 'true');
  assert.ok(document.getElementById('painel-tab-tarefas').classList.contains('ativo'));
  assert.equal(document.querySelectorAll('#corpo tr[data-tarefa]').length, 10);
  assert.equal(document.getElementById('badge-tab-tarefas').textContent, '14');

  // Ir para página 2 de tarefas (restam 4 tarefas)
  document.querySelector('#paginacao-tarefas [data-pag-ir="2"]').click();
  assert.equal(document.querySelectorAll('#corpo tr[data-tarefa]').length, 4);

  // Filtrar por sprint volta para página 1 e exibe apenas as 7 da sprint 2026-22
  const filtroSprint = document.getElementById('filtro-sprint');
  filtroSprint.value = '2026-22 (26/10 a 06/11)';
  filtroSprint.dispatchEvent(new window.Event('change'));
  assert.equal(document.querySelectorAll('#corpo tr[data-tarefa]').length, 7);

  // Navegar para aba Histórico via clique e conferir paginação de 7 dias
  document.getElementById('tab-historico').click();
  assert.equal(document.getElementById('tab-historico').getAttribute('aria-selected'), 'true');
  assert.ok(document.getElementById('painel-tab-historico').classList.contains('ativo'));
  assert.ok(!document.getElementById('painel-tab-tarefas').classList.contains('ativo'));
  assert.equal(document.querySelectorAll('#dias tr.linha-dia').length, 7);
  document.querySelector('#paginacao-historico [data-pag-ir="2"]').click();
  assert.equal(document.querySelectorAll('#dias tr.linha-dia').length, 3);

  // Navegar para aba Sprints via teclado (ArrowRight 2x: historico -> semana -> sprints)
  const tabHistorico = document.getElementById('tab-historico');
  tabHistorico.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.ok(document.getElementById('painel-tab-semana').classList.contains('ativo'));
  document.getElementById('tab-semana').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.ok(document.getElementById('painel-tab-sprints').classList.contains('ativo'));
  assert.equal(document.querySelectorAll('#sprints-wrapper tbody tr').length, 6);
  document.querySelector('#paginacao-sprints [data-pag-ir="2"]').click();
  assert.equal(document.querySelectorAll('#sprints-wrapper tbody tr').length, 2);
  assert.deepEqual(errors, []);
});

test('pendentes: abas rápidas, filtros retráteis e paginação de branches funcionam corretamente', async t => {
  const muitasBranches = Array.from({ length: 13 }, (_, i) => ({
    ...branch,
    chave: `branch-${95000 + i}`,
    taskId: 95000 + i,
    status: i === 12 ? 'mesclado' : 'pendente',
    pendentes: i === 12 ? [] : [revision],
    tarefa: { ...task, id: 95000 + i, responsavel: 'Dev', fechada: i < 3, versaoTeste: i < 3 ? '2026.12.1' : '' }
  }));

  const { document, window, errors } = await open(t, 'pendentes', {
    routes: {
      '/merge-pendentes': {
        branches: muitasBranches,
        responsaveis: ['Dev'],
        redmine: { configurado: true },
        geradoEm: '2026-12-14T10:00:00Z'
      }
    }
  });

  // 12 pendentes (1 mesclada oculta), exibindo 10 na página 1
  assert.equal(document.getElementById('badge-tab-pendentes').textContent, '12');
  assert.equal(document.getElementById('badge-tab-prontas').textContent, '3');
  assert.equal(document.getElementById('badge-tab-todas').textContent, '13');
  assert.equal(document.querySelectorAll('#corpo tr.linha').length, 10);

  // Página 2 mostra as 2 restantes
  document.querySelector('#paginacao-pendentes [data-pag-ir="2"]').click();
  assert.equal(document.querySelectorAll('#corpo tr.linha').length, 2);

  // Aba Prontas p/ merge volta para página 1 e mostra 3
  document.getElementById('tab-pend-prontas').click();
  assert.equal(document.querySelectorAll('#corpo tr.linha').length, 3);
  assert.equal(document.getElementById('filtro-prontas').checked, true);

  // Aba Todas (c/ mescladas) inclui a mesclada (13 no total -> 10 na pág 1)
  document.getElementById('tab-pend-todas').click();
  assert.equal(document.getElementById('total-resultados').textContent, '13');
  assert.equal(document.querySelectorAll('#corpo tr.linha').length, 10);

  // Toggle de filtros avançados expande e recolhe
  const painelFiltros = document.getElementById('filtros-avancados');
  const btnToggle = document.getElementById('btn-toggle-filtros');
  assert.ok(painelFiltros.classList.contains('colapsado'));
  btnToggle.click();
  assert.ok(!painelFiltros.classList.contains('colapsado'));
  assert.equal(btnToggle.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(errors, []);
});

test('config, tarefa e logs: abas e paginação reduzem scroll em todas as telas', async t => {
  const projetos = Array.from({ length: 12 }, (_, i) => ({
    chave: `mod${i}`,
    branch: `Mod${i}`,
    tag: `mod${i}`,
    padrao: i === 0
  }));
  const cfg = await open(t, 'config', { routes: { '/projetos': { success: true, projetos } } });
  assert.ok(cfg.document.getElementById('painel-cfg-preferencias').classList.contains('ativo'));
  cfg.document.getElementById('tab-cfg-projetos').click();
  assert.ok(cfg.document.getElementById('painel-cfg-projetos').classList.contains('ativo'));
  assert.equal(cfg.document.querySelectorAll('#lista-projetos tr').length, 10);
  cfg.document.querySelector('#paginacao-projetos [data-pag-ir="2"]').click();
  assert.equal(cfg.document.querySelectorAll('#lista-projetos tr').length, 2);

  const fluxoGrande = Array.from({ length: 10 }, (_, i) => ({ ...task, id: 93555 + i, assunto: `Relacionada ${i}` }));
  const trf = await open(t, 'tarefa', {
    routes: { '/tarefa/93555/dados': { tarefa: task, branch: { encontrada: true, url: 'https://svn.example/b' }, fluxo: fluxoGrande } }
  });
  assert.ok(trf.document.getElementById('painel-tarefa-branch').classList.contains('ativo'));
  trf.document.getElementById('tab-tarefa-fluxo').click();
  assert.ok(trf.document.getElementById('painel-tarefa-fluxo').classList.contains('ativo'));
  assert.equal(trf.document.querySelectorAll('#fluxo tr').length, 8);
  trf.document.querySelector('#paginacao-fluxo [data-pag-ir="2"]').click();
  assert.equal(trf.document.querySelectorAll('#fluxo tr').length, 2);

  const linhasLog = Array.from({ length: 65 }, (_, i) => `[10:${String(i).padStart(2, '0')}:00] [${i % 5 === 0 ? 'ERROR' : 'INFO'}] Evento ${i + 1}`);
  const lg = await open(t, 'logs', { routes: { '/logs/dados': { logs: linhasLog } } });
  assert.equal(lg.document.getElementById('badge-log-todos').textContent, '65');
  assert.equal(lg.document.getElementById('badge-log-error').textContent, '13');
  // Página mais recente (pág 2 de 50 por página) mostra os 15 últimos eventos
  assert.equal(lg.document.getElementById('logs').textContent.split('\n').length, 15);
  lg.document.getElementById('tab-log-error').click();
  assert.equal(lg.document.getElementById('logs').textContent.split('\n').length, 13);
});

test('modo escuro: CSS protege linhas do histórico, sprints e botões contra fundo branco ilegível', () => {
  const tailwindCompilado = fs.readFileSync(path.join(publicDir, 'tailwind.css'), 'utf8');
  const tasksCss = fs.readFileSync(path.join(publicDir, 'css', 'tasks.css'), 'utf8');
  const buttonsCss = fs.readFileSync(path.join(publicDir, 'css', 'buttons.css'), 'utf8');
  const tablesCss = fs.readFileSync(path.join(publicDir, 'css', 'tables.css'), 'utf8');

  assert.doesNotMatch(tailwindCompilado, /\.linha-dia:hover td\{background-color:var\(--color-slate-50\)\}/);
  assert.doesNotMatch(tailwindCompilado, /\.linha-dia\.aberto td\{[^}]*var\(--color-slate-50\)/);
  assert.match(tasksCss, /html\[data-theme="dark"\]\s+\.linha-dia:hover\s*>\s*td/);
  assert.match(tasksCss, /html\[data-theme="dark"\]\s+\.linha-dia\.aberto\s*>\s*td/);
  assert.match(tasksCss, /html\[data-theme="dark"\]\s+\.sprint-row-atual:hover\s*>\s*td/);
  assert.match(buttonsCss, /html\[data-theme="dark"\]\s+\.button\.secondary:hover/);
  assert.match(tablesCss, /html\[data-theme="dark"\]\s+\.acao:hover/);
});

test('qs: exibe tarefas no QS, abre parecer concluído, sino na topbar e marca notificações lidas', async t => {
  const { document, window, requests, errors } = await open(t, 'qs');

  // KPIs e lista de tarefas no QS carregados
  assert.equal(document.getElementById('kpi-no-qs').textContent, '1');
  assert.equal(document.getElementById('kpi-aprovadas').textContent, '1');
  assert.equal(document.getElementById('badge-qs-ativas').textContent, '1');
  assert.match(document.getElementById('corpo-qs-ativas').textContent, /SkyAtendimento/);
  assert.match(document.getElementById('corpo-qs-ativas').textContent, /QS #96897/);

  // Sino na topbar mostra contador de não lidas e abre popover
  const badgeTopbar = document.getElementById('qsNotifBadge');
  assert.equal(badgeTopbar.textContent, '1');
  assert.ok(!badgeTopbar.classList.contains('oculto'));
  document.getElementById('qsNotifBtn').click();
  const popover = document.getElementById('qs-notif-popover');
  assert.ok(popover, 'Popover do sino deve abrir ao clicar');
  assert.match(popover.textContent, /QS aprovou T#94907/);

  // Aba Concluídas abre modal de parecer do QS
  document.getElementById('tab-qs-concluidas').click();
  assert.ok(document.getElementById('painel-qs-concluidas').classList.contains('ativo'));
  document.querySelector('[data-ver-parecer="qs:95682"]').click();
  const modal = document.querySelector('.modal-overlay');
  assert.ok(modal, 'Modal de parecer do QS deve abrir');
  assert.match(modal.textContent, /Cenários validados com sucesso/);
  modal.querySelector('[data-fechar]').click();

  // Aba Notificações marca todas como lidas
  document.getElementById('tab-qs-notificacoes').click();
  document.getElementById('btn-ler-todas-qs').click();
  await flush(40);
  assert.ok(requests.some(r => r.pathname === '/qs/notificacoes/ler' && r.method === 'POST'));
  assert.equal(document.getElementById('qsNotifBadge').classList.contains('oculto'), true);

  // Filtro de escopo: pessoas específicas e projeto
  document.getElementById('tab-qs-ativas').click();
  const escopo = document.getElementById('filtro-qs-escopo');
  escopo.value = 'pessoas';
  escopo.dispatchEvent(new window.Event('change', { bubbles: true }));
  await flush(60);
  assert.ok(requests.some(r => r.pathname === '/qs/filtros'));
  const opcaoPessoa = [...document.querySelectorAll('#campo-qs-pessoas input[type="checkbox"]')]
    .find(input => input.value === 'Jones Rosa');
  assert.ok(opcaoPessoa, 'Lista de pessoas do filtro deve ser exibida');
  opcaoPessoa.checked = true;
  opcaoPessoa.dispatchEvent(new window.Event('change', { bubbles: true }));
  await flush(60);
  assert.ok(requests.some(r => r.pathname === '/qs/dados'
    && r.search.includes('escopo=pessoas')
    && r.search.includes('pessoas=Jones+Rosa')));

  escopo.value = 'projeto';
  escopo.dispatchEvent(new window.Event('change', { bubbles: true }));
  await flush(60);
  const selectProjeto = document.getElementById('filtro-qs-projeto');
  assert.equal(selectProjeto.classList.contains('oculto'), false);
  selectProjeto.value = 'Equipe Imóveis';
  selectProjeto.dispatchEvent(new window.Event('change', { bubbles: true }));
  await flush(60);
  assert.ok(requests.some(r => r.pathname === '/qs/dados'
    && r.search.includes('escopo=projeto')
    && r.search.includes('projeto=Equipe+Im%C3%B3veis')));
  assert.deepEqual(errors, []);
});

test('limbo e cronômetro SkyRMTT: exibe banner global de Limbo, recupera tempo esquecido e configura horários da jornada', async t => {
  const estadoEmLimbo = {
    ...cronoEstadoPadrao,
    jornada: {
      ...cronoEstadoPadrao.jornada,
      fase: 'turno_manha',
      emTurno: true,
      turnoAtual: { id: 'manha', nome: 'Turno da manhã', inicio: '08:30', fim: '12:00', inicioMin: 510, fimMin: 720 },
      emLimbo: true,
      emLimboAtivo: true,
      limboDesde: '2026-12-22T11:30:00.000Z',
      segundosSemRegistro: 1500,
      minutosSemRegistro: 25
    }
  };

  const { document, window, requests, errors } = await open(t, 'pendentes', {
    routes: {
      '/cronometro/estado': estadoEmLimbo
    }
  });

  // 1) Mesmo na tela /pendentes, o pill na topbar e o banner global de Limbo aparecem com destaque
  const topbarCrono = document.getElementById('cronoTopbarWidget');
  const bannerLimbo = document.getElementById('cronoLimboBanner');
  assert.match(topbarCrono.textContent, /LIMBO/);
  assert.match(bannerLimbo.textContent, /VOCÊ ESTÁ NO LIMBO/);
  assert.match(bannerLimbo.textContent, /25 min/);
  assert.match(bannerLimbo.textContent, /Turno da manhã \(08:30–12:00\)/);

  // 2) Clicar em "Iniciar T#93555 (+25 min do limbo)" envia recuperarLimbo: true e remove o banner de Limbo
  const btnRecuperar = bannerLimbo.querySelector('[data-crono-acao="iniciar-ultima-recuperando"]');
  assert.ok(btnRecuperar, 'Botão de recuperar tempo do limbo deve estar visível');
  btnRecuperar.click();
  await flush(50);

  const reqIniciar = requests.find(r => r.pathname === '/cronometro/iniciar' && r.method === 'POST');
  assert.ok(reqIniciar, 'Deve chamar POST /cronometro/iniciar');
  assert.deepEqual(JSON.parse(reqIniciar.body), { taskId: 93555, recuperarLimbo: true });
  assert.equal(bannerLimbo.textContent.trim(), '', 'Banner de Limbo deve sumir assim que o cronômetro inicia');
  assert.match(topbarCrono.textContent, /T#93555/);

  // 3) Navega para /config com campos de horário (tipo time) e salva jornada
  const prefsComJornada = {
    secoes: [
      {
        id: 'jornadaHoras',
        titulo: 'Jornada de trabalho, cronômetro e alertas de Limbo',
        configuracoes: [
          { id: 'jornadaAlertaLimbo', tipo: 'switch', titulo: 'Alertar Limbo', valor: true },
          { id: 'jornadaManhaInicio', tipo: 'time', titulo: 'Início manhã', valor: '08:30' },
          { id: 'jornadaTardeFim', tipo: 'time', titulo: 'Fim tarde', valor: '18:00' }
        ]
      }
    ]
  };
  const cfg = await open(t, 'config', {
    routes: {
      '/preferencias': prefsComJornada
    }
  });
  const inputManha = cfg.document.querySelector('input[type="time"][data-preferencia="jornadaManhaInicio"]');
  assert.ok(inputManha, 'Campo de horário início da manhã deve ser renderizado em /config');
  assert.equal(inputManha.value, '08:30');
  inputManha.value = '08:00';
  inputManha.dispatchEvent(new cfg.window.Event('input', { bubbles: true }));
  const btnSalvar = cfg.document.getElementById('salvar-preferencias');
  assert.equal(btnSalvar.disabled, false);
  btnSalvar.click();
  await flush(50);
  const reqPutPrefs = cfg.requests.find(r => r.pathname === '/preferencias' && r.method === 'PUT');
  assert.ok(reqPutPrefs);
  assert.equal(JSON.parse(reqPutPrefs.body).jornadaManhaInicio, '08:00');
  assert.deepEqual(errors, []);
  assert.deepEqual(cfg.errors, []);
});
