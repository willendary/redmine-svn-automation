(() => {
    'use strict';

    let cleanupAtual = null;

    function mount(container) {
        if (cleanupAtual) cleanupAtual();

        const abortController = new AbortController();
        const { signal } = abortController;

        let dados = null;
        let paginaAtivas = 1;
        let porPaginaAtivas = 10;
        let paginaConcluidas = 1;
        let porPaginaConcluidas = 10;
        let paginaNotifs = 1;
        let porPaginaNotifs = 10;
        let paginaEnvio = 1;
        let porPaginaEnvio = 10;
        let escopoQs = 'meu';
        const pessoasSelecionadas = new Set();
        let projetoSelecionado = '';
        let opcoesFiltroQs = null;
        let carregandoOpcoesFiltro = null;

        const el = id => container.querySelector('#' + id) || document.getElementById(id);

        inicializarAbas(container, {
            grupo: 'qs',
            padrao: 'ativas',
            storageKey: 'sky_tab_qs',
            signal
        });

        function ehAtiva(t) {
            return ['aguardando', 'em_teste', 'interrompida', 'aguardando_envio'].includes(t.classificacao);
        }

        function ehConcluida(t) {
            return ['aprovada', 'reprovada', 'cancelada'].includes(t.classificacao);
        }

        function badgeClasseStatus(classificacao) {
            if (classificacao === 'aprovada') return 'qs-pill aprovada';
            if (classificacao === 'reprovada') return 'qs-pill reprovada';
            if (classificacao === 'em_teste') return 'qs-pill em-teste';
            if (classificacao === 'interrompida') return 'qs-pill interrompida';
            if (classificacao === 'cancelada') return 'qs-pill cancelada';
            if (classificacao === 'aguardando_envio') return 'qs-pill aguardando-envio';
            return 'qs-pill aguardando';
        }

        function rotuloEtapa(etapa) {
            if (etapa === 'E04_AGUARDA_ENCAMINHAR_QS_RT') return 'Aguarda envio ao QS (Retorno)';
            if (etapa === 'E04_AGUARDA_ENCAMINHAR_QS') return 'Aguarda envio ao QS';
            return etapa || 'Aguardando envio';
        }

        function formatarTempoDias(dias) {
            if (dias == null) return '—';
            if (dias === 0) return 'Hoje';
            if (dias === 1) return '1 dia';
            return `${dias} dias`;
        }

        function montarQueryFiltro() {
            const params = new URLSearchParams();
            if (escopoQs !== 'meu') params.set('escopo', escopoQs);
            if (escopoQs === 'pessoas') {
                peopleOrdenadas().forEach(nome => params.append('pessoas', nome));
            }
            if (escopoQs === 'projeto' && projetoSelecionado) {
                params.set('projeto', projetoSelecionado);
            }
            const busca = params.toString();
            return busca ? `?${busca}` : '';
        }

        function peopleOrdenadas() {
            return [...pessoasSelecionadas].sort((a, b) => a.localeCompare(b, 'pt-BR'));
        }

        function descricaoFiltro() {
            if (escopoQs === 'todos') return 'Mostrando tarefas de todas as pessoas no QS.';
            if (escopoQs === 'pessoas') {
                return pessoasSelecionadas.size > 0
                    ? 'Mostrando tarefas das pessoas selecionadas.'
                    : 'Selecione uma ou mais pessoas para ver as tarefas no QS.';
            }
            if (escopoQs === 'projeto') {
                return projetoSelecionado
                    ? `Mostrando tarefas do projeto ${projetoSelecionado}.`
                    : 'Selecione um projeto para ver as tarefas no QS.';
            }
            return 'Mostrando tarefas encaminhadas por você ao QS.';
        }

        function atualizarControlesFiltro() {
            const descricao = el('qs-filtro-descricao');
            if (descricao) descricao.textContent = descricaoFiltro();
            el('campo-qs-pessoas')?.classList.toggle('oculto', escopoQs !== 'pessoas');
            el('filtro-qs-projeto')?.classList.toggle('oculto', escopoQs !== 'projeto');
        }

        function limparTarefasFiltro() {
            if (!dados) return;
            dados = { ...dados, tarefas: [], aguardandoEnvio: [] };
            renderizarTudo();
        }

        async function garantirOpcoesFiltro() {
            if (opcoesFiltroQs) return opcoesFiltroQs;
            if (!carregandoOpcoesFiltro) {
                carregandoOpcoesFiltro = pedirJson('/qs/filtros', { signal })
                    .then(res => {
                        opcoesFiltroQs = {
                            pessoas: Array.isArray(res.pessoas) ? res.pessoas : [],
                            projetos: Array.isArray(res.projetos) ? res.projetos : []
                        };
                        return opcoesFiltroQs;
                    })
                    .catch(erro => {
                        carregandoOpcoesFiltro = null;
                        throw erro;
                    });
            }
            return carregandoOpcoesFiltro;
        }

        function renderizarPessoasFiltro() {
            const campo = el('campo-qs-pessoas');
            if (!campo) return;
            const pessoas = opcoesFiltroQs?.pessoas || [];
            if (pessoas.length === 0) {
                campo.innerHTML = '<span class="meta">Nenhuma pessoa encontrada nas tarefas do QS.</span>';
                return;
            }
            campo.innerHTML = pessoas.map(nome => `
                <label class="qs-pessoa-chip${pessoasSelecionadas.has(nome) ? ' marcada' : ''}">
                    <input type="checkbox" value="${escapar(nome)}"${pessoasSelecionadas.has(nome) ? ' checked' : ''}>
                    <span>${escapar(nome)}</span>
                </label>
            `).join('');
            campo.querySelectorAll('input[type="checkbox"]').forEach(chk => {
                chk.addEventListener('change', () => {
                    if (chk.checked) pessoasSelecionadas.add(chk.value);
                    else pessoasSelecionadas.delete(chk.value);
                    chk.closest('.qs-pessoa-chip')?.classList.toggle('marcada', chk.checked);
                    atualizarControlesFiltro();
                    if (pessoasSelecionadas.size === 0) {
                        limparTarefasFiltro();
                        return;
                    }
                    paginaAtivas = 1;
                    paginaConcluidas = 1;
                    paginaEnvio = 1;
                    carregar(false);
                }, { signal });
            });
        }

        function preencherProjetosFiltro() {
            const select = el('filtro-qs-projeto');
            if (!select) return;
            const projetos = opcoesFiltroQs?.projetos || [];
            select.innerHTML = '<option value="">Selecione um projeto...</option>' + projetos
                .map(nome => `<option value="${escapar(nome)}">${escapar(nome)}</option>`)
                .join('');
            if (projetoSelecionado && projetos.includes(projetoSelecionado)) {
                select.value = projetoSelecionado;
            }
        }

        async function aoMudarEscopo() {
            escopoQs = el('filtro-qs-escopo')?.value || 'meu';
            atualizarControlesFiltro();
            if (escopoQs === 'pessoas' || escopoQs === 'projeto') {
                try {
                    await garantirOpcoesFiltro();
                } catch (erro) {
                    if (erro.name === 'AbortError' || signal.aborted) return;
                    mostrarToast(erro.message, 'erro');
                    escopoQs = 'meu';
                    if (el('filtro-qs-escopo')) el('filtro-qs-escopo').value = 'meu';
                    atualizarControlesFiltro();
                    paginaAtivas = 1;
                    paginaConcluidas = 1;
                    paginaEnvio = 1;
                    carregar(false);
                    return;
                }
                if (signal.aborted) return;
                renderizarPessoasFiltro();
                preencherProjetosFiltro();
            }
            if ((escopoQs === 'pessoas' && pessoasSelecionadas.size === 0)
                || (escopoQs === 'projeto' && !projetoSelecionado)) {
                limparTarefasFiltro();
                return;
            }
            paginaAtivas = 1;
            paginaConcluidas = 1;
            paginaEnvio = 1;
            carregar(false);
        }

        function atualizarBotaoPermissao() {
            const btn = el('btn-ativar-alertas');
            if (!btn) return;
            const perm = window.SkyQS?.statusPermissao?.() || 'unsupported';
            if (perm === 'granted') {
                btn.classList.add('qs-perm-ativa');
                btn.disabled = true;
                btn.innerHTML = (window.SkyUI?.icon?.('bell') || '') + '<span>Alertas do Windows ativos</span>';
                btn.title = 'As notificações da área de trabalho já estão liberadas para este site.';
            } else if (perm === 'denied') {
                btn.classList.remove('qs-perm-ativa');
                btn.disabled = false;
                btn.innerHTML = (window.SkyUI?.icon?.('bell') || '') + '<span>Alertas bloqueados</span>';
                btn.title = 'Notificações bloqueadas no navegador. Libere no ícone de cadeado da barra de endereços.';
            } else if (perm === 'unsupported') {
                btn.classList.add('oculto');
            } else {
                btn.classList.remove('qs-perm-ativa');
                btn.disabled = false;
                btn.innerHTML = (window.SkyUI?.icon?.('bell') || '') + '<span>Ativar alertas do Windows</span>';
                btn.title = 'Permitir notificações nativas da área de trabalho quando o QS concluir testes.';
            }
        }

        function abrirModalParecer(tarefa) {
            if (!tarefa) return;
            const tituloId = tarefa.devId ? `T#${tarefa.devId}` : `QS #${tarefa.qsId}`;
            const temOk = Boolean(tarefa.resultadoOk);
            const temNok = Boolean(tarefa.resultadoNok);

            const overlay = abrirModal(`
                <div class="modal-header">
                    <h3>Parecer do QS — ${escapar(tituloId)}</h3>
                    <button type="button" data-fechar aria-label="Fechar">&times;</button>
                </div>
                <div class="modal-body">
                    <div class="qs-modal-meta">
                        <span class="${badgeClasseStatus(tarefa.classificacao)}">${escapar(tarefa.statusQs)}</span>
                        ${tarefa.categoriaNok ? `<span class="badge qs-cat-nok">${escapar(tarefa.categoriaNok)}</span>` : ''}
                        ${tarefa.responsavelQs ? `<span class="meta">Testador: <strong>${escapar(tarefa.responsavelQs)}</strong></span>` : ''}
                        ${tarefa.versaoTeste ? `<span class="meta">Versão teste: <code>${escapar(tarefa.versaoTeste)}</code></span>` : ''}
                    </div>
                    <div class="qs-modal-assunto">${escapar(tarefa.assunto)}</div>
                    ${temOk ? `
                        <div class="qs-parecer-bloco ok">
                            <h4>Resultado Teste OK</h4>
                            <pre>${escapar(tarefa.resultadoOk)}</pre>
                        </div>
                    ` : ''}
                    ${temNok ? `
                        <div class="qs-parecer-bloco nok">
                            <h4>Resultado Teste NOK</h4>
                            <pre>${escapar(tarefa.resultadoNok)}</pre>
                        </div>
                    ` : ''}
                    ${!temOk && !temNok ? '<div class="aviso">O QS ainda não preencheu os campos de resultado nesta tarefa.</div>' : ''}
                </div>
                <div class="modal-footer">
                    ${tarefa.urlQs ? `<a class="btn secundario" href="${escapar(tarefa.urlQs)}" target="_blank" rel="noopener">Abrir tarefa QS #${escapar(tarefa.qsId)} ↗</a>` : ''}
                    ${tarefa.devId ? `<a class="btn" href="/tarefa/${escapar(tarefa.devId)}" data-link-interno>Abrir detalhes T#${escapar(tarefa.devId)}</a>` : ''}
                    <button type="button" class="btn secundario" data-fechar>Fechar</button>
                </div>
            `);

            overlay.querySelectorAll('[data-fechar]').forEach(b => b.addEventListener('click', () => overlay.remove()));
            overlay.querySelectorAll('[data-link-interno]').forEach(a => a.addEventListener('click', () => overlay.remove()));
        }

        function renderizarResumo() {
            const tarefas = dados?.tarefas || [];
            const ativas = tarefas.filter(ehAtiva);
            const emTeste = tarefas.filter(t => t.classificacao === 'em_teste');
            const aprovadas = tarefas.filter(t => t.classificacao === 'aprovada');
            const reprovadas = tarefas.filter(t => t.classificacao === 'reprovada');
            const naFila = tarefas.filter(t => t.classificacao === 'aguardando');

            el('kpi-no-qs').textContent = String(ativas.length);
            el('kpi-no-qs-nota').textContent = naFila.length > 0
                ? `${naFila.length} na fila · ${emTeste.length} em teste`
                : 'Nenhuma pendente no QS';
            el('kpi-em-teste').textContent = String(emTeste.length);
            el('kpi-aprovadas').textContent = String(aprovadas.length);
            el('kpi-reprovadas').textContent = String(reprovadas.length);

            const dot = el('qs-monitor-dot');
            const titulo = el('qs-monitor-titulo');
            const detalhe = el('qs-monitor-detalhe');
            const ativo = dados?.monitorAtivo !== false;
            const intervalo = dados?.intervaloMinutos || 2;
            const ultima = dados?.ultimaVerificacao ? formatarData(dados.ultimaVerificacao) : 'ainda não verificada';

            if (dot) dot.className = `qs-status-dot ${ativo ? 'ativo' : 'pausado'}`;
            if (titulo) {
                titulo.textContent = ativo
                    ? `Monitoramento automático ativo (a cada ${intervalo} min)`
                    : 'Monitoramento automático pausado nas Configurações';
            }
            if (detalhe) {
                const usuario = dados?.usuario?.nome ? `Usuário: ${dados.usuario.nome} · ` : '';
                detalhe.textContent = `${usuario}Última verificação: ${ultima}`;
            }

            el('badge-qs-ativas').textContent = String(ativas.length);
            el('badge-qs-concluidas').textContent = String(tarefas.filter(ehConcluida).length);
            el('badge-qs-notificacoes').textContent = String(dados?.naoLidas || 0);
            el('badge-qs-envio').textContent = String((dados?.aguardandoEnvio || []).length);
        }

        function renderizarAtivas() {
            const corpo = el('corpo-qs-ativas');
            const todasAtivas = (dados?.tarefas || []).filter(ehAtiva);
            const termo = (el('filtro-qs-ativas')?.value || '').trim().toLowerCase();
            const statusFiltro = el('filtro-status-ativas')?.value || 'todas';

            const filtradas = todasAtivas.filter(t => {
                if (statusFiltro !== 'todas' && t.classificacao !== statusFiltro) return false;
                if (!termo) return true;
                const texto = [
                    t.devId, t.qsId, t.assunto, t.sistema, t.projeto,
                    t.responsavelDev, t.responsavelQs, t.sprintQs, t.versaoTeste, t.statusQs
                ].filter(Boolean).join(' ').toLowerCase();
                return texto.includes(termo);
            });

            el('total-qs-ativas').textContent = String(filtradas.length);
            const pag = paginarLista(filtradas, paginaAtivas, porPaginaAtivas);
            paginaAtivas = pag.pagina;

            if (pag.itensPagina.length === 0) {
                corpo.innerHTML = `<tr><td colspan="5" class="estado-vazio">
                    <strong>Nenhuma tarefa encontrada no QS</strong>
                    <p>${todasAtivas.length === 0
                        ? (escopoQs === 'meu'
                            ? 'Você não possui tarefas abertas na fila do QS no momento. Você pode acompanhar qualquer tarefa pelo número acima.'
                            : 'Nenhuma tarefa encontrada para o filtro selecionado.')
                        : 'Ajuste os filtros de busca para ver as tarefas no QS.'}</p>
                </td></tr>`;
            } else {
                corpo.innerHTML = pag.itensPagina.map(t => {
                    const idPrincipal = t.devId
                        ? `<a href="/tarefa/${escapar(t.devId)}" class="task-link">T#${escapar(t.devId)}</a>`
                        : `<span class="task-link">QS #${escapar(t.qsId)}</span>`;
                    const badgeQs = t.qsId
                        ? `<a href="${escapar(t.urlQs)}" target="_blank" rel="noopener" class="badge qs-id-badge" title="Abrir tarefa no projeto QS">QS #${escapar(t.qsId)} ↗</a>`
                        : '<span class="badge">Sem tarefa QS ainda</span>';
                    const progressoHtml = t.classificacao === 'em_teste' && t.progressoQs > 0
                        ? `<div class="qs-progresso"><progress value="${escapar(t.progressoQs)}" max="100"></progress><span>${escapar(t.progressoQs)}%</span></div>`
                        : '';
                    const idRemover = t.observadaManual ? (t.devId || t.qsId) : null;

                    return `<tr data-qs-row="${escapar(t.chave)}">
                        <td>
                            <div class="qs-task-title-line">
                                ${idPrincipal}
                                ${badgeQs}
                                ${t.sistema ? `<span class="badge versao">${escapar(t.sistema)}</span>` : ''}
                                ${t.observadaManual ? '<span class="badge qs-manual-badge">Manual</span>' : ''}
                            </div>
                            <div class="assunto">${escapar(t.assunto)}</div>
                            <div class="meta">
                                ${t.responsavelDev ? `Dev: <strong>${escapar(t.responsavelDev)}</strong> · ` : ''}
                                ${t.versaoTeste ? `Versão teste: <code>${escapar(t.versaoTeste)}</code>` : ''}
                                ${t.versaoTeste && t.projeto ? ' · ' : ''}
                                ${t.projeto ? escapar(t.projeto) : ''}
                            </div>
                        </td>
                        <td>
                            <span class="${badgeClasseStatus(t.classificacao)}">${escapar(t.statusQs)}</span>
                            ${progressoHtml}
                        </td>
                        <td>
                            <div class="qs-tester">${escapar(t.responsavelQs || 'Aguardando atribuição')}</div>
                            <div class="meta">${escapar(t.sprintQs || '—')}</div>
                        </td>
                        <td>
                            <strong>${escapar(formatarTempoDias(t.diasNoQs))}</strong>
                            <div class="meta">${t.atualizadoEm ? `Atualizada ${escapar(formatarData(t.atualizadoEm))}` : ''}</div>
                        </td>
                        <td>
                            <div class="acoes-linha">
                                ${t.urlQs ? `<a class="acao" href="${escapar(t.urlQs)}" target="_blank" rel="noopener">Abrir QS ↗</a>` : ''}
                                ${t.devId ? `<a class="acao" href="/tarefa/${escapar(t.devId)}">Detalhes</a>` : ''}
                                ${idRemover ? `<button type="button" class="acao perigo" data-remover-observada="${escapar(idRemover)}">Deixar de seguir</button>` : ''}
                            </div>
                        </td>
                    </tr>`;
                }).join('');
            }

            corpo.querySelectorAll('[data-remover-observada]').forEach(btn => {
                btn.addEventListener('click', () => removerObservada(btn.dataset.removerObservada), { signal });
            });

            renderizarPaginacao(el('paginacao-qs-ativas'), {
                total: filtradas.length,
                pagina: paginaAtivas,
                porPagina: porPaginaAtivas,
                opcoesTamanho: [10, 20, 50, 0],
                rotuloSingular: 'tarefa no QS',
                rotuloPlural: 'tarefas no QS',
                onMudarPagina: p => { paginaAtivas = p; renderizarAtivas(); },
                onMudarTamanho: tam => { porPaginaAtivas = tam; paginaAtivas = 1; renderizarAtivas(); }
            });
        }

        function renderizarConcluidas() {
            const corpo = el('corpo-qs-concluidas');
            const todas = (dados?.tarefas || []).filter(ehConcluida);
            const termo = (el('filtro-qs-concluidas')?.value || '').trim().toLowerCase();
            const resultadoFiltro = el('filtro-resultado-concluidas')?.value || 'todas';

            const filtradas = todas.filter(t => {
                if (resultadoFiltro !== 'todas' && t.classificacao !== resultadoFiltro) return false;
                if (!termo) return true;
                const texto = [
                    t.devId, t.qsId, t.assunto, t.sistema, t.projeto, t.responsavelDev,
                    t.responsavelQs, t.statusQs, t.categoriaNok, t.versaoTeste
                ].filter(Boolean).join(' ').toLowerCase();
                return texto.includes(termo);
            });

            el('total-qs-concluidas').textContent = String(filtradas.length);
            const pag = paginarLista(filtradas, paginaConcluidas, porPaginaConcluidas);
            paginaConcluidas = pag.pagina;

            if (pag.itensPagina.length === 0) {
                corpo.innerHTML = '<tr><td colspan="5" class="estado-vazio"><strong>Nenhum teste concluído encontrado</strong><p>Assim que o QS finalizar tarefas em Teste OK ou Teste NOK, elas aparecerão aqui.</p></td></tr>';
            } else {
                corpo.innerHTML = pag.itensPagina.map(t => {
                    const temParecer = Boolean(t.resultadoOk || t.resultadoNok);
                    const idPrincipal = t.devId
                        ? `<a href="/tarefa/${escapar(t.devId)}" class="task-link">T#${escapar(t.devId)}</a>`
                        : `<span class="task-link">QS #${escapar(t.qsId)}</span>`;

                    return `<tr data-qs-concluida="${escapar(t.chave)}">
                        <td>
                            <div class="qs-task-title-line">
                                ${idPrincipal}
                                ${t.qsId ? `<a href="${escapar(t.urlQs)}" target="_blank" rel="noopener" class="badge qs-id-badge">QS #${escapar(t.qsId)} ↗</a>` : ''}
                                ${t.sistema ? `<span class="badge versao">${escapar(t.sistema)}</span>` : ''}
                            </div>
                            <div class="assunto">${escapar(t.assunto)}</div>
                            <div class="meta">
                                ${t.responsavelDev ? `Dev: <strong>${escapar(t.responsavelDev)}</strong>` : ''}
                                ${t.responsavelDev && (t.projeto || t.versaoTeste) ? ' · ' : ''}
                                ${t.projeto ? escapar(t.projeto) : ''}
                            </div>
                            ${t.versaoTeste ? `<div class="meta">Versão teste: <code>${escapar(t.versaoTeste)}</code></div>` : ''}
                        </td>
                        <td>
                            <span class="${badgeClasseStatus(t.classificacao)}">${escapar(t.statusQs)}</span>
                            ${t.categoriaNok ? `<div class="meta qs-cat-nok-text">${escapar(t.categoriaNok)}</div>` : ''}
                        </td>
                        <td>${escapar(t.responsavelQs || '—')}</td>
                        <td>${escapar(formatarData(t.dataResolvidaQs || t.atualizadoEm) || '—')}</td>
                        <td>
                            <div class="acoes-linha">
                                ${temParecer ? `<button type="button" class="acao" data-ver-parecer="${escapar(t.chave)}">Ver parecer</button>` : ''}
                                ${t.urlQs ? `<a class="acao" href="${escapar(t.urlQs)}" target="_blank" rel="noopener">Abrir QS ↗</a>` : ''}
                            </div>
                        </td>
                    </tr>`;
                }).join('');
            }

            corpo.querySelectorAll('[data-ver-parecer]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tarefa = todas.find(item => item.chave === btn.dataset.verParecer);
                    abrirModalParecer(tarefa);
                }, { signal });
            });

            renderizarPaginacao(el('paginacao-qs-concluidas'), {
                total: filtradas.length,
                pagina: paginaConcluidas,
                porPagina: porPaginaConcluidas,
                opcoesTamanho: [10, 20, 50, 0],
                rotuloSingular: 'teste concluído',
                rotuloPlural: 'testes concluídos',
                onMudarPagina: p => { paginaConcluidas = p; renderizarConcluidas(); },
                onMudarTamanho: tam => { porPaginaConcluidas = tam; paginaConcluidas = 1; renderizarConcluidas(); }
            });
        }

        function renderizarNotificacoes() {
            const alvo = el('lista-qs-notificacoes');
            const notifs = dados?.notificacoes || [];
            el('total-qs-notificacoes').textContent = String(notifs.length);

            const pag = paginarLista(notifs, paginaNotifs, porPaginaNotifs);
            paginaNotifs = pag.pagina;

            if (pag.itensPagina.length === 0) {
                alvo.innerHTML = `<div class="estado-vazio">
                    <strong>Nenhuma notificação registrada ainda</strong>
                    <p>O monitor salva automaticamente aqui cada vez que o QS concluir um teste (Teste OK ou Teste NOK). Use "Testar alerta" no topo para validar os avisos no Windows.</p>
                </div>`;
            } else {
                alvo.innerHTML = pag.itensPagina.map(n => `
                    <article class="qs-notif-card${n.lida ? '' : ' nao-lida'} tipo-${escapar(n.tipo || 'info')}" data-notif-card="${escapar(n.id)}">
                        <div class="qs-notif-card-head">
                            <div class="qs-notif-card-title">
                                ${!n.lida ? '<span class="qs-unread-dot" title="Não lida"></span>' : ''}
                                <strong>${escapar(n.titulo)}</strong>
                                ${n.statusAnterior && n.statusNovo ? `<span class="badge">${escapar(n.statusAnterior)} → ${escapar(n.statusNovo)}</span>` : ''}
                            </div>
                            <time class="meta">${escapar(formatarData(n.criadaEm))}</time>
                        </div>
                        <p class="qs-notif-card-msg">${escapar(n.mensagem)}</p>
                        ${n.resumoResultado ? `<div class="qs-notif-card-resumo">${escapar(n.resumoResultado)}</div>` : ''}
                        <div class="qs-notif-card-actions">
                            ${n.urlQs ? `<a class="acao" href="${escapar(n.urlQs)}" target="_blank" rel="noopener">Abrir no QS ↗</a>` : ''}
                            ${n.devId ? `<a class="acao" href="/tarefa/${escapar(n.devId)}">Ver T#${escapar(n.devId)}</a>` : ''}
                            ${!n.lida ? `<button type="button" class="acao" data-marcar-lida="${escapar(n.id)}">Marcar como lida</button>` : '<span class="meta">Lida</span>'}
                        </div>
                    </article>
                `).join('');
            }

            alvo.querySelectorAll('[data-marcar-lida]').forEach(btn => {
                btn.addEventListener('click', () => marcarLida(btn.dataset.marcarLida), { signal });
            });

            renderizarPaginacao(el('paginacao-qs-notificacoes'), {
                total: notifs.length,
                pagina: paginaNotifs,
                porPagina: porPaginaNotifs,
                opcoesTamanho: [10, 20, 50, 0],
                rotuloSingular: 'notificação',
                rotuloPlural: 'notificações',
                onMudarPagina: p => { paginaNotifs = p; renderizarNotificacoes(); },
                onMudarTamanho: tam => { porPaginaNotifs = tam; paginaNotifs = 1; renderizarNotificacoes(); }
            });
        }

        function renderizarAguardandoEnvio() {
            const corpo = el('corpo-qs-envio');
            const lista = dados?.aguardandoEnvio || [];
            const termo = (el('filtro-qs-envio')?.value || '').trim().toLowerCase();

            const filtradas = lista.filter(t => {
                if (!termo) return true;
                const texto = [t.devId, t.assunto, t.sistema, t.sprintDev, t.versaoTeste].filter(Boolean).join(' ').toLowerCase();
                return texto.includes(termo);
            });

            el('total-qs-envio').textContent = String(filtradas.length);
            const pag = paginarLista(filtradas, paginaEnvio, porPaginaEnvio);
            paginaEnvio = pag.pagina;

            if (pag.itensPagina.length === 0) {
                corpo.innerHTML = '<tr><td colspan="4" class="estado-vazio"><strong>Nenhuma tarefa aguardando envio ao QS</strong><p>Todas as suas tarefas resolvidas já foram encaminhadas ou fechadas.</p></td></tr>';
            } else {
                corpo.innerHTML = pag.itensPagina.map(t => `
                    <tr>
                        <td>
                            <div class="qs-task-title-line">
                                <a href="/tarefa/${escapar(t.devId)}" class="task-link">T#${escapar(t.devId)}</a>
                                ${t.sistema ? `<span class="badge versao">${escapar(t.sistema)}</span>` : ''}
                            </div>
                            <div class="assunto">${escapar(t.assunto)}</div>
                        </td>
                        <td>
                            <div>${escapar(t.sprintDev || '—')}</div>
                            ${t.versaoTeste ? `<div class="meta">Versão teste: <code>${escapar(t.versaoTeste)}</code></div>` : ''}
                        </td>
                        <td><span class="qs-pill aguardando-envio">${escapar(rotuloEtapa(t.etapaAtual))}</span></td>
                        <td>
                            <div class="acoes-linha">
                                ${t.urlDev ? `<a class="acao" href="${escapar(t.urlDev)}" target="_blank" rel="noopener">Abrir no Redmine ↗</a>` : ''}
                                <a class="acao" href="/tarefa/${escapar(t.devId)}">Detalhes</a>
                            </div>
                        </td>
                    </tr>
                `).join('');
            }

            renderizarPaginacao(el('paginacao-qs-envio'), {
                total: filtradas.length,
                pagina: paginaEnvio,
                porPagina: porPaginaEnvio,
                opcoesTamanho: [10, 20, 50, 0],
                rotuloSingular: 'tarefa aguardando envio',
                rotuloPlural: 'tarefas aguardando envio',
                onMudarPagina: p => { paginaEnvio = p; renderizarAguardandoEnvio(); },
                onMudarTamanho: tam => { porPaginaEnvio = tam; paginaEnvio = 1; renderizarAguardandoEnvio(); }
            });
        }

        function renderizarTudo() {
            if (signal.aborted || !dados) return;
            el('aviso').innerHTML = '';
            renderizarResumo();
            renderizarAtivas();
            renderizarConcluidas();
            renderizarNotificacoes();
            renderizarAguardandoEnvio();
            atualizarBotaoPermissao();
            window.SkyQS?.aplicarResumo?.(dados);
        }

        async function carregar(forcar = false) {
            const btn = el('btn-verificar-qs');
            if (btn) btn.disabled = true;
            try {
                const query = montarQueryFiltro();
                const url = forcar ? `/qs/verificar${query}` : `/qs/dados${query}`;
                const opcoes = forcar ? { method: 'POST', signal } : { signal };
                dados = await pedirJson(url, opcoes);
                if (signal.aborted) return;
                renderizarTudo();
                if (forcar) {
                    const novas = dados.novasNotificacoes?.length || 0;
                    mostrarToast(
                        novas > 0
                            ? `Verificação concluída: ${novas} nova(s) atualização(ões) do QS!`
                            : 'Verificação concluída. Nenhuma mudança nova no QS.'
                    );
                }
            } catch (erro) {
                if (erro.name === 'AbortError' || signal.aborted) return;
                el('aviso').innerHTML = `<div class="aviso erro">${escapar(erro.message)}</div>`;
                el('corpo-qs-ativas').innerHTML = '<tr><td colspan="5" class="meta">Não foi possível consultar o QS no Redmine.</td></tr>';
                el('corpo-qs-concluidas').innerHTML = '<tr><td colspan="5" class="meta">—</td></tr>';
                el('corpo-qs-envio').innerHTML = '<tr><td colspan="4" class="meta">—</td></tr>';
            } finally {
                if (!signal.aborted && btn) btn.disabled = false;
            }
        }

        async function marcarLida(id) {
            try {
                const res = await pedirJson('/qs/notificacoes/ler', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id }),
                    signal
                });
                if (signal.aborted) return;
                if (dados) {
                    dados.notificacoes = res.notificacoes;
                    dados.naoLidas = res.naoLidas;
                    renderizarResumo();
                    renderizarNotificacoes();
                }
                window.SkyQS?.aplicarResumo?.(res);
            } catch (erro) {
                if (erro.name !== 'AbortError') mostrarToast(erro.message, 'erro');
            }
        }

        async function marcarTodasLidas() {
            try {
                const res = await pedirJson('/qs/notificacoes/ler', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ todas: true }),
                    signal
                });
                if (signal.aborted) return;
                if (dados) {
                    dados.notificacoes = res.notificacoes;
                    dados.naoLidas = res.naoLidas;
                    renderizarResumo();
                    renderizarNotificacoes();
                }
                window.SkyQS?.aplicarResumo?.(res);
                mostrarToast('Todas as notificações foram marcadas como lidas.');
            } catch (erro) {
                if (erro.name !== 'AbortError') mostrarToast(erro.message, 'erro');
            }
        }

        async function limparNotificacoes() {
            try {
                const res = await pedirJson('/qs/notificacoes', { method: 'DELETE', signal });
                if (signal.aborted) return;
                if (dados) {
                    dados.notificacoes = res.notificacoes;
                    dados.naoLidas = res.naoLidas;
                    renderizarResumo();
                    renderizarNotificacoes();
                }
                window.SkyQS?.aplicarResumo?.(res);
                mostrarToast('Histórico de notificações limpo.');
            } catch (erro) {
                if (erro.name !== 'AbortError') mostrarToast(erro.message, 'erro');
            }
        }

        async function adicionarObservada(event) {
            event.preventDefault();
            const input = el('input-observar-id');
            const btn = el('btn-observar-tarefa');
            const valor = (input?.value || '').trim();
            if (!valor) return;

            if (btn) btn.disabled = true;
            try {
                const resposta = await pedirJson('/qs/observar', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ taskId: valor }),
                    signal
                });
                if (signal.aborted) return;
                input.value = '';
                if (escopoQs === 'meu') {
                    dados = resposta;
                    renderizarTudo();
                } else {
                    await carregar(false);
                }
                mostrarToast(`Tarefa #${valor.replace(/\D/g, '')} adicionada ao acompanhamento do QS.`);
            } catch (erro) {
                if (erro.name !== 'AbortError') mostrarToast(erro.message, 'erro');
            } finally {
                if (!signal.aborted && btn) btn.disabled = false;
            }
        }

        async function removerObservada(id) {
            try {
                const resposta = await pedirJson(`/qs/observar/${encodeURIComponent(id)}`, { method: 'DELETE', signal });
                if (signal.aborted) return;
                if (escopoQs === 'meu') {
                    dados = resposta;
                    renderizarTudo();
                } else {
                    await carregar(false);
                }
                mostrarToast(`Tarefa #${id} removida do acompanhamento manual.`);
            } catch (erro) {
                if (erro.name !== 'AbortError') mostrarToast(erro.message, 'erro');
            }
        }

        async function testarAlerta() {
            const btn = el('btn-testar-alerta');
            if (btn) btn.disabled = true;
            try {
                if (window.SkyQS?.statusPermissao?.() === 'default') {
                    await window.SkyQS.solicitarPermissao();
                }
                const res = await pedirJson('/qs/testar-notificacao', { method: 'POST', signal });
                if (signal.aborted) return;
                if (dados) {
                    dados.notificacoes = res.notificacoes;
                    dados.naoLidas = res.naoLidas;
                    renderizarResumo();
                    renderizarNotificacoes();
                }
                window.SkyQS?.aplicarResumo?.(res);
                // Em ambientes sem SSE (ex.: testes), exibe feedback imediato
                if (typeof window.EventSource !== 'function' && res.notificacao) {
                    window.SkyQS?.notificarSistema?.(res.notificacao);
                }
            } catch (erro) {
                if (erro.name !== 'AbortError') mostrarToast(erro.message, 'erro');
            } finally {
                if (!signal.aborted && btn) btn.disabled = false;
            }
        }

        el('btn-verificar-qs')?.addEventListener('click', () => carregar(true), { signal });
        el('btn-testar-alerta')?.addEventListener('click', testarAlerta, { signal });
        el('btn-ativar-alertas')?.addEventListener('click', async () => {
            const perm = await window.SkyQS?.solicitarPermissao?.();
            atualizarBotaoPermissao();
            if (perm === 'granted') {
                mostrarToast('Alertas do Windows ativados! Você será avisado quando o QS terminar um teste.');
            } else if (perm === 'denied') {
                mostrarToast('Notificações bloqueadas no navegador. Libere nas configurações do site.', 'erro');
            }
        }, { signal });
        el('form-observar-qs')?.addEventListener('submit', adicionarObservada, { signal });
        el('btn-ler-todas-qs')?.addEventListener('click', marcarTodasLidas, { signal });
        el('btn-limpar-notifs-qs')?.addEventListener('click', limparNotificacoes, { signal });

        el('filtro-qs-escopo')?.addEventListener('change', aoMudarEscopo, { signal });
        el('filtro-qs-projeto')?.addEventListener('change', () => {
            projetoSelecionado = el('filtro-qs-projeto')?.value || '';
            atualizarControlesFiltro();
            if (!projetoSelecionado) {
                limparTarefasFiltro();
                return;
            }
            paginaAtivas = 1;
            paginaConcluidas = 1;
            paginaEnvio = 1;
            carregar(false);
        }, { signal });
        el('filtro-qs-ativas')?.addEventListener('input', () => { paginaAtivas = 1; renderizarAtivas(); }, { signal });
        el('filtro-status-ativas')?.addEventListener('change', () => { paginaAtivas = 1; renderizarAtivas(); }, { signal });
        el('filtro-qs-concluidas')?.addEventListener('input', () => { paginaConcluidas = 1; renderizarConcluidas(); }, { signal });
        el('filtro-resultado-concluidas')?.addEventListener('change', () => { paginaConcluidas = 1; renderizarConcluidas(); }, { signal });
        el('filtro-qs-envio')?.addEventListener('input', () => { paginaEnvio = 1; renderizarAguardandoEnvio(); }, { signal });

        // Sincroniza quando o agendador em segundo plano ou o sino da topbar atualizar notificacoes
        window.addEventListener('sky-qs-update', event => {
            if (!dados || !event.detail) return;
            const d = event.detail;
            if (Array.isArray(d.notificacoes)) {
                dados.notificacoes = d.notificacoes;
                dados.naoLidas = d.naoLidas;
                if (d.ultimaVerificacao) dados.ultimaVerificacao = d.ultimaVerificacao;
                renderizarResumo();
                renderizarNotificacoes();
            }
        }, { signal });

        window.addEventListener('sky-qs-notification', () => {
            // Recarrega a lista completa quando chegar evento real de mudança de status
            carregar(false);
        }, { signal });

        window.addEventListener('sky-qs-permission', atualizarBotaoPermissao, { signal });

        atualizarBotaoPermissao();
        atualizarControlesFiltro();
        carregar(false);

        cleanupAtual = () => {
            abortController.abort();
            cleanupAtual = null;
        };
    }

    function unmount() {
        if (cleanupAtual) cleanupAtual();
    }

    window.SkyPages = window.SkyPages || {};
    window.SkyPages.qs = { mount, unmount };
})();
