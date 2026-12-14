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

const routes = {
  '/config-redmine': { configurado: true, url: 'https://redmine.example' },
  '/preferencias': preferences,
  '/projetos': { success: true, projetos: [{ chave: 'financeiro', branch: 'Financeiro', tag: 'financeiro', padrao: true }] },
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

for (const name of ['pendentes', 'minhas-tarefas', 'tarefa', 'config', 'logs']) {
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
