/* Router SPA para o shell único. Gerencia ciclo de vida mount/unmount das telas sem recarregar a página. */
(() => {
  'use strict';
  const ASSET_VERSION = '20261215-1';
  window.SkyPages = window.SkyPages || {};

  const viewCache = new Map();
  const loadedScripts = new Map();
  let currentPage = null;
  let navSeq = 0;

  const ROTAS = {
    '/': {
      key: 'pendentes',
      nav: '/pendentes',
      view: '/views/pendentes.html',
      label: 'Pendentes de merge',
      title: 'Pendentes de merge · Sky Redmine',
      bodyClass: 'page-pendentes',
      shellClass: 'pagina pagina-larga',
      scripts: ['/js/lote.js', '/pendentes.js']
    },
    '/pendentes': {
      key: 'pendentes',
      nav: '/pendentes',
      view: '/views/pendentes.html',
      label: 'Pendentes de merge',
      title: 'Pendentes de merge · Sky Redmine',
      bodyClass: 'page-pendentes',
      shellClass: 'pagina pagina-larga',
      scripts: ['/js/lote.js', '/pendentes.js']
    },
    '/minhas-tarefas': {
      key: 'minhas-tarefas',
      nav: '/minhas-tarefas',
      view: '/views/minhas-tarefas.html',
      label: 'Minhas tarefas',
      title: 'Minhas tarefas · Sky Redmine',
      bodyClass: 'page-minhas-tarefas',
      shellClass: 'pagina',
      scripts: ['/minhas-tarefas.js']
    },
    '/qs': {
      key: 'qs',
      nav: '/qs',
      view: '/views/qs.html',
      label: 'Acompanhamento QS',
      title: 'Acompanhamento QS · Sky Redmine',
      bodyClass: 'page-qs',
      shellClass: 'pagina pagina-larga',
      scripts: ['/qs.js']
    },
    '/config': {
      key: 'config',
      nav: '/config',
      view: '/views/config.html',
      label: 'Configurações',
      title: 'Configurações · Sky Redmine',
      bodyClass: 'page-config',
      shellClass: 'pagina config-shell',
      scripts: ['/config.js']
    },
    '/logs': {
      key: 'logs',
      nav: '/logs',
      view: '/views/logs.html',
      label: 'Logs do sistema',
      title: 'Logs · Sky Redmine',
      bodyClass: 'page-logs',
      shellClass: 'pagina',
      scripts: ['/logs.js']
    }
  };

  function normalizar(rawPath) {
    const clean = (rawPath || '/').replace(/\.html$/, '') || '/';
    const matchTarefa = /^\/tarefa\/(\d+)/.exec(clean);
    if (matchTarefa) {
      return {
        key: 'tarefa',
        nav: '/minhas-tarefas',
        view: '/views/tarefa.html',
        label: 'Detalhes da tarefa',
        title: `T#${matchTarefa[1]} · Sky Redmine`,
        bodyClass: 'page-task',
        shellClass: 'pagina',
        scripts: ['/tarefa.js'],
        params: { id: matchTarefa[1] }
      };
    }
    return { ...(ROTAS[clean] || ROTAS['/pendentes']), params: {} };
  }

  function atualizarClassePagina(bodyClass, shellClass) {
    for (const cls of [...document.body.classList]) {
      if (cls.startsWith('page-')) document.body.classList.remove(cls);
    }
    if (bodyClass) document.body.classList.add(bodyClass);
    const shell = document.getElementById('pagina-shell');
    if (shell && shellClass) shell.className = shellClass;
  }

  function carregarScript(src) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const promessa = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `${src}?v=${ASSET_VERSION}`;
      s.dataset.pageScript = src;
      s.async = false;
      s.addEventListener('load', () => resolve(), { once: true });
      s.addEventListener('error', () => {
        loadedScripts.delete(src);
        reject(new Error(`Falha ao carregar script ${src}`));
      }, { once: true });
      document.head.appendChild(s);
    });
    loadedScripts.set(src, promessa);
    return promessa;
  }

  async function carregarViewHtml(viewUrl) {
    if (viewCache.has(viewUrl)) return viewCache.get(viewUrl);
    const resposta = await fetch(`${viewUrl}?v=${ASSET_VERSION}`);
    if (!resposta.ok) throw new Error(`Tela não encontrada (${resposta.status})`);
    const html = await resposta.text();
    viewCache.set(viewUrl, html);
    return html;
  }

  function desmontarAtual() {
    if (currentPage?.module?.unmount) {
      try { currentPage.module.unmount(); } catch (_) {}
    }
    currentPage = null;

    const modalRoot = document.getElementById('modal-root');
    if (modalRoot) modalRoot.innerHTML = '';
    document.querySelectorAll('.modal-overlay, .diff-modal-overlay').forEach(el => el.remove());
  }

  async function carregar(path) {
    const conteudo = document.getElementById('conteudo');
    const breadLabel = document.getElementById('bread-label');
    if (!conteudo) return;

    const seq = ++navSeq;
    const info = normalizar(path);

    desmontarAtual();
    window.SkyUI?.fecharMenu?.();
    atualizarClassePagina(info.bodyClass, info.shellClass);
    document.title = info.title;
    if (breadLabel) breadLabel.textContent = info.label;
    window.SkyUI?.atualizarNavegacaoAtiva?.(info.nav);

    try {
      const html = await carregarViewHtml(info.view);
      if (seq !== navSeq) return;

      conteudo.innerHTML = html;
      if (info.params?.id) conteudo.dataset.tarefaId = info.params.id;
      else delete conteudo.dataset.tarefaId;

      window.SkyUI?.prepararView?.(conteudo, path);

      for (const src of info.scripts || []) {
        await carregarScript(src);
        if (seq !== navSeq) return;
      }

      const pageModule = window.SkyPages[info.key];
      if (pageModule && typeof pageModule.mount === 'function') {
        currentPage = { key: info.key, module: pageModule };
        pageModule.mount(conteudo, {
          path,
          params: info.params || {},
          navegar
        });
      }

      if (typeof window.scrollTo === 'function') {
        try { window.scrollTo(0, 0); } catch (_) {}
      }
    } catch (erro) {
      if (seq !== navSeq) return;
      conteudo.innerHTML = '';
      const box = document.createElement('div');
      box.className = 'estado-vazio';
      const strong = document.createElement('strong');
      strong.textContent = 'Erro ao carregar a tela';
      const p = document.createElement('p');
      p.textContent = erro.message || 'Falha inesperada.';
      box.append(strong, p);
      conteudo.appendChild(box);
      if (breadLabel) breadLabel.textContent = 'Erro';
    }
  }

  function navegar(url, { replace = false } = {}) {
    const destino = new URL(url, location.origin);
    if (destino.origin !== location.origin) {
      location.href = destino.href;
      return Promise.resolve();
    }
    const novoPath = destino.pathname + destino.search + destino.hash;
    const atual = location.pathname + location.search + location.hash;
    if (novoPath !== atual) {
      if (replace) history.replaceState(null, '', novoPath);
      else history.pushState(null, '', novoPath);
    }
    return carregar(destino.pathname);
  }

  document.addEventListener('click', evento => {
    if (evento.defaultPrevented || evento.button !== 0) return;
    if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
    const link = evento.target.closest('a[href]');
    if (!link) return;
    if (link.target === '_blank' || link.hasAttribute('download')) return;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('javascript:')) return;
    const destino = new URL(href, location.origin);
    if (destino.origin !== location.origin) return;
    evento.preventDefault();
    navegar(destino.pathname + destino.search + destino.hash);
  });

  window.addEventListener('popstate', () => {
    carregar(location.pathname);
  });

  window.SkyRouter = {
    navegar,
    carregar,
    normalizar,
    rotaAtual: () => location.pathname
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => carregar(location.pathname));
  } else {
    carregar(location.pathname);
  }
})();
