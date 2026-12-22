(() => {
    'use strict';

    let cleanupAtual = null;

    function mount(container, ctx = {}) {
        if (cleanupAtual) cleanupAtual();

        const abortController = new AbortController();
        const { signal } = abortController;
        const taskId = String(ctx.params?.id || container.dataset.tarefaId || window.location.pathname.split('/').pop()).replace(/\D/g, '');
        let dados = null;
        let paginaFluxo = 1;
        let porPaginaFluxo = 8;

        const el = id => container.querySelector('#' + id) || document.getElementById(id);

        inicializarAbas(container, {
            grupo: 'tarefa',
            padrao: 'branch',
            signal
        });

        function tarefaAtual() {
            return dados ? dados.tarefa : null;
        }

        function versaoDaSprint() {
            const sprint = (tarefaAtual() && tarefaAtual().sprint) || '';
            return sprint.trim().split(' ')[0];
        }

        function anoDaVersao() {
            const match = versaoDaSprint().match(/^(\d{4})/);
            return match ? match[1] : String(new Date().getFullYear());
        }

        function renderizarCabecalho() {
            const tarefa = tarefaAtual();
            if (!tarefa) return;

            document.title = `T#${tarefa.id} - ${tarefa.assunto}`;
            el('titulo').textContent = `T#${tarefa.id} ${tarefa.assunto}`;
            el('subtitulo').textContent =
                [tarefa.projeto, tarefa.tracker, tarefa.responsavel].filter(Boolean).join(' · ');
            el('link-redmine').href = tarefa.url;

            const btnGerarCommit = el('gerar-commit');
            if (btnGerarCommit) {
                btnGerarCommit.onclick = () => abrirGeradorCommit(tarefa);
            }
            el('copiar-titulo').onclick = () => {
                navigator.clipboard.writeText(`T #${tarefa.id} - ${tarefa.assunto}`)
                    .then(() => mostrarToast('Título copiado.'))
                    .catch(erro => mostrarToast(erro.message, 'erro'));
            };

            const chips = [
                `<span class="chip">Status: <strong>${escapar(tarefa.status || '-')}</strong></span>`,
                `<span class="chip">Sprint: <strong>${escapar(tarefa.sprint || '-')}</strong></span>`,
                `<span class="chip">Hoje: <strong>${formatarHoras(tarefa.horasHoje)}</strong></span>`,
                `<span class="chip">Estimadas: <strong>${formatarHoras(tarefa.horasEstimadas)}</strong></span>`,
                `<span class="chip">Gastas: <strong>${formatarHoras(tarefa.horasGastas)}</strong></span>`
            ];
            if (tarefa.versaoTeste) chips.push(`<span class="chip">Versão teste: <strong>${escapar(tarefa.versaoTeste)}</strong></span>`);
            if (tarefa.versaoEstavel) chips.push(`<span class="chip">Versão estável: <strong>${escapar(tarefa.versaoEstavel)}</strong></span>`);
            if (dados?.qs?.id) {
                chips.push(`<a class="chip destaque" href="${escapar(dados.qs.url)}" target="_blank" rel="noopener" style="text-decoration:none;">QS #${escapar(dados.qs.id)}: <strong>${escapar(dados.qs.status || 'No QS')}</strong></a>`);
            }
            el('resumo').innerHTML = chips.join('');
        }

        function renderizarBranch() {
            const alvo = el('branch-conteudo');
            const branch = dados && dados.branch;

            if (!branch || !branch.encontrada) {
                alvo.innerHTML = `
                    <div class="aviso">Nenhuma branch encontrada no SVN para esta tarefa ou para as tarefas do fluxo.</div>
                    ${branch && branch.erro ? `<div class="aviso erro">${escapar(branch.erro)}</div>` : ''}
                    <button type="button" class="btn" id="criar-branch">Criar branch</button>
                `;
                el('criar-branch')?.addEventListener('click', abrirModalCriarBranch, { signal });
                return;
            }

            const via = branch.viaTaskId && String(branch.viaTaskId) !== String(taskId)
                ? `<div class="aviso ok">Branch encontrada via T#${escapar(branch.viaTaskId)} (tarefa relacionada).</div>`
                : '';

            alvo.innerHTML = `
                ${via}
                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                    <input type="text" id="branch-url" readonly value="${escapar(branch.url)}" style="flex:1; min-width:260px; font-family: ui-monospace, Consolas, monospace; font-size:12px;">
                    <button type="button" class="btn secundario" id="copiar-branch">Copiar</button>
                    <button type="button" class="btn secundario" id="log-branch">Ver log</button>
                    <button type="button" class="btn" id="mesclar-branch">Mesclar p/ Trunk</button>
                </div>
            `;

            el('copiar-branch')?.addEventListener('click', () => {
                navigator.clipboard.writeText(branch.url)
                    .then(() => mostrarToast('URL da branch copiada.'))
                    .catch(erro => mostrarToast(erro.message, 'erro'));
            }, { signal });
            el('log-branch')?.addEventListener('click', () => abrirTortoise('log', branch.url), { signal });
            el('mesclar-branch')?.addEventListener('click', () => abrirModalMerge(branch.url), { signal });
        }

        function renderizarFluxo() {
            const corpo = el('fluxo');
            const fluxo = (dados && dados.fluxo) || [];
            const badge = el('badge-tab-fluxo');
            if (badge) badge.textContent = String(fluxo.length);

            const pag = paginarLista(fluxo, paginaFluxo, porPaginaFluxo);
            paginaFluxo = pag.pagina;

            corpo.innerHTML = pag.itensPagina.length > 0
                ? pag.itensPagina.map(item => {
                    const atual = String(item.id) === String(taskId);
                    return `<tr>
                        <td>
                            <a href="/tarefa/${item.id}" class="assunto" style="color:var(--azul); text-decoration:none;">
                                T#${item.id} ${escapar(item.assunto)}
                            </a>
                            <div class="meta">${escapar(item.projeto || '')}</div>
                        </td>
                        <td>${escapar(item.sprint || '-')}</td>
                        <td>
                            <span class="badge${item.fechada ? ' fechada' : ''}">${escapar(item.status || '-')}</span>
                            ${atual ? '<span class="badge versao">esta tarefa</span>' : ''}
                        </td>
                    </tr>`;
                }).join('')
                : '<tr><td colspan="3" class="meta">Nenhuma tarefa relacionada por cópia.</td></tr>';

            renderizarPaginacao(el('paginacao-fluxo'), {
                total: fluxo.length,
                pagina: paginaFluxo,
                porPagina: porPaginaFluxo,
                opcoesTamanho: [8, 15, 30, 0],
                rotuloSingular: 'tarefa relacionada',
                rotuloPlural: 'tarefas relacionadas',
                onMudarPagina: p => { paginaFluxo = p; renderizarFluxo(); },
                onMudarTamanho: t => { porPaginaFluxo = t; paginaFluxo = 1; renderizarFluxo(); }
            });
        }

        function renderizarCronometroTarefa() {
            const barra = el('tarefa-crono-bar');
            const tarefa = tarefaAtual();
            if (!barra || !tarefa) return;
            if (document.activeElement && document.activeElement.id === 'crono-trf-comentario') return;

            const est = window.SkyCronometro?.obterEstado?.();
            const ativa = est?.ativa;
            const ehEsta = ativa && Number(ativa.taskId) === Number(taskId);
            const j = est?.jornada || {};

            if (ehEsta) {
                const relogio = window.SkyCronometro.formatarSegundos(window.SkyCronometro.segundosSessaoAoVivo());
                barra.innerHTML = `
                    <div class="tarefa-crono-card ativa">
                        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
                            <span class="crono-dot ${ativa.pausado ? 'pausado' : 'gravando'}"></span>
                            <strong style="font-family:ui-monospace,Consolas,monospace;font-size:20px" data-crono-relogio>${escapar(relogio)}</strong>
                            <span class="meta">${ativa.pausado ? 'Cronômetro pausado nesta tarefa' : 'Gravando horas no Redmine (CF 12 = SkyRMTT)'}</span>
                        </div>
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:1;justify-content:flex-end">
                            <input type="text" id="crono-trf-comentario" placeholder="Comentário do lançamento..." value="${escapar(ativa.comentario || '')}" style="min-width:200px;max-width:300px;min-height:34px;font-size:12.5px">
                            ${ativa.pausado
                                ? '<button type="button" class="btn pequeno" data-trf-crono="retomar">▶ Retomar</button>'
                                : '<button type="button" class="btn secundario pequeno" data-trf-crono="pausar">⏸ Pausar</button>'}
                            <button type="button" class="btn secundario pequeno" data-trf-crono="salvar">💾 Salvar parcial</button>
                            <button type="button" class="btn pequeno" data-trf-crono="parar">⏹ Parar e registrar</button>
                        </div>
                    </div>
                `;
                return;
            }

            const segLimbo = window.SkyCronometro?.segundosLimboAoVivo?.() || 0;
            const durLimbo = window.SkyCronometro?.formatarDuracaoLimbo?.(segLimbo) || '';
            const textoBotao = ativa
                ? `🔄 Trocar cronômetro (de T#${ativa.taskId} para T#${tarefa.id})`
                : `▶ Iniciar cronômetro em T#${tarefa.id}`;

            barra.innerHTML = `
                <div class="tarefa-crono-card">
                    <div>
                        <strong style="font-size:13.5px;color:var(--ink)">Registro de horas (SkyRMTT)</strong>
                        <div class="meta">Hoje nesta tarefa: <strong>${formatarHoras(tarefa.horasHoje)}</strong> · Total gasto: ${formatarHoras(tarefa.horasGastas)}</div>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                        <button type="button" class="btn pequeno" data-trf-crono="iniciar">${escapar(textoBotao)}</button>
                        ${(!ativa && j.emLimbo && segLimbo >= 60)
                            ? `<button type="button" class="btn pequeno btn-limbo-recuperar" data-trf-crono="iniciar-recuperando">⏪ Iniciar (+${escapar(durLimbo)} do limbo)</button>`
                            : ''}
                    </div>
                </div>
            `;
        }

        function renderizar() {
            if (signal.aborted) return;
            el('aviso').innerHTML = '';
            renderizarCabecalho();
            renderizarCronometroTarefa();
            renderizarBranch();
            renderizarFluxo();
        }

        async function carregar() {
            dados = await pedirJson(`/tarefa/${taskId}/dados`, { signal });
            if (signal.aborted) return;
            renderizar();
        }

        function abrirModalCriarBranch() {
            const versao = versaoDaSprint();
            const ano = anoDaVersao();

            const overlay = abrirModal(`
                <div class="modal-header">
                    <h3>Criar branch — T#${escapar(taskId)}</h3>
                    <button type="button" data-fechar>&times;</button>
                </div>
                <div class="modal-body">
                    <div style="display:flex; gap:12px; flex-wrap:wrap;">
                        <div class="campo" style="flex:1; min-width:160px;">
                            <label for="projeto">Projeto</label>
                            <select id="projeto">
                                <option value="financeiro">Financeiro</option>
                                <option value="skyboletos">Sky Boletos</option>
                                <option value="paineleletronico">Painel Eletrônico</option>
                            </select>
                        </div>
                        <div class="campo" style="flex:1; min-width:160px;">
                            <label for="versao">Versão destino</label>
                            <input type="text" id="versao" value="${escapar(versao)}">
                        </div>
                    </div>
                    <div class="campo">
                        <label for="tag">Basear na tag (ano ${escapar(ano)})</label>
                        <select id="tag"><option value="">-- Trunk (padrão) --</option></select>
                        <small id="tag-status">Carregando tags...</small>
                    </div>
                    <div id="erro-branch" class="aviso erro oculto"></div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn secundario" data-fechar>Cancelar</button>
                    <button type="button" class="btn" id="confirmar-branch">Criar branch</button>
                </div>
            `);

            overlay.querySelectorAll('[data-fechar]').forEach(botao => botao.addEventListener('click', () => overlay.remove()));

            const selectProjeto = overlay.querySelector('#projeto');
            const selectTag = overlay.querySelector('#tag');
            const statusTag = overlay.querySelector('#tag-status');

            async function carregarTags() {
                statusTag.textContent = 'Carregando tags...';
                selectTag.innerHTML = '<option value="">-- Trunk (padrão) --</option>';

                try {
                    const dadosTags = await pedirJson(`/list-tags?year=${encodeURIComponent(ano)}&project=${encodeURIComponent(selectProjeto.value)}`, { signal });
                    if (!overlay.isConnected) return;
                    for (const tag of dadosTags.tags || []) {
                        const opcao = document.createElement('option');
                        opcao.value = tag.value;
                        opcao.textContent = `${tag.label} — ${formatarData(tag.date)}${tag.author ? ` (${tag.author})` : ''}`;
                        selectTag.appendChild(opcao);
                    }
                    statusTag.textContent = (dadosTags.tags || []).length > 0
                        ? 'Sem tag selecionada: a branch nasce do trunk.'
                        : (dadosTags.message || 'Nenhuma tag encontrada; a branch nascerá do trunk.');
                } catch (erro) {
                    if (erro.name !== 'AbortError' && overlay.isConnected) {
                        statusTag.textContent = `Falha ao carregar tags: ${erro.message}`;
                    }
                }
            }

            selectProjeto.addEventListener('change', carregarTags);
            carregarTags();

            overlay.querySelector('#confirmar-branch').addEventListener('click', async evento => {
                const botao = evento.currentTarget;
                const erro = overlay.querySelector('#erro-branch');
                const versaoEscolhida = overlay.querySelector('#versao').value.trim();

                if (!versaoEscolhida) {
                    erro.textContent = 'Informe a versão destino.';
                    erro.classList.remove('oculto');
                    return;
                }

                botao.disabled = true;
                botao.textContent = 'Criando...';
                erro.classList.add('oculto');

                try {
                    const resultado = await pedirJson('/create-branch', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            taskId,
                            version: versaoEscolhida,
                            sourceTag: selectTag.value,
                            year: ano,
                            project: selectProjeto.value
                        })
                    });

                    overlay.remove();
                    mostrarToast(resultado.message || 'Branch criada.');
                    await carregar();
                } catch (falha) {
                    erro.textContent = falha.message;
                    erro.classList.remove('oculto');
                    botao.disabled = false;
                    botao.textContent = 'Criar branch';
                }
            });
        }

        function abrirModalMerge(urlOrigem) {
            const caminhoLocal = localStorage.getItem('svn_local_trunk_path') || 'D:\\sky';

            const overlay = abrirModal(`
                <div class="modal-header">
                    <h3>Mesclar alterações para o Trunk</h3>
                    <button type="button" data-fechar>&times;</button>
                </div>
                <div class="modal-body">
                    <div style="display:flex; gap:12px; flex-wrap:wrap;">
                        <div class="campo" style="flex:1; min-width:220px;">
                            <label>Origem (branch)</label>
                            <input type="text" value="${escapar(urlOrigem)}" readonly style="font-family: ui-monospace, Consolas, monospace; font-size:12px;">
                        </div>
                        <div class="campo" style="flex:1; min-width:220px;">
                            <label for="caminho-local">Caminho local do Trunk</label>
                            <input type="text" id="caminho-local" value="${escapar(caminhoLocal)}">
                        </div>
                    </div>
                    <div class="campo">
                        <label>Revisões</label>
                        <div class="lista-revisoes" id="lista-revisoes">
                            <div style="padding:14px;" class="meta">Carregando histórico...</div>
                        </div>
                    </div>
                    <div class="campo">
                        <label for="comentario-merge">Comentário</label>
                        <textarea id="comentario-merge">Merge T #${escapar(taskId)}: </textarea>
                        <button class="btn secundario pequeno" type="button" id="copiar-comentario" style="align-self:flex-start;">Copiar comentário</button>
                        <small>Use na mensagem de commit após concluir o merge no TortoiseSVN.</small>
                    </div>
                    <div id="erro-merge" class="aviso erro oculto"></div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn secundario" data-fechar>Cancelar</button>
                    <button type="button" class="btn secundario" id="log-merge">Abrir log (Tortoise)</button>
                    <button type="button" class="btn" id="confirmar-merge" disabled>Executar merge</button>
                </div>
            `);

            overlay.querySelectorAll('[data-fechar]').forEach(botao => botao.addEventListener('click', () => overlay.remove()));

            const caminhoInput = overlay.querySelector('#caminho-local');
            caminhoInput.addEventListener('input', () => localStorage.setItem('svn_local_trunk_path', caminhoInput.value));

            overlay.querySelector('#copiar-comentario').addEventListener('click', () => {
                navigator.clipboard.writeText(overlay.querySelector('#comentario-merge').value)
                    .then(() => mostrarToast('Comentário copiado.'))
                    .catch(falha => mostrarToast(falha.message, 'erro'));
            });

            overlay.querySelector('#log-merge').addEventListener('click', () => abrirTortoise('log', urlOrigem));

            const lista = overlay.querySelector('#lista-revisoes');
            const botaoMerge = overlay.querySelector('#confirmar-merge');
            const erro = overlay.querySelector('#erro-merge');

            pedirJson(`/branch-log?url=${encodeURIComponent(urlOrigem)}`, { signal })
                .then(dadosLog => {
                    if (!overlay.isConnected) return;
                    const commits = dadosLog.commits || [];
                    if (commits.length === 0) {
                        lista.innerHTML = '<div style="padding:14px; color:var(--vermelho);">Nenhum commit encontrado.</div>';
                        return;
                    }

                    lista.innerHTML = commits.map(commit => `
                        <label>
                            <input type="checkbox" class="revisao" value="${escapar(commit.revision)}" checked style="width:auto;">
                            <span class="rev">r${escapar(commit.revision)}</span>
                            <span>${escapar(commit.message || '')}</span>
                        </label>
                    `).join('');
                    botaoMerge.disabled = false;
                })
                .catch(falha => {
                    if (falha.name !== 'AbortError' && overlay.isConnected) {
                        lista.innerHTML = `<div style="padding:14px; color:var(--vermelho);">${escapar(falha.message)}</div>`;
                    }
                });

            botaoMerge.addEventListener('click', async () => {
                const caminho = caminhoInput.value.trim();
                const revisoes = [...overlay.querySelectorAll('.revisao:checked')]
                    .map(caixa => caixa.value)
                    .sort((a, b) => Number(a) - Number(b));

                if (caminho.length < 3) {
                    erro.textContent = 'Informe o caminho local do Trunk.';
                    erro.classList.remove('oculto');
                    return;
                }
                if (revisoes.length === 0) {
                    erro.textContent = 'Selecione pelo menos uma revisão.';
                    erro.classList.remove('oculto');
                    return;
                }

                botaoMerge.disabled = true;
                botaoMerge.textContent = 'Abrindo...';
                erro.classList.add('oculto');

                try {
                    await pedirJson('/execute-merge', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ source: urlOrigem, target: caminho, revisions: revisoes })
                    });
                    overlay.remove();
                    mostrarToast('Interface de merge do TortoiseSVN aberta.');
                } catch (falha) {
                    erro.textContent = falha.message;
                    erro.classList.remove('oculto');
                    botaoMerge.disabled = false;
                    botaoMerge.textContent = 'Executar merge';
                }
            });
        }

        async function abrirTortoise(comando, caminho) {
            try {
                await pedirJson('/open-tortoise', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ command: comando, path: caminho })
                });
            } catch (erro) {
                mostrarToast(erro.message, 'erro');
            }
        }

        el('atualizar')?.addEventListener('click', () => {
            carregar().catch(erro => {
                if (erro.name !== 'AbortError') mostrarToast(erro.message, 'erro');
            });
        }, { signal });

        el('tarefa-crono-bar')?.addEventListener('change', evento => {
            if (evento.target.id === 'crono-trf-comentario') {
                window.SkyCronometro?.atualizarSessao({ comentario: evento.target.value });
            }
        }, { signal });

        el('tarefa-crono-bar')?.addEventListener('click', evento => {
            const btn = evento.target.closest('[data-trf-crono]');
            if (!btn) return;
            const acao = btn.dataset.trfCrono;
            const comentario = el('crono-trf-comentario')?.value;

            if (acao === 'iniciar') {
                window.SkyCronometro?.iniciar(Number(taskId), { recuperarLimbo: false });
            } else if (acao === 'iniciar-recuperando') {
                window.SkyCronometro?.iniciar(Number(taskId), { recuperarLimbo: true });
            } else if (acao === 'pausar') {
                window.SkyCronometro?.pausar();
            } else if (acao === 'retomar') {
                window.SkyCronometro?.retomar();
            } else if (acao === 'salvar') {
                window.SkyCronometro?.salvarAgora({ comentario }).then(() => carregar().catch(() => {})).catch(() => {});
            } else if (acao === 'parar') {
                window.SkyCronometro?.parar({ comentario }).then(() => carregar().catch(() => {})).catch(() => {});
            }
        }, { signal });

        window.addEventListener('sky-crono-update', () => {
            if (!signal.aborted) renderizarCronometroTarefa();
        }, { signal });

        carregar().catch(erro => {
            if (erro.name === 'AbortError' || signal.aborted) return;
            el('aviso').innerHTML = `<div class="aviso erro">${escapar(erro.message)}</div>`;
            el('titulo').textContent = 'Tarefa indisponível';
            el('branch-conteudo').textContent = 'Atualize a tarefa para consultar a branch.';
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
    window.SkyPages.tarefa = { mount, unmount };
})();
