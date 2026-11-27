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

        function renderizarLogs() {
            if (signal.aborted || !alvo) return;
            const busca = el('filtro-logs').value.trim().toLocaleLowerCase('pt-BR');
            const lista = registros.filter(linha => linha.toLocaleLowerCase('pt-BR').includes(busca));
            const pertoDoFim = alvo.scrollHeight - alvo.scrollTop - alvo.clientHeight < 60;
            alvo.textContent = lista.join('\n') || (busca ? 'Nenhum registro corresponde à busca.' : 'Nenhuma atividade registrada por enquanto.');
            el('log-count').textContent = lista.length + ' de ' + registros.length + ' registros';
            if (pertoDoFim) alvo.scrollTop = alvo.scrollHeight;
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
        el('filtro-logs')?.addEventListener('input', renderizarLogs, { signal });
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
