// Utilitarios compartilhados pelas telas web.
function escapar(texto) {
    return String(texto == null ? '' : texto)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatarHoras(horas) {
    const valor = Number(horas) || 0;
    return `${valor.toFixed(2).replace('.', ',')}h`;
}

function formatarData(dataIso) {
    if (!dataIso) return '';
    const data = new Date(dataIso);
    if (isNaN(data.getTime())) return '';
    return data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

async function pedirJson(url, opcoes = {}) {
    const resposta = await fetch(url, opcoes);
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
        const erro = new Error(dados.error || `Falha na requisição (${resposta.status}).`);
        erro.status = resposta.status;
        erro.dados = dados;
        throw erro;
    }
    return dados;
}

function mostrarToast(mensagem, tipo = 'ok') {
    notificar(mensagem, tipo);
}

function notificar(mensagem, tipo = 'ok') {
    let container = document.querySelector('.notificacoes');
    if (!container) {
        container = document.createElement('div');
        container.className = 'notificacoes';
        container.setAttribute('aria-live', 'polite');
        document.body.appendChild(container);
    }

    while (container.children.length >= 4) {
        container.firstElementChild?.remove();
    }

    const elemento = document.createElement('div');
    elemento.className = `notificacao ${tipo}`;
    elemento.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');

    const texto = document.createElement('span');
    texto.className = 'notificacao-texto';
    texto.textContent = String(mensagem ?? '');
    elemento.appendChild(texto);

    let timerSaida = null;
    let timerRemocao = null;
    function remover() {
        clearTimeout(timerSaida);
        clearTimeout(timerRemocao);
        if (!elemento.isConnected) return;
        elemento.classList.add('saindo');
        timerRemocao = setTimeout(() => elemento.remove(), 250);
    }

    const fechar = document.createElement('button');
    fechar.type = 'button';
    fechar.className = 'notificacao-fechar';
    fechar.setAttribute('aria-label', 'Fechar notificação');
    fechar.textContent = '✕';
    fechar.addEventListener('click', remover);
    elemento.appendChild(fechar);

    container.appendChild(elemento);
    timerSaida = setTimeout(remover, 5500);
    return elemento;
}

function abrirModal(html) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal">${html}</div>`;
    overlay.addEventListener('click', evento => {
        if (evento.target === overlay) overlay.remove();
    });
    document.body.appendChild(overlay);
    return overlay;
}

function abrirGeradorCommit(tarefa) {
    if (!tarefa || !tarefa.id) return;
    const padroes = [
        { rotulo: 'Padrão Desenvolvimento (T #ID - Assunto)', prefixo: `T #${tarefa.id} - ${tarefa.assunto}` },
        { rotulo: 'Com Projeto/Tracker', prefixo: `T #${tarefa.id} - [${tarefa.projeto || tarefa.tracker || 'Sky'}] ${tarefa.assunto}` },
        { rotulo: 'Merge no Trunk', prefixo: `Merge T #${tarefa.id}` },
        { rotulo: 'Correção / Retorno de Teste', prefixo: `T #${tarefa.id} - [Retorno de Teste] ${tarefa.assunto}` },
        { rotulo: 'Refatoração / Melhoria', prefixo: `T #${tarefa.id} - [Refatoração] ${tarefa.assunto}` }
    ];

    const overlay = abrirModal(`
        <div class="modal-header">
            <h3>Gerador de Mensagem de Commit — Padrão Sky</h3>
            <button type="button" data-fechar aria-label="Fechar">&times;</button>
        </div>
        <div class="modal-body">
            <div class="campo">
                <label for="tipo-commit">Modelo de mensagem</label>
                <select id="tipo-commit">
                    ${padroes.map((p, idx) => `<option value="${idx}">${escapar(p.rotulo)}</option>`).join('')}
                </select>
            </div>
            <div class="campo">
                <label for="texto-commit">Mensagem formatada para o SVN (editável)</label>
                <textarea id="texto-commit" rows="3" style="width:100%; font-family: ui-monospace, Consolas, monospace; font-size:13px;"></textarea>
            </div>
            <div class="campo">
                <label for="detalhe-commit">Complemento opcional</label>
                <input type="text" id="detalhe-commit" placeholder="Ex.: Ajustado cálculo de juros e arredondamento">
            </div>
            <div style="font-size:12px; color:var(--muted, #5e7188); line-height:1.5;">
                💡 <strong>Padrão Sky:</strong> Inclua sempre o número <code>T #${tarefa.id}</code> no início para que o Redmine vincule as revisões do SVN à tarefa automaticamente.
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn secundario" type="button" data-fechar>Fechar</button>
            <button class="btn" type="button" id="btn-copiar-commit-gerado">Copiar mensagem</button>
        </div>
    `);

    overlay.querySelectorAll('[data-fechar]').forEach(b => b.addEventListener('click', () => overlay.remove()));

    const select = overlay.querySelector('#tipo-commit');
    const textarea = overlay.querySelector('#texto-commit');
    const inputDetalhe = overlay.querySelector('#detalhe-commit');

    function atualizarMensagem() {
        const base = padroes[Number(select.value)]?.prefixo || `T #${tarefa.id} - ${tarefa.assunto}`;
        const detalhe = inputDetalhe.value.trim();
        textarea.value = detalhe ? `${base} - ${detalhe}` : base;
    }

    select.addEventListener('change', atualizarMensagem);
    inputDetalhe.addEventListener('input', atualizarMensagem);
    atualizarMensagem();

    overlay.querySelector('#btn-copiar-commit-gerado').addEventListener('click', () => {
        navigator.clipboard.writeText(textarea.value.trim())
            .then(() => {
                mostrarToast('Mensagem de commit copiada.');
                overlay.remove();
            })
            .catch(erro => mostrarToast(erro.message, 'erro'));
    });
}

