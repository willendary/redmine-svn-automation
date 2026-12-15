(() => {
    'use strict';

    const PROJETOS_LABEL = {
        financeiro: 'Financeiro',
        skyboletos: 'Sky Boletos',
        paineleletronico: 'Painel Eletrônico'
    };

    const CHAVE_FILTROS = 'sky_merge_filtros';

    function lerFiltrosSalvos() {
        try {
            const filtros = JSON.parse(localStorage.getItem(CHAVE_FILTROS) || '{}');
            return filtros && typeof filtros === 'object' && !Array.isArray(filtros) ? filtros : {};
        } catch (_) {
            return {};
        }
    }

    let cleanupAtual = null;

    function mount(container) {
        if (cleanupAtual) cleanupAtual();

        const abortController = new AbortController();
        const { signal } = abortController;
        const filtrosSalvos = lerFiltrosSalvos();

        const estado = {
            dados: null,
            carregando: false,
            responsavel: filtrosSalvos.responsavel || localStorage.getItem('sky_merge_responsavel') || 'todos',
            sistema: filtrosSalvos.sistema || 'todos',
            ano: String(filtrosSalvos.ano || localStorage.getItem('sky_merge_ano') || new Date().getFullYear()),
            situacao: filtrosSalvos.situacao || 'todos',
            versao: filtrosSalvos.versao || 'todas',
            somenteProntas: filtrosSalvos.somenteProntas === true,
            busca: typeof filtrosSalvos.busca === 'string' ? filtrosSalvos.busca : '',
            mostrarMescladas: filtrosSalvos.mostrarMescladas === true,
            branchMerge: null,
            sortCol: null,
            sortDir: 'asc',
            pagina: 1,
            porPagina: 10,
            selecionados: new Set()
        };

        // Move modal de merge para fora de .pagina (#modal-root) para que inert não bloqueie o próprio modal
        const modalMerge = container.querySelector('#modal-merge');
        const modalRoot = document.getElementById('modal-root') || document.body;
        if (modalMerge && modalMerge.parentNode !== modalRoot) {
            modalRoot.appendChild(modalMerge);
        }

        const el = id => container.querySelector('#' + id) || document.getElementById(id);
        const escapeAttr = valor => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function')
            ? CSS.escape(String(valor))
            : String(valor).replace(/["\\]/g, '\\$&');

        let temporizadorBusca = null;

        function salvarFiltros() {
            const filtros = {
                responsavel: estado.responsavel,
                sistema: estado.sistema,
                ano: estado.ano,
                situacao: estado.situacao,
                versao: estado.versao,
                somenteProntas: estado.somenteProntas,
                busca: estado.busca,
                mostrarMescladas: estado.mostrarMescladas
            };
            localStorage.setItem(CHAVE_FILTROS, JSON.stringify(filtros));
        }

        function mostrarAviso(mensagem, erro = false) {
            const aviso = el('aviso');
            if (!aviso) return;
            aviso.textContent = mensagem;
            aviso.className = `aviso${erro ? ' erro' : ''}`;
        }

        function esconderAviso() {
            el('aviso')?.classList.add('oculto');
        }

        function mostrarCardConfig(mostrar) {
            el('card-config')?.classList.toggle('oculto', !mostrar);
        }

        function preencherAnos() {
            const anoAtual = new Date().getFullYear();
            const select = el('filtro-ano');
            if (!select) return;
            const anos = [];
            for (let ano = anoAtual; ano >= anoAtual - 3; ano--) anos.push(ano);

            select.innerHTML = anos.map(ano => `<option value="${ano}">${ano}</option>`).join('');
            if (anos.includes(Number(estado.ano))) select.value = estado.ano;
            else select.value = String(anoAtual);
            estado.ano = select.value;
        }

        async function verificarConfig() {
            try {
                const resposta = await fetch('/config-redmine', { signal });
                const config = await resposta.json();
                if (signal.aborted) return;
                el('cfg-url').value = config.url || 'https://redmine.skyinformatica.com.br';
                mostrarCardConfig(!config.configurado);
            } catch (e) {
                if (e.name === 'AbortError' || signal.aborted) return;
                mostrarAviso(`Não foi possível falar com o servidor local: ${e.message}`, true);
            }
            carregar();
        }

        async function carregar() {
            if (estado.carregando || signal.aborted) return;
            estado.carregando = true;
            const btnAtualizar = el('btn-atualizar');
            if (btnAtualizar) btnAtualizar.disabled = true;
            el('carregando')?.classList.remove('oculto');
            el('tabela-wrapper')?.classList.add('oculto');
            esconderAviso();

            try {
                const url = `/merge-pendentes?years=${encodeURIComponent(estado.ano)}&projects=financeiro,skyboletos,paineleletronico`;
                const resposta = await fetch(url, { signal });
                const dados = await resposta.json();
                if (signal.aborted) return;
                if (!resposta.ok) throw new Error(dados.details || dados.error || `HTTP ${resposta.status}`);

                estado.dados = dados;

                const chavesValidas = new Set((dados.branches || []).map(b => b.chave));
                for (const chave of [...estado.selecionados]) {
                    if (!chavesValidas.has(chave)) estado.selecionados.delete(chave);
                }

                if (dados.redmine && !dados.redmine.configurado) mostrarCardConfig(true);
                if (dados.redmine && dados.redmine.erro) mostrarAviso(`Redmine: ${dados.redmine.erro}`, true);

                preencherResponsaveis();
                preencherSituacoes();
                renderizar();
            } catch (e) {
                if (e.name === 'AbortError' || signal.aborted) return;
                mostrarAviso(`Erro ao carregar pendentes: ${e.message}`, true);
                el('tabela-contagem').textContent = estado.dados
                    ? 'Exibindo a última consulta disponível.'
                    : 'Dados indisponíveis. Use Atualizar pendências para tentar novamente.';
                el('ultima-atualizacao').textContent = 'Falha na atualização';
            } finally {
                estado.carregando = false;
                if (!signal.aborted) {
                    if (btnAtualizar) btnAtualizar.disabled = false;
                    el('carregando')?.classList.add('oculto');
                    el('tabela-wrapper')?.classList.remove('oculto');
                }
            }
        }

        function preencherResponsaveis() {
            const select = el('filtro-responsavel');
            if (!select) return;
            const responsaveis = estado.dados?.responsaveis || [];
            select.innerHTML = '<option value="todos">Todos</option>' + responsaveis.map(responsavel =>
                `<option value="${escapar(responsavel)}">${escapar(responsavel)}</option>`
            ).join('');

            const escolhido = responsaveis.includes(estado.responsavel) ? estado.responsavel : 'todos';
            select.value = escolhido;
            estado.responsavel = escolhido;
        }

        function preencherSituacoes() {
            const select = el('filtro-situacao');
            if (!select) return;
            const situacoes = [...new Set((estado.dados?.branches || [])
                .map(branch => branch.tarefa?.status)
                .filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

            select.innerHTML = '<option value="todos">Todas</option>' + situacoes.map(situacao =>
                `<option value="${escapar(situacao)}">${escapar(situacao)}</option>`
            ).join('');

            select.value = situacoes.includes(estado.situacao) ? estado.situacao : 'todos';
            estado.situacao = select.value;
        }

        function restaurarFiltrosEstaticos() {
            const sistemas = [...el('filtro-sistema').options].map(opcao => opcao.value);
            estado.sistema = sistemas.includes(estado.sistema) ? estado.sistema : 'todos';
            el('filtro-sistema').value = estado.sistema;

            const versoes = [...el('filtro-versao').options].map(opcao => opcao.value);
            estado.versao = versoes.includes(estado.versao) ? estado.versao : 'todas';
            el('filtro-versao').value = estado.versao;

            el('filtro-prontas').checked = estado.somenteProntas;
            el('filtro-busca').value = estado.busca;
            el('filtro-mescladas').checked = estado.mostrarMescladas;
        }

        function limparFiltros() {
            estado.responsavel = 'todos';
            estado.sistema = 'todos';
            estado.situacao = 'todos';
            estado.versao = 'todas';
            estado.somenteProntas = false;
            estado.mostrarMescladas = false;
            estado.busca = '';
            clearTimeout(temporizadorBusca);

            el('filtro-responsavel').value = 'todos';
            el('filtro-sistema').value = 'todos';
            el('filtro-situacao').value = 'todos';
            el('filtro-versao').value = 'todas';
            el('filtro-prontas').checked = false;
            el('filtro-mescladas').checked = false;
            el('filtro-busca').value = '';
            estado.pagina = 1;

            salvarFiltros();
            sincronizarAbasPendentes();
            atualizarBadgeFiltros();
            renderizar();
            el('filtro-busca').focus();
        }

        function contarFiltrosAvancadosAtivos() {
            let total = 0;
            if (estado.responsavel !== 'todos') total++;
            if (estado.sistema !== 'todos') total++;
            if (estado.situacao !== 'todos') total++;
            if (estado.versao !== 'todas') total++;
            return total;
        }

        function atualizarBadgeFiltros(expandirSeAtivo = false) {
            const ativos = contarFiltrosAvancadosAtivos();
            const badge = el('badge-filtros-ativos');
            if (badge) {
                badge.textContent = String(ativos);
                badge.classList.toggle('oculto', ativos === 0);
            }
            if (expandirSeAtivo && ativos > 0) {
                const painel = el('filtros-avancados');
                const btn = el('btn-toggle-filtros');
                painel?.classList.remove('colapsado');
                btn?.setAttribute('aria-expanded', 'true');
            }
        }

        function resolverAbaAtual() {
            if (estado.mostrarMescladas) return 'todas';
            if (estado.somenteProntas) return 'prontas';
            return 'pendentes';
        }

        function sincronizarAbasPendentes() {
            const aba = resolverAbaAtual();
            container.querySelectorAll('[data-tabs="pendentes"] [role="tab"]').forEach(btn => {
                const ativa = btn.dataset.tab === aba;
                btn.classList.toggle('ativo', ativa);
                btn.setAttribute('aria-selected', String(ativa));
                btn.tabIndex = ativa ? 0 : -1;
            });
        }

        function filtrarBaseSemAbas() {
            const busca = estado.busca.toLowerCase();
            return (estado.dados?.branches || []).filter(branch => {
                if (estado.responsavel !== 'todos' && branch.tarefa?.responsavel !== estado.responsavel) return false;
                if (estado.sistema !== 'todos' && branch.sistema !== estado.sistema) return false;
                if (estado.situacao !== 'todos' && branch.tarefa?.status !== estado.situacao) return false;

                if (estado.versao === 'teste' && !branch.tarefa?.versaoTeste) return false;
                if (estado.versao === 'estavel' && !branch.tarefa?.versaoEstavel) return false;
                if (estado.versao === 'sem-teste' && branch.tarefa?.versaoTeste) return false;

                if (busca) {
                    const texto = [
                        branch.taskId,
                        branch.tarefa?.assunto,
                        branch.tarefa?.sprint,
                        branch.tarefa?.responsavel,
                        branch.tarefa?.versaoTeste,
                        branch.tarefa?.versaoEstavel,
                        branch.branchUrl,
                        branch.versao,
                        ...branch.revisoes.map(revisao => revisao.mensagem)
                    ].join(' ').toLowerCase();
                    if (!texto.includes(busca)) return false;
                }
                return true;
            });
        }

        function atualizarContadoresAbas() {
            const base = filtrarBaseSemAbas();
            const soPendentes = base.filter(b => b.status !== 'mesclado' && b.status !== 'sem-commit');
            const prontas = soPendentes.filter(b => b.tarefa?.fechada || b.tarefa?.versaoTeste);
            const bPend = el('badge-tab-pendentes');
            const bProntas = el('badge-tab-prontas');
            const bTodas = el('badge-tab-todas');
            if (bPend) bPend.textContent = String(soPendentes.length);
            if (bProntas) bProntas.textContent = String(prontas.length);
            if (bTodas) bTodas.textContent = String(base.length);
        }

        function branchesFiltradas() {
            const base = filtrarBaseSemAbas();
            const filtradas = base.filter(branch => {
                if (!estado.mostrarMescladas && (branch.status === 'mesclado' || branch.status === 'sem-commit')) return false;
                if (estado.somenteProntas && !(branch.tarefa?.fechada || branch.tarefa?.versaoTeste)) return false;
                return true;
            });

            if (estado.sortCol && window.SkyLote?.ordenarBranches) {
                return window.SkyLote.ordenarBranches(filtradas, estado.sortCol, estado.sortDir, PROJETOS_LABEL);
            }
            return filtradas;
        }

        function atualizarBarraLote(visiveis, paginaItens) {
            const listaVisivel = visiveis || branchesFiltradas();
            const itensNaPagina = paginaItens || paginarLista(listaVisivel, estado.pagina, estado.porPagina).itensPagina;
            const chavesPagina = new Set(itensNaPagina.map(b => b.chave));
            const selecionadasVisiveis = listaVisivel.filter(b => estado.selecionados.has(b.chave));
            const selecionadasPagina = itensNaPagina.filter(b => estado.selecionados.has(b.chave));
            const qtd = selecionadasVisiveis.length;

            const checkTodos = el('marcar-todos');
            if (checkTodos) {
                checkTodos.checked = itensNaPagina.length > 0 && selecionadasPagina.length === itensNaPagina.length;
                checkTodos.indeterminate = selecionadasPagina.length > 0 && selecionadasPagina.length < itensNaPagina.length;
                checkTodos.disabled = itensNaPagina.length === 0;
            }

            const barra = el('acoes-lote');
            const contagem = el('lote-contagem');
            const btnMarcar = el('btn-lote-marcar');
            if (barra && contagem) {
                barra.classList.toggle('oculto', qtd === 0);
                contagem.textContent = qtd === 1 ? '1 selecionada' : `${qtd} selecionadas`;
            }
            if (btnMarcar) {
                const temPendentes = selecionadasVisiveis.some(b => b.pendentes.length > 0);
                btnMarcar.disabled = !temPendentes;
            }

            // Sincroniza checkboxes individuais se necessário
            el('corpo')?.querySelectorAll('.linha-check').forEach(chk => {
                if (chavesPagina.has(chk.dataset.chave)) {
                    chk.checked = estado.selecionados.has(chk.dataset.chave);
                }
            });
        }

        function renderizar() {
            const branches = branchesFiltradas();
            atualizarContadoresAbas();
            sincronizarAbasPendentes();
            atualizarBadgeFiltros();
            renderizarResumo(branches);

            const corpo = el('corpo');
            if (!corpo) return;

            const pag = paginarLista(branches, estado.pagina, estado.porPagina);
            estado.pagina = pag.pagina;

            if (branches.length === 0) {
                corpo.innerHTML = '';
                el('vazio')?.classList.remove('oculto');
                atualizarBarraLote(branches, []);
            } else {
                el('vazio')?.classList.add('oculto');
                corpo.innerHTML = pag.itensPagina.map(htmlLinha).join('');
                atualizarBarraLote(branches, pag.itensPagina);
            }

            renderizarPaginacao(el('paginacao-pendentes'), {
                total: branches.length,
                pagina: estado.pagina,
                porPagina: estado.porPagina,
                opcoesTamanho: [10, 20, 50, 0],
                rotuloSingular: 'tarefa',
                rotuloPlural: 'tarefas',
                dica: 'Clique nas revisões para detalhes ou nos cabeçalhos para ordenar',
                onMudarPagina: p => { estado.pagina = p; renderizar(); },
                onMudarTamanho: t => { estado.porPagina = t; estado.pagina = 1; renderizar(); }
            });
        }

        function renderizarResumo(branches) {
            const pendentes = branches.reduce((total, branch) => total + branch.pendentes.length, 0);
            const prontas = branches.filter(branch => branch.pendentes.length > 0 && (branch.tarefa?.fechada || branch.tarefa?.versaoTeste)).length;
            const sistemas = new Set(branches.map(branch => branch.sistema)).size;
            const icon = nome => window.SkyUI ? window.SkyUI.icon(nome) : '';
            const metricas = [
                ['Tarefas na fila', branches.length, 'branches nos filtros atuais', 'tasks', ''],
                ['Revisões pendentes', pendentes, 'alterações aguardando merge', 'branch', ' destaque'],
                ['Prontas para merge', prontas, 'fechadas ou com versão de teste', 'check', ''],
                ['Sistemas envolvidos', sistemas, 'projetos nos filtros atuais', 'grid', '']
            ];
            el('resumo').innerHTML = metricas.map(([titulo, valor, nota, simbolo, classe]) =>
                '<div class="chip' + classe + '"><span>' + titulo + '</span><span class="metric-icon">' + icon(simbolo) + '</span><strong>' + valor + '</strong><span class="metric-note">' + nota + '</span></div>'
            ).join('');
            el('total-resultados').textContent = branches.length;
            el('tabela-contagem').textContent = branches.length + (branches.length === 1 ? ' tarefa encontrada' : ' tarefas encontradas');
            el('ultima-atualizacao').textContent = estado.dados?.geradoEm ? 'Atualizado em ' + formatarData(estado.dados.geradoEm) : 'Dados carregados';
        }

        function htmlLinha(branch) {
            const tarefa = branch.tarefa;
            const marcada = estado.selecionados.has(branch.chave);
            const link = tarefa
                ? `<a class="tarefa-id" href="${escapar(tarefa.url)}" target="_blank" rel="noopener">T#${branch.taskId}</a>`
                : `<span class="tarefa-id">T#${branch.taskId}</span>`;

            const statusTarefa = tarefa
                ? `<span class="badge status${tarefa.fechada ? ' fechada' : ''}">${escapar(tarefa.status)}</span>`
                : '<span class="badge status">sem tarefa</span>';

            const versoes = tarefa
                ? [
                    tarefa.versaoTeste ? `<span class="badge versao teste" title="Versão teste">teste ${escapar(tarefa.versaoTeste)}</span>` : '',
                    tarefa.versaoEstavel ? `<span class="badge versao estavel" title="Versão estável">estável ${escapar(tarefa.versaoEstavel)}</span>` : ''
                ].filter(Boolean).join('')
                : '';

            const assunto = tarefa?.assunto || '(tarefa não encontrada no Redmine)';
            const sprint = tarefa?.sprint ? `Sprint: ${escapar(tarefa.sprint)}` : '';
            const responsavel = tarefa?.responsavel ? `Responsável: ${escapar(tarefa.responsavel)}` : '';

            const totalRevisoes = branch.revisoes.length;
            const classePendentes = branch.status === 'mesclado' ? 'mesclado' : branch.status === 'parcial' ? 'parcial' : '';
            const textoPendentes = branch.status === 'mesclado'
                ? 'Mesclado'
                : `${branch.pendentes.length} pendente${branch.pendentes.length === 1 ? '' : 's'}`;

            const ultima = branch.ultimaRevisao;
            const dias = branch.diasUltimaRevisao;
            const idade = (dias != null && ultima)
                ? `<div class="meta idade${dias > 30 ? ' velha' : ''}">há ${dias} dia${dias === 1 ? '' : 's'}</div>`
                : '';
            const ultimaHtml = ultima
                ? `<div class="rev-num">r${ultima.revisao}</div>
                   <div class="meta">${escapar(formatarData(ultima.data))}</div>
                   <div class="meta">por ${escapar(ultima.autor || 'desconhecido')}</div>
                   ${idade}`
                : '<span class="meta">-</span>';

            const sistema = PROJETOS_LABEL[branch.sistema] || branch.sistema;
            const versao = branch.versao ? `Versão ${escapar(branch.versao)}` : '';

            return `
                <tr class="linha" data-chave="${escapar(branch.chave)}">
                    <td class="selecao"><input type="checkbox" class="linha-check" data-chave="${escapar(branch.chave)}" aria-label="Selecionar T#${escapar(branch.taskId)}"${marcada ? ' checked' : ''}></td>
                    <td>${link}<div class="badges">${statusTarefa}${versoes}</div></td>
                    <td>
                        <div class="assunto">${escapar(assunto)}</div>
                        ${sprint ? `<div class="meta">${sprint}</div>` : ''}
                        ${responsavel ? `<div class="meta">${responsavel}</div>` : ''}
                    </td>
                    <td>
                        <div class="sistema-nome">${escapar(sistema)}</div>
                        ${versao ? `<div class="meta">${versao}</div>` : ''}
                        <div class="meta">${escapar(branch.pastaBranch)}</div>
                    </td>
                    <td>
                        <button type="button" class="btn-pendentes ${classePendentes}" data-toggle="${escapar(branch.chave)}">
                            ${escapar(textoPendentes)}
                        </button>
                        <div class="meta">${totalRevisoes} ${totalRevisoes === 1 ? 'revisão' : 'revisões'} no total</div>
                    </td>
                    <td>${ultimaHtml}</td>
                    <td>
                        <div class="acoes">
                            <button type="button" class="acao merge" data-acao="merge" data-chave="${escapar(branch.chave)}">Mesclar</button>
                            ${branch.pendentes.length > 0 ? `<button type="button" class="acao record" data-acao="marcar" data-chave="${escapar(branch.chave)}" title="Grava o mergeinfo no trunk (record-only) e commita">Marcar mesclada</button>` : ''}
                            <span class="acao-grupo">
                                <button type="button" class="acao icone" data-acao="copiar" data-chave="${escapar(branch.chave)}" title="Copiar URL da branch" aria-label="Copiar URL da branch">${window.SkyUI.icon('copy')}</button>
                                <button type="button" class="acao icone" data-acao="log" data-chave="${escapar(branch.chave)}" title="Ver log da branch (TortoiseSVN)" aria-label="Ver log da branch">${window.SkyUI.icon('terminal')}</button>
                                <button type="button" class="acao icone" data-acao="verificar" data-chave="${escapar(branch.chave)}" title="Comparar arquivos pendentes com o trunk" aria-label="Verificar contra o trunk">${window.SkyUI.icon('search')}</button>
                                <button type="button" class="acao icone" data-acao="diff" data-chave="${escapar(branch.chave)}" title="Ver diff entre branch e trunk" aria-label="Ver diff entre branch e trunk">${window.SkyUI.icon('diff')}</button>
                            </span>
                        </div>
                    </td>
                </tr>
                <tr class="detalhe oculto" data-detalhe="${escapar(branch.chave)}">
                    <td colspan="7">
                        <div class="verificacao oculto" data-verificacao="${escapar(branch.chave)}"></div>
                        <div class="lista-revisoes">
                            ${branch.revisoes.slice().reverse().map(revisao => `
                                <div class="revisao ${revisao.mesclada ? '' : 'pendente'}">
                                    <span class="rev">r${revisao.revisao}</span>
                                    <span class="data">${escapar(formatarData(revisao.data))}</span>
                                    <span class="msg">${escapar(revisao.mensagem || '(sem mensagem)')}
                                        <span class="meta">por ${escapar(revisao.autor || 'desconhecido')}${revisao.subpastas.length ? ` · ${escapar(revisao.subpastas.join(', '))}` : ''}</span>
                                    </span>
                                    <span class="situacao ${revisao.mesclada ? 'mesclada' : 'pendente'}">${revisao.mesclada ? 'mesclada' : 'pendente'}</span>
                                </div>
                            `).join('')}
                        </div>
                    </td>
                </tr>
            `;
        }

        function buscarBranch(chave) {
            return (estado.dados?.branches || []).find(branch => branch.chave === chave);
        }

        function alternarDetalhe(chave) {
            const detalhes = container.querySelectorAll('tr.detalhe');
            for (const detalhe of detalhes) {
                if (detalhe.dataset.detalhe === chave) detalhe.classList.toggle('oculto');
                else detalhe.classList.add('oculto');
            }
        }

        function abrirDetalhe(chave) {
            const detalhes = container.querySelectorAll('tr.detalhe');
            for (const detalhe of detalhes) {
                detalhe.classList.toggle('oculto', detalhe.dataset.detalhe !== chave);
            }
        }

        async function copiarBranch(branch) {
            try {
                await navigator.clipboard.writeText(branch.branchUrl);
                mostrarToast('URL da branch copiada.');
            } catch (_) {
                mostrarToast('Não foi possível copiar a URL.', 'erro');
            }
        }

        async function abrirLogTortoise(caminho) {
            try {
                const resposta = await fetch('/open-tortoise', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ command: 'log', path: caminho })
                });
                if (!resposta.ok) throw new Error('Falha ao abrir o Tortoise.');
            } catch (e) {
                mostrarToast(e.message, 'erro');
            }
        }

        async function consultarVerificacao(branch) {
            const base = branch.pendentes.length > 0 ? branch.pendentes : branch.revisoes;
            const revisoes = base.map(revisao => revisao.revisao ?? revisao).join(',');
            const resposta = await fetch(`/verificar-conteudo?branchUrl=${encodeURIComponent(branch.branchUrl)}&revisoes=${revisoes}`, { signal });
            const dados = await resposta.json();
            if (!resposta.ok || !dados.success) throw new Error(dados.error || 'Falha ao verificar o conteúdo.');
            return dados;
        }

        function renderizarVerificacao(alvo, dados) {
            if (!alvo) return;
            alvo.classList.remove('oculto');

            if (dados.verificados === 0) {
                alvo.className = 'verificacao';
                alvo.textContent = 'Nenhuma revisão pendente para verificar.';
                return;
            }

            if (dados.ok) {
                alvo.className = 'verificacao ok';
                alvo.textContent = `Conteúdo confere com o trunk — ${dados.verificados} caminho(s) verificado(s).`;
                return;
            }

            const itens = dados.diferentes.slice(0, 10).map(item =>
                `<li>${escapar(item.caminho)} <span class="meta">(${escapar(item.situacao)})</span></li>`
            ).join('');
            const resto = dados.diferentes.length > 10
                ? `<li class="meta">…e mais ${dados.diferentes.length - 10}</li>`
                : '';

            alvo.className = 'verificacao alerta';
            alvo.innerHTML = `<strong>${dados.diferentes.length} de ${dados.verificados} caminho(s) diferem do trunk:</strong><ul>${itens}${resto}</ul>`;
        }

        async function verificarConteudoBranch(branch, botao) {
            const alvo = container.querySelector(`[data-verificacao="${escapeAttr(branch.chave)}"]`);
            if (botao) {
                botao.disabled = true;
                botao.innerHTML = '<span class="spinner" aria-hidden="true"></span>';
            }
            if (alvo) {
                alvo.className = 'verificacao';
                alvo.textContent = 'Conferindo conteúdo com o trunk...';
                alvo.classList.remove('oculto');
            }
            abrirDetalhe(branch.chave);

            try {
                const dados = await consultarVerificacao(branch);
                if (!signal.aborted) renderizarVerificacao(alvo, dados);
                return dados;
            } catch (e) {
                if (e.name !== 'AbortError' && alvo) {
                    alvo.className = 'verificacao erro';
                    alvo.textContent = `Não foi possível verificar: ${e.message}`;
                }
                return { erro: e.message };
            } finally {
                if (botao && !signal.aborted) {
                    botao.disabled = false;
                    botao.innerHTML = window.SkyUI.icon('search');
                }
            }
        }

        function analisarLinhasDiff(texto) {
            const resultado = [];
            let removidas = [];
            let adicionadas = [];
            let linhaAntiga = 0;
            let linhaNova = 0;
            let dentroHunk = false;

            function finalizarAlteracao() {
                if (removidas.length || adicionadas.length) {
                    resultado.push({ tipo: 'alteracao', removidas, adicionadas });
                    removidas = [];
                    adicionadas = [];
                }
            }

            for (const linha of String(texto || '').replace(/\r/g, '').split('\n')) {
                let hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(linha);
                if (!hunk) hunk = /^## -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? ##/.exec(linha);
                if (hunk) {
                    finalizarAlteracao();
                    dentroHunk = true;
                    linhaAntiga = Number(hunk[1]);
                    linhaNova = Number(hunk[2]);
                    resultado.push({ tipo: 'hunk', texto: linha });
                    continue;
                }
                if (!dentroHunk || !linha || linha.startsWith('\\ No newline at end of file')) continue;

                if (linha.startsWith(' ')) {
                    finalizarAlteracao();
                    resultado.push({
                        tipo: 'contexto',
                        antiga: { numero: linhaAntiga++, texto: linha.slice(1) },
                        nova: { numero: linhaNova++, texto: linha.slice(1) }
                    });
                } else if (linha.startsWith('-')) {
                    removidas.push({ numero: linhaAntiga++, texto: linha.slice(1) });
                } else if (linha.startsWith('+')) {
                    adicionadas.push({ numero: linhaNova++, texto: linha.slice(1) });
                }
            }
            finalizarAlteracao();
            return resultado;
        }

        function htmlLinhaUnificada(tipo, antiga, nova, texto) {
            return `<div class="diff-linha ${tipo}"><span class="diff-numero">${antiga ?? ''}</span><span class="diff-numero">${nova ?? ''}</span><code>${escapar(texto)}</code></div>`;
        }

        function htmlDiffUnificado(linhas) {
            return linhas.map(linha => {
                if (linha.tipo === 'hunk') return `<div class="diff-hunk">${escapar(linha.texto)}</div>`;
                if (linha.tipo === 'contexto') return htmlLinhaUnificada('contexto', linha.antiga.numero, linha.nova.numero, linha.antiga.texto);
                return linha.removidas.map(item => htmlLinhaUnificada('removida', item.numero, '', `- ${item.texto}`)).join('')
                    + linha.adicionadas.map(item => htmlLinhaUnificada('adicionada', '', item.numero, `+ ${item.texto}`)).join('');
            }).join('');
        }

        function htmlCelulaLado(linha, classe) {
            return `<div class="diff-celula ${classe}"><span class="diff-numero">${linha ? linha.numero : ''}</span><code>${linha ? escapar(linha.texto) : ''}</code></div>`;
        }

        function htmlDiffLadoALado(linhas) {
            return linhas.map(linha => {
                if (linha.tipo === 'hunk') return `<div class="diff-hunk">${escapar(linha.texto)}</div>`;
                if (linha.tipo === 'contexto') {
                    return `<div class="diff-linha-lados">${htmlCelulaLado(linha.antiga, 'contexto')}${htmlCelulaLado(linha.nova, 'contexto')}</div>`;
                }
                const quantidade = Math.max(linha.removidas.length, linha.adicionadas.length);
                return Array.from({ length: quantidade }, (_, indice) =>
                    `<div class="diff-linha-lados">${htmlCelulaLado(linha.removidas[indice], 'removida')}${htmlCelulaLado(linha.adicionadas[indice], 'adicionada')}</div>`
                ).join('');
            }).join('');
        }

        async function consultarDiffArquivo(branch, caminho) {
            const parametros = new URLSearchParams({ branchUrl: branch.branchUrl, caminho });
            const resposta = await fetch(`/branch-diff/arquivo?${parametros}`, { signal });
            const dados = await resposta.json();
            if (!resposta.ok || !dados.success) throw new Error(dados.error || 'Falha ao carregar o diff.');
            return dados;
        }

        function renderizarDiffArquivo(alvo, dados, modo) {
            if (dados.binario) {
                alvo.innerHTML = '<div class="diff-mensagem">Arquivo binário: não há diff textual para exibir.</div>';
                return;
            }

            const linhas = analisarLinhasDiff(dados.diff);
            if (linhas.length === 0) {
                alvo.innerHTML = '<div class="diff-mensagem">Não há alterações textuais neste arquivo (pode haver apenas mudanças em propriedades SVN).</div>';
                return;
            }

            alvo.innerHTML = modo === 'lado-a-lado'
                ? `<div class="diff-cabecalho-lados"><span>TRUNK</span><span>BRANCH</span></div><div class="diff-lados">${htmlDiffLadoALado(linhas)}</div>`
                : `<div class="diff-cabecalho-unificado"><span>− TRUNK</span><span>+ BRANCH</span></div><div class="diff-unificado">${htmlDiffUnificado(linhas)}</div>`;
        }

        async function abrirDiffBranch(branch, botao) {
            document.querySelector('.diff-modal-overlay')?.remove();
            botao.disabled = true;
            const overlay = document.createElement('div');
            overlay.className = 'modal-overlay diff-modal-overlay';
            overlay.innerHTML = `
                <div class="modal diff-modal">
                    <header class="modal-header diff-modal-header">
                        <div><span class="eyebrow">CONTROLE DE VERSÕES</span><h3>Diff · T#${escapar(branch.taskId)}</h3><p>Branch atual comparada ao trunk</p></div>
                        <button type="button" data-fechar aria-label="Fechar diff">&times;</button>
                    </header>
                    <div class="modal-body diff-modal-body">
                        <div class="diff-toolbar">
                            <div><strong>Comparação com o trunk</strong><div class="meta" data-diff-resumo>Buscando arquivos alterados...</div></div>
                            <div class="diff-modos" role="group" aria-label="Modo de visualização">
                                <button type="button" class="ativo" data-diff-modo="unificado" aria-pressed="true">Unificado</button>
                                <button type="button" data-diff-modo="lado-a-lado" aria-pressed="false">Lado a lado</button>
                            </div>
                        </div>
                        <div class="diff-workspace">
                            <aside class="diff-file-pane" aria-label="Arquivos diferentes">
                                <div class="diff-file-pane-heading"><strong>Arquivos</strong><span data-diff-contagem>—</span></div>
                                <nav class="diff-arquivos" role="tablist" aria-label="Arquivos diferentes"><div class="diff-carregando"><span class="spinner"></span>Carregando...</div></nav>
                            </aside>
                            <section class="diff-file-view" aria-label="Conteúdo do diff">
                                <div class="diff-file-header"><span class="diff-status" data-diff-status>M</span><div class="diff-arquivo-titulo" data-diff-titulo>Selecione um arquivo</div></div>
                                <div class="diff-conteudo" data-diff-conteudo aria-live="polite"><div class="diff-carregando"><span class="spinner"></span>Comparando branch com trunk...</div></div>
                            </section>
                        </div>
                    </div>
                </div>
            `;
            overlay.addEventListener('click', evento => {
                if (evento.target === overlay) overlay.remove();
            });
            document.body.appendChild(overlay);
            const modal = overlay.querySelector('.modal');
            overlay.querySelectorAll('[data-fechar]').forEach(botaoFechar => botaoFechar.addEventListener('click', () => overlay.remove()));

            try {
                const parametros = new URLSearchParams({ branchUrl: branch.branchUrl });
                const resposta = await fetch(`/branch-diff?${parametros}`, { signal });
                const dados = await resposta.json();
                if (!resposta.ok || !dados.success) throw new Error(dados.error || 'Falha ao comparar branch e trunk.');
                if (overlay.isConnected) renderizarListaDiff(modal, branch, dados);
            } catch (erro) {
                if (erro.name !== 'AbortError' && overlay.isConnected) {
                    modal.querySelector('[data-diff-resumo]').textContent = 'Não foi possível comparar a branch.';
                    modal.querySelector('[data-diff-contagem]').textContent = 'Erro';
                    modal.querySelector('[data-diff-conteudo]').innerHTML = `<div class="diff-mensagem erro">${escapar(erro.message)}</div>`;
                    modal.querySelector('.diff-arquivos').innerHTML = '';
                }
            } finally {
                if (!signal.aborted) {
                    botao.disabled = false;
                    botao.innerHTML = window.SkyUI.icon('diff');
                }
            }
        }

        function renderizarListaDiff(alvo, branch, dados) {
            const arquivos = dados.arquivos || [];
            const lista = alvo.querySelector('.diff-arquivos');
            const area = alvo.querySelector('[data-diff-conteudo]');
            if (arquivos.length === 0) {
                alvo.querySelector('[data-diff-resumo]').textContent = 'Nenhum arquivo divergente.';
                alvo.querySelector('[data-diff-contagem]').textContent = '0';
                lista.innerHTML = '<div class="diff-mensagem">Sem arquivos diferentes.</div>';
                area.innerHTML = '<div class="diff-mensagem sucesso">Branch e trunk estão iguais nos arquivos alterados pela branch.</div>';
                return;
            }

            const rotulos = { modificado: 'M', adicionado: 'A', removido: 'D', propriedades: 'P', erro: '!' };
            alvo.querySelector('[data-diff-resumo]').textContent = `T#${branch.taskId} · branch atual vs trunk atual · ${arquivos.length} arquivo(s) diferente(s)`;
            alvo.querySelector('[data-diff-contagem]').textContent = String(arquivos.length);
            lista.innerHTML = arquivos.map((arquivo, indice) => `
                <button type="button" class="diff-arquivo${indice === 0 ? ' ativo' : ''}" role="tab" aria-selected="${indice === 0}" data-diff-indice="${indice}" title="${escapar(arquivo.caminho)}">
                    <span class="diff-status ${escapar(arquivo.situacao)}">${rotulos[arquivo.situacao] || '?'}</span>
                    <span class="diff-arquivo-nome">${escapar(arquivo.caminho)}</span>
                </button>
            `).join('');

            let modo = 'unificado';
            let requisicaoAtual = 0;
            const titulo = alvo.querySelector('[data-diff-titulo]');
            const statusTitulo = alvo.querySelector('[data-diff-status]');
            let diffAtual = null;
            let caminhoAtual = '';

            function renderizarModo() {
                if (diffAtual) renderizarDiffArquivo(area, diffAtual, modo);
                alvo.querySelectorAll('[data-diff-modo]').forEach(botao => {
                    const ativo = botao.dataset.diffModo === modo;
                    botao.classList.toggle('ativo', ativo);
                    botao.setAttribute('aria-pressed', String(ativo));
                });
            }

            async function selecionarArquivo(arquivo, botao) {
                const idRequisicao = ++requisicaoAtual;
                caminhoAtual = arquivo.caminho;
                diffAtual = null;
                titulo.textContent = arquivo.caminho;
                statusTitulo.textContent = rotulos[arquivo.situacao] || '?';
                statusTitulo.className = `diff-status ${escapar(arquivo.situacao)}`;
                area.innerHTML = '<div class="diff-carregando"><span class="spinner"></span>Carregando diff...</div>';
                lista.querySelectorAll('[data-diff-indice]').forEach(item => {
                    const ativo = item === botao;
                    item.classList.toggle('ativo', ativo);
                    item.setAttribute('aria-selected', String(ativo));
                });

                try {
                    const dadosArquivo = await consultarDiffArquivo(branch, arquivo.caminho);
                    if (idRequisicao !== requisicaoAtual || caminhoAtual !== arquivo.caminho) return;
                    diffAtual = dadosArquivo;
                    renderizarModo();
                } catch (erro) {
                    if (erro.name !== 'AbortError' && idRequisicao === requisicaoAtual) {
                        area.innerHTML = `<div class="diff-mensagem erro">${escapar(erro.message)}</div>`;
                    }
                }
            }

            lista.querySelectorAll('[data-diff-indice]').forEach(botao => botao.addEventListener('click', () => {
                selecionarArquivo(arquivos[Number(botao.dataset.diffIndice)], botao);
            }));
            alvo.querySelectorAll('[data-diff-modo]').forEach(botao => botao.addEventListener('click', () => {
                modo = botao.dataset.diffModo;
                renderizarModo();
            }));
            selecionarArquivo(arquivos[0], alvo.querySelector('[data-diff-indice="0"]'));
        }

        function resumoVerificacao(dados) {
            if (!dados) return '';
            if (dados.erro) return `Não foi possível conferir o conteúdo: ${dados.erro}`;
            if (dados.verificados === 0) return 'Sem revisões para conferir.';
            if (dados.ok) return `Conteúdo confere com o trunk (${dados.verificados} caminho(s)).`;
            return `${dados.diferentes.length} de ${dados.verificados} caminho(s) ainda diferem do trunk.`;
        }

        function mensagemConfirmacao(branch, verificacao) {
            const alvo = `T#${branch.taskId}`;
            const nota = '\n\nSerá gravado apenas o mergeinfo no trunk (record-only). Nenhum arquivo é alterado.';

            if (!verificacao) return `Marcar ${alvo} como mesclada?${nota}`;
            if (verificacao.erro) {
                return `Não foi possível verificar o conteúdo: ${verificacao.erro}\n\nMarcar ${alvo} como mesclada mesmo assim?${nota}`;
            }
            if (verificacao.verificados === 0) return `Marcar ${alvo} como mesclada?${nota}`;
            if (verificacao.ok) {
                return `Conteúdo confere com o trunk (${verificacao.verificados} caminho(s)).\n\nMarcar ${alvo} como mesclada?${nota}`;
            }

            const lista = verificacao.diferentes.slice(0, 8).map(item => `- ${item.caminho} (${item.situacao})`).join('\n');
            const resto = verificacao.diferentes.length > 8 ? `\n- …e mais ${verificacao.diferentes.length - 8}` : '';
            return `⚠️ ${verificacao.diferentes.length} de ${verificacao.verificados} caminho(s) ainda diferem do trunk:\n${lista}${resto}\n\nMarcar ${alvo} como mesclada mesmo assim?${nota}`;
        }

        async function marcarComoMesclada(branch, botao) {
            const revisoes = branch.pendentes.map(revisao => revisao.revisao ?? revisao);

            botao.disabled = true;
            botao.textContent = 'Verificando...';

            let verificacao = null;
            try {
                verificacao = await consultarVerificacao(branch);
            } catch (e) {
                verificacao = { erro: e.message };
            }

            const confirmado = window.confirm(mensagemConfirmacao(branch, verificacao));
            if (!confirmado) {
                botao.disabled = false;
                botao.textContent = 'Marcar mesclada';
                return;
            }

            botao.textContent = 'Marcando...';

            try {
                const resposta = await fetch('/marcar-mesclada', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ taskId: branch.taskId, branchUrl: branch.branchUrl, revisoes })
                });
                const dados = await resposta.json();
                if (!resposta.ok || !dados.success) throw new Error(dados.error || 'Falha ao marcar como mesclada.');

                const pos = await consultarVerificacao(branch).catch(e => ({ erro: e.message }));
                mostrarToast(`T#${branch.taskId} marcada como mesclada. ${resumoVerificacao(pos)}`);
                await carregar();
            } catch (e) {
                mostrarAviso(`T#${branch.taskId}: ${e.message}`, true);
                botao.disabled = false;
                botao.textContent = 'Marcar mesclada';
            }
        }

        async function abrirModalMerge(branch) {
            estado.branchMerge = branch;

            const subprojeto = branch.subprojetoPrimario || '';
            const origem = branch.branchUrl + (subprojeto ? `/${subprojeto}` : '');

            el('merge-origem').value = origem;
            el('merge-caminho').value = localStorage.getItem('sky_local_trunk_path') || 'C:\\';
            el('merge-comentario').value = `Merge T #${branch.taskId}: `;
            el('merge-status').textContent = '';
            el('merge-status').className = 'status';
            const elResultado = el('merge-dryrun-resultado');
            if (elResultado) {
                elResultado.className = 'aviso oculto';
                elResultado.innerHTML = '';
            }
            el('merge-revisoes').innerHTML = '<div class="carregando"><span class="spinner"></span>Carregando revisões...</div>';
            el('merge-executar').disabled = true;
            el('modal-merge').classList.remove('oculto');

            try {
                const resposta = await fetch(`/branch-log?url=${encodeURIComponent(origem)}`, { signal });
                const dados = await resposta.json();
                if (signal.aborted) return;
                if (!resposta.ok || !dados.success) throw new Error(dados.details || dados.error || 'Falha ao buscar o log.');

                const commits = dados.commits || [];
                if (commits.length === 0) {
                    el('merge-revisoes').innerHTML = '<div class="estado-vazio">Nenhum commit encontrado nesta branch.</div>';
                    return;
                }

                const pendentes = new Set(branch.pendentes.map(revisao => String(revisao.revisao ?? revisao)));
                el('merge-revisoes').innerHTML = commits.map(commit => {
                    const marcado = pendentes.size === 0 || pendentes.has(String(commit.revision));
                    return `
                        <label class="merge-rev">
                            <input type="checkbox" value="${escapar(commit.revision)}" ${marcado ? 'checked' : ''}>
                            <span class="rev">r${escapar(commit.revision)}</span>
                            <span class="msg">${escapar(commit.message || '(sem mensagem)')}</span>
                        </label>
                    `;
                }).join('');

                el('merge-executar').disabled = false;
            } catch (e) {
                if (e.name !== 'AbortError' && !signal.aborted) {
                    el('merge-revisoes').innerHTML = `<div class="estado-vazio">${escapar(e.message)}</div>`;
                }
            }
        }

        async function executarMerge() {
            const branch = estado.branchMerge;
            if (!branch) return;

            const origem = el('merge-origem').value;
            const caminho = el('merge-caminho').value.trim();
            const revisoes = [...document.querySelectorAll('#merge-revisoes input:checked')]
                .map(input => input.value)
                .sort((a, b) => Number(a) - Number(b));

            const status = el('merge-status');
            status.className = 'status';

            if (!caminho || caminho.length < 3) {
                status.textContent = 'Informe o caminho local do Trunk.';
                status.className = 'status erro';
                return;
            }

            if (revisoes.length === 0) {
                status.textContent = 'Selecione ao menos uma revisão.';
                status.className = 'status erro';
                return;
            }

            localStorage.setItem('sky_local_trunk_path', caminho);
            el('merge-executar').disabled = true;
            status.textContent = 'Abrindo merge no Tortoise...';

            try {
                const resposta = await fetch('/execute-merge', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ source: origem, target: caminho, revisions: revisoes })
                });
                const dados = await resposta.json();
                if (!resposta.ok || !dados.success) throw new Error(dados.details || dados.error || 'Falha ao executar o merge.');

                status.textContent = 'Tortoise aberto. Conclua o merge e o commit por lá.';
                status.className = 'status ok';
                mostrarToast('Merge aberto no Tortoise.');
            } catch (e) {
                status.textContent = e.message;
                status.className = 'status erro';
            } finally {
                el('merge-executar').disabled = false;
            }
        }

        async function testarDryRunMerge() {
            const branch = estado.branchMerge;
            if (!branch) return;

            const caminho = el('merge-caminho').value.trim();
            const revisoes = [...document.querySelectorAll('#merge-revisoes input:checked')]
                .map(input => Number(input.value))
                .filter(Number.isFinite)
                .sort((a, b) => a - b);

            const elResultado = el('merge-dryrun-resultado');
            const botao = el('merge-dryrun');

            if (revisoes.length === 0) {
                if (elResultado) {
                    elResultado.className = 'aviso erro';
                    elResultado.textContent = 'Selecione ao menos uma revisão para testar o dry-run.';
                    elResultado.classList.remove('oculto');
                }
                return;
            }

            if (botao) {
                botao.disabled = true;
                botao.textContent = 'Testando dry-run...';
            }
            if (elResultado) {
                elResultado.className = 'aviso';
                elResultado.textContent = 'Executando svn merge --dry-run para verificar conflitos...';
                elResultado.classList.remove('oculto');
            }

            try {
                const resposta = await fetch('/merge-dry-run', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        branchUrl: branch.branchUrl,
                        revisions: revisoes,
                        target: caminho.length > 3 ? caminho : null
                    })
                });
                const dados = await resposta.json();
                if (!resposta.ok || !dados.success) {
                    throw new Error(dados.error || 'Falha ao executar dry-run.');
                }

                if (elResultado) {
                    if (dados.limpo) {
                        elResultado.className = 'aviso ok';
                        elResultado.innerHTML = `<strong>🟢 Pré-Merge Limpo!</strong> Nenhum conflito detectado pelo SVN.<br><small>${dados.totalAlteracoes || 0} arquivo(s) serão modificados/adicionados sem colisões.</small>`;
                    } else {
                        elResultado.className = 'aviso erro';
                        const itens = (dados.conflitos || []).map(c => `<li>${escapar(c)}</li>`).join('');
                        elResultado.innerHTML = `<strong>⚠️ Conflitos Detectados (${dados.totalConflitos || 0}):</strong><ul style="margin:6px 0 0 16px; padding:0; font-family:monospace; font-size:12px;">${itens}</ul>`;
                    }
                }
            } catch (e) {
                if (elResultado) {
                    elResultado.className = 'aviso erro';
                    elResultado.textContent = `Erro no dry-run: ${e.message}`;
                }
            } finally {
                if (botao) {
                    botao.disabled = false;
                    botao.textContent = 'Testar Dry-Run';
                }
            }
        }

        function fecharModalMerge() {
            el('modal-merge')?.classList.add('oculto');
            estado.branchMerge = null;
        }

        async function salvarConfig() {
            const url = el('cfg-url').value.trim();
            const apiKey = el('cfg-key').value.trim();
            const status = el('cfg-status');

            if (!url || !apiKey) {
                status.textContent = 'Informe a URL e a API key.';
                status.style.color = '#dc2626';
                return;
            }

            el('cfg-salvar').disabled = true;
            status.textContent = 'Validando...';
            status.style.color = '#64748b';

            try {
                const resposta = await fetch('/config-redmine', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url, apiKey })
                });
                const dados = await resposta.json();
                if (!resposta.ok) throw new Error(dados.error || 'Falha ao salvar.');

                status.textContent = `Configurado para ${dados.usuario}.`;
                status.style.color = '#16a34a';
                el('cfg-key').value = '';
                mostrarToast('API key do Redmine salva.');
                setTimeout(() => { if (!signal.aborted) mostrarCardConfig(false); }, 1200);
                await carregar();
            } catch (e) {
                status.textContent = e.message;
                status.style.color = '#dc2626';
            } finally {
                el('cfg-salvar').disabled = false;
            }
        }

        function obterBranchesSelecionadas() {
            return branchesFiltradas().filter(b => estado.selecionados.has(b.chave));
        }

        async function verificarLote() {
            const selecionadas = obterBranchesSelecionadas();
            if (selecionadas.length === 0) return;

            const btn = el('btn-lote-verificar');
            if (btn) {
                btn.disabled = true;
                btn.textContent = `Verificando (0/${selecionadas.length})...`;
            }

            let iguais = 0;
            let diferentes = 0;
            let erros = 0;

            for (let i = 0; i < selecionadas.length; i++) {
                if (signal.aborted) break;
                if (btn) btn.textContent = `Verificando (${i + 1}/${selecionadas.length})...`;
                const branch = selecionadas[i];
                const alvo = container.querySelector(`[data-verificacao="${escapeAttr(branch.chave)}"]`);
                try {
                    const dados = await consultarVerificacao(branch);
                    if (alvo) renderizarVerificacao(alvo, dados);
                    if (dados.ok) iguais++;
                    else diferentes++;
                } catch (e) {
                    if (e.name === 'AbortError') break;
                    erros++;
                    if (alvo) {
                        alvo.className = 'verificacao erro';
                        alvo.textContent = `Não foi possível verificar: ${e.message}`;
                        alvo.classList.remove('oculto');
                    }
                }
            }

            if (!signal.aborted) {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'Verificar conteúdo';
                }
                const resumo = `Verificação em lote: ${iguais} conferem, ${diferentes} diferem${erros ? `, ${erros} erro(s)` : ''}.`;
                mostrarToast(resumo, erros ? 'aviso' : 'ok');
            }
        }

        async function marcarLoteComoMescladas() {
            const candidatas = obterBranchesSelecionadas().filter(b => b.pendentes.length > 0);
            if (candidatas.length === 0) return;

            const lista = candidatas.map(b => `- T#${b.taskId} (${b.pendentes.length} revisão(ões))`).join('\n');
            const confirmado = window.confirm(
                `Marcar ${candidatas.length} branch(es) como mescladas no trunk (record-only)?\n\n${lista}\n\nSerá gravado apenas o mergeinfo no trunk. Nenhum arquivo é alterado.`
            );
            if (!confirmado) return;

            const btn = el('btn-lote-marcar');
            if (btn) {
                btn.disabled = true;
                btn.textContent = `Marcando (0/${candidatas.length})...`;
            }

            let sucesso = 0;
            let falhas = 0;

            for (let i = 0; i < candidatas.length; i++) {
                if (signal.aborted) break;
                if (btn) btn.textContent = `Marcando (${i + 1}/${candidatas.length})...`;
                const branch = candidatas[i];
                const revisoes = branch.pendentes.map(r => r.revisao ?? r);
                try {
                    const resposta = await fetch('/marcar-mesclada', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ taskId: branch.taskId, branchUrl: branch.branchUrl, revisoes })
                    });
                    const dados = await resposta.json();
                    if (!resposta.ok || !dados.success) throw new Error(dados.error || 'Falha');
                    sucesso++;
                    estado.selecionados.delete(branch.chave);
                } catch (_) {
                    falhas++;
                }
            }

            if (!signal.aborted) {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'Marcar mescladas';
                }
                mostrarToast(
                    `${sucesso} branch(es) marcada(s) como mesclada(s)${falhas ? ` (${falhas} falha(s))` : ''}.`,
                    falhas ? 'aviso' : 'ok'
                );
                await carregar();
            }
        }

        function exportarLoteCsv() {
            const selecionadas = obterBranchesSelecionadas();
            const lista = selecionadas.length > 0 ? selecionadas : branchesFiltradas();
            if (lista.length === 0) {
                mostrarToast('Nenhuma tarefa disponível para exportar.', 'aviso');
                return;
            }
            const csv = window.SkyLote.gerarCsvBranches(lista, PROJETOS_LABEL);
            const hoje = new Date().toLocaleDateString('en-CA');
            window.SkyLote.baixarCsv(csv, `pendentes-merge-${hoje}.csv`);
            mostrarToast(`CSV exportado (${lista.length} tarefa(s)).`);
        }

        function ligarEventos() {
            el('btn-atualizar').addEventListener('click', () => carregar(), { signal });
            el('btn-config').addEventListener('click', () => {
                el('card-config').classList.toggle('oculto');
            }, { signal });
            el('cfg-salvar').addEventListener('click', salvarConfig, { signal });

            el('btn-toggle-filtros')?.addEventListener('click', () => {
                const painel = el('filtros-avancados');
                const btn = el('btn-toggle-filtros');
                if (!painel) return;
                const colapsado = painel.classList.toggle('colapsado');
                btn?.setAttribute('aria-expanded', String(!colapsado));
            }, { signal });

            const tabsPendentes = [...container.querySelectorAll('[data-tabs="pendentes"] [role="tab"]')];
            tabsPendentes.forEach((tab, idx) => {
                const aplicarAba = id => {
                    estado.somenteProntas = id === 'prontas';
                    estado.mostrarMescladas = id === 'todas';
                    estado.pagina = 1;
                    el('filtro-prontas').checked = estado.somenteProntas;
                    el('filtro-mescladas').checked = estado.mostrarMescladas;
                    salvarFiltros();
                    renderizar();
                };
                tab.addEventListener('click', () => aplicarAba(tab.dataset.tab), { signal });
                tab.addEventListener('keydown', evento => {
                    let alvo = -1;
                    if (evento.key === 'ArrowRight') alvo = (idx + 1) % tabsPendentes.length;
                    else if (evento.key === 'ArrowLeft') alvo = (idx - 1 + tabsPendentes.length) % tabsPendentes.length;
                    else if (evento.key === 'Home') alvo = 0;
                    else if (evento.key === 'End') alvo = tabsPendentes.length - 1;
                    if (alvo >= 0) {
                        evento.preventDefault();
                        aplicarAba(tabsPendentes[alvo].dataset.tab);
                        tabsPendentes[alvo].focus();
                    }
                }, { signal });
            });

            el('limpar-filtros')?.addEventListener('click', limparFiltros, { signal });
            el('btn-vazio-limpar')?.addEventListener('click', limparFiltros, { signal });
            el('btn-vazio-atualizar')?.addEventListener('click', () => carregar(), { signal });

            el('filtro-responsavel').addEventListener('change', evento => {
                estado.responsavel = evento.target.value;
                estado.pagina = 1;
                salvarFiltros();
                renderizar();
            }, { signal });

            el('filtro-sistema').addEventListener('change', evento => {
                estado.sistema = evento.target.value;
                estado.pagina = 1;
                salvarFiltros();
                renderizar();
            }, { signal });

            el('filtro-ano').addEventListener('change', evento => {
                estado.ano = evento.target.value;
                estado.pagina = 1;
                salvarFiltros();
                carregar();
            }, { signal });

            el('filtro-situacao').addEventListener('change', evento => {
                estado.situacao = evento.target.value;
                estado.pagina = 1;
                salvarFiltros();
                renderizar();
            }, { signal });

            el('filtro-versao').addEventListener('change', evento => {
                estado.versao = evento.target.value;
                estado.pagina = 1;
                salvarFiltros();
                renderizar();
            }, { signal });

            el('filtro-prontas').addEventListener('change', evento => {
                estado.somenteProntas = evento.target.checked;
                estado.pagina = 1;
                salvarFiltros();
                renderizar();
            }, { signal });

            el('filtro-busca').addEventListener('input', evento => {
                estado.busca = evento.target.value;
                estado.pagina = 1;
                salvarFiltros();
                clearTimeout(temporizadorBusca);
                temporizadorBusca = setTimeout(renderizar, 200);
            }, { signal });

            el('filtro-mescladas').addEventListener('change', evento => {
                estado.mostrarMescladas = evento.target.checked;
                estado.pagina = 1;
                salvarFiltros();
                renderizar();
            }, { signal });

            // Ordenação por coluna
            container.querySelectorAll('#tabela thead th.sortable').forEach(th => {
                th.addEventListener('click', () => {
                    const col = th.dataset.sort;
                    if (!col) return;
                    if (estado.sortCol === col) {
                        estado.sortDir = estado.sortDir === 'asc' ? 'desc' : 'asc';
                    } else {
                        estado.sortCol = col;
                        estado.sortDir = 'asc';
                    }
                    estado.pagina = 1;
                    container.querySelectorAll('#tabela thead th.sortable').forEach(outro => {
                        if (outro === th) {
                            outro.dataset.dir = estado.sortDir;
                            outro.setAttribute('aria-sort', estado.sortDir === 'asc' ? 'ascending' : 'descending');
                        } else {
                            delete outro.dataset.dir;
                            outro.setAttribute('aria-sort', 'none');
                        }
                    });
                    renderizar();
                }, { signal });
            });

            // Seleção em lote (seleciona/desmarca itens da página atual)
            el('marcar-todos')?.addEventListener('change', evento => {
                const marcado = evento.target.checked;
                const visiveis = branchesFiltradas();
                const itensPagina = paginarLista(visiveis, estado.pagina, estado.porPagina).itensPagina;
                for (const branch of itensPagina) {
                    if (marcado) estado.selecionados.add(branch.chave);
                    else estado.selecionados.delete(branch.chave);
                }
                atualizarBarraLote(visiveis, itensPagina);
            }, { signal });

            el('corpo').addEventListener('change', evento => {
                const chk = evento.target.closest('.linha-check');
                if (!chk) return;
                if (chk.checked) estado.selecionados.add(chk.dataset.chave);
                else estado.selecionados.delete(chk.dataset.chave);
                atualizarBarraLote();
            }, { signal });

            el('btn-lote-limpar')?.addEventListener('click', () => {
                estado.selecionados.clear();
                atualizarBarraLote();
            }, { signal });

            el('btn-lote-copiar-urls')?.addEventListener('click', async () => {
                const urls = obterBranchesSelecionadas().map(b => b.branchUrl).filter(Boolean);
                if (urls.length === 0) return;
                try {
                    await navigator.clipboard.writeText(urls.join('\n'));
                    mostrarToast(`${urls.length} URL(s) copiada(s).`);
                } catch (_) {
                    mostrarToast('Não foi possível copiar as URLs.', 'erro');
                }
            }, { signal });

            el('btn-lote-verificar')?.addEventListener('click', verificarLote, { signal });
            el('btn-lote-marcar')?.addEventListener('click', marcarLoteComoMescladas, { signal });
            el('btn-lote-csv')?.addEventListener('click', exportarLoteCsv, { signal });

            el('corpo').addEventListener('click', evento => {
                const botaoToggle = evento.target.closest('[data-toggle]');
                if (botaoToggle) {
                    alternarDetalhe(botaoToggle.dataset.toggle);
                    return;
                }

                const botaoAcao = evento.target.closest('[data-acao]');
                if (!botaoAcao) return;

                const branch = buscarBranch(botaoAcao.dataset.chave);
                if (!branch) return;

                if (botaoAcao.dataset.acao === 'log') abrirLogTortoise(branch.branchUrl);
                else if (botaoAcao.dataset.acao === 'copiar') copiarBranch(branch);
                else if (botaoAcao.dataset.acao === 'verificar') verificarConteudoBranch(branch, botaoAcao);
                else if (botaoAcao.dataset.acao === 'diff') abrirDiffBranch(branch, botaoAcao);
                else if (botaoAcao.dataset.acao === 'merge') abrirModalMerge(branch);
                else if (botaoAcao.dataset.acao === 'marcar') marcarComoMesclada(branch, botaoAcao);
            }, { signal });

            el('merge-fechar')?.addEventListener('click', fecharModalMerge, { signal });
            el('merge-cancelar')?.addEventListener('click', fecharModalMerge, { signal });
            el('merge-dryrun')?.addEventListener('click', testarDryRunMerge, { signal });
            el('merge-executar')?.addEventListener('click', executarMerge, { signal });
            el('merge-log')?.addEventListener('click', () => abrirLogTortoise(el('merge-origem').value), { signal });
            el('modal-merge')?.addEventListener('click', evento => {
                if (evento.target === el('modal-merge')) fecharModalMerge();
            }, { signal });

            document.addEventListener('keydown', evento => {
                if (evento.key === 'Escape' && el('modal-merge') && !el('modal-merge').classList.contains('oculto')) {
                    fecharModalMerge();
                }
            }, { signal });
        }

        preencherAnos();
        restaurarFiltrosEstaticos();
        atualizarBadgeFiltros(true);
        sincronizarAbasPendentes();
        ligarEventos();
        verificarConfig();

        cleanupAtual = () => {
            clearTimeout(temporizadorBusca);
            abortController.abort();
            modalMerge?.remove();
            document.querySelector('.diff-modal-overlay')?.remove();
            cleanupAtual = null;
        };
    }

    function unmount() {
        if (cleanupAtual) cleanupAtual();
    }

    window.SkyPages = window.SkyPages || {};
    window.SkyPages.pendentes = { mount, unmount };
})();
