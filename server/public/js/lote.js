/* Utilitários de ordenação e exportação CSV para a fila de pendentes de merge. */
(() => {
  'use strict';

  function escaparCsv(valor) {
    const texto = String(valor == null ? '' : valor).replace(/\r?\n/g, ' ');
    if (/[;"]/.test(texto)) return '"' + texto.replace(/"/g, '""') + '"';
    return texto;
  }

  function ordenarBranches(branches, coluna, direcao = 'asc', projetosLabel = {}) {
    if (!Array.isArray(branches) || !coluna) return [...(branches || [])];
    const fator = direcao === 'desc' ? -1 : 1;

    return [...branches].sort((a, b) => {
      let cmp = 0;
      if (coluna === 'taskId') {
        cmp = (Number(a.taskId) || 0) - (Number(b.taskId) || 0);
      } else if (coluna === 'assunto') {
        cmp = String(a.tarefa?.assunto || '').localeCompare(String(b.tarefa?.assunto || ''), 'pt-BR', { sensitivity: 'base' });
      } else if (coluna === 'sistema') {
        const sa = `${projetosLabel[a.sistema] || a.sistema || ''} ${a.versao || ''}`;
        const sb = `${projetosLabel[b.sistema] || b.sistema || ''} ${b.versao || ''}`;
        cmp = sa.localeCompare(sb, 'pt-BR', { sensitivity: 'base' });
      } else if (coluna === 'pendentes') {
        cmp = (a.pendentes?.length || 0) - (b.pendentes?.length || 0);
        if (cmp === 0) cmp = (a.revisoes?.length || 0) - (b.revisoes?.length || 0);
      } else if (coluna === 'ultimaRevisao') {
        const ta = a.ultimaRevisao?.data ? Date.parse(a.ultimaRevisao.data) : 0;
        const tb = b.ultimaRevisao?.data ? Date.parse(b.ultimaRevisao.data) : 0;
        cmp = (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
        if (cmp === 0) cmp = (Number(a.ultimaRevisao?.revisao) || 0) - (Number(b.ultimaRevisao?.revisao) || 0);
      }
      if (cmp === 0) cmp = (Number(a.taskId) || 0) - (Number(b.taskId) || 0);
      return cmp * fator;
    });
  }

  function gerarCsvBranches(branches, projetosLabel = {}) {
    const cabecalho = [
      'Tarefa',
      'Status Redmine',
      'Assunto',
      'Responsavel',
      'Sprint',
      'Sistema',
      'Versao Branch',
      'Versao Teste',
      'Versao Estavel',
      'Revisoes Pendentes',
      'Total Revisoes',
      'Ultima Revisao',
      'Data Ultima Revisao',
      'URL Branch'
    ];

    const linhas = [cabecalho.map(escaparCsv).join(';')];
    for (const branch of branches || []) {
      const tarefa = branch.tarefa || {};
      const ultima = branch.ultimaRevisao || null;
      linhas.push([
        `T#${branch.taskId}`,
        tarefa.status || '',
        tarefa.assunto || '',
        tarefa.responsavel || '',
        tarefa.sprint || '',
        projetosLabel[branch.sistema] || branch.sistema || '',
        branch.versao || '',
        tarefa.versaoTeste || '',
        tarefa.versaoEstavel || '',
        branch.pendentes?.length ?? 0,
        branch.revisoes?.length ?? 0,
        ultima ? `r${ultima.revisao}` : '',
        ultima?.data || '',
        branch.branchUrl || ''
      ].map(escaparCsv).join(';'));
    }

    return '\uFEFF' + linhas.join('\r\n');
  }

  function baixarCsv(conteudo, nomeArquivo) {
    const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeArquivo || 'pendentes-merge.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  window.SkyLote = {
    ordenarBranches,
    gerarCsvBranches,
    baixarCsv
  };
})();