function inicializarAbas(container, opcoes = {}) {
    const { grupo, padrao, storageKey, signal, onChange } = opcoes;
    const seletorLista = grupo ? `[data-tabs="${grupo}"]` : '[data-tabs]';
    const lista = container?.querySelector(seletorLista);
    if (!lista) return { ativar: () => {}, atual: () => padrao || '' };

    const botoes = [...lista.querySelectorAll('[role="tab"][data-tab]')];
    const paineis = grupo
        ? [...container.querySelectorAll(`[data-tab-panel][data-tab-group="${grupo}"]`)]
        : [...container.querySelectorAll('[data-tab-panel]')];

    const idsValidos = new Set(botoes.map(b => b.dataset.tab));
    let abaAtual = padrao && idsValidos.has(padrao) ? padrao : (botoes[0]?.dataset.tab || '');

    if (storageKey) {
        try {
            const salva = sessionStorage.getItem(storageKey);
            if (salva && idsValidos.has(salva)) abaAtual = salva;
        } catch (_) {}
    }

    function aplicar(id, { focar = false, notificarMudanca = false } = {}) {
        if (!idsValidos.has(id)) return;
        abaAtual = id;
        for (const botao of botoes) {
            const ativa = botao.dataset.tab === id;
            botao.classList.toggle('ativo', ativa);
            botao.setAttribute('aria-selected', String(ativa));
            botao.tabIndex = ativa ? 0 : -1;
            if (ativa && focar) botao.focus();
        }
        for (const painel of paineis) {
            const ativo = painel.dataset.tabPanel === id;
            painel.classList.toggle('ativo', ativo);
            painel.setAttribute('aria-hidden', String(!ativo));
        }
        if (storageKey) {
            try { sessionStorage.setItem(storageKey, id); } catch (_) {}
        }
        if (notificarMudanca && typeof onChange === 'function') onChange(id);
    }

    botoes.forEach((botao, indice) => {
        botao.addEventListener('click', () => aplicar(botao.dataset.tab, { notificarMudanca: true }), { signal });
        botao.addEventListener('keydown', evento => {
            let alvo = -1;
            if (evento.key === 'ArrowRight') alvo = (indice + 1) % botoes.length;
            else if (evento.key === 'ArrowLeft') alvo = (indice - 1 + botoes.length) % botoes.length;
            else if (evento.key === 'Home') alvo = 0;
            else if (evento.key === 'End') alvo = botoes.length - 1;
            if (alvo >= 0) {
                evento.preventDefault();
                aplicar(botoes[alvo].dataset.tab, { focar: true, notificarMudanca: true });
            }
        }, { signal });
    });

    aplicar(abaAtual);
    return {
        ativar: id => aplicar(id, { notificarMudanca: true }),
        atual: () => abaAtual
    };
}

