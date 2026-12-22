(() => {
    'use strict';

    let cleanupAtual = null;

    function mount(container) {
        if (cleanupAtual) cleanupAtual();

        const abortController = new AbortController();
        const { signal } = abortController;

        let tarefas = [];
        let dias = [];
        let totalHoje = 0;
        let exibirFimDeSemana = true;
        let filtro = '';
        let filtroSprint = 'todas';
        let paginaTarefas = 1;
        let porPaginaTarefas = 10;
        let paginaHistorico = 1;
        let porPaginaHistorico = 7;
        let sprintsDados = [];
        let paginaSprints = 1;
        let porPaginaSprints = 6;
        let diaExpandido = null;
        let lancamentosDia = [];
        let atividadesLancamento = [];
        let carregandoLancamentos = false;
        let erroLancamentos = '';
        let dadosSemanais = null;
        let heatmapAbortController = null;
        let sprintsAbortController = null;

        const el = id => container.querySelector('#' + id) || document.getElementById(id);

        inicializarAbas(container, {
            grupo: 'minhas-tarefas',
            padrao: 'tarefas',
            storageKey: 'sky_tab_minhas_tarefas',
            signal
        });

        function preencherFiltroSprints() {
            const select = el('filtro-sprint');
            if (!select) return;
            const sprints = [...new Set(tarefas.map(t => t.sprint || 'Sem sprint'))];
            const anterior = filtroSprint;
            select.innerHTML = '<option value="todas">Todas as sprints</option>'
                + sprints.map(s => `<option value="${escapar(s)}">${escapar(s)}</option>`).join('');
            filtroSprint = (anterior !== 'todas' && sprints.includes(anterior)) ? anterior : 'todas';
            select.value = filtroSprint;
        }

        function htmlBadges(tarefa) {
            const ativaCrono = window.SkyCronometro?.obterEstado?.()?.ativa;
            const ehAtiva = ativaCrono && Number(ativaCrono.taskId) === Number(tarefa.id);
            const badgeCrono = ehAtiva
                ? `<span class="badge badge-crono-linha${ativaCrono.pausado ? ' pausado' : ''}">${ativaCrono.pausado ? '⏸ Pausada' : '● Gravando'}</span>`
                : '';
            const status = `<span class="badge${tarefa.fechada ? ' fechada' : ''}">${escapar(tarefa.status || 'sem status')}</span>`;
            const versaoTeste = tarefa.versaoTeste ? `<span class="badge versao">teste ${escapar(tarefa.versaoTeste)}</span>` : '';
            const versaoEstavel = tarefa.versaoEstavel ? `<span class="badge versao">estável ${escapar(tarefa.versaoEstavel)}</span>` : '';
            return `${badgeCrono}${status}${versaoTeste}${versaoEstavel}`;
        }

        function htmlLinha(tarefa) {
            const ativaCrono = window.SkyCronometro?.obterEstado?.()?.ativa;
            const ehAtiva = ativaCrono && Number(ativaCrono.taskId) === Number(tarefa.id);
            const link = `<a class="task-link" href="/tarefa/${tarefa.id}"><span class="task-number">#${tarefa.id}</span><span class="task-subject">${escapar(tarefa.assunto)}</span></a>`;
            const btnCrono = ehAtiva
                ? (ativaCrono.pausado
                    ? `<button type="button" class="btn pequeno" data-acao="crono-retomar" data-tarefa="${tarefa.id}" aria-label="Retomar cronômetro na tarefa ${tarefa.id}" title="Retomar cronômetro em T#${tarefa.id}">${window.SkyUI.icon('play')}</button>`
                    : `<button type="button" class="btn pequeno" data-acao="crono-parar" data-tarefa="${tarefa.id}" aria-label="Parar e salvar horas da tarefa ${tarefa.id}" title="Parar e registrar horas de T#${tarefa.id}">${window.SkyUI.icon('stop')}</button>`)
                : `<button type="button" class="btn secundario pequeno" data-acao="crono-iniciar" data-tarefa="${tarefa.id}" aria-label="Iniciar cronômetro na tarefa ${tarefa.id}" title="Iniciar cronômetro SkyRMTT em T#${tarefa.id}">${window.SkyUI.icon('play')}</button>`;

            return `
                <tr data-tarefa="${tarefa.id}"${ehAtiva ? ' class="tarefa-crono-ativa"' : ''}>
                    <td>
                        ${link}
                        <div class="meta">${htmlBadges(tarefa)} ${escapar(tarefa.projeto || '')}</div>
                    </td>
                    <td class="sprint-cell">${escapar(tarefa.sprint || '-')}</td>
                    <td class="num">${formatarHoras(tarefa.horasHoje)}</td>
                    <td><div class="row-actions">
                        ${btnCrono}
                        <button type="button" class="btn secundario pequeno" data-acao="lancar-manual" data-tarefa="${tarefa.id}" aria-label="Lançar horas manualmente na tarefa ${tarefa.id}" title="Lançar horas manualmente">${window.SkyUI.icon('clock')}</button>
                        <button type="button" class="btn secundario pequeno" data-acao="gerar-commit" data-tarefa="${tarefa.id}" aria-label="Gerar mensagem de commit da tarefa ${tarefa.id}" title="Gerar mensagem de commit (Padrão Sky)">${window.SkyUI.icon('git-branch')}</button>
                        <button type="button" class="btn secundario pequeno" data-acao="copiar" data-tarefa="${tarefa.id}" aria-label="Copiar título da tarefa ${tarefa.id}" title="Copiar título">${window.SkyUI.icon('copy')}</button>
                    </div></td>
                </tr>
            `;
        }

        function htmlGrupos(lista) {
            const partes = [];
            let sprintAtual = null;

            for (const tarefa of lista) {
                if (tarefa.sprint !== sprintAtual) {
                    sprintAtual = tarefa.sprint;
                    partes.push(`<tr class="linha-grupo"><td colspan="4">${escapar(sprintAtual || 'Sem sprint')}</td></tr>`);
                }
                partes.push(htmlLinha(tarefa));
            }

            return partes.join('');
        }

        function ehFimDeSemana(dia) {
            const [ano, mes, numero] = dia.split('-').map(Number);
            const diaSemana = new Date(ano, mes - 1, numero).getDay();
            return diaSemana === 0 || diaSemana === 6;
        }

        function htmlDetalhesDia(dia) {
            const total = formatarHoras(dia.horas);
            const acaoAdicionar = `<button type="button" class="btn pequeno" data-acao-dia="adicionar" data-dia="${escapar(dia.dia)}">＋ Lançar horas</button>`;

            if (carregandoLancamentos) {
                return `<div class="detalhes-dia"><div class="detalhes-dia-topo"><strong>Lançamentos do dia</strong>${acaoAdicionar}</div><div class="config-carregando">Carregando lançamentos...</div></div>`;
            }
            if (erroLancamentos) {
                return `<div class="detalhes-dia"><div class="detalhes-dia-topo"><strong>Lançamentos do dia</strong>${acaoAdicionar}</div><div class="aviso erro">${escapar(erroLancamentos)}</div></div>`;
            }
            if (lancamentosDia.length === 0) {
                return `<div class="detalhes-dia"><div class="detalhes-dia-topo"><div><strong>Lançamentos do dia</strong><div class="meta">Total: ${total}</div></div>${acaoAdicionar}</div><div class="vazio-lancamentos">Nenhum lançamento registrado neste dia.</div></div>`;
            }

            return `
                <div class="detalhes-dia">
                    <div class="detalhes-dia-topo">
                        <div>
                            <strong>Lançamentos do dia</strong>
                            <div class="meta">${lancamentosDia.length} lançamento(s) · Total ${total}</div>
                        </div>
                        ${acaoAdicionar}
                    </div>
                    <div class="tabela-wrapper">
                        <table class="tabela-lancamentos">
                            <thead><tr><th>Tarefa</th><th>Atividade</th><th>Comentário</th><th class="num">Horas</th><th>Ação</th></tr></thead>
                            <tbody>${lancamentosDia.map(lancamento => `
                                <tr>
                                    <td>${lancamento.taskId
                                        ? (lancamento.urlTarefa
                                            ? `<a href="${escapar(lancamento.urlTarefa)}" target="_blank" rel="noopener" class="assunto">T#${lancamento.taskId} ${escapar(lancamento.assunto || '')}</a>`
                                            : `<span class="assunto">T#${lancamento.taskId}</span>`)
                                        : `<span class="assunto">${escapar(lancamento.projeto ? `Projeto: ${lancamento.projeto}` : 'Lançamento sem tarefa')}</span>`}</td>
                                    <td>${escapar(lancamento.atividade || '-')}</td>
                                    <td>${escapar(lancamento.comentario || '-')}</td>
                                    <td class="num">${formatarHoras(lancamento.horas)}</td>
                                    <td><button type="button" class="btn secundario pequeno" data-acao-dia="editar" data-lancamento="${lancamento.id}">Alterar</button></td>
                                </tr>
                            `).join('')}</tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        function htmlLinhaDia(dia) {
            const aberto = diaExpandido === dia.dia;
            const poucas = dia.horas < 7;
            return `
                <tr class="linha-dia${aberto ? ' aberto' : ''}">
                    <td><button type="button" class="botao-dia" data-dia-toggle="${escapar(dia.dia)}" aria-expanded="${aberto}"><span aria-hidden="true">${aberto ? '▾' : '▸'}</span>${escapar(dia.dia.split('-').reverse().join('/'))}</button></td>
                    <td class="num ${poucas ? 'horas-baixas' : 'horas-ok'}">${formatarHoras(dia.horas)}</td>
                </tr>
                ${aberto ? `<tr class="linha-detalhe-dia"><td colspan="2">${htmlDetalhesDia(dia)}</td></tr>` : ''}
            `;
        }

        function renderizar() {
            if (signal.aborted) return;
            const termo = filtro.toLowerCase();
            const visiveis = tarefas.filter(tarefa => {
                const sprintNome = tarefa.sprint || 'Sem sprint';
                if (filtroSprint !== 'todas' && sprintNome !== filtroSprint) return false;
                return !termo || `${tarefa.id} ${tarefa.assunto} ${tarefa.sprint} ${tarefa.projeto}`.toLowerCase().includes(termo);
            });

            const pagTarefas = paginarLista(visiveis, paginaTarefas, porPaginaTarefas);
            paginaTarefas = pagTarefas.pagina;

            el('corpo').innerHTML = pagTarefas.itensPagina.length > 0
                ? htmlGrupos(pagTarefas.itensPagina)
                : '<tr><td colspan="4" class="estado-vazio"><strong>Nenhuma tarefa por aqui</strong><p>Altere sua busca ou atualize a lista de tarefas.</p></td></tr>';

            renderizarPaginacao(el('paginacao-tarefas'), {
                total: visiveis.length,
                pagina: paginaTarefas,
                porPagina: porPaginaTarefas,
                opcoesTamanho: [10, 20, 50, 0],
                rotuloSingular: 'tarefa',
                rotuloPlural: 'tarefas',
                onMudarPagina: p => { paginaTarefas = p; renderizar(); },
                onMudarTamanho: t => { porPaginaTarefas = t; paginaTarefas = 1; renderizar(); }
            });

            const restante = Math.max(0, 7 - totalHoje);
            const metricas = [
                ['Horas registradas hoje', formatarHoras(totalHoje), 'tempo dedicado às suas entregas', 'clock'],
                ['Tarefas abertas', tarefas.length, 'atribuídas a você no Redmine', 'tasks'],
                ['Tempo para a meta', formatarHoras(restante), restante > 0 ? 'para completar as 7h do dia' : 'meta diária alcançada', 'check'],
                ['Dias com horas', dias.filter(dia => Number(dia.horas) > 0).length, 'nos últimos 10 dias', 'grid']
            ];
            el('resumo').innerHTML = metricas.map(([titulo, valor, nota, simbolo], index) =>
                '<div class="chip' + (index === 0 ? ' destaque' : '') + '"><span>' + titulo + '</span><span class="metric-icon">' + window.SkyUI.icon(simbolo) + '</span><strong>' + escapar(valor) + '</strong><span class="metric-note">' + nota + '</span></div>'
            ).join('');
            el('total-tarefas').textContent = visiveis.length;
            const badgeTarefas = el('badge-tab-tarefas');
            if (badgeTarefas) badgeTarefas.textContent = visiveis.length;
            el('meta-horas').textContent = formatarHoras(totalHoje);
            el('meta-progresso').value = Math.min(7, totalHoje);
            el('meta-restante').textContent = restante > 0 ? 'Faltam ' + formatarHoras(restante) + ' para sua meta.' : 'Meta alcançada. Bom trabalho!';
            const btnMeta = el('btn-completar-meta');
            if (btnMeta) {
                if (restante > 0) {
                    btnMeta.innerHTML = window.SkyUI.icon('check') + '<span>Completar Meta (faltam ' + formatarHoras(restante) + ')</span>';
                    btnMeta.classList.remove('oculto');
                } else {
                    btnMeta.classList.add('oculto');
                }
            }

            const diasVisiveis = exibirFimDeSemana ? dias : dias.filter(dia => !ehFimDeSemana(dia.dia));
            const badgeHistorico = el('badge-tab-historico');
            if (badgeHistorico) badgeHistorico.textContent = diasVisiveis.length;
            const pagHistorico = paginarLista(diasVisiveis, paginaHistorico, porPaginaHistorico);
            paginaHistorico = pagHistorico.pagina;

            el('dias').innerHTML = pagHistorico.itensPagina.length > 0
                ? pagHistorico.itensPagina.map(htmlLinhaDia).join('')
                : '<tr><td colspan="2" class="meta">Sem horas lançadas no período.</td></tr>';

            renderizarPaginacao(el('paginacao-historico'), {
                total: diasVisiveis.length,
                pagina: paginaHistorico,
                porPagina: porPaginaHistorico,
                opcoesTamanho: [7, 10, 20, 0],
                rotuloSingular: 'dia',
                rotuloPlural: 'dias',
                onMudarPagina: p => { paginaHistorico = p; renderizar(); },
                onMudarTamanho: t => { porPaginaHistorico = t; paginaHistorico = 1; renderizar(); }
            });

            renderizarTimesheet();
            renderizarPainelCronometro();
        }

        function renderizarPainelCronometro() {
            const card = el('painel-cronometro-skyrmtt');
            if (!card) return;
            if (document.activeElement && document.activeElement.id === 'crono-mt-comentario') {
                return;
            }

            const est = window.SkyCronometro?.obterEstado?.();
            if (!est) {
                card.className = 'card crono-workspace-card';
                card.innerHTML = '<div class="meta">Sincronizando cronômetro e horários da jornada...</div>';
                return;
            }

            const ativa = est.ativa;
            const j = est.jornada || {};
            const exp = j.expediente || {};
            const expedienteTexto = `Manhã ${exp.manhaInicio || '08:30'}–${exp.manhaFim || '12:00'} · Tarde ${exp.tardeInicio || '13:30'}–${exp.tardeFim || '18:00'}`;

            let estadoClasse = '';
            let pillStatus = `<span class="crono-shift-pill">${escapar(j.turnoAtual?.nome || (j.fase === 'intervalo_almoco' ? 'Intervalo de almoço' : 'Fora do turno'))}</span>`;

            if (ativa && !ativa.pausado) {
                estadoClasse = 'estado-gravando';
                pillStatus = '<span class="crono-shift-pill gravando">● Gravando no Redmine (SkyRMTT · CF 12)</span>';
            } else if (j.emLimboAtivo) {
                estadoClasse = 'estado-limbo';
                const dur = window.SkyCronometro.formatarDuracaoLimbo(window.SkyCronometro.segundosLimboAoVivo());
                pillStatus = `<span class="crono-shift-pill limbo">⚠️ EM LIMBO (<span data-crono-limbo-duracao>${escapar(dur)}</span> sem registrar)</span>`;
            } else if (ativa && ativa.pausado) {
                estadoClasse = 'estado-pausado';
                pillStatus = '<span class="crono-shift-pill pausa">⏸ Cronômetro pausado</span>';
            }

            card.className = `card crono-workspace-card ${estadoClasse}`.trim();

            if (ativa) {
                const relogio = window.SkyCronometro.formatarSegundos(window.SkyCronometro.segundosSessaoAoVivo());
                const opcoesAtiv = (atividadesLancamento && atividadesLancamento.length > 0)
                    ? atividadesLancamento.map(a =>
                        `<option value="${a.id}"${Number(a.id) === Number(ativa.atividadeId) ? ' selected' : ''}>${escapar(a.nome)}</option>`
                    ).join('')
                    : `<option value="${escapar(ativa.atividadeId || 11)}">Atividade #${escapar(ativa.atividadeId || 11)}</option>`;
                const autoSaveNota = est.preferencias?.autoSaveMinutos > 0
                    ? ` · Auto-save a cada ${est.preferencias.autoSaveMinutos} min`
                    : '';

                card.innerHTML = `
                    <div class="crono-card-top">
                        <div class="crono-shift-badges">
                            ${pillStatus}
                            <span class="crono-schedule-text">Jornada: ${escapar(expedienteTexto)}</span>
                        </div>
                        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                            <a href="/config" class="btn secundario pequeno">⚙️ Ajustar jornada</a>
                        </div>
                    </div>
                    <div class="crono-card-body">
                        <div class="crono-timer-big" data-crono-relogio>${escapar(relogio)}</div>
                        <div class="crono-task-info">
                            <a class="crono-task-title" href="/tarefa/${ativa.taskId}">T#${ativa.taskId} — ${escapar(ativa.assunto)}</a>
                            <div class="crono-task-sub">
                                ${escapar([ativa.projeto, ativa.tracker, ativa.sprint].filter(Boolean).join(' · '))}
                                · Hoje nesta tarefa: <strong>${formatarHoras(ativa.horasHojeTarefaEfetiva || 0)}</strong>${escapar(autoSaveNota)}
                            </div>
                        </div>
                    </div>
                    <div class="crono-controls-row">
                        <select id="crono-mt-atividade" aria-label="Atividade do cronômetro">${opcoesAtiv}</select>
                        <input type="text" id="crono-mt-comentario" aria-label="Comentário do cronômetro" placeholder="Comentário para o Redmine (opcional)..." value="${escapar(ativa.comentario || '')}">
                        ${ativa.pausado
                            ? '<button type="button" class="btn pequeno" data-acao-painel-crono="retomar">▶ Retomar</button>'
                            : '<button type="button" class="btn secundario pequeno" data-acao-painel-crono="pausar">⏸ Pausar</button>'}
                        <button type="button" class="btn secundario pequeno" data-acao-painel-crono="salvar-agora" title="Acumular horas parciais agora no Redmine mantendo o cronômetro ativo">💾 Salvar parcial</button>
                        <button type="button" class="btn pequeno" data-acao-painel-crono="parar">⏹ Parar e registrar</button>
                        <button type="button" class="btn secundario pequeno" data-acao-painel-crono="trocar">🔄 Trocar</button>
                    </div>
                `;
                return;
            }

            const ultima = est.ultimaTarefa;
            const segLimbo = window.SkyCronometro.segundosLimboAoVivo();
            const durLimbo = window.SkyCronometro.formatarDuracaoLimbo(segLimbo);

            card.innerHTML = `
                <div class="crono-card-top">
                    <div class="crono-shift-badges">
                        ${pillStatus}
                        <span class="crono-schedule-text">Jornada: ${escapar(expedienteTexto)}</span>
                    </div>
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                        <button type="button" class="btn secundario pequeno" data-acao-painel-crono="testar-alerta" title="Simular notificação de Limbo no Windows">🔔 Testar alerta</button>
                        <a href="/config" class="btn secundario pequeno">⚙️ Ajustar jornada</a>
                    </div>
                </div>
                <div class="crono-card-body">
                    <div class="crono-task-info">
                        <strong style="font-size:14.5px;color:var(--ink)">
                            ${j.emLimboAtivo
                                ? 'Nenhuma tarefa ativa! Inicie o cronômetro abaixo para sair do Limbo.'
                                : 'Cronômetro pronto para registrar horas (compatível com SkyRMTT).'}
                        </strong>
                        <div class="crono-task-sub">
                            ${ultima?.taskId
                                ? `Última tarefa registrada: T#${ultima.taskId} — ${escapar(ultima.assunto || '')}`
                                : 'Clique em ▶ em qualquer tarefa da lista abaixo ou use o seletor rápido.'}
                        </div>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                        ${ultima?.taskId ? `<button type="button" class="btn pequeno" data-acao-painel-crono="iniciar-ultima" data-task-id="${ultima.taskId}">▶ Iniciar T#${ultima.taskId}</button>` : ''}
                        ${(ultima?.taskId && j.emLimbo && segLimbo >= 60)
                            ? `<button type="button" class="btn pequeno btn-limbo-recuperar" data-acao-painel-crono="iniciar-ultima-recuperando" data-task-id="${ultima.taskId}">⏪ Iniciar T#${ultima.taskId} (+${escapar(durLimbo)})</button>`
                            : ''}
                        <button type="button" class="btn ${ultima?.taskId ? 'secundario ' : ''}pequeno" data-acao-painel-crono="escolher">📋 Escolher tarefa...</button>
                    </div>
                </div>
            `;
        }

        function renderizarTimesheet() {
            if (!dadosSemanais || !dadosSemanais.semana) return;
            const { semana, sprint } = dadosSemanais;

            const elSprint = el('sprint-chip');
            if (elSprint) {
                if (sprint && sprint.sprint) {
                    elSprint.innerHTML = `Sprint ativa: <strong>${escapar(sprint.sprint)}</strong> · <strong>${formatarHoras(sprint.totalHoras)}</strong> lançadas`;
                } else {
                    elSprint.innerHTML = 'Nenhuma sprint ativa encontrada';
                }
            }

            const elGrid = el('timesheet-grid');
            if (elGrid && semana.dias) {
                const hojeIso = new Date().toLocaleDateString('en-CA');
                elGrid.innerHTML = semana.dias.map(dia => {
                    const dataIso = dia.dataIso || dia.dia || '';
                    const ehHoje = dataIso === hojeIso;
                    const horas = Number(dia.horas) || 0;
                    const ok = dia.atingiuMeta ?? horas >= 7;
                    const pct = Math.min(100, Math.round((horas / 7) * 100));
                    const nome = dia.nome || dataIso;
                    const diaCurto = dia.diaCurto || (dataIso ? dataIso.split('-').slice(1).reverse().join('/') : '');
                    return `
                        <div class="timesheet-col${ehHoje ? ' hoje' : ''}${ok ? ' meta-ok' : ''}" data-dia-clique="${escapar(dataIso)}" title="Clique para lançar horas em ${escapar(nome)}">
                            <div class="timesheet-col-header">
                                <span class="timesheet-nome-dia">${escapar(nome)}</span>
                                <span class="timesheet-data-dia">${escapar(diaCurto)}</span>
                            </div>
                            <div class="timesheet-horas">
                                <strong>${formatarHoras(horas)}</strong>
                                <span class="meta-mini">/ 7h</span>
                            </div>
                            <div class="timesheet-mini-progresso">
                                <div class="timesheet-barra" style="width: ${pct}%"></div>
                            </div>
                        </div>
                    `;
                }).join('');
            }

            const elTotal = el('total-semana');
            const elRestante = el('restante-semana');
            const elProgresso = el('progresso-semana');
            const elPercentual = el('percentual-semana');
            const totalSemana = Number(semana.totalSemana) || 0;
            const metaSemana = Number(semana.metaSemana) || 35;
            const restanteSemana = semana.restanteSemana != null ? Number(semana.restanteSemana) : Math.max(0, metaSemana - totalSemana);
            const percentualSemana = semana.percentualSemana != null ? semana.percentualSemana : Math.min(100, Math.round((totalSemana / metaSemana) * 100));

            if (elTotal) elTotal.textContent = `${formatarHoras(totalSemana)} / ${metaSemana}h`;
            if (elRestante) {
                elRestante.textContent = restanteSemana > 0
                    ? `Faltam ${formatarHoras(restanteSemana)} para atingir ${metaSemana}h semanais`
                    : 'Meta semanal atingida! Parabéns!';
            }
            if (elProgresso) elProgresso.value = Math.min(metaSemana, totalSemana);
            if (elPercentual) elPercentual.textContent = `${percentualSemana}%`;
        }

        async function carregarLancamentosDia(dia) {
            diaExpandido = dia;
            carregandoLancamentos = true;
            erroLancamentos = '';
            lancamentosDia = [];
            renderizar();

            try {
                const dados = await pedirJson(`/time-entries?date=${encodeURIComponent(dia)}`, { signal });
                if (signal.aborted || diaExpandido !== dia) return;
                lancamentosDia = dados.lancamentos || [];
                if (Array.isArray(dados.atividades) && dados.atividades.length > 0) {
                    atividadesLancamento = dados.atividades;
                }
            } catch (erro) {
                if (erro.name === 'AbortError' || signal.aborted || diaExpandido !== dia) return;
                erroLancamentos = erro.message;
            } finally {
                if (!signal.aborted && diaExpandido === dia) {
                    carregandoLancamentos = false;
                    renderizar();
                }
            }
        }

        async function garantirAtividades() {
            if (Array.isArray(atividadesLancamento) && atividadesLancamento.length > 0) {
                return atividadesLancamento;
            }
            try {
                const dados = await pedirJson('/atividades-tempo', { signal });
                if (dados && Array.isArray(dados.atividades) && dados.atividades.length > 0) {
                    atividadesLancamento = dados.atividades;
                    return atividadesLancamento;
                }
            } catch (erro) {
                if (erro.name !== 'AbortError') {
                    mostrarToast('Falha ao carregar atividades: ' + erro.message, 'erro');
                }
            }
            return atividadesLancamento;
        }

        function alternarDetalhesDia(dia) {
            if (diaExpandido === dia) {
                diaExpandido = null;
                lancamentosDia = [];
                erroLancamentos = '';
                renderizar();
                return;
            }
            carregarLancamentosDia(dia);
        }

        function obterTotalHorasRegistradasNoDia(dataIso, lancamentoAtual = null) {
            if (!dataIso) return 0;
            let totalDia = 0;

            if (diaExpandido === dataIso && Array.isArray(lancamentosDia) && lancamentosDia.length > 0) {
                totalDia = lancamentosDia.reduce((acc, l) => acc + (Number(l.horas) || 0), 0);
            } else {
                const d = dias.find(item => item.dia === dataIso);
                if (d) {
                    totalDia = Number(d.horas) || 0;
                } else if (dataIso === new Date().toLocaleDateString('en-CA')) {
                    totalDia = Number(totalHoje) || 0;
                }
            }

            if (lancamentoAtual && lancamentoAtual.data === dataIso) {
                const horasDeste = Number(lancamentoAtual.horas) || 0;
                totalDia = Math.max(0, totalDia - horasDeste);
            }

            return Math.round(totalDia * 100) / 100;
        }

        async function abrirModalLancamento(dia, lancamento = null, horasSugeridas = null, taskIdSugerido = null) {
            if (!atividadesLancamento || atividadesLancamento.length === 0) {
                await garantirAtividades();
            }
            if (signal.aborted) return;

            const editando = Boolean(lancamento);
            const dataOriginal = lancamento?.data || dia;
            const atividadePadrao = atividadesLancamento.find(item => item.padrao) || atividadesLancamento[0];
            const atividadeSelecionada = lancamento?.atividadeId || atividadePadrao?.id || '';
            const campoTarefa = editando
                ? `<div class="campo"><label>Tarefa ou projeto</label><div class="campo-leitura">${lancamento.taskId ? `T#${lancamento.taskId} ${escapar(lancamento.assunto || '')}` : `Projeto: ${escapar(lancamento.projeto || 'sem projeto')}`}</div></div>`
                : '<div class="campo"><label for="lancamento-tarefa">Número da tarefa</label><input type="number" id="lancamento-tarefa" aria-label="Número da tarefa" min="1" step="1" required placeholder="Ex.: 93555" value="' + (taskIdSugerido ? String(taskIdSugerido) : '') + '"></div>';
            const opcoesAtividade = (atividadesLancamento && atividadesLancamento.length > 0)
                ? atividadesLancamento.map(item =>
                    `<option value="${item.id}"${item.id === Number(atividadeSelecionada) ? ' selected' : ''}>${escapar(item.nome)}</option>`
                ).join('')
                : '<option value="">Nenhuma atividade disponível</option>';

            const overlay = abrirModal(`
                <div class="modal-header">
                    <h3>${editando ? 'Alterar lançamento' : 'Lançar horas'}</h3>
                    <button type="button" data-fechar aria-label="Fechar">&times;</button>
                </div>
                <div class="modal-body">
                    <div class="campo">
                        <label for="lancamento-data">Data do lançamento</label>
                        <input type="date" id="lancamento-data" aria-label="Data do lançamento" value="${escapar(dataOriginal)}">
                    </div>
                    ${campoTarefa}
                    <div class="campo">
                        <label for="lancamento-atividade">Atividade</label>
                        <select id="lancamento-atividade">${opcoesAtividade}</select>
                    </div>
                    <div class="campo">
                        <label for="lancamento-horas">Horas</label>
                        <input type="number" id="lancamento-horas" aria-label="Quantidade de horas" min="0.01" step="0.01" value="${editando ? Number(lancamento.horas).toFixed(2) : (horasSugeridas != null ? Number(horasSugeridas).toFixed(2) : '')}" placeholder="0,00">
                        <div class="atalhos-horas" style="display:flex; gap:6px; margin-top:8px; flex-wrap:wrap;">
                            <button type="button" class="btn secundario btn-atalho-hora" data-minutos="15" title="Adicionar 15 minutos">+15m</button>
                            <button type="button" class="btn secundario btn-atalho-hora" data-minutos="30" title="Adicionar 30 minutos">+30m</button>
                            <button type="button" class="btn secundario btn-atalho-hora" data-minutos="60" title="Adicionar 1 hora">+1h</button>
                            <button type="button" class="btn secundario btn-atalho-hora" data-minutos="120" title="Adicionar 2 horas">+2h</button>
                            <button type="button" class="btn secundario btn-atalho-hora" data-fixo="fechar-dia" title="Preencher com o que falta para completar 7h no dia">Fechar Dia</button>
                        </div>
                        <div id="preview-total-dia" class="meta" style="margin-top:8px; font-size:12px;"></div>
                    </div>
                    <div class="campo">
                        <label for="lancamento-comentario">Comentário</label>
                        <textarea id="lancamento-comentario" aria-label="Comentário do lançamento" placeholder="Opcional">${escapar(lancamento?.comentario || '')}</textarea>
                    </div>
                    <div id="erro-lancamento" class="aviso erro oculto"></div>
                </div>
                <div class="modal-footer">
                    <button class="btn secundario" type="button" data-fechar>Cancelar</button>
                    <button class="btn" type="button" id="salvar-lancamento">${editando ? 'Salvar alterações' : 'Lançar horas'}</button>
                </div>
            `);

            overlay.querySelectorAll('[data-fechar]').forEach(botao => botao.addEventListener('click', () => overlay.remove()));
            const inputData = overlay.querySelector('#lancamento-data');
            const inputHoras = overlay.querySelector('#lancamento-horas');
            const previewTotal = overlay.querySelector('#preview-total-dia');

            function atualizarPreviewDia() {
                const dataEscolhida = inputData.value;
                const horasOutros = obterTotalHorasRegistradasNoDia(dataEscolhida, editando ? lancamento : null);
                const horasDigitadas = Number(inputHoras.value) || 0;
                const totalPrevisto = Math.round((horasOutros + horasDigitadas) * 100) / 100;

                if (!previewTotal) return;

                if (horasDigitadas === 0 && horasOutros === 0) {
                    previewTotal.innerHTML = '<span class="meta">Nenhuma hora registrada neste dia ainda. Meta: 7,00h.</span>';
                } else if (totalPrevisto > 7.00) {
                    const excesso = Math.round((totalPrevisto - 7.00) * 100) / 100;
                    previewTotal.innerHTML = `<span style="color:var(--amber, #b45309); font-weight:600;">⚠️ Total no dia ficará em ${formatarHoras(totalPrevisto)} (excede a meta de 7h em ${formatarHoras(excesso)})</span>`;
                } else if (totalPrevisto === 7.00) {
                    previewTotal.innerHTML = `<span style="color:var(--teal, #0d9488); font-weight:600;">✓ Total no dia completará exatamente a meta de 7,00h!</span>`;
                } else {
                    const falta = Math.round((7.00 - totalPrevisto) * 100) / 100;
                    previewTotal.innerHTML = `<span class="meta">Total no dia ficará em <strong>${formatarHoras(totalPrevisto)}</strong> (faltarão ${formatarHoras(falta)} para 7h).</span>`;
                }
            }

            inputHoras.addEventListener('input', atualizarPreviewDia);
            inputData.addEventListener('change', atualizarPreviewDia);
            atualizarPreviewDia();

            overlay.querySelectorAll('.btn-atalho-hora').forEach(botao => {
                botao.addEventListener('click', () => {
                    if (botao.dataset.fixo === 'fechar-dia') {
                        const dataEscolhida = inputData.value;
                        const horasOutros = obterTotalHorasRegistradasNoDia(dataEscolhida, editando ? lancamento : null);
                        const falta = Math.round((7.00 - horasOutros) * 100) / 100;

                        if (falta <= 0) {
                            mostrarToast(`O dia ${dataEscolhida.split('-').reverse().join('/')} já possui ${formatarHoras(horasOutros)} registradas (meta de 7h já atingida).`, 'erro');
                            inputHoras.value = '0.00';
                        } else {
                            inputHoras.value = falta.toFixed(2);
                            mostrarToast(`Preenchido com ${formatarHoras(falta)} para completar 7h no dia.`);
                        }
                        atualizarPreviewDia();
                        inputHoras.focus();
                        return;
                    } else if (botao.dataset.minutos) {
                        const incr = Number(botao.dataset.minutos) / 60;
                        const atual = Number(inputHoras.value) || 0;
                        const novo = Math.round((atual + incr) * 100) / 100;
                        inputHoras.value = novo.toFixed(2);
                        atualizarPreviewDia();
                    }
                    inputHoras.focus();
                });
            });

            overlay.querySelector('#salvar-lancamento').addEventListener('click', async evento => {
                const botao = evento.currentTarget;
                const erro = overlay.querySelector('#erro-lancamento');
                const taskId = editando ? lancamento.taskId : Number(overlay.querySelector('#lancamento-tarefa').value);
                const horas = Number(overlay.querySelector('#lancamento-horas').value);
                const atividadeId = Number(overlay.querySelector('#lancamento-atividade').value);
                const dataEscolhida = overlay.querySelector('#lancamento-data').value;

                if (!editando && (!Number.isInteger(taskId) || taskId <= 0)) {
                    erro.textContent = 'Informe um número de tarefa válido.';
                    erro.classList.remove('oculto');
                    return;
                }
                if (!Number.isInteger(atividadeId) || atividadeId <= 0) {
                    erro.textContent = 'Selecione uma atividade válida.';
                    erro.classList.remove('oculto');
                    return;
                }
                if (!Number.isFinite(horas) || horas <= 0) {
                    erro.textContent = 'Informe uma quantidade de horas maior que zero.';
                    erro.classList.remove('oculto');
                    return;
                }
                if (!/^\d{4}-\d{2}-\d{2}$/.test(dataEscolhida)) {
                    erro.textContent = 'Informe uma data válida.';
                    erro.classList.remove('oculto');
                    return;
                }

                botao.disabled = true;
                botao.textContent = 'Salvando...';
                erro.classList.add('oculto');

                try {
                    const corpo = {
                        date: dataEscolhida,
                        horas,
                        atividadeId,
                        comentario: overlay.querySelector('#lancamento-comentario').value
                    };
                    if (editando) corpo.dataOriginal = lancamento.data;
                    else corpo.taskId = taskId;

                    await pedirJson(editando ? `/time-entries/${lancamento.id}` : '/time-entries', {
                        method: editando ? 'PUT' : 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(corpo)
                    });
                    overlay.remove();
                    diaExpandido = null;
                    await Promise.all([carregar(), carregarHeatmap(), carregarHistoricoSprints()]);
                    const diasVisiveisApos = exibirFimDeSemana ? dias : dias.filter(item => !ehFimDeSemana(item.dia));
                    const indiceDia = diasVisiveisApos.findIndex(item => item.dia === dataEscolhida);
                    if (indiceDia >= 0) {
                        if (porPaginaHistorico > 0) {
                            paginaHistorico = Math.floor(indiceDia / porPaginaHistorico) + 1;
                        }
                        await carregarLancamentosDia(dataEscolhida);
                    }
                    mostrarToast(editando ? 'Lançamento alterado.' : 'Horas lançadas.');
                } catch (falha) {
                    erro.textContent = falha.message;
                    erro.classList.remove('oculto');
                    botao.disabled = false;
                    botao.textContent = editando ? 'Salvar alterações' : 'Lançar horas';
                }
            });
        }

        async function carregarHeatmap() {
            const periodoSelect = el('heatmap-periodo');
            const wrapper = el('heatmap-wrapper');
            const legend = el('heatmap-legend');
            if (!wrapper) return;

            const totalDias = Number(periodoSelect?.value) || 90;
            if (heatmapAbortController) heatmapAbortController.abort();
            heatmapAbortController = new AbortController();
            const hmSignal = heatmapAbortController.signal;

            try {
                wrapper.innerHTML = '<div class="skeleton-row" style="height:120px"></div>';
                legend?.classList.add('oculto');
                const resposta = await pedirJson(`/minhas-tarefas/heatmap?dias=${totalDias}`, { signal: hmSignal });
                if (signal.aborted || hmSignal.aborted) return;
                renderizarHeatmap(resposta?.heatmap || [], totalDias);
            } catch (erro) {
                if (erro.name === 'AbortError' || signal.aborted || hmSignal.aborted) return;
                wrapper.innerHTML = `<div class="estado-vazio"><strong>Não foi possível carregar o calendário</strong><p>${escapar(erro.message)}</p></div>`;
                legend?.classList.add('oculto');
            }
        }

        function nivelHeatmap(horas) {
            if (horas <= 0) return 0;
            if (horas < 2.5) return 1;
            if (horas < 5) return 2;
            if (horas < 7) return 3;
            return 4;
        }

        function renderizarHeatmap(registros, totalDias) {
            const wrapper = el('heatmap-wrapper');
            const legend = el('heatmap-legend');
            const summary = el('heatmap-summary');
            if (!wrapper) return;

            const hoje = new Date();
            const hojeMeiaNoite = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
            const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - (totalDias - 1));
            const inicioSemana = inicio.getDay(); // 0 = Domingo
            const hojeIso = hojeMeiaNoite.toLocaleDateString('en-CA');

            const horasPorDia = new Map();
            for (const item of registros || []) {
                const chave = item.dia || item.dataIso;
                if (chave) horasPorDia.set(chave, Number(item.horas) || 0);
            }

            const totalWeeks = Math.ceil((inicioSemana + totalDias) / 7);
            const monthLabels = [];
            let currentMonth = -1;
            let lastMonthCol = -10;
            let totalHorasPeriodo = 0;
            let diasComRegistro = 0;

            const celulas = [];
            for (let i = 0; i < inicioSemana; i++) {
                celulas.push('<span class="heatmap-cell vazio" aria-hidden="true"></span>');
            }

            for (let i = 0; i < totalDias; i++) {
                const d = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i);
                const weekCol = Math.floor((inicioSemana + i) / 7);
                if (d.getMonth() !== currentMonth) {
                    currentMonth = d.getMonth();
                    if (weekCol - lastMonthCol >= 2) {
                        const labelMes = d.toLocaleDateString('pt-BR', { month: 'short' }).replace(/\.$/, '');
                        monthLabels.push({ label: labelMes, col: weekCol + 1 });
                        lastMonthCol = weekCol;
                    }
                }

                const iso = d.toLocaleDateString('en-CA');
                const horas = Math.round((horasPorDia.get(iso) || 0) * 100) / 100;
                if (horas > 0) {
                    totalHorasPeriodo += horas;
                    diasComRegistro++;
                }
                const nivel = nivelHeatmap(horas);
                const isHoje = iso === hojeIso;
                const dataExtenso = d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
                const rotulo = `${dataExtenso}: ${formatarHoras(horas)}`;
                celulas.push(
                    `<button type="button" class="heatmap-cell nivel-${nivel}${isHoje ? ' hoje' : ''}" data-dia="${iso}" data-horas="${horas}" title="${escapar(rotulo)}" aria-label="${escapar(rotulo)}"></button>`
                );
            }

            const htmlMeses = monthLabels
                .map(m => `<span style="grid-column:${m.col} / span 3">${escapar(m.label)}</span>`)
                .join('');
            const htmlDiasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
                .map((nome, idx) => `<span>${idx % 2 === 1 ? nome : ''}</span>`)
                .join('');

            wrapper.innerHTML = `
                <div class="heatmap-calendar" style="--weeks:${totalWeeks}">
                    <div class="heatmap-corner" aria-hidden="true"></div>
                    <div class="heatmap-months" aria-hidden="true">${htmlMeses}</div>
                    <div class="heatmap-days" aria-hidden="true">${htmlDiasSemana}</div>
                    <div class="heatmap-grid" role="group" aria-label="Calendário de horas dos últimos ${totalDias} dias">${celulas.join('')}</div>
                </div>
            `;

            if (summary) {
                summary.innerHTML = `<strong>${formatarHoras(totalHorasPeriodo)}</strong> em <strong>${diasComRegistro}</strong> dia(s) nos últimos ${totalDias} dias`;
            }
            legend?.classList.remove('oculto');
        }

        function formatarDataCurtaIso(iso) {
            if (!iso) return '—';
            const partes = String(iso).split('-');
            if (partes.length !== 3) return iso;
            return `${partes[2]}/${partes[1]}/${partes[0]}`;
        }

        function formatarDeltaHoras(delta) {
            const valor = Number(delta) || 0;
            if (Math.abs(valor) < 0.005) return 'na meta';
            const sinal = valor > 0 ? '+' : '-';
            return `${sinal}${formatarHoras(Math.abs(valor))}`;
        }

        async function carregarHistoricoSprints() {
            const limiteSelect = el('sprints-limite');
            const wrapper = el('sprints-wrapper');
            const footer = el('sprints-footer');
            if (!wrapper) return;

            const limite = Number(limiteSelect?.value) || 6;
            if (sprintsAbortController) sprintsAbortController.abort();
            sprintsAbortController = new AbortController();
            const spSignal = sprintsAbortController.signal;

            try {
                wrapper.innerHTML = '<div class="skeleton-row" style="height:120px;margin:20px 24px"></div>';
                footer?.classList.add('oculto');
                const resposta = await pedirJson(`/minhas-tarefas/sprints?limite=${limite}`, { signal: spSignal });
                if (signal.aborted || spSignal.aborted) return;
                sprintsDados = resposta?.sprints || [];
                paginaSprints = 1;
                renderizarHistoricoSprints(sprintsDados);
            } catch (erro) {
                if (erro.name === 'AbortError' || signal.aborted || spSignal.aborted) return;
                wrapper.innerHTML = `<div class="estado-vazio"><strong>Não foi possível carregar o histórico de sprints</strong><p>${escapar(erro.message)}</p></div>`;
                footer?.classList.add('oculto');
                const pagEl = el('paginacao-sprints');
                if (pagEl) pagEl.innerHTML = '';
            }
        }

        function renderizarHistoricoSprints(sprints) {
            const wrapper = el('sprints-wrapper');
            const footer = el('sprints-footer');
            const summary = el('sprints-summary');
            const pagEl = el('paginacao-sprints');
            const badgeSprints = el('badge-tab-sprints');
            if (!wrapper) return;

            if (!Array.isArray(sprints) || sprints.length === 0) {
                if (badgeSprints) badgeSprints.textContent = '0';
                wrapper.innerHTML = '<div class="estado-vazio"><strong>Nenhuma sprint encontrada</strong><p>Não foram encontradas sprints anteriores com datas válidas no Redmine.</p></div>';
                footer?.classList.add('oculto');
                if (pagEl) pagEl.innerHTML = '';
                return;
            }

            if (badgeSprints) badgeSprints.textContent = sprints.length;
            const somaHoras = sprints.reduce((acc, s) => acc + (Number(s.totalHoras) || 0), 0);
            const pagSprints = paginarLista(sprints, paginaSprints, porPaginaSprints);
            paginaSprints = pagSprints.pagina;

            const linhas = pagSprints.itensPagina.map(sprint => {
                const totalHoras = Number(sprint.totalHoras) || 0;
                const metaHoras = Number(sprint.metaHoras) || 0;
                const diasUteis = Number(sprint.diasUteis) || 0;
                const diasComRegistro = Number(sprint.diasComRegistro) || 0;
                const percentual = sprint.percentual != null
                    ? Number(sprint.percentual)
                    : (metaHoras > 0 ? Math.round((totalHoras / metaHoras) * 100) : 0);
                const diferenca = sprint.diferencaHoras != null
                    ? Number(sprint.diferencaHoras)
                    : Math.round((totalHoras - metaHoras) * 100) / 100;
                const larguraBarra = Math.min(100, Math.max(0, percentual));
                const atingiuMeta = metaHoras > 0 && totalHoras >= metaHoras;
                const classeHoras = atingiuMeta
                    ? 'horas-ok'
                    : (sprint.atual ? 'sprint-horas-andamento' : (percentual < 85 ? 'horas-baixas' : ''));
                const classeBarra = atingiuMeta
                    ? 'meta-ok'
                    : (!sprint.atual && percentual < 85 ? 'abaixo' : '');

                const periodoTexto = `${formatarDataCurtaIso(sprint.inicio)} a ${formatarDataCurtaIso(sprint.fim)}`;
                const badgeAtual = sprint.atual ? '<span class="badge sprint-badge-atual">Atual</span>' : '';

                return `
                    <tr class="${sprint.atual ? 'sprint-row-atual' : ''}" data-sprint="${escapar(sprint.codigo || sprint.nome)}">
                        <td>
                            <div class="sprint-nome-cell">
                                <strong>${escapar(sprint.codigo || sprint.nome)}</strong>
                                ${badgeAtual}
                            </div>
                            <div class="meta">${escapar(sprint.nome)}</div>
                        </td>
                        <td>
                            <div>${escapar(periodoTexto)}</div>
                            <div class="meta">${diasUteis} dia(s) útil(eis)</div>
                        </td>
                        <td class="num">${diasComRegistro} / ${diasUteis}</td>
                        <td>
                            <div class="sprint-progresso">
                                <div class="sprint-progresso-trilha" aria-hidden="true">
                                    <div class="sprint-progresso-barra ${classeBarra}" style="width:${larguraBarra}%"></div>
                                </div>
                                <span class="sprint-progresso-pct">${percentual}%</span>
                            </div>
                        </td>
                        <td class="num">
                            <div class="${classeHoras}">${formatarHoras(totalHoras)}</div>
                            <div class="meta">/ ${metaHoras}h (${escapar(formatarDeltaHoras(diferenca))})</div>
                        </td>
                    </tr>
                `;
            }).join('');

            wrapper.innerHTML = `
                <table>
                    <thead>
                        <tr>
                            <th>Sprint</th>
                            <th>Período</th>
                            <th class="num">Dias lançados</th>
                            <th>Progresso</th>
                            <th class="num">Horas</th>
                        </tr>
                    </thead>
                    <tbody>${linhas}</tbody>
                </table>
            `;

            const media = sprints.length > 0 ? Math.round((somaHoras / sprints.length) * 100) / 100 : 0;
            if (summary) {
                summary.innerHTML = `Média: <strong>${formatarHoras(media)}/sprint</strong> · Total: <strong>${formatarHoras(somaHoras)}</strong> em <strong>${sprints.length}</strong> sprint(s)`;
            }
            footer?.classList.remove('oculto');

            renderizarPaginacao(pagEl, {
                total: sprints.length,
                pagina: paginaSprints,
                porPagina: porPaginaSprints,
                opcoesTamanho: [6, 12, 24, 0],
                rotuloSingular: 'sprint',
                rotuloPlural: 'sprints',
                onMudarPagina: p => { paginaSprints = p; renderizarHistoricoSprints(sprintsDados); },
                onMudarTamanho: t => { porPaginaSprints = t; paginaSprints = 1; renderizarHistoricoSprints(sprintsDados); }
            });
        }

        async function carregar() {
            const [dados, configuracao, semanal] = await Promise.all([
                pedirJson('/minhas-tarefas/dados', { signal }),
                pedirJson('/preferencias', { signal }).catch(() => null),
                pedirJson('/minhas-tarefas/visao-semanal', { signal }).catch(() => null)
            ]);
            if (signal.aborted) return;

            tarefas = dados.tarefas || [];
            dias = dados.dias || [];
            if (Array.isArray(dados.atividades) && dados.atividades.length > 0) {
                atividadesLancamento = dados.atividades;
            }
            dadosSemanais = semanal;
            totalHoje = Number(dados.totalHoje) || 0;
            const configuracaoExibicao = configuracao?.secoes
                ?.flatMap(secao => secao.configuracoes || [])
                .find(item => item.id === 'exibirFimDeSemana');
            exibirFimDeSemana = configuracaoExibicao ? Boolean(configuracaoExibicao.valor) : true;
            preencherFiltroSprints();
            el('aviso').innerHTML = '';
            renderizar();
        }

        function copiar(tarefa) {
            const texto = `T #${tarefa.id} - ${tarefa.assunto}`;
            navigator.clipboard.writeText(texto)
                .then(() => mostrarToast('Título copiado.'))
                .catch(erro => mostrarToast(erro.message, 'erro'));
        }

        // Event bindings
        el('filtro')?.addEventListener('input', evento => {
            filtro = evento.target.value;
            paginaTarefas = 1;
            renderizar();
        }, { signal });

        el('filtro-sprint')?.addEventListener('change', evento => {
            filtroSprint = evento.target.value;
            paginaTarefas = 1;
            renderizar();
        }, { signal });

        el('atualizar')?.addEventListener('click', () => {
            carregar().catch(erro => {
                if (erro.name !== 'AbortError') mostrarToast(erro.message, 'erro');
            });
            carregarHeatmap();
            carregarHistoricoSprints();
        }, { signal });

        el('btn-completar-meta')?.addEventListener('click', () => {
            const hoje = new Date().toLocaleDateString('en-CA');
            const horasOutros = obterTotalHorasRegistradasNoDia(hoje);
            const falta = Math.max(0.01, Math.round((7.00 - horasOutros) * 100) / 100);
            const primeiraTarefa = tarefas.length > 0 ? tarefas[0].id : null;
            abrirModalLancamento(hoje, null, falta, primeiraTarefa);
        }, { signal });

        el('corpo')?.addEventListener('click', evento => {
            const botao = evento.target.closest('[data-acao]');
            if (!botao) return;

            const tarefa = tarefas.find(item => String(item.id) === botao.dataset.tarefa);
            if (!tarefa) return;

            if (botao.dataset.acao === 'copiar') copiar(tarefa);
            else if (botao.dataset.acao === 'gerar-commit') abrirGeradorCommit(tarefa);
            else if (botao.dataset.acao === 'lancar-manual') {
                abrirModalLancamento(new Date().toLocaleDateString('en-CA'), null, null, tarefa.id);
            } else if (botao.dataset.acao === 'crono-iniciar') {
                window.SkyCronometro?.iniciar(tarefa.id);
            } else if (botao.dataset.acao === 'crono-retomar') {
                window.SkyCronometro?.retomar();
            } else if (botao.dataset.acao === 'crono-parar') {
                window.SkyCronometro?.parar().then(() => {
                    carregar().catch(() => {});
                    carregarHeatmap();
                    carregarHistoricoSprints();
                }).catch(() => {});
            }
        }, { signal });

        el('painel-cronometro-skyrmtt')?.addEventListener('change', evento => {
            if (evento.target.id === 'crono-mt-atividade') {
                window.SkyCronometro?.atualizarSessao({ atividadeId: Number(evento.target.value) });
            } else if (evento.target.id === 'crono-mt-comentario') {
                window.SkyCronometro?.atualizarSessao({ comentario: evento.target.value });
            }
        }, { signal });

        el('painel-cronometro-skyrmtt')?.addEventListener('keydown', evento => {
            if (evento.target.id === 'crono-mt-comentario' && evento.key === 'Enter') {
                evento.preventDefault();
                evento.target.blur();
                window.SkyCronometro?.atualizarSessao({ comentario: evento.target.value })
                    .then(() => mostrarToast('Comentário do cronômetro atualizado.'))
                    .catch(() => {});
            }
        }, { signal });

        el('painel-cronometro-skyrmtt')?.addEventListener('click', evento => {
            const btn = evento.target.closest('[data-acao-painel-crono]');
            if (!btn) return;
            const acao = btn.dataset.acaoPainelCrono;
            const comentarioAtual = el('crono-mt-comentario')?.value;

            if (acao === 'pausar') {
                window.SkyCronometro?.pausar();
            } else if (acao === 'retomar') {
                window.SkyCronometro?.retomar();
            } else if (acao === 'salvar-agora') {
                window.SkyCronometro?.salvarAgora({ comentario: comentarioAtual }).then(() => {
                    carregar().catch(() => {});
                }).catch(() => {});
            } else if (acao === 'parar') {
                window.SkyCronometro?.parar({ comentario: comentarioAtual }).then(() => {
                    carregar().catch(() => {});
                    carregarHeatmap();
                    carregarHistoricoSprints();
                }).catch(() => {});
            } else if (acao === 'trocar' || acao === 'escolher') {
                window.SkyCronometro?.abrirSeletor();
            } else if (acao === 'iniciar-ultima') {
                const id = Number(btn.dataset.taskId);
                if (id) window.SkyCronometro?.iniciar(id, { recuperarLimbo: false });
            } else if (acao === 'iniciar-ultima-recuperando') {
                const id = Number(btn.dataset.taskId);
                if (id) window.SkyCronometro?.iniciar(id, { recuperarLimbo: true });
            } else if (acao === 'testar-alerta') {
                window.SkyCronometro?.testarAlerta();
            }
        }, { signal });

        window.addEventListener('sky-crono-update', () => {
            if (signal.aborted) return;
            renderizar();
        }, { signal });

        el('dias')?.addEventListener('click', evento => {
            const alternar = evento.target.closest('[data-dia-toggle]');
            if (alternar) {
                alternarDetalhesDia(alternar.dataset.diaToggle);
                return;
            }

            const botao = evento.target.closest('[data-acao-dia]');
            if (!botao) return;
            if (botao.dataset.acaoDia === 'adicionar') abrirModalLancamento(botao.dataset.dia);
            else if (botao.dataset.acaoDia === 'editar') {
                const lancamento = lancamentosDia.find(item => String(item.id) === botao.dataset.lancamento);
                if (lancamento) abrirModalLancamento(lancamento.data, lancamento);
            }
        }, { signal });

        el('timesheet-grid')?.addEventListener('click', evento => {
            const col = evento.target.closest('[data-dia-clique]');
            if (col && col.dataset.diaClique) {
                abrirModalLancamento(col.dataset.diaClique);
            }
        }, { signal });

        el('heatmap-periodo')?.addEventListener('change', () => carregarHeatmap(), { signal });
        el('sprints-limite')?.addEventListener('change', () => carregarHistoricoSprints(), { signal });

        el('heatmap-wrapper')?.addEventListener('click', evento => {
            const cell = evento.target.closest('.heatmap-cell[data-dia]');
            if (cell && cell.dataset.dia) {
                abrirModalLancamento(cell.dataset.dia);
            }
        }, { signal });

        // Carga inicial
        carregar().catch(erro => {
            if (erro.name === 'AbortError' || signal.aborted) return;
            el('aviso').innerHTML = `<div class="aviso erro">${escapar(erro.message)}</div>`;
            el('corpo').innerHTML = '<tr><td colspan="4" class="estado-vazio"><strong>Não foi possível carregar suas tarefas</strong><p>Verifique a conexão e use Atualizar tarefas para tentar novamente.</p></td></tr>';
            el('dias').innerHTML = '<tr><td colspan="2" class="estado-vazio">Histórico indisponível nesta consulta.</td></tr>';
            el('meta-restante').textContent = 'Horas indisponíveis nesta consulta.';
        });
        carregarHeatmap();
        carregarHistoricoSprints();

        cleanupAtual = () => {
            abortController.abort();
            heatmapAbortController?.abort();
            sprintsAbortController?.abort();
            cleanupAtual = null;
        };
    }

    function unmount() {
        if (cleanupAtual) cleanupAtual();
    }

    window.SkyPages = window.SkyPages || {};
    window.SkyPages['minhas-tarefas'] = { mount, unmount };
})();
