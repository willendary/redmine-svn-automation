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
    'clipboard-check': 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2zM9 14l2 2 4-4',
    play: 'M6 4l14 8-14 8V4z',
    pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
    stop: 'M6 6h12v12H6z',
    alert: 'M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z'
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
          '<div class="crono-topbar-wrap" id="cronoTopbarWidget" aria-live="polite"></div>' +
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
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        abrirSeletorCronometro();
        return;
      }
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
    iniciarMonitorCronometro();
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
      { desc: 'Iniciar ou trocar tarefa no cronômetro', teclas: ['Ctrl', 'Shift', 'H'] },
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

  // ================= CRONÔMETRO SKYRMTT, JORNADA & ALERTAS DE LIMBO =================
  let estadoCrono = null;
  let recebidoCronoEmMs = 0;
  let eventSourceCrono = null;
  let timerTickCrono = null;
  let chaveRenderCrono = '';
  let tituloBaseDocumento = '';
  let modoFaviconAtual = 'padrao';

  function formatarSegundosRelogio(segundos) {
    const total = Math.max(0, Math.floor(Number(segundos) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
  }

  function formatarDuracaoCurtaLimbo(segundos) {
    const total = Math.max(0, Math.floor(Number(segundos) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    if (h > 0) return `${h}h${String(m).padStart(2, '0')}m`;
    if (m > 0) return `${m} min`;
    return `${total}s`;
  }

  function deltaSegundosDesdeSnapshot() {
    if (!estadoCrono || !recebidoCronoEmMs) return 0;
    return Math.max(0, Math.floor((Date.now() - recebidoCronoEmMs) / 1000));
  }

  function segundosSessaoAoVivo() {
    const ativa = estadoCrono?.ativa;
    if (!ativa) return 0;
    const base = Number(ativa.segundosTotaisSessao) || 0;
    if (ativa.pausado) return base;
    return base + deltaSegundosDesdeSnapshot();
  }

  function segundosLimboAoVivo() {
    const j = estadoCrono?.jornada;
    if (!j || (!j.emLimbo && !j.emTurno) || j.gravandoAgora || j.encerradoHoje) return 0;
    const base = Number(j.segundosSemRegistro) || 0;
    return base + deltaSegundosDesdeSnapshot();
  }

  function formatarHorarioLocalIso(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function tocarSinalSonoroLimbo() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const agora = ctx.currentTime;
      const notas = [587.33, 880]; // D5 -> A5 suave
      notas.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, agora + (idx * 0.14));
        gain.gain.setValueAtTime(0.001, agora + (idx * 0.14));
        gain.gain.exponentialRampToValueAtTime(0.08, agora + (idx * 0.14) + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, agora + (idx * 0.14) + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(agora + (idx * 0.14));
        osc.stop(agora + (idx * 0.14) + 0.24);
      });
      setTimeout(() => ctx.close?.().catch(() => {}), 700);
    } catch (_) {}
  }

  function mostrarAlertaCronometroWindows(alerta) {
    if (!alerta) return;
    const ehCritico = alerta.tipo === 'limbo' || alerta.tipo === 'reta_final';
    if (typeof window.notificar === 'function') {
      window.notificar(`${alerta.titulo} — ${alerta.mensagem}`, ehCritico ? 'erro' : 'ok');
    }
    if (alerta.sonoro) {
      tocarSinalSonoroLimbo();
    }

    if (estadoCrono?.preferencias?.notificacaoWindows === false) return;
    if (statusPermissaoDesktop() !== 'granted') return;

    const opcoes = {
      body: alerta.mensagem || '',
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      tag: alerta.tipo === 'limbo' ? 'sky-crono-limbo' : `sky-crono-${alerta.tipo || Date.now()}`,
      renotify: true,
      requireInteraction: Boolean(alerta.requerInteracao),
      data: { url: alerta.url || '/minhas-tarefas', tipo: alerta.tipo }
    };

    if (navigator.serviceWorker?.ready) {
      navigator.serviceWorker.ready
        .then(reg => {
          if (typeof reg.showNotification === 'function') {
            return reg.showNotification(alerta.titulo, opcoes);
          }
          throw new Error('sem showNotification');
        })
        .catch(() => {
          try {
            const n = new window.Notification(alerta.titulo, opcoes);
            n.onclick = () => {
              window.focus();
              irParaUrl(alerta.url || '/minhas-tarefas');
              n.close();
            };
          } catch (_) {}
        });
      return;
    }

    try {
      const n = new window.Notification(alerta.titulo, opcoes);
      n.onclick = () => {
        window.focus();
        irParaUrl(alerta.url || '/minhas-tarefas');
        n.close();
      };
    } catch (_) {}
  }

  function atualizarFaviconETitulo() {
    if (!estadoCrono) return;
    const tituloAtual = document.title || 'Sky Redmine Workspace';
    const limpo = tituloAtual.replace(/^(?:⏱\s+\S+\s+T#\d+\s+·\s+|⏸\s+Pausado\s+T#\d+\s+·\s+|⚠️\s+LIMBO\s+\([^)]+\)\s+·\s+)/, '');
    if (limpo) tituloBaseDocumento = limpo;
    const base = tituloBaseDocumento || 'Sky Redmine Workspace';

    const ativa = estadoCrono.ativa;
    const j = estadoCrono.jornada || {};
    let novoModoFavicon = 'padrao';

    if (ativa && !ativa.pausado) {
      const relogio = formatarSegundosRelogio(segundosSessaoAoVivo()).slice(0, 5);
      document.title = `⏱ ${relogio} T#${ativa.taskId} · ${base}`;
      novoModoFavicon = 'gravando';
    } else if (j.emLimboAtivo) {
      const dur = formatarDuracaoCurtaLimbo(segundosLimboAoVivo());
      document.title = `⚠️ LIMBO (${dur}) · ${base}`;
      novoModoFavicon = 'limbo';
    } else if (ativa && ativa.pausado) {
      document.title = `⏸ Pausado T#${ativa.taskId} · ${base}`;
      novoModoFavicon = 'pausado';
    } else if (document.title !== base) {
      document.title = base;
    }

    if (novoModoFavicon !== modoFaviconAtual) {
      modoFaviconAtual = novoModoFavicon;
      const linkFav = document.getElementById('app-favicon') || document.querySelector('link[rel="icon"]');
      if (linkFav) {
        if (novoModoFavicon === 'padrao') {
          linkFav.href = '/favicon.svg?v=20261222-1';
        } else {
          const cor = novoModoFavicon === 'gravando' ? '#0d9488' : (novoModoFavicon === 'limbo' ? '#dc2626' : '#d97706');
          const simbolo = novoModoFavicon === 'gravando' ? '▶' : (novoModoFavicon === 'limbo' ? '!' : '❚❚');
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${cor}"/><text x="32" y="45" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="38" fill="#ffffff">${simbolo}</text></svg>`;
          linkFav.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
        }
      }
    }
  }

  function calcularChaveEstruturaCrono(est) {
    if (!est) return 'vazio';
    const a = est.ativa;
    const j = est.jornada || {};
    const u = est.ultimaTarefa;
    return [
      a ? `${a.taskId}:${a.pausado ? 'P' : 'R'}:${a.horasJaSalvasHojeTarefa}` : 'sem-ativa',
      u ? u.taskId : 'sem-ultima',
      j.fase || '',
      j.emLimboAtivo ? 'L1' : 'L0',
      j.emLimboSilenciado ? `S:${j.silenciadoAte || ''}` : 'S0',
      j.encerradoHoje ? 'E1' : 'E0',
      statusPermissaoDesktop(),
      est.totalHorasSalvasHoje
    ].join('|');
  }

  function renderizarTopbarCronometro() {
    const alvo = document.getElementById('cronoTopbarWidget');
    if (!alvo || !estadoCrono) return;

    const ativa = estadoCrono.ativa;
    const j = estadoCrono.jornada || {};

    if (ativa && !ativa.pausado) {
      alvo.innerHTML =
        '<div class="crono-pill gravando">' +
          '<button type="button" class="crono-pill-main" data-crono-acao="ir-painel" title="Cronômetro gravando em T#' + esc(ativa.taskId) + ' — ' + esc(ativa.assunto) + '">' +
            '<span class="crono-dot gravando" aria-hidden="true"></span>' +
            '<span class="crono-pill-clock" data-crono-relogio>' + esc(formatarSegundosRelogio(segundosSessaoAoVivo())) + '</span>' +
            '<span class="crono-pill-task">T#' + esc(ativa.taskId) + '</span>' +
          '</button>' +
          '<span class="crono-pill-actions">' +
            '<button type="button" class="crono-mini-btn" data-crono-acao="pausar" title="Pausar cronômetro" aria-label="Pausar cronômetro">⏸</button>' +
            '<button type="button" class="crono-mini-btn parar" data-crono-acao="parar" title="Parar e registrar horas no Redmine" aria-label="Parar e registrar horas">⏹</button>' +
          '</span>' +
        '</div>';
      return;
    }

    if (j.emLimboAtivo) {
      const dur = formatarDuracaoCurtaLimbo(segundosLimboAoVivo());
      alvo.innerHTML =
        '<div class="crono-pill limbo">' +
          '<button type="button" class="crono-pill-main" data-crono-acao="escolher" title="Você está em horário de trabalho sem registrar horas! Clique para iniciar uma tarefa.">' +
            '<span class="crono-dot limbo" aria-hidden="true"></span>' +
            '<span>⚠️ LIMBO · <strong data-crono-limbo-duracao>' + esc(dur) + '</strong></span>' +
          '</button>' +
          '<span class="crono-pill-actions">' +
            '<button type="button" class="crono-mini-btn primario" data-crono-acao="escolher" title="Escolher tarefa e sair do Limbo">▶ Iniciar</button>' +
          '</span>' +
        '</div>';
      return;
    }

    if (ativa && ativa.pausado) {
      alvo.innerHTML =
        '<div class="crono-pill pausado">' +
          '<button type="button" class="crono-pill-main" data-crono-acao="ir-painel" title="Cronômetro pausado em T#' + esc(ativa.taskId) + '">' +
            '<span class="crono-dot pausado" aria-hidden="true"></span>' +
            '<span class="crono-pill-clock" data-crono-relogio>' + esc(formatarSegundosRelogio(segundosSessaoAoVivo())) + '</span>' +
            '<span class="crono-pill-task">T#' + esc(ativa.taskId) + ' (pausada)</span>' +
          '</button>' +
          '<span class="crono-pill-actions">' +
            '<button type="button" class="crono-mini-btn" data-crono-acao="retomar" title="Retomar cronômetro" aria-label="Retomar cronômetro">▶</button>' +
            '<button type="button" class="crono-mini-btn parar" data-crono-acao="parar" title="Salvar e encerrar" aria-label="Salvar e encerrar">⏹</button>' +
          '</span>' +
        '</div>';
      return;
    }

    const rotuloFora = j.fase === 'intervalo_almoco'
      ? `Almoço (volta ${j.expediente?.tardeInicio || '13:30'})`
      : (j.emTurno ? 'Sem tarefa ativa' : `Jornada ${j.expediente?.manhaInicio || '08:30'}–${j.expediente?.tardeFim || '18:00'}`);

    alvo.innerHTML =
      '<div class="crono-pill neutro">' +
        '<button type="button" class="crono-pill-main" data-crono-acao="escolher" title="Iniciar registro de horas (Ctrl+Shift+H)">' +
          '<span class="crono-dot" aria-hidden="true"></span>' +
          '<span>' + esc(rotuloFora) + '</span>' +
        '</button>' +
        '<span class="crono-pill-actions">' +
          '<button type="button" class="crono-mini-btn" data-crono-acao="escolher" title="Iniciar cronômetro em uma tarefa">▶</button>' +
        '</span>' +
      '</div>';
  }

  function renderizarBannerLimboGlobal() {
    const container = document.getElementById('cronoLimboBanner');
    if (!container || !estadoCrono) return;

    const j = estadoCrono.jornada || {};
    const ativa = estadoCrono.ativa;
    const ultima = estadoCrono.ultimaTarefa;

    if (j.emLimboSilenciado) {
      const ate = formatarHorarioLocalIso(j.silenciadoAte);
      container.innerHTML =
        '<div class="crono-limbo-silenciado">' +
          '<span>🔕 <strong>Alerta de Limbo silenciado' + (ate ? ' até ' + esc(ate) : '') + '</strong> — Expediente ativo sem tarefa registrando horas.</span>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button type="button" class="btn pequeno" data-crono-acao="escolher">▶ Iniciar tarefa</button>' +
            '<button type="button" class="btn secundario pequeno" data-crono-acao="reativar-alerta">Reativar avisos</button>' +
          '</div>' +
        '</div>';
      return;
    }

    if (!j.emLimboAtivo) {
      container.innerHTML = '';
      return;
    }

    const segLimbo = segundosLimboAoVivo();
    const durTexto = formatarDuracaoCurtaLimbo(segLimbo);
    const minLimbo = Math.floor(segLimbo / 60);
    const desdeHora = formatarHorarioLocalIso(j.limboDesde);
    const turnoTexto = j.turnoAtual ? `${j.turnoAtual.nome} (${j.turnoAtual.inicio}–${j.turnoAtual.fim})` : 'Expediente ativo';
    const horasHojeTexto = `${(Number(estadoCrono.totalHorasHojeEfetivo) || 0).toFixed(2).replace('.', ',')}h / 7,00h`;
    const perm = statusPermissaoDesktop();

    const titulo = ativa?.pausado
      ? `VOCÊ ESTÁ NO LIMBO! A tarefa T#${ativa.taskId} está PAUSADA há `
      : 'VOCÊ ESTÁ NO LIMBO! Nenhuma hora está sendo registrada há ';

    let botoesPrincipais = '';
    if (ativa?.pausado) {
      botoesPrincipais +=
        '<button type="button" class="btn pequeno btn-limbo-primario" data-crono-acao="retomar">▶ Retomar T#' + esc(ativa.taskId) + '</button>';
      if (minLimbo >= 1) {
        botoesPrincipais +=
          '<button type="button" class="btn pequeno btn-limbo-recuperar" data-crono-acao="retomar-recuperando" title="Retoma o cronômetro somando o tempo que ficou pausado">' +
            '⏪ Retomar (+' + esc(durTexto) + ')' +
          '</button>';
      }
    } else if (ultima?.taskId) {
      botoesPrincipais +=
        '<button type="button" class="btn pequeno btn-limbo-primario" data-crono-acao="iniciar-ultima" data-task-id="' + esc(ultima.taskId) + '">' +
          '▶ Iniciar T#' + esc(ultima.taskId) +
        '</button>';
      if (minLimbo >= 1) {
        botoesPrincipais +=
          '<button type="button" class="btn pequeno btn-limbo-recuperar" data-crono-acao="iniciar-ultima-recuperando" data-task-id="' + esc(ultima.taskId) + '" title="Inicia o cronômetro recuperando o tempo desde ' + esc(desdeHora || 'o início do limbo') + '">' +
            '⏪ Iniciar T#' + esc(ultima.taskId) + ' (+' + esc(durTexto) + ' do limbo)' +
          '</button>';
      }
    }

    const botaoPermissao = (perm === 'default' && estadoCrono.preferencias?.notificacaoWindows !== false)
      ? '<button type="button" class="crono-limbo-perm-btn" data-crono-acao="ativar-perm-win">🔔 Ativar alertas nativos do Windows</button>'
      : '';

    container.innerHTML =
      '<div class="crono-limbo-banner" role="alert">' +
        '<div class="crono-limbo-copy">' +
          '<div class="crono-limbo-beacon" aria-hidden="true">!</div>' +
          '<div>' +
            '<h2 class="crono-limbo-title">' + esc(titulo) + '<span data-crono-limbo-duracao>' + esc(durTexto) + '</span>!</h2>' +
            '<p class="crono-limbo-desc">' +
              (ativa?.pausado
                ? 'Retome o cronômetro em <strong>T#' + esc(ativa.taskId) + ' (' + esc(ativa.assunto) + ')</strong> ou escolha outra tarefa para não perder suas horas.'
                : 'Seu turno de trabalho já começou e não há nenhuma tarefa ativa no cronômetro.' + (ultima?.taskId ? ' Última tarefa trabalhada: <strong>T#' + esc(ultima.taskId) + ' — ' + esc(ultima.assunto) + '</strong>.' : '')) +
            '</p>' +
            '<div class="crono-limbo-meta">' +
              '<span class="crono-limbo-tag">🕒 ' + esc(turnoTexto) + '</span>' +
              (desdeHora ? '<span class="crono-limbo-tag">⏳ Sem registro desde ' + esc(desdeHora) + '</span>' : '') +
              '<span class="crono-limbo-tag">📊 Registrado hoje: ' + esc(horasHojeTexto) + '</span>' +
              botaoPermissao +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="crono-limbo-actions">' +
          botoesPrincipais +
          '<button type="button" class="btn pequeno' + (botoesPrincipais ? ' secundario' : ' btn-limbo-primario') + '" data-crono-acao="escolher">📋 Escolher tarefa...</button>' +
          '<button type="button" class="btn secundario pequeno" data-crono-acao="silenciar-15" title="Pausar alertas de Limbo por 15 minutos">🔕 15 min</button>' +
          '<button type="button" class="btn secundario pequeno" data-crono-acao="encerrar-dia" title="Ocultar alertas de Limbo pelo restante de hoje">✓ Encerrei hoje</button>' +
        '</div>' +
      '</div>';
  }

  function atualizarTextosAoVivoCronometro() {
    if (!estadoCrono) return;
    const relogio = formatarSegundosRelogio(segundosSessaoAoVivo());
    document.querySelectorAll('[data-crono-relogio]').forEach(el => {
      if (el.textContent !== relogio) el.textContent = relogio;
    });
    const durLimbo = formatarDuracaoCurtaLimbo(segundosLimboAoVivo());
    document.querySelectorAll('[data-crono-limbo-duracao]').forEach(el => {
      if (el.textContent !== durLimbo) el.textContent = durLimbo;
    });
    atualizarFaviconETitulo();
    window.dispatchEvent(new CustomEvent('sky-crono-tick', {
      detail: {
        segundosSessao: segundosSessaoAoVivo(),
        segundosLimbo: segundosLimboAoVivo(),
        estado: estadoCrono
      }
    }));
  }

  function aplicarEstadoCronometro(dados, { forcarRender = false } = {}) {
    if (!dados || typeof dados !== 'object') return;
    estadoCrono = dados;
    recebidoCronoEmMs = Date.now();
    cacheTarefasBusca = null; // Invalida cache leve de busca quando tarefas/horas mudam

    const novaChave = calcularChaveEstruturaCrono(dados);
    if (forcarRender || novaChave !== chaveRenderCrono) {
      chaveRenderCrono = novaChave;
      renderizarTopbarCronometro();
      renderizarBannerLimboGlobal();
    }
    atualizarTextosAoVivoCronometro();
    window.dispatchEvent(new CustomEvent('sky-crono-update', { detail: estadoCrono }));
  }

  async function carregarEstadoCronometro() {
    try {
      const res = await fetch('/cronometro/estado');
      if (!res.ok) return null;
      const dados = await res.json();
      aplicarEstadoCronometro(dados);
      return dados;
    } catch (_) {
      return null;
    }
  }

  async function requisitarAcaoCrono(caminho, corpo = {}, msgSucesso = '') {
    try {
      const dados = await window.pedirJson(caminho, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo)
      });
      aplicarEstadoCronometro(dados, { forcarRender: true });
      if (msgSucesso && typeof window.mostrarToast === 'function') {
        window.mostrarToast(msgSucesso);
      }
      return dados;
    } catch (erro) {
      if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(erro.message, 'erro');
      }
      throw erro;
    }
  }

  async function abrirSeletorCronometro(opcoes = {}) {
    const existente = document.getElementById('crono-picker-overlay');
    if (existente) existente.remove();

    const j = estadoCrono?.jornada || {};
    const segLimbo = segundosLimboAoVivo();
    const podeRecuperarLimbo = Boolean(j.emTurno && !j.gravandoAgora && segLimbo >= 60);
    const durLimbo = formatarDuracaoCurtaLimbo(segLimbo);
    const desdeHora = formatarHorarioLocalIso(j.limboDesde);

    const overlay = window.abrirModal(
      '<div class="modal-header">' +
        '<h3>⏱ Iniciar cronômetro SkyRMTT</h3>' +
        '<button type="button" data-fechar aria-label="Fechar">&times;</button>' +
      '</div>' +
      '<div class="modal-body">' +
        (podeRecuperarLimbo
          ? '<label class="crono-recuperar-box">' +
              '<input type="checkbox" id="crono-picker-recuperar" ' + (opcoes.recuperarLimbo !== false ? 'checked' : '') + '>' +
              '<span>⏪ Recuperar os <strong>' + esc(durLimbo) + '</strong> em que fiquei no Limbo' + (desdeHora ? ' (desde ' + esc(desdeHora) + ')' : '') + '</span>' +
            '</label>'
          : '') +
        '<div class="campo">' +
          '<label for="crono-picker-busca">Buscar nas suas tarefas ou digitar número #ID</label>' +
          '<input type="text" id="crono-picker-busca" placeholder="Ex.: 93555 ou nome da funcionalidade / suporte..." autocomplete="off" value="' + esc(opcoes.taskIdSugerido || '') + '">' +
        '</div>' +
        '<div class="crono-picker-lista" id="crono-picker-lista">' +
          '<div style="padding:14px" class="meta">Carregando suas tarefas abertas...</div>' +
        '</div>' +
        '<div class="campo">' +
          '<label for="crono-picker-comentario">Comentário do lançamento (opcional)</label>' +
          '<input type="text" id="crono-picker-comentario" placeholder="Ex.: Análise e implementação da regra...">' +
        '</div>' +
        '<div id="crono-picker-erro" class="aviso erro oculto"></div>' +
      '</div>' +
      '<div class="modal-footer">' +
        '<button type="button" class="btn secundario" data-fechar>Cancelar</button>' +
        '<button type="button" class="btn" id="crono-picker-confirmar">▶ Iniciar registro de horas</button>' +
      '</div>'
    );
    overlay.id = 'crono-picker-overlay';
    overlay.querySelectorAll('[data-fechar]').forEach(b => b.addEventListener('click', () => overlay.remove()));

    const inputBusca = overlay.querySelector('#crono-picker-busca');
    const listaEl = overlay.querySelector('#crono-picker-lista');
    const inputComentario = overlay.querySelector('#crono-picker-comentario');
    const erroEl = overlay.querySelector('#crono-picker-erro');
    const btnConfirmar = overlay.querySelector('#crono-picker-confirmar');

    let tarefasDisponiveis = [];
    let taskIdSelecionado = Number(opcoes.taskIdSugerido) || Number(estadoCrono?.ultimaTarefa?.taskId) || 0;

    function renderizarOpcoesTarefas() {
      const termo = inputBusca.value.trim().toLowerCase();
      const apenasNum = termo.replace(/\D/g, '');
      const filtradas = tarefasDisponiveis.filter(t =>
        !termo ||
        String(t.id).includes(termo) ||
        (t.assunto && t.assunto.toLowerCase().includes(termo)) ||
        (t.sprint && t.sprint.toLowerCase().includes(termo)) ||
        (t.projeto && t.projeto.toLowerCase().includes(termo))
      ).slice(0, 25);

      if (apenasNum && Number(apenasNum) > 0 && !filtradas.some(t => String(t.id) === apenasNum)) {
        taskIdSelecionado = Number(apenasNum);
      } else if (filtradas.length > 0 && !filtradas.some(t => Number(t.id) === taskIdSelecionado)) {
        taskIdSelecionado = Number(filtradas[0].id);
      }

      const itemAvulso = (apenasNum && !filtradas.some(t => String(t.id) === apenasNum))
        ? '<button type="button" class="crono-picker-item selecionada" data-pick-task="' + esc(apenasNum) + '">' +
            '<div>' +
              '<div class="crono-picker-item-title">Iniciar na Tarefa T#' + esc(apenasNum) + '</div>' +
              '<div class="crono-picker-item-sub">Consulta direta no Redmine (Suporte, Planejamento ou outra equipe)</div>' +
            '</div>' +
            '<span class="badge versao">▶ Selecionada</span>' +
          '</button>'
        : '';

      if (filtradas.length === 0 && !itemAvulso) {
        listaEl.innerHTML = '<div style="padding:16px;text-align:center" class="meta">Nenhuma tarefa encontrada. Digite o número #ID da tarefa acima para iniciar diretamente.</div>';
        return;
      }

      listaEl.innerHTML = itemAvulso + filtradas.map(t => {
        const sel = Number(t.id) === taskIdSelecionado;
        const emAndamento = (t.status || '').toLowerCase() === 'em andamento';
        return (
          '<button type="button" class="crono-picker-item' + (sel ? ' selecionada' : '') + '" data-pick-task="' + esc(t.id) + '">' +
            '<div style="min-width:0;flex:1">' +
              '<div class="crono-picker-item-title">T#' + esc(t.id) + ' — ' + esc(t.assunto) + '</div>' +
              '<div class="crono-picker-item-sub">' +
                esc([t.projeto, t.sprint || 'Sem sprint', t.status].filter(Boolean).join(' · ')) +
                (t.horasHoje > 0 ? ' · Hoje: ' + window.formatarHoras(t.horasHoje) : '') +
              '</div>' +
            '</div>' +
            (emAndamento ? '<span class="badge versao">Em andamento</span>' : '') +
          '</button>'
        );
      }).join('');
    }

    fetch('/minhas-tarefas/dados')
      .then(r => (r.ok ? r.json() : { tarefas: [] }))
      .then(dados => {
        if (!overlay.isConnected) return;
        tarefasDisponiveis = dados.tarefas || [];
        // Prioriza tarefa já "Em andamento" no Redmine caso não haja sugestão
        if (!taskIdSelecionado) {
          const emAnd = tarefasDisponiveis.find(t => (t.status || '').toLowerCase() === 'em andamento');
          if (emAnd) taskIdSelecionado = Number(emAnd.id);
          else if (tarefasDisponiveis[0]) taskIdSelecionado = Number(tarefasDisponiveis[0].id);
        }
        renderizarOpcoesTarefas();
      })
      .catch(() => {
        if (overlay.isConnected) {
          listaEl.innerHTML = '<div style="padding:14px" class="meta">Digite o número da tarefa no campo acima para iniciar.</div>';
        }
      });

    inputBusca.addEventListener('input', renderizarOpcoesTarefas);

    async function confirmarInicio(idEscolhido) {
      const num = Number(idEscolhido || taskIdSelecionado || String(inputBusca.value).replace(/\D/g, ''));
      if (!Number.isInteger(num) || num <= 0) {
        erroEl.textContent = 'Selecione uma tarefa na lista ou digite o número #ID da tarefa.';
        erroEl.classList.remove('oculto');
        return;
      }
      const recuperar = Boolean(overlay.querySelector('#crono-picker-recuperar')?.checked);
      btnConfirmar.disabled = true;
      btnConfirmar.textContent = 'Iniciando...';
      erroEl.classList.add('oculto');

      try {
        await requisitarAcaoCrono('/cronometro/iniciar', {
          taskId: num,
          comentario: inputComentario.value.trim(),
          recuperarLimbo: recuperar
        }, `Cronômetro iniciado em T#${num}.`);
        overlay.remove();
      } catch (erro) {
        erroEl.textContent = erro.message;
        erroEl.classList.remove('oculto');
        btnConfirmar.disabled = false;
        btnConfirmar.textContent = '▶ Iniciar registro de horas';
      }
    }

    listaEl.addEventListener('click', ev => {
      const item = ev.target.closest('[data-pick-task]');
      if (!item) return;
      taskIdSelecionado = Number(item.dataset.pickTask);
      renderizarOpcoesTarefas();
    });
    listaEl.addEventListener('dblclick', ev => {
      const item = ev.target.closest('[data-pick-task]');
      if (item) confirmarInicio(Number(item.dataset.pickTask));
    });
    inputBusca.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        confirmarInicio();
      }
    });
    btnConfirmar.addEventListener('click', () => confirmarInicio());
  }

  function tratarCliqueAcaoCrono(evento) {
    const btn = evento.target.closest('[data-crono-acao]');
    if (!btn) return;
    const acao = btn.dataset.cronoAcao;

    if (acao === 'escolher') {
      abrirSeletorCronometro();
    } else if (acao === 'ir-painel') {
      irParaUrl('/minhas-tarefas');
    } else if (acao === 'pausar') {
      requisitarAcaoCrono('/cronometro/pausar', {}, 'Cronômetro pausado.');
    } else if (acao === 'retomar') {
      requisitarAcaoCrono('/cronometro/retomar', { recuperarPausa: false }, 'Cronômetro retomado.');
    } else if (acao === 'retomar-recuperando') {
      requisitarAcaoCrono('/cronometro/retomar', { recuperarPausa: true }, 'Cronômetro retomado incluindo o período de pausa.');
    } else if (acao === 'iniciar-ultima') {
      const id = Number(btn.dataset.taskId || estadoCrono?.ultimaTarefa?.taskId);
      if (id) requisitarAcaoCrono('/cronometro/iniciar', { taskId: id, recuperarLimbo: false }, `Cronômetro iniciado em T#${id}.`);
    } else if (acao === 'iniciar-ultima-recuperando') {
      const id = Number(btn.dataset.taskId || estadoCrono?.ultimaTarefa?.taskId);
      if (id) requisitarAcaoCrono('/cronometro/iniciar', { taskId: id, recuperarLimbo: true }, `Cronômetro iniciado em T#${id} recuperando o tempo de Limbo!`);
    } else if (acao === 'parar') {
      requisitarAcaoCrono('/cronometro/parar', {}, 'Horas salvas no Redmine e cronômetro encerrado.');
    } else if (acao === 'silenciar-15') {
      requisitarAcaoCrono('/cronometro/silenciar', { minutos: 15 }, 'Alerta de Limbo silenciado por 15 minutos.');
    } else if (acao === 'encerrar-dia') {
      requisitarAcaoCrono('/cronometro/silenciar', { encerrarDia: true }, 'Alertas de Limbo encerrados por hoje.');
    } else if (acao === 'reativar-alerta') {
      requisitarAcaoCrono('/cronometro/silenciar', { reativar: true }, 'Alertas de Limbo reativados.');
    } else if (acao === 'ativar-perm-win') {
      solicitarPermissaoDesktop().then(perm => {
        renderizarBannerLimboGlobal();
        if (perm === 'granted' && typeof window.mostrarToast === 'function') {
          window.mostrarToast('Notificações nativas do Windows ativadas!');
        }
      });
    }
  }

  function iniciarMonitorCronometro() {
    document.getElementById('cronoTopbarWidget')?.addEventListener('click', tratarCliqueAcaoCrono);
    document.getElementById('cronoLimboBanner')?.addEventListener('click', tratarCliqueAcaoCrono);

    carregarEstadoCronometro();

    if (!timerTickCrono) {
      timerTickCrono = setInterval(atualizarTextosAoVivoCronometro, 1000);
      timerTickCrono.unref?.();
    }

    if (typeof window.EventSource === 'function' && !eventSourceCrono) {
      try {
        eventSourceCrono = new window.EventSource('/cronometro/eventos');
        eventSourceCrono.addEventListener('init', event => {
          try { aplicarEstadoCronometro(JSON.parse(event.data)); } catch (_) {}
        });
        eventSourceCrono.addEventListener('estado', event => {
          try { aplicarEstadoCronometro(JSON.parse(event.data)); } catch (_) {}
        });
        eventSourceCrono.addEventListener('alerta', event => {
          try {
            const alerta = JSON.parse(event.data);
            mostrarAlertaCronometroWindows(alerta);
            window.dispatchEvent(new CustomEvent('sky-crono-alerta', { detail: alerta }));
          } catch (_) {}
        });
      } catch (_) {}
    }
  }

  window.SkyCronometro = {
    obterEstado: () => estadoCrono,
    atualizarEstado: carregarEstadoCronometro,
    aplicarEstado: aplicarEstadoCronometro,
    iniciar: (taskId, opcoes = {}) => requisitarAcaoCrono('/cronometro/iniciar', { taskId, ...opcoes }, `Cronômetro iniciado em T#${taskId}.`),
    pausar: () => requisitarAcaoCrono('/cronometro/pausar', {}, 'Cronômetro pausado.'),
    retomar: (opcoes = {}) => requisitarAcaoCrono('/cronometro/retomar', opcoes, 'Cronômetro retomado.'),
    parar: (opcoes = {}) => requisitarAcaoCrono('/cronometro/parar', opcoes, 'Horas registradas no Redmine e cronômetro encerrado.'),
    salvarAgora: (opcoes = {}) => requisitarAcaoCrono('/cronometro/salvar-agora', opcoes, 'Horas parciais sincronizadas no Redmine.'),
    atualizarSessao: (opcoes = {}) => requisitarAcaoCrono('/cronometro/sessao', opcoes),
    silenciar: (opcoes = {}) => requisitarAcaoCrono('/cronometro/silenciar', opcoes),
    testarAlerta: () => requisitarAcaoCrono('/cronometro/testar-alerta', {}, 'Alerta de teste enviado.'),
    abrirSeletor: abrirSeletorCronometro,
    formatarSegundos: formatarSegundosRelogio,
    formatarDuracaoLimbo: formatarDuracaoCurtaLimbo,
    segundosSessaoAoVivo,
    segundosLimboAoVivo
  };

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
