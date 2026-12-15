/* Shared app shell. Isolated from page-specific globals. */
(() => {
  'use strict';
  const THEME_KEY = 'sky-interface-theme';
  const SIDEBAR_KEY = 'sky-sidebar-collapsed';
  const systemTheme = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let selectedTheme = null;
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') selectedTheme = saved;
  } catch (_) {}

  const applyTheme = theme => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0a1726' : '#005ca9');
  };
  applyTheme(selectedTheme || (systemTheme?.matches ? 'dark' : 'light'));
  systemTheme?.addEventListener('change', event => {
    if (!selectedTheme) {
      applyTheme(event.matches ? 'dark' : 'light');
      syncThemeButton();
    }
  });

  const paths = {
    sun: 'M12 3V1M12 23v-2M3 12H1M23 12h-2M4.2 4.2l1.5 1.5M18.3 18.3l1.5 1.5M4.2 19.8l1.5-1.5M18.3 5.7l1.5-1.5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
    moon: 'M21 13a9 9 0 0 1-10-10A9 9 0 1 0 21 13',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    merge: 'M7 3v10a4 4 0 0 0 4 4h6M13 13l4 4-4 4M17 3v5M4 3h6',
    tasks: 'M9 5h12M9 12h12M9 19h12M3 5l1 1 2-3M3 12l1 1 2-3M3 19l1 1 2-3',
    settings: 'M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6',
    logs: 'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h5',
    search: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    refresh: 'M20 7a8 8 0 0 0-14-2L3 8M3 3v5h5M4 17a8 8 0 0 0 14 2l3-3M21 21v-5h-5',
    clock: 'M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
    arrow: 'M9 5l7 7-7 7',
    menu: 'M4 6h16M4 12h16M4 18h16',
    branch: 'M7 6v12M7 12h6a4 4 0 0 0 4-4V6M4 3h6v3H4zM14 3h6v3h-6zM4 18h6v3H4z',
    'git-branch': 'M7 6v12M7 12h6a4 4 0 0 0 4-4V6M4 3h6v3H4zM14 3h6v3h-6zM4 18h6v3H4z',
    check: 'M5 12l4 4L19 6',
    shield: 'M12 3l8 4v6c0 4-8 8-8 8s-8-4-8-8V7zM8 12l3 3 5-6',
    copy: 'M9 9h11v12H9zM15 9V3H3v12h6',
    external: 'M14 3h7v7M21 3L10 14M10 3H3v18h18v-7',
    terminal: 'M4 17l6-6-6-6M12 19h8',
    diff: 'M5 4h14v16H5zM12 4v16M8 8h1M8 12h1M15 8h1M15 12h1',
    trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
    keyboard: 'M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M10 14h4M18 14h.01',
    bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
    'clipboard-check': 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2zM9 14l2 2 4-4'
  };

  const icon = name =>
    '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    (paths[name] || paths.grid) + '"/></svg>';

  const esc = valor => String(valor == null ? '' : valor).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  function syncThemeButton() {
    const button = document.getElementById('theme-toggle');
    if (!button) return;
    const dark = document.documentElement.dataset.theme === 'dark';
    button.innerHTML = icon(dark ? 'sun' : 'moon') + '<span>' + (dark ? 'Modo claro' : 'Modo escuro') + '</span>';
    button.title = dark ? 'Ativar modo claro' : 'Ativar modo escuro';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(dark));
  }

  function resolverRotaNav(pathname) {
    const path = pathname || location.pathname;
    if (path.startsWith('/tarefa/')) return '/minhas-tarefas';
    if (path === '/' || path === '') return '/pendentes';
    return path.replace(/\.html$/, '');
  }

  function montarIcons(container) {
    const raiz = container || document;
    raiz.querySelectorAll('[data-icon]').forEach(element => {
      if (!element.querySelector(':scope > .ui-icon')) {
        element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon));
      }
    });
  }

  function montarDataIconOnly(container) {
    const raiz = container || document;
    raiz.querySelectorAll('[data-icon-only]').forEach(element => {
      element.innerHTML = icon(element.dataset.iconOnly);
    });
  }

  function montarEyebrow(container, pathname) {
    const raiz = container || document;
    const path = pathname || location.pathname;
    const route = resolverRotaNav(path);
    raiz.querySelectorAll('.topo:not(.config-hero) > div:first-child').forEach(element => {
      if (!element.querySelector('.eyebrow')) {
        const eyebrow = document.createElement('span');
        eyebrow.className = 'eyebrow';
        eyebrow.textContent = route === '/logs'
          ? 'Observabilidade'
          : route === '/qs'
            ? 'Qualidade de Software'
            : path.startsWith('/tarefa/')
              ? 'Seu trabalho em detalhe'
              : route === '/minhas-tarefas'
                ? 'Seu dia de trabalho'
                : 'Controle de versões';
        element.prepend(eyebrow);
      }
    });
  }

  function atualizarNavegacaoAtiva(navRoute) {
    const nav = document.getElementById('nav');
    if (!nav) return;
    const alvo = navRoute || resolverRotaNav(location.pathname);
    nav.querySelectorAll('.nav-links a[href]').forEach(link => {
      const ativo = link.getAttribute('href') === alvo;
      link.classList.toggle('ativo', ativo);
      if (ativo) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function prepararView(container, pathname) {
    const raiz = container || document;
    montarIcons(raiz);
    montarDataIconOnly(raiz);
    montarEyebrow(raiz, pathname);
    raiz.querySelectorAll('#aviso').forEach(el => {
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
    });
    const skip = document.querySelector('.skip-link');
    const heading = raiz.querySelector('h1');
    if (skip) {
      if (heading) {
        heading.id ||= 'titulo-pagina';
        heading.tabIndex = -1;
        skip.href = '#' + heading.id;
      } else {
        skip.href = '#conteudo';
      }
    }
  }

  let fecharMenuDrawer = () => {};

  function init() {
    try {
      if (localStorage.getItem(SIDEBAR_KEY) === 'true') {
        document.body.classList.add('sidebar-collapsed');
      }
    } catch (_) {}

    const nav = document.getElementById('nav');
    if (!nav) return;
    nav.className = 'sidebar';
    nav.setAttribute('aria-label', 'Navegação principal');

    const path = location.pathname;
    const route = resolverRotaNav(path);
    const items = [
      ['/pendentes', 'Pendentes de merge', 'merge'],
      ['/minhas-tarefas', 'Minhas tarefas', 'tasks'],
      ['/qs', 'Acompanhamento QS', 'clipboard-check'],
      ['/config', 'Configurações', 'settings'],
      ['/logs', 'Logs do sistema', 'logs']
    ];
    const current = items.find(item => item[0] === route) || items[0];

    const links = entries => entries.map(([url, label, ico]) =>
      '<a href="' + url + '" class="nav-button' + (url === route ? ' ativo' : '') + '"' +
      (url === route ? ' aria-current="page"' : '') +
      ' data-tooltip="' + label + '">' +
      icon(ico) + '<span class="nav-text">' + label + '</span>' +
      (url === '/qs' ? '<span class="nav-qs-badge oculto" id="nav-qs-badge"></span>' : '') +
      '</a>'
    ).join('');

    nav.innerHTML =
      '<div class="sidebar-header">' +
        '<button class="sidebar-toggle" id="sidebarToggle" type="button" aria-label="Alternar tamanho do menu lateral" title="Recolher ou expandir menu">' +
          '<span class="sidebar-toggle-inner" aria-hidden="true">' +
            '<svg class="icon ui-icon" viewBox="0 0 24 24"><line x1="4" y1="6.5" x2="20" y2="6.5"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17.5" x2="20" y2="17.5"/></svg>' +
          '</span>' +
        '</button>' +
        '<a class="brand" href="/pendentes" aria-label="Sky Redmine Workspace, início">' +
          '<svg class="brand-mark" viewBox="0 16.75 77.4 52.8" aria-hidden="true">' +
            '<polygon class="arch-base" points="0,69.55 16.8,69.55 18,55.149 2.399,51.55"/>' +
            '<polygon class="arch-base" points="77.399,69.55 60.601,69.55 59.399,55.149 75,51.55"/>' +
            '<polygon class="arch-mid" points="3,49.149 18,52.75 21.601,40.149 9,33.55"/>' +
            '<polygon class="arch-mid" points="74.399,49.149 59.399,52.75 55.8,40.149 68.399,33.55"/>' +
            '<polygon class="arch-up" points="10.2,31.149 22.2,37.75 31.8,31.149 22.8,20.949"/>' +
            '<polygon class="arch-up" points="67.2,31.149 55.2,37.75 45.601,31.149 54.601,20.949"/>' +
            '<polygon class="arch-top" points="25.8,19.149 34.8,29.949 43.2,29.949 51,19.149 43.2,16.75 34.589,16.75"/>' +
          '</svg>' +
          '<span class="brand-name">sky<span>REDMINE WORKSPACE</span></span>' +
        '</a>' +
      '</div>' +
      '<div class="sidebar-card">' +
        '<div class="sidebar-intro" id="sidebarIntro">' +
          '<span class="sidebar-kicker">CONECTE. DESENVOLVA. MESCLE.</span>' +
          '<h2>Seu workspace mais perto<br>das suas tarefas.</h2>' +
          '<p>Tarefas do Redmine, branches SVN e registro de tempo em um só lugar.</p>' +
        '</div>' +
        '<div class="nav-links">' +
          '<div class="nav-group">' +
            '<div class="nav-label">Área de trabalho</div>' +
            links(items.slice(0, 3)) +
          '</div>' +
          '<div class="nav-group">' +
            '<div class="nav-label">Gerenciar</div>' +
            links(items.slice(3)) +
          '</div>' +
        '</div>' +
        '<div class="sidebar-footer" title="Sky Redmine Workspace">' +
          '<span class="footer-dot" aria-hidden="true"></span>' +
          '<div class="sidebar-footer-text">Sky Redmine<small>Redmine + SVN Workspace</small></div>' +
        '</div>' +
      '</div>';

    document.getElementById('sidebarToggle')?.addEventListener('click', () => {
      const collapsed = document.body.classList.toggle('sidebar-collapsed');
      try { localStorage.setItem(SIDEBAR_KEY, String(collapsed)); } catch (_) {}
    });

    let bar = document.querySelector('.app-bar');
    if (!bar) {
      bar = document.createElement('header');
      bar.className = 'topbar app-bar';
      bar.innerHTML =
        '<div class="topbar-left">' +
          '<button class="icon-button menu-button menu-toggle" type="button" aria-label="Abrir navegação" aria-expanded="false" aria-controls="nav">☰</button>' +
          '<div class="topbar-label breadcrumb">' +
            '<span>Workspace</span>' + icon('arrow') + '<strong id="bread-label">' + (path.startsWith('/tarefa/') ? 'Detalhes da tarefa' : current[1]) + '</strong>' +
          '</div>' +
        '</div>' +
        '<div class="topbar-right app-bar-right">' +
          '<button type="button" class="global-search-btn" id="globalSearchBtn" aria-label="Busca global">' +
            icon('search') + '<span>Buscar...</span><kbd>Ctrl K</kbd>' +
          '</button>' +
          '<button type="button" id="theme-toggle" class="theme-toggle" aria-label="Alternar tema"></button>' +
          '<time class="app-date"></time>' +
          '<span class="connection-state local-label online"><span class="status-dot online"></span><span>Ambiente local</span></span>' +
        '</div>';
      document.body.prepend(bar);
    }

    syncThemeButton();
    document.getElementById('globalSearchBtn')?.addEventListener('click', abrirBuscaGlobal);
    document.getElementById('theme-toggle')?.addEventListener('click', () => {
      selectedTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(THEME_KEY, selectedTheme); } catch (_) {}
      applyTheme(selectedTheme);
      syncThemeButton();
    });

    const date = bar.querySelector('time');
    if (date) {
      date.dateTime = new Date().toISOString();
      date.textContent = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
    }

    if (!document.querySelector('.skip-link')) {
      const skip = document.createElement('a');
      skip.href = '#conteudo';
      skip.className = 'skip-link';
      skip.textContent = 'Pular para o conteúdo';
      document.body.prepend(skip);
    }

    let scrim = document.querySelector('.nav-scrim');
    if (!scrim) {
      scrim = document.createElement('button');
      scrim.type = 'button';
      scrim.className = 'nav-scrim';
      scrim.setAttribute('aria-label', 'Fechar navegação');
      document.body.appendChild(scrim);
    }

    const toggle = bar.querySelector('.menu-toggle');
    function setMenu(open, restaurarFoco = true) {
      document.body.classList.toggle('nav-open', open);
      if (toggle) {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Fechar navegação' : 'Abrir navegação');
      }
      if (open) nav.querySelector('a.ativo')?.focus();
      else if (restaurarFoco) toggle?.focus();
    }
    fecharMenuDrawer = () => {
      if (document.body.classList.contains('nav-open')) setMenu(false, false);
    };

    toggle?.addEventListener('click', () => setMenu(!document.body.classList.contains('nav-open')));
    scrim.addEventListener('click', () => setMenu(false));

    document.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        abrirBuscaGlobal();
        return;
      }
      const editing = /INPUT|SELECT|TEXTAREA/.test(event.target.tagName) || event.target.isContentEditable;
      if (event.key === '/' && !editing && !document.querySelector('[aria-modal="true"]')) {
        const search = document.querySelector('#conteudo input[type="search"], input[type="search"]');
        if (search) {
          event.preventDefault();
          search.focus();
        }
      }
      if (event.key === 'Escape' && document.body.classList.contains('nav-open')) {
        setMenu(false);
      }
      if (event.key === '?' && !editing && !document.querySelector('[aria-modal="true"]')) {
        event.preventDefault();
        abrirAtalhos();
      }
    });

    prepararView(document, path);
    setupDialogs();
    iniciarMonitorNotificacoesQs();
  }

  function setupDialogs() {
    let current = null;
    let previousFocus = null;
    const shellTargets = () => [
      document.querySelector('.pagina'),
      document.querySelector('.app-bar'),
      document.getElementById('nav')
    ].filter(Boolean);

    function sync() {
      const visible = [...document.querySelectorAll('.modal-overlay,.overlay')].find(el => !el.classList.contains('oculto'));
      if (visible === current) return;

      if (current) {
        current.querySelector('.modal')?.removeAttribute('aria-modal');
        document.body.style.overflow = '';
        shellTargets().forEach(el => el.removeAttribute('inert'));
        if (previousFocus?.isConnected) previousFocus.focus();
      }

      current = visible || null;
      if (!current) return;

      previousFocus = document.activeElement;
      const modal = current.querySelector('.modal');
      if (!modal) return;

      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      const title = modal.querySelector('h2,h3');
      if (title) {
        title.id ||= 'dialog-title';
        modal.setAttribute('aria-labelledby', title.id);
      }
      modal.tabIndex = -1;
      modal.querySelectorAll('[data-fechar],#merge-fechar').forEach(el => el.setAttribute('aria-label', 'Fechar diálogo'));
      document.body.style.overflow = 'hidden';

      shellTargets().forEach(el => {
        if (!el.contains(current)) el.setAttribute('inert', '');
      });

      const firstFocusable = modal.querySelector(
        'input:not([readonly]):not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])'
      );
      (firstFocusable || modal).focus();
    }

    new MutationObserver(sync).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });

    document.addEventListener('keydown', event => {
      if (!current) return;
      if (event.key === 'Escape') {
        const close = current.querySelector('[data-fechar],#merge-fechar');
        if (close && !close.disabled) close.click();
      }
      if (event.key !== 'Tab') return;
      const controls = [...current.querySelectorAll(
        'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]'
      )].filter(el => el.getClientRects().length);
      if (!controls.length) {
        event.preventDefault();
        return;
      }
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !controls.includes(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    });

    sync();
  }

  let cacheTarefasBusca = null;
  async function carregarTarefasParaBusca() {
    if (cacheTarefasBusca) return cacheTarefasBusca;
    try {
      const res = await fetch('/minhas-tarefas/dados');
      if (res.ok) {
        const dados = await res.json();
        cacheTarefasBusca = dados.tarefas || [];
        return cacheTarefasBusca;
      }
    } catch (_) {}
    return [];
  }

  function irParaUrl(url) {
    if (window.SkyRouter?.navegar) window.SkyRouter.navegar(url);
    else location.href = url;
  }

  function abrirBuscaGlobal() {
    const antigo = document.getElementById('global-search-overlay');
    if (antigo) {
      antigo.dispatchEvent(new CustomEvent('sky-close'));
      return;
    }

    const previousFocus = document.activeElement;
    const overlay = document.createElement('div');
    overlay.id = 'global-search-overlay';
    overlay.className = 'global-search-overlay';
    overlay.innerHTML =
      '<div class="global-search-box" role="dialog" aria-modal="true" aria-label="Busca global">' +
        '<div class="global-search-header">' +
          icon('search') +
          '<input type="text" id="global-search-input" class="global-search-input" placeholder="Digite número da tarefa (ex: 93555), título ou página..." autocomplete="off" spellcheck="false">' +
          '<kbd class="global-search-esc">ESC</kbd>' +
        '</div>' +
        '<div class="global-search-results" id="global-search-results"></div>' +
        '<div class="global-search-footer">' +
          '<span><kbd>↑</kbd> <kbd>↓</kbd> para navegar</span>' +
          '<span><kbd>↵</kbd> para abrir</span>' +
          '<span><kbd>ESC</kbd> para fechar</span>' +
        '</div>' +
      '</div>';

    const ac = new AbortController();
    function fechar(restaurar = true) {
      ac.abort();
      overlay.remove();
      if (restaurar && previousFocus?.isConnected) previousFocus.focus();
    }
    overlay.addEventListener('sky-close', () => fechar(true));

    document.body.appendChild(overlay);
    const input = overlay.querySelector('#global-search-input');
    const containerResultados = overlay.querySelector('#global-search-results');
    input.focus();

    const rotasFixas = [
      { titulo: 'Pendentes de merge', subtitulo: 'Visualizar revisões e diff de branches', url: '/pendentes', icone: 'merge' },
      { titulo: 'Minhas tarefas', subtitulo: 'Controle de entregas, horas e timesheet', url: '/minhas-tarefas', icone: 'tasks' },
      { titulo: 'Acompanhamento QS', subtitulo: 'Tarefas encaminhadas ao QS e notificações de testes', url: '/qs', icone: 'clipboard-check' },
      { titulo: 'Configurações', subtitulo: 'Conexão com Redmine e preferências', url: '/config', icone: 'settings' },
      { titulo: 'Logs do sistema', subtitulo: 'Histórico em tempo real de requisições e SVN', url: '/logs', icone: 'logs' }
    ];

    let itensAtuais = [];
    let indiceSelecionado = 0;

    function renderizarResultados() {
      const query = input.value.trim();
      const apenasNumeros = query.replace(/\D/g, '');
      const itens = [];

      if (apenasNumeros.length > 0) {
        itens.push({
          tipo: 'tarefa',
          titulo: 'Abrir Tarefa T#' + apenasNumeros,
          subtitulo: 'Ir para os detalhes da tarefa no workspace',
          url: '/tarefa/' + apenasNumeros,
          icone: 'tasks'
        });
      }

      if (query.length > 0) {
        const termo = query.toLowerCase();
        if (cacheTarefasBusca) {
          const tarefasEncontradas = cacheTarefasBusca.filter(t =>
            String(t.id).includes(termo) ||
            (t.assunto && t.assunto.toLowerCase().includes(termo)) ||
            (t.sprint && t.sprint.toLowerCase().includes(termo))
          ).slice(0, 5);

          tarefasEncontradas.forEach(t => {
            if (String(t.id) !== apenasNumeros) {
              itens.push({
                tipo: 'tarefa',
                titulo: 'T#' + t.id + ' ' + (t.assunto || ''),
                subtitulo: (t.sprint || 'Sem sprint') + ' · ' + (t.status || ''),
                url: '/tarefa/' + t.id,
                icone: 'tasks'
              });
            }
          });
        }

        rotasFixas.forEach(r => {
          if (r.titulo.toLowerCase().includes(termo) || r.subtitulo.toLowerCase().includes(termo)) {
            itens.push({ tipo: 'pagina', ...r });
          }
        });
      } else {
        rotasFixas.forEach(r => itens.push({ tipo: 'pagina', ...r }));
      }

      itensAtuais = itens;
      if (indiceSelecionado >= itens.length) indiceSelecionado = 0;

      if (itens.length === 0) {
        containerResultados.innerHTML = '<div class="global-search-empty">Nenhum resultado encontrado para "<strong>' + esc(input.value) + '</strong>"</div>';
        return;
      }

      containerResultados.innerHTML = itens.map((item, index) =>
        '<div class="search-result-item' + (index === indiceSelecionado ? ' selected' : '') + '" data-index="' + index + '">' +
          '<span class="search-item-icon">' + icon(item.icone || 'arrow') + '</span>' +
          '<div class="search-item-info">' +
            '<div class="search-item-title">' + esc(item.titulo) + '</div>' +
            '<div class="search-item-sub">' + esc(item.subtitulo) + '</div>' +
          '</div>' +
          '<span class="search-item-enter">↵</span>' +
        '</div>'
      ).join('');
    }

    renderizarResultados();
    carregarTarefasParaBusca().then(() => {
      if (overlay.isConnected && input.value.trim()) renderizarResultados();
    });

    input.addEventListener('input', () => {
      indiceSelecionado = 0;
      renderizarResultados();
    });

    overlay.addEventListener('click', e => {
      if (e.target === overlay) {
        fechar(true);
        return;
      }
      const itemEl = e.target.closest('.search-result-item');
      if (itemEl) {
        const item = itensAtuais[Number(itemEl.dataset.index)];
        if (item) {
          fechar(false);
          irParaUrl(item.url);
        }
      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar(true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (itensAtuais.length > 0) {
          indiceSelecionado = (indiceSelecionado + 1) % itensAtuais.length;
          renderizarResultados();
          overlay.querySelector('.search-result-item.selected')?.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (itensAtuais.length > 0) {
          indiceSelecionado = (indiceSelecionado - 1 + itensAtuais.length) % itensAtuais.length;
          renderizarResultados();
          overlay.querySelector('.search-result-item.selected')?.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = itensAtuais[indiceSelecionado];
        if (item) {
          fechar(false);
          irParaUrl(item.url);
        }
      }
    }, { signal: ac.signal });
  }

  function abrirAtalhos() {
    const antigo = document.getElementById('atalhos-overlay');
    if (antigo) {
      antigo.dispatchEvent(new CustomEvent('sky-close'));
      return;
    }

    const previousFocus = document.activeElement;
    const atalhos = [
      { desc: 'Focar campo de busca na tela atual', teclas: ['/'] },
      { desc: 'Busca global rápida (tarefas e telas)', teclas: ['Ctrl', 'K'] },
      { desc: 'Abrir esta ajuda de atalhos', teclas: ['?'] },
      { desc: 'Fechar diálogos ou menu lateral', teclas: ['Esc'] },
      { desc: 'Navegar entre elementos focáveis', teclas: ['Tab'] }
    ];

    const overlay = document.createElement('div');
    overlay.id = 'atalhos-overlay';
    overlay.className = 'global-search-overlay';
    overlay.innerHTML =
      '<div class="global-search-box" role="dialog" aria-modal="true" aria-label="Atalhos do teclado" tabindex="-1">' +
        '<div class="global-search-header">' +
          icon('keyboard') +
          '<div style="font-size:15px;font-weight:700;color:var(--ink)">Atalhos do teclado</div>' +
          '<button type="button" class="atalhos-fechar" aria-label="Fechar atalhos">&times;</button>' +
        '</div>' +
        '<div class="global-search-results" style="padding:10px 12px">' +
          atalhos.map(item =>
            '<div class="atalho-row">' +
              '<span class="atalho-desc">' + esc(item.desc) + '</span>' +
              '<span class="atalho-keys">' + item.teclas.map(t => '<kbd>' + esc(t) + '</kbd>').join('') + '</span>' +
            '</div>'
          ).join('') +
        '</div>' +
        '<div class="global-search-footer">' +
          '<span><kbd>ESC</kbd> para fechar</span>' +
        '</div>' +
      '</div>';

    const ac = new AbortController();
    function fechar() {
      ac.abort();
      overlay.remove();
      if (previousFocus?.isConnected) previousFocus.focus();
    }
    overlay.addEventListener('sky-close', fechar);

    document.body.appendChild(overlay);
    const btnFechar = overlay.querySelector('.atalhos-fechar');
    btnFechar.addEventListener('click', fechar);
    overlay.addEventListener('click', e => { if (e.target === overlay) fechar(); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar();
      }
    }, { signal: ac.signal });

    btnFechar.focus();
  }

  // ================= NOTIFICAÇÕES DO QS (TOPBAR + DESKTOP + SSE) =================
  let resumoQs = { naoLidas: 0, noQsAgora: 0, emTesteAgora: 0, notificacoes: [], notificacaoNavegador: true };
  let eventSourceQs = null;
  let popoverAberto = false;

  function statusPermissaoDesktop() {
    if (typeof window.Notification !== 'function') return 'unsupported';
    return window.Notification.permission || 'default';
  }

  async function solicitarPermissaoDesktop() {
    if (typeof window.Notification !== 'function') return 'unsupported';
    if (window.Notification.permission === 'granted') return 'granted';
    try {
      const resultado = await window.Notification.requestPermission();
      atualizarBadgesQs();
      if (popoverAberto) renderizarPopoverQs();
      window.dispatchEvent(new CustomEvent('sky-qs-permission', { detail: { permission: resultado } }));
      return resultado;
    } catch (_) {
      return window.Notification.permission || 'denied';
    }
  }

  function mostrarNotificacaoSistema(notif) {
    if (!notif) return;
    const tipoToast = notif.tipo === 'reprovada' ? 'erro' : 'ok';
    if (typeof window.notificar === 'function') {
      window.notificar(`${notif.titulo} — ${notif.mensagem}`, tipoToast);
    }

    if (resumoQs.notificacaoNavegador === false) return;
    if (statusPermissaoDesktop() !== 'granted') return;

    const corpo = [notif.mensagem, notif.resumoResultado].filter(Boolean).join('\n');
    const opcoes = {
      body: corpo,
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      tag: notif.id || `qs-${notif.qsId || notif.devId || Date.now()}`,
      renotify: true,
      data: { url: '/qs', devId: notif.devId, qsId: notif.qsId }
    };

    if (navigator.serviceWorker?.ready) {
      navigator.serviceWorker.ready
        .then(reg => {
          if (typeof reg.showNotification === 'function') {
            return reg.showNotification(notif.titulo, opcoes);
          }
          throw new Error('sem showNotification');
        })
        .catch(() => {
          try {
            const n = new window.Notification(notif.titulo, opcoes);
            n.onclick = () => {
              window.focus();
              irParaUrl('/qs');
              n.close();
            };
          } catch (_) {}
        });
      return;
    }

    try {
      const n = new window.Notification(notif.titulo, opcoes);
      n.onclick = () => {
        window.focus();
        irParaUrl('/qs');
        n.close();
      };
    } catch (_) {}
  }

  function atualizarBadgesQs() {
    const badgeTopbar = document.getElementById('qsNotifBadge');
    const btnTopbar = document.getElementById('qsNotifBtn');
    const naoLidas = Number(resumoQs.naoLidas) || 0;

    if (badgeTopbar) {
      badgeTopbar.textContent = naoLidas > 99 ? '99+' : String(naoLidas);
      badgeTopbar.classList.toggle('oculto', naoLidas <= 0);
    }
    if (btnTopbar) {
      btnTopbar.classList.toggle('tem-nao-lidas', naoLidas > 0);
      btnTopbar.title = naoLidas > 0
        ? `${naoLidas} notificação(ões) do QS não lida(s)`
        : 'Notificações do QS';
    }

    const navBadge = document.getElementById('nav-qs-badge');
    if (navBadge) {
      const noQs = Number(resumoQs.noQsAgora) || 0;
      if (naoLidas > 0) {
        navBadge.textContent = String(naoLidas);
        navBadge.className = 'nav-qs-badge alerta';
        navBadge.title = `${naoLidas} notificação(ões) não lida(s)`;
      } else if (noQs > 0) {
        navBadge.textContent = String(noQs);
        navBadge.className = 'nav-qs-badge';
        navBadge.title = `${noQs} tarefa(s) no QS`;
      } else {
        navBadge.textContent = '';
        navBadge.className = 'nav-qs-badge oculto';
      }
    }
  }

  function aplicarResumoQs(dados) {
    if (!dados || typeof dados !== 'object') return;
    resumoQs = { ...resumoQs, ...dados };
    atualizarBadgesQs();
    if (popoverAberto) renderizarPopoverQs();
    window.dispatchEvent(new CustomEvent('sky-qs-update', { detail: resumoQs }));
  }

  async function carregarResumoQs() {
    try {
      const resposta = await fetch('/qs/notificacoes');
      if (!resposta.ok) return;
      const dados = await resposta.json();
      aplicarResumoQs(dados);
    } catch (_) {}
  }

  async function marcarNotificacaoLida(id) {
    try {
      const resposta = await fetch('/qs/notificacoes/ler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      if (resposta.ok) {
        const dados = await resposta.json();
        aplicarResumoQs(dados);
      }
    } catch (_) {}
  }

  async function marcarTodasNotificacoesLidas() {
    try {
      const resposta = await fetch('/qs/notificacoes/ler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ todas: true })
      });
      if (resposta.ok) {
        const dados = await resposta.json();
        aplicarResumoQs(dados);
      }
    } catch (_) {}
  }

  function formatarHoraNotif(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function fecharPopoverQs() {
    const existente = document.getElementById('qs-notif-popover');
    if (existente) existente.remove();
    popoverAberto = false;
    document.getElementById('qsNotifBtn')?.setAttribute('aria-expanded', 'false');
  }

  function renderizarPopoverQs() {
    const wrapper = document.getElementById('qsNotifWrapper');
    if (!wrapper) return;

    let popover = document.getElementById('qs-notif-popover');
    if (!popover) {
      popover = document.createElement('div');
      popover.id = 'qs-notif-popover';
      popover.className = 'qs-notif-popover';
      popover.setAttribute('role', 'dialog');
      popover.setAttribute('aria-label', 'Notificações do QS');
      wrapper.appendChild(popover);
    }

    const perm = statusPermissaoDesktop();
    const lista = (resumoQs.notificacoes || []).slice(0, 8);
    const naoLidas = Number(resumoQs.naoLidas) || 0;

    const bannerPermissao = perm === 'default'
      ? '<div class="qs-popover-perm">' +
          '<span>Ative alertas na área de trabalho para ser avisado mesmo com a aba minimizada.</span>' +
          '<button type="button" class="btn pequeno" id="qs-popover-ativar-perm">Ativar alertas</button>' +
        '</div>'
      : '';

    const itensHtml = lista.length > 0
      ? lista.map(n =>
          '<div class="qs-popover-item' + (n.lida ? '' : ' nao-lida') + ' tipo-' + esc(n.tipo || 'info') + '" data-notif-id="' + esc(n.id) + '">' +
            '<div class="qs-popover-item-head">' +
              '<strong>' + esc(n.titulo) + '</strong>' +
              '<time>' + esc(formatarHoraNotif(n.criadaEm)) + '</time>' +
            '</div>' +
            '<p>' + esc(n.mensagem) + '</p>' +
            (n.resumoResultado ? '<div class="qs-popover-snippet">' + esc(n.resumoResultado) + '</div>' : '') +
            '<div class="qs-popover-item-actions">' +
              (n.urlQs ? '<a href="' + esc(n.urlQs) + '" target="_blank" rel="noopener">Abrir no QS ↗</a>' : '') +
              (n.devId ? '<a href="/tarefa/' + esc(n.devId) + '" class="qs-popover-link-interno">Ver T#' + esc(n.devId) + '</a>' : '') +
              (!n.lida ? '<button type="button" class="qs-popover-ler" data-ler-id="' + esc(n.id) + '">Marcar lida</button>' : '') +
            '</div>' +
          '</div>'
        ).join('')
      : '<div class="qs-popover-vazio">Nenhuma notificação do QS ainda.<br><small>Você será avisado aqui assim que o QS concluir um teste.</small></div>';

    popover.innerHTML =
      '<div class="qs-popover-header">' +
        '<div><strong>Notificações do QS</strong>' + (naoLidas > 0 ? '<span class="qs-popover-count">' + naoLidas + ' nova(s)</span>' : '') + '</div>' +
        (naoLidas > 0 ? '<button type="button" class="qs-popover-mark-all" id="qs-popover-ler-todas">Marcar todas lidas</button>' : '') +
      '</div>' +
      bannerPermissao +
      '<div class="qs-popover-lista">' + itensHtml + '</div>' +
      '<div class="qs-popover-footer">' +
        '<a href="/qs" class="qs-popover-ver-tudo" id="qs-popover-abrir-painel">Abrir painel QS →</a>' +
      '</div>';

    popover.querySelector('#qs-popover-ativar-perm')?.addEventListener('click', () => {
      solicitarPermissaoDesktop();
    });
    popover.querySelector('#qs-popover-ler-todas')?.addEventListener('click', () => {
      marcarTodasNotificacoesLidas();
    });
    popover.querySelector('#qs-popover-abrir-painel')?.addEventListener('click', () => {
      fecharPopoverQs();
    });
    popover.querySelectorAll('.qs-popover-link-interno').forEach(a => {
      a.addEventListener('click', () => fecharPopoverQs());
    });
    popover.querySelectorAll('[data-ler-id]').forEach(btn => {
      btn.addEventListener('click', () => marcarNotificacaoLida(btn.dataset.lerId));
    });
  }

  function iniciarMonitorNotificacoesQs() {
    const btn = document.getElementById('qsNotifBtn');
    if (btn) {
      btn.addEventListener('click', event => {
        event.stopPropagation();
        if (popoverAberto) {
          fecharPopoverQs();
        } else {
          popoverAberto = true;
          btn.setAttribute('aria-expanded', 'true');
          renderizarPopoverQs();
        }
      });

      document.addEventListener('click', event => {
        if (!popoverAberto) return;
        const wrapper = document.getElementById('qsNotifWrapper');
        if (wrapper && !wrapper.contains(event.target)) {
          fecharPopoverQs();
        }
      });

      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && popoverAberto) {
          fecharPopoverQs();
          btn.focus();
        }
      });
    }

    carregarResumoQs();

    if (typeof window.EventSource === 'function' && !eventSourceQs) {
      try {
        eventSourceQs = new window.EventSource('/qs/eventos');
        eventSourceQs.addEventListener('init', event => {
          try { aplicarResumoQs(JSON.parse(event.data)); } catch (_) {}
        });
        eventSourceQs.addEventListener('atualizacao', event => {
          try { aplicarResumoQs(JSON.parse(event.data)); } catch (_) {}
        });
        eventSourceQs.addEventListener('notificacao', event => {
          try {
            const notif = JSON.parse(event.data);
            mostrarNotificacaoSistema(notif);
            window.dispatchEvent(new CustomEvent('sky-qs-notification', { detail: notif }));
          } catch (_) {}
        });
      } catch (_) {}
    }
  }

  window.SkyQS = {
    obterResumo: () => resumoQs,
    atualizarResumo: carregarResumoQs,
    aplicarResumo: aplicarResumoQs,
    statusPermissao: statusPermissaoDesktop,
    solicitarPermissao: solicitarPermissaoDesktop,
    marcarLida: marcarNotificacaoLida,
    marcarTodasLidas: marcarTodasNotificacoesLidas,
    notificarSistema: mostrarNotificacaoSistema
  };

  window.SkyUI = {
    icon,
    montarIcons,
    montarDataIconOnly,
    montarEyebrow,
    prepararView,
    atualizarNavegacaoAtiva,
    fecharMenu: () => fecharMenuDrawer(),
    abrirBuscaGlobal,
    abrirAtalhos
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
