(() => {
    'use strict';

    let cleanupAtual = null;

    function mount(container) {
        if (cleanupAtual) cleanupAtual();

        const abortController = new AbortController();
        const { signal } = abortController;
        let listaProjetos = [];
        let paginaProjetos = 1;
        let porPaginaProjetos = 10;

        const el = id => container.querySelector('#' + id) || document.getElementById(id);

        inicializarAbas(container, {
            grupo: 'config',
            padrao: 'preferencias',
            storageKey: 'sky_tab_config',
            signal
        });

        function renderizarSecoes(secoes) {
            const alvo = el('secoes-preferencias');
            if (!alvo) return;

            if (!Array.isArray(secoes) || secoes.length === 0) {
                alvo.innerHTML = '<div class="config-carregando">Nenhuma preferência disponível.</div>';
                return;
            }

            alvo.innerHTML = secoes.map(secao => {
                const perm = window.SkyQS?.statusPermissao?.() || 'default';
                const barraTesteJornada = secao.id === 'jornadaHoras' ? `
                    <div class="config-jornada-testbar">
                        <div>
                            <strong>Diagnóstico de alertas no Windows:</strong>
                            <span>${perm === 'granted'
                                ? '✓ Notificações da área de trabalho autorizadas no Windows.'
                                : (perm === 'denied'
                                    ? '⚠️ Permissão bloqueada no navegador (libere no ícone de cadeado da barra de endereço).'
                                    : 'Clique em "Permitir no Windows" para habilitar alertas mesmo com o navegador minimizado.')}</span>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap">
                            ${perm === 'default' ? '<button type="button" class="btn secundario pequeno" id="btn-cfg-ativar-perm-win">🔔 Permitir no Windows</button>' : ''}
                            <button type="button" class="btn pequeno" id="btn-cfg-testar-limbo">⚡ Testar alerta de Limbo</button>
                        </div>
                    </div>
                ` : '';

                return `
                <section class="config-grupo" aria-labelledby="grupo-${escapar(secao.id)}">
                    <div class="config-grupo-header">
                        <h3 id="grupo-${escapar(secao.id)}">${escapar(secao.titulo)}</h3>
                        <p>${escapar(secao.descricao || '')}</p>
                    </div>
                    ${barraTesteJornada}
                    ${(secao.configuracoes || []).map(item => `
                        <label class="config-item">
                            <span class="config-item-copy">
                                <span class="config-item-title">${escapar(item.titulo)}</span>
                                <span class="config-item-description">${escapar(item.descricao || '')}</span>
                            </span>
                            ${item.tipo === 'select' ? `
                                <select class="config-select" data-preferencia="${escapar(item.id)}" data-preferencia-tipo="number" aria-label="${escapar(item.titulo)}">
                                    ${(item.opcoes || []).map(opcao => `
                                        <option value="${escapar(opcao.valor)}" ${String(opcao.valor) === String(item.valor) ? 'selected' : ''}>${escapar(opcao.rotulo)}</option>
                                    `).join('')}
                                </select>
                            ` : item.tipo === 'time' ? `
                                <input type="time" class="config-time-input" data-preferencia="${escapar(item.id)}" data-preferencia-tipo="time" aria-label="${escapar(item.titulo)}" value="${escapar(item.valor || '')}">
                            ` : `
                                <span class="config-switch">
                                    <input type="checkbox" data-preferencia="${escapar(item.id)}" aria-label="${escapar(item.titulo)}" ${item.valor ? 'checked' : ''}>
                                    <span class="config-switch-track" aria-hidden="true"><span></span></span>
                                </span>
                            `}
                        </label>
                    `).join('')}
                </section>
            `;
            }).join('');

            alvo.querySelectorAll('[data-preferencia]').forEach(controle => {
                controle.addEventListener('change', marcarPreferenciasAlteradas, { signal });
                if (controle.type === 'time') {
                    controle.addEventListener('input', marcarPreferenciasAlteradas, { signal });
                }
            });

            el('btn-cfg-ativar-perm-win')?.addEventListener('click', async () => {
                const res = await window.SkyQS?.solicitarPermissao?.();
                if (!signal.aborted) {
                    renderizarSecoes(secoes);
                    if (res === 'granted') mostrarToast('Notificações do Windows ativadas.');
                }
            }, { signal });

            el('btn-cfg-testar-limbo')?.addEventListener('click', () => {
                window.SkyCronometro?.testarAlerta?.();
            }, { signal });
        }

        function marcarPreferenciasAlteradas() {
            const status = el('status-preferencias');
            status.className = 'config-save-status pendente';
            status.textContent = 'Há alterações não salvas.';
            el('salvar-preferencias').disabled = false;
        }

        async function carregarPreferencias() {
            const dados = await pedirJson('/preferencias', { signal });
            if (signal.aborted) return;
            renderizarSecoes(dados.secoes);
            const status = el('status-preferencias');
            status.className = 'config-save-status';
            status.textContent = 'Preferências carregadas.';
        }

        async function salvarPreferencias() {
            const botao = el('salvar-preferencias');
            const status = el('status-preferencias');
            const valores = Object.fromEntries(
                [...container.querySelectorAll('[data-preferencia]')]
                    .map(controle => {
                        if (controle.tagName === 'SELECT') {
                            return [
                                controle.dataset.preferencia,
                                controle.dataset.preferenciaTipo === 'number' ? Number(controle.value) : controle.value
                            ];
                        }
                        if (controle.dataset.preferenciaTipo === 'time' || controle.type === 'time') {
                            return [controle.dataset.preferencia, controle.value];
                        }
                        return [controle.dataset.preferencia, controle.checked];
                    })
            );

            botao.disabled = true;
            botao.textContent = 'Salvando...';
            status.className = 'config-save-status';
            status.textContent = 'Salvando preferências...';

            try {
                const dados = await pedirJson('/preferencias', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(valores),
                    signal
                });
                if (signal.aborted) return;

                renderizarSecoes(dados.secoes);
                status.className = 'config-save-status sucesso';
                status.textContent = 'Todas as preferências foram salvas.';
                mostrarToast('Preferências salvas.');
                window.SkyCronometro?.atualizarEstado?.();
            } catch (erro) {
                if (erro.name === 'AbortError' || signal.aborted) return;
                status.className = 'config-save-status erro';
                status.textContent = erro.message;
                botao.disabled = false;
            } finally {
                if (!signal.aborted) botao.textContent = 'Salvar preferências';
            }
        }

        async function carregarConfiguracaoRedmine() {
            const dados = await pedirJson('/config-redmine', { signal });
            if (signal.aborted) return;
            el('url').value = dados.url || 'https://redmine.skyinformatica.com.br';

            const status = el('status');
            status.textContent = dados.configurado
                ? 'Conexão ativa. Informe uma nova API key apenas para substituí-la.'
                : 'Nenhuma API key configurada ainda.';
            status.className = `config-save-status ${dados.configurado ? 'sucesso' : ''}`;
        }

        async function salvarConfiguracaoRedmine() {
            const botao = el('salvar');
            const status = el('status');
            const url = el('url').value.trim();
            const apiKey = el('apiKey').value.trim();

            if (!apiKey) {
                status.className = 'config-save-status erro';
                status.textContent = 'Informe a API key para salvar.';
                return;
            }

            botao.disabled = true;
            botao.textContent = 'Validando...';
            status.className = 'config-save-status';
            status.textContent = 'Validando acesso ao Redmine...';

            try {
                const dados = await pedirJson('/config-redmine', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url, apiKey }),
                    signal
                });
                if (signal.aborted) return;

                el('apiKey').value = '';
                status.className = 'config-save-status sucesso';
                status.textContent = `Conexão validada para ${dados.usuario || 'o usuário'}.`;
                mostrarToast('Conexão com Redmine salva.');
            } catch (erro) {
                if (erro.name === 'AbortError' || signal.aborted) return;
                status.className = 'config-save-status erro';
                status.textContent = erro.message;
            } finally {
                if (!signal.aborted) {
                    botao.disabled = false;
                    botao.textContent = 'Salvar e validar';
                }
            }
        }

        async function carregarProjetos() {
            const dados = await pedirJson('/projetos', { signal });
            if (signal.aborted) return;
            listaProjetos = dados.projetos || [];
            renderizarProjetos();
        }

        function renderizarProjetos() {
            const tbody = el('lista-projetos');
            const badge = el('badge-tab-projetos');
            if (badge) badge.textContent = String(listaProjetos.length);
            if (!tbody) return;

            const pag = paginarLista(listaProjetos, paginaProjetos, porPaginaProjetos);
            paginaProjetos = pag.pagina;

            if (listaProjetos.length === 0) {
                tbody.innerHTML = '<tr><td colspan="4" class="estado-vazio">Nenhum projeto cadastrado.</td></tr>';
            } else {
                tbody.innerHTML = pag.itensPagina.map(proj => `
                    <tr>
                        <td>
                            <code>${escapar(proj.chave)}</code>
                            ${proj.padrao ? '<span class="badge versao" style="margin-left:6px;">padrão</span>' : ''}
                        </td>
                        <td>${escapar(proj.branch)}</td>
                        <td>${escapar(proj.tag)}</td>
                        <td style="text-align:center;">
                            ${proj.padrao
                                ? '<span class="meta" title="Módulo nativo">—</span>'
                                : `<button type="button" class="btn secundario pequeno" data-remover-proj="${escapar(proj.chave)}" title="Remover módulo">&times;</button>`}
                        </td>
                    </tr>
                `).join('');
            }

            renderizarPaginacao(el('paginacao-projetos'), {
                total: listaProjetos.length,
                pagina: paginaProjetos,
                porPagina: porPaginaProjetos,
                opcoesTamanho: [10, 20, 50, 0],
                rotuloSingular: 'módulo',
                rotuloPlural: 'módulos',
                onMudarPagina: p => { paginaProjetos = p; renderizarProjetos(); },
                onMudarTamanho: t => { porPaginaProjetos = t; paginaProjetos = 1; renderizarProjetos(); }
            });
        }

        async function adicionarNovoProjeto() {
            const chave = el('novo-proj-chave').value.trim();
            const branch = el('novo-proj-branch').value.trim();
            const tag = el('novo-proj-tag').value.trim();
            const status = el('status-projeto');
            const botao = el('btn-adicionar-projeto');

            if (!chave || !branch) {
                status.className = 'config-save-status erro';
                status.textContent = 'Informe a chave e a pasta da branch.';
                return;
            }

            botao.disabled = true;
            status.className = 'config-save-status';
            status.textContent = 'Adicionando módulo...';

            try {
                await pedirJson('/projetos', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chave, branch, tag }),
                    signal
                });
                if (signal.aborted) return;

                el('novo-proj-chave').value = '';
                el('novo-proj-branch').value = '';
                el('novo-proj-tag').value = '';

                status.className = 'config-save-status sucesso';
                status.textContent = `Módulo "${chave}" cadastrado com sucesso!`;
                mostrarToast(`Projeto ${chave} adicionado.`);
                await carregarProjetos();
            } catch (e) {
                if (e.name === 'AbortError' || signal.aborted) return;
                status.className = 'config-save-status erro';
                status.textContent = e.message;
            } finally {
                if (!signal.aborted) botao.disabled = false;
            }
        }

        async function removerProjeto(chave) {
            if (!window.confirm(`Deseja remover o projeto "${chave}"?`)) return;

            try {
                await pedirJson(`/projetos/${encodeURIComponent(chave)}`, { method: 'DELETE', signal });
                if (signal.aborted) return;
                mostrarToast(`Projeto ${chave} removido.`);
                await carregarProjetos();
            } catch (e) {
                if (e.name !== 'AbortError' && !signal.aborted) {
                    mostrarToast(`Erro ao remover: ${e.message}`, 'erro');
                }
            }
        }

        el('salvar-preferencias')?.addEventListener('click', salvarPreferencias, { signal });
        el('salvar')?.addEventListener('click', salvarConfiguracaoRedmine, { signal });
        el('btn-adicionar-projeto')?.addEventListener('click', adicionarNovoProjeto, { signal });
        el('lista-projetos')?.addEventListener('click', evento => {
            const btn = evento.target.closest('[data-remover-proj]');
            if (btn) removerProjeto(btn.dataset.removerProj);
        }, { signal });

        carregarPreferencias().catch(erro => {
            if (erro.name === 'AbortError' || signal.aborted) return;
            el('secoes-preferencias').innerHTML = `<div class="aviso erro">${escapar(erro.message)}</div>`;
        });
        carregarConfiguracaoRedmine().catch(erro => {
            if (erro.name === 'AbortError' || signal.aborted) return;
            const status = el('status');
            status.className = 'config-save-status erro';
            status.textContent = erro.message;
        });
        carregarProjetos().catch(erro => {
            if (erro.name === 'AbortError' || signal.aborted) return;
            const tbody = el('lista-projetos');
            if (tbody) tbody.innerHTML = `<tr><td colspan="4" class="aviso erro">${escapar(erro.message)}</td></tr>`;
        });

        cleanupAtual = () => {
            abortController.abort();
            cleanupAtual = null;
        };
    }

    function unmount() {
        if (cleanupAtual) cleanupAtual();
    }

    window.SkyPages = window.SkyPages || {};
    window.SkyPages.config = { mount, unmount };
})();