function paginarLista(itens, pagina = 1, porPagina = 10) {
    const lista = Array.isArray(itens) ? itens : [];
    const total = lista.length;
    const tamanho = Number(porPagina);
    if (!Number.isFinite(tamanho) || tamanho <= 0) {
        return {
            itensPagina: lista,
            pagina: 1,
            totalPaginas: 1,
            total,
            inicio: total > 0 ? 1 : 0,
            fim: total,
            porPagina: 0
        };
    }
    const totalPaginas = Math.max(1, Math.ceil(total / tamanho));
    const paginaSegura = Math.min(Math.max(1, Number(pagina) || 1), totalPaginas);
    const offset = (paginaSegura - 1) * tamanho;
    const itensPagina = lista.slice(offset, offset + tamanho);
    return {
        itensPagina,
        pagina: paginaSegura,
        totalPaginas,
        total,
        inicio: total > 0 ? offset + 1 : 0,
        fim: offset + itensPagina.length,
        porPagina: tamanho
    };
}

function gerarNumerosPagina(atual, total) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const paginas = [1];
    const esq = Math.max(2, atual - 1);
    const dir = Math.min(total - 1, atual + 1);
    if (esq > 2) paginas.push('...');
    for (let p = esq; p <= dir; p++) paginas.push(p);
    if (dir < total - 1) paginas.push('...');
    paginas.push(total);
    return paginas;
}

function renderizarPaginacao(alvo, opcoes = {}) {
    if (!alvo) return;
    const {
        total = 0,
        pagina = 1,
        porPagina = 10,
        opcoesTamanho = [10, 20, 50, 0],
        rotuloSingular = 'item',
        rotuloPlural = 'itens',
        dica = '',
        onMudarPagina,
        onMudarTamanho
    } = opcoes;

    const { totalPaginas, inicio, fim, pagina: paginaAtual } = paginarLista(new Array(total), pagina, porPagina);
    const rotulo = total === 1 ? rotuloSingular : rotuloPlural;
    const resumo = total === 0
        ? `0 ${rotuloPlural}`
        : (porPagina > 0 && totalPaginas > 1
            ? `Mostrando <strong>${inicio}–${fim}</strong> de <strong>${total}</strong> ${rotulo}`
            : `<strong>${total}</strong> ${rotulo}`);

    const htmlTamanho = total > 0 && opcoesTamanho.length > 0 ? `
        <label class="paginacao-tamanho-label">
            <span>Por página</span>
            <select class="paginacao-tamanho" data-pag-tamanho aria-label="Itens por página">
                ${opcoesTamanho.map(v => `<option value="${v}"${Number(porPagina) === v ? ' selected' : ''}>${v === 0 ? 'Todos' : v}</option>`).join('')}
            </select>
        </label>
    ` : '';

    let htmlPaginas = '';
    if (totalPaginas > 1) {
        const botoes = gerarNumerosPagina(paginaAtual, totalPaginas).map(item => {
            if (item === '...') return '<span class="paginacao-ellipsis" aria-hidden="true">…</span>';
            const atual = item === paginaAtual;
            return `<button type="button" class="paginacao-btn${atual ? ' ativo' : ''}" data-pag-ir="${item}"${atual ? ' aria-current="page"' : ''} aria-label="Página ${item}">${item}</button>`;
        }).join('');
        htmlPaginas = `
            <nav class="paginacao-paginas" aria-label="Paginação">
                <button type="button" class="paginacao-btn" data-pag-ir="${paginaAtual - 1}"${paginaAtual <= 1 ? ' disabled' : ''} aria-label="Página anterior" title="Página anterior">‹</button>
                ${botoes}
                <button type="button" class="paginacao-btn" data-pag-ir="${paginaAtual + 1}"${paginaAtual >= totalPaginas ? ' disabled' : ''} aria-label="Próxima página" title="Próxima página">›</button>
            </nav>
        `;
    }

    alvo.className = 'paginacao-barra';
    alvo.innerHTML = `
        <span class="paginacao-resumo">${resumo}${dica ? ` · <span>${escapar(dica)}</span>` : ''}</span>
        <div class="paginacao-controles">
            ${htmlTamanho}
            ${htmlPaginas}
        </div>
    `;

    alvo.querySelectorAll('[data-pag-ir]').forEach(btn => {
        btn.addEventListener('click', () => {
            const destino = Number(btn.dataset.pagIr);
            if (destino >= 1 && destino <= totalPaginas && destino !== paginaAtual && typeof onMudarPagina === 'function') {
                onMudarPagina(destino);
            }
        });
    });
    alvo.querySelector('[data-pag-tamanho]')?.addEventListener('change', evento => {
        const novoTamanho = Number(evento.target.value);
        if (typeof onMudarTamanho === 'function') onMudarTamanho(novoTamanho);
    });
}
