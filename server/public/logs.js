(() => {
    'use strict';

    let cleanupAtual = null;

    function mount(container) {
        if (cleanupAtual) cleanupAtual();

        const abortController = new AbortController();
        const { signal } = abortController;
        const el = id => container.querySelector('#' + id) || document.getElementById(id);

        const alvo = el('logs');
        let registros = [];
        let consultando = false;
        let nivelAtual = 'todos';
        let paginaLogs = 1;
        let porPaginaLogs = 50;
        let usuarioEscolheuPagina = false;

        function classificarNivel(linha) {
            const texto = String(linha || '');
            if (/\[(ERROR|ERRO|FATAL)\]/i.test(texto) || /\b(error|erro|falha)\b/i.test(texto)) return 'error';
            if (/\[(WARN|WARNING|AVISO)\]/i.test(texto)) return 'warn';
            return 'info';
        }

        const tabsLogs = inicializarAbas(container, {
            grupo: 'logs',
            padrao: 'todos',
            signal,
            onChange: novaAba => {
                nivelAtual = novaAba;
                usuarioEscolheuPagina = false;
                paginaLogs = 1;
                renderizarLogs();
            }
        });
        nivelAtual = tabsLogs.atual() || 'todos';

        function renderizarLogs() {
            if (signal.aborted || !alvo) return;
            const busca = el('filtro-logs').value.trim().toLocaleLowerCase('pt-BR');
            const filtradosBusca = registros.filter(linha => linha.toLocaleLowerCase('pt-BR').includes(busca));

            let qtdInfo = 0;
            let qtdWarn = 0;
            let qtdError = 0;
            for (const linha of filtradosBusca) {
                const n = classificarNivel(linha);
                if (n === 'error') qtdError++;
                else if (n === 'warn') qtdWarn++;
                else qtdInfo++;
            }
            const bTodos = el('badge-log-todos');
            const bInfo = el('badge-log-info');
            const bWarn = el('badge-log-warn');
            const bError = el('badge-log-error');
            if (bTodos) bTodos.textContent = String(filtradosBusca.length);
            if (bInfo) bInfo.textContent = String(qtdInfo);
            if (bWarn) bWarn.textContent = String(qtdWarn);
            if (bError) bError.textContent = String(qtdError);

            const lista = nivelAtual === 'todos'
                ? filtradosBusca
                : filtradosBusca.filter(linha => classificarNivel(linha) === nivelAtual);

            const totalPaginasCalc = porPaginaLogs > 0 ? Math.max(1, Math.ceil(lista.length / porPaginaLogs)) : 1;
            if (!usuarioEscolheuPagina) {
                paginaLogs = totalPaginasCalc;
            }
            const pag = paginarLista(lista, paginaLogs, porPaginaLogs);
            paginaLogs = pag.pagina;

            const pertoDoFim = alvo.scrollHeight - alvo.scrollTop - alvo.clientHeight < 60;
            alvo.textContent = pag.itensPagina.join('\n') || (busca || nivelAtual !== 'todos'
                ? 'Nenhum registro corresponde aos filtros atuais.'
                : 'Nenhuma atividade registrada por enquanto.');
            el('log-count').textContent = lista.length + ' de ' + registros.length + ' registros';
            if (pertoDoFim && paginaLogs === pag.totalPaginas) alvo.scrollTop = alvo.scrollHeight;

            renderizarPaginacao(el('paginacao-logs'), {
                total: lista.length,
                pagina: paginaLogs,
                porPagina: porPaginaLogs,
                opcoesTamanho: [50, 100, 200, 0],
                rotuloSingular: 'registro',
                rotuloPlural: 'registros',
                dica: 'SVN · Redmine · API',
                onMudarPagina: p => {
                    paginaLogs = p;
                    usuarioEscolheuPagina = p !== pag.totalPaginas;
                    renderizarLogs();
                },
                onMudarTamanho: t => {
                    porPaginaLogs = t;
                    usuarioEscolheuPagina = false;
                    renderizarLogs();
                }
            });
        }

        async function atualizar() {
            if (consultando || signal.aborted) return;
            consultando = true;
            const botao = el('atualizar');
            if (botao) botao.disabled = true;
            try {
                const dados = await pedirJson('/logs/dados', { signal });
                if (signal.aborted) return;
                registros = (dados.logs || []).map(String);
                renderizarLogs();
                el('logs-status').textContent =
                    'Atualizado às ' + new Date().toLocaleTimeString('pt-BR') +
                    (el('logs-auto').checked ? ' · A cada 3 segundos' : ' · Atualização automática pausada');
            } catch (erro) {
                if (erro.name !== 'AbortError' && !signal.aborted) {
                    el('logs-status').textContent = 'Falha ao buscar logs: ' + erro.message;
                }
            } finally {
                consultando = false;
                if (botao && !signal.aborted) botao.disabled = false;
            }
        }

        function limpar() {
            const overlay = abrirModal(
                '<div class="modal-header"><h3>Limpar os logs?</h3><button type="button" data-fechar aria-label="Fechar">×</button></div>' +
                '<div class="modal-body"><p>Os registros atuais serão removidos. Novas operações continuarão aparecendo normalmente.</p><div class="aviso erro oculto" id="erro-limpar"></div></div>' +
                '<div class="modal-footer"><button type="button" class="btn secundario" data-fechar>Cancelar</button><button type="button" class="btn perigo" id="confirmar-limpar">Limpar registros</button></div>'
            );
            overlay.querySelectorAll('[data-fechar]').forEach(botao => botao.addEventListener('click', () => overlay.remove()));
            overlay.querySelector('#confirmar-limpar').addEventListener('click', async event => {
                event.target.disabled = true;
                try {
                    await pedirJson('/clear-logs', { method: 'POST', signal });
                    overlay.remove();
                    usuarioEscolheuPagina = false;
                    await atualizar();
                    mostrarToast('Logs limpos.');
                } catch (erro) {
                    if (erro.name === 'AbortError') return;
                    const aviso = overlay.querySelector('#erro-limpar');
                    aviso.textContent = erro.message;
                    aviso.classList.remove('oculto');
                    event.target.disabled = false;
                }
            });
        }

        el('atualizar')?.addEventListener('click', atualizar, { signal });
        el('limpar')?.addEventListener('click', limpar, { signal });
        el('filtro-logs')?.addEventListener('input', () => {
            usuarioEscolheuPagina = false;
            renderizarLogs();
        }, { signal });
        el('logs-auto')?.addEventListener('change', event => {
            if (event.target.checked) atualizar();
            else el('logs-status').textContent = 'Atualização automática pausada';
        }, { signal });

        atualizar();
        const intervalo = setInterval(() => {
            if (!signal.aborted && el('logs-auto')?.checked && !document.hidden) {
                atualizar();
            }
        }, 3000);

        cleanupAtual = () => {
            clearInterval(intervalo);
            abortController.abort();
            cleanupAtual = null;
        };
    }

    function unmount() {
        if (cleanupAtual) cleanupAtual();
    }

    window.SkyPages = window.SkyPages || {};
    window.SkyPages.logs = { mount, unmount };
})();
