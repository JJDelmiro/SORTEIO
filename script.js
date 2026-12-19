/* ==========================================================================
   Sorteio da Rifa — Comunidade Santa Brígida da Suécia e Santa Rosa de Lima
   JavaScript puro, sem dependências. Dados salvos no localStorage.
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------------
     1. CONSTANTES E ESTADO
     ------------------------------------------------------------------------ */
  const TOTAL_NUMEROS = 450;
  const POR_CARTELA = 25;
  const TOTAL_CARTELAS = TOTAL_NUMEROS / POR_CARTELA; // 18
  const MAX_GANHADORES = 3;
  const CHAVE_STORAGE = 'rifaSantaBrigida.v1';

  /**
   * estado.vendidos  : Set com os números vendidos (1..450)
   * estado.sorteios  : lista do histórico; cada item = { numero, cartela, ordem, rodada, data }
   *                    (os "números sorteados" são exatamente os números deste histórico)
   * estado.quantidade: quantidade de ganhadores escolhida (1..3)
   */
  let estado = estadoInicial();
  let sorteioEmAndamento = false;   // trava: impede novo sorteio/edições durante a animação
  let armazenamentoOk = true;       // false se o navegador bloquear o localStorage

  function estadoInicial() {
    return { vendidos: new Set(), sorteios: [], quantidade: 1 };
  }

  /* ------------------------------------------------------------------------
     2. FUNÇÕES UTILITÁRIAS
     ------------------------------------------------------------------------ */
  const $ = (id) => document.getElementById(id);
  const pad2 = (n) => String(n).padStart(2, '0');

  /** Cartela (1..18) a que um número (1..450) pertence. */
  function cartelaDe(numero) {
    return Math.ceil(numero / POR_CARTELA);
  }
  function primeiroDaCartela(c) { return (c - 1) * POR_CARTELA + 1; }
  function ultimoDaCartela(c) { return c * POR_CARTELA; }
  function numerosDaCartela(c) {
    const lista = [];
    for (let n = primeiroDaCartela(c); n <= ultimoDaCartela(c); n++) lista.push(n);
    return lista;
  }

  function plural(qtd, singular, pluralTxt) {
    return qtd === 1 ? singular : pluralTxt;
  }

  /** Lista números em texto: "1, 2 e 3". */
  function listar(numeros) {
    const l = numeros.slice(0, 12).map(String);
    const resto = numeros.length - l.length;
    let texto;
    if (l.length === 1) texto = l[0];
    else texto = l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1];
    if (resto > 0) texto += ' (e mais ' + resto + ')';
    return texto;
  }

  /**
   * Inteiro aleatório em [0, max-1] usando crypto.getRandomValues().
   * Usa "rejeição" para evitar viés (todos os resultados com a mesma chance).
   */
  function inteiroAleatorioSeguro(max) {
    if (max <= 1) return 0;
    const limite = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    let x;
    do {
      window.crypto.getRandomValues(buf);
      x = buf[0];
    } while (x >= limite);
    return x % max;
  }

  const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /* ------------------------------------------------------------------------
     3. ARMAZENAMENTO (localStorage)
     ------------------------------------------------------------------------ */
  function salvar() {
    const dados = {
      vendidos: Array.from(estado.vendidos).sort((a, b) => a - b),
      sorteios: estado.sorteios,
      quantidade: estado.quantidade
    };
    try {
      window.localStorage.setItem(CHAVE_STORAGE, JSON.stringify(dados));
    } catch (e) {
      if (armazenamentoOk) {
        armazenamentoOk = false;
        avisar('Não foi possível salvar os dados neste navegador. Eles serão perdidos ao fechar a página.', 'erro');
      }
    }
  }

  function carregar() {
    let bruto = null;
    try {
      bruto = window.localStorage.getItem(CHAVE_STORAGE);
    } catch (e) {
      armazenamentoOk = false;
    }
    if (!bruto) return;

    try {
      const dados = JSON.parse(bruto);
      const novo = estadoInicial();
      const valido = (n) => Number.isInteger(n) && n >= 1 && n <= TOTAL_NUMEROS;

      (Array.isArray(dados.vendidos) ? dados.vendidos : []).forEach((n) => {
        if (valido(n)) novo.vendidos.add(n);
      });

      const vistos = new Set();
      (Array.isArray(dados.sorteios) ? dados.sorteios : []).forEach((s) => {
        if (s && valido(s.numero) && !vistos.has(s.numero)) {
          vistos.add(s.numero);
          novo.vendidos.add(s.numero); // um número sorteado sempre foi vendido
          novo.sorteios.push({
            numero: s.numero,
            cartela: cartelaDe(s.numero),
            ordem: Number.isInteger(s.ordem) ? s.ordem : 1,
            rodada: Number.isInteger(s.rodada) ? s.rodada : 1,
            data: String(s.data || '')
          });
        }
      });

      const q = parseInt(dados.quantidade, 10);
      novo.quantidade = q >= 1 && q <= MAX_GANHADORES ? q : 1;
      estado = novo;
    } catch (e) {
      estado = estadoInicial(); // dados corrompidos: começa limpo
    }
  }

  /* ------------------------------------------------------------------------
     4. CÁLCULOS SOBRE O ESTADO
     ------------------------------------------------------------------------ */
  function conjuntoSorteados() {
    return new Set(estado.sorteios.map((s) => s.numero));
  }

  /** Números vendidos que ainda NÃO foram sorteados (únicos elegíveis ao sorteio). */
  function numerosDisponiveis() {
    const sorteados = conjuntoSorteados();
    const lista = [];
    estado.vendidos.forEach((n) => { if (!sorteados.has(n)) lista.push(n); });
    return lista.sort((a, b) => a - b);
  }

  function contagemCartela(c) {
    const sorteados = conjuntoSorteados();
    let vendidos = 0, sort = 0;
    numerosDaCartela(c).forEach((n) => {
      if (estado.vendidos.has(n)) vendidos++;
      if (sorteados.has(n)) sort++;
    });
    return { vendidos, sorteados: sort };
  }

  function proximaRodada() {
    return estado.sorteios.reduce((m, s) => Math.max(m, s.rodada), 0) + 1;
  }

  /* ------------------------------------------------------------------------
     5. MENSAGENS (avisos na tela, mensagens fixas e confirmação)
     ------------------------------------------------------------------------ */
  function avisar(texto, tipo) {
    const caixa = document.createElement('div');
    caixa.className = 'toast toast--' + (tipo || 'ok');
    caixa.textContent = texto;
    $('toasts').appendChild(caixa);
    setTimeout(() => caixa.remove(), tipo === 'erro' ? 8000 : 5000);
  }

  function mensagem(elemento, texto, tipo) {
    elemento.textContent = texto || '';
    elemento.className = elemento.className.replace(/\bfeedback--(ok|erro|aviso)\b/g, '').trim();
    if (texto && tipo) elemento.classList.add('feedback--' + tipo);
  }

  /**
   * Janela de confirmação. Retorna uma Promise<boolean>.
   * Se "palavra" for informada, a pessoa precisa digitá-la para habilitar o botão.
   */
  function confirmar(opcoes) {
    return new Promise((resolve) => {
      const dlg = $('dlgConfirma');
      const ok = $('dlgOk');
      const campo = $('dlgPalavra');

      $('dlgTitulo').textContent = opcoes.titulo;
      $('dlgTexto').textContent = opcoes.texto;
      ok.textContent = opcoes.botao || 'Confirmar';
      ok.className = 'btn ' + (opcoes.perigo ? 'btn--perigo' : 'btn--primario');

      const exigePalavra = Boolean(opcoes.palavra);
      $('dlgPalavraBox').hidden = !exigePalavra;
      campo.value = '';
      ok.disabled = exigePalavra;
      if (exigePalavra) {
        $('dlgPalavraRotulo').textContent = 'Para confirmar, digite ' + opcoes.palavra + ':';
      }

      const aoDigitar = () => {
        ok.disabled = campo.value.trim().toUpperCase() !== opcoes.palavra;
      };
      const aoTeclar = (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          if (!ok.disabled) ok.click();
        }
      };
      campo.addEventListener('input', aoDigitar);
      campo.addEventListener('keydown', aoTeclar);

      dlg.addEventListener('close', function aoFechar() {
        dlg.removeEventListener('close', aoFechar);
        campo.removeEventListener('input', aoDigitar);
        campo.removeEventListener('keydown', aoTeclar);
        resolve(dlg.returnValue === 'ok');
      });

      dlg.returnValue = '';
      dlg.showModal();
      if (exigePalavra) campo.focus(); else $('dlgCancelar').focus();
    });
  }

  /* ------------------------------------------------------------------------
     6. LEITURA E VALIDAÇÃO DE LISTAS DE NÚMEROS
     ------------------------------------------------------------------------ */
  /**
   * Separa o texto digitado (vírgulas, espaços, ponto e vírgula) e classifica cada item.
   */
  function interpretarNumeros(texto) {
    const resultado = { validos: [], naoNumericos: [], foraDoIntervalo: [], repetidosNoTexto: [] };
    const vistos = new Set();
    texto.split(/[\s,;]+/).filter(Boolean).forEach((item) => {
      if (!/^\d+$/.test(item)) { resultado.naoNumericos.push(item); return; }
      const n = parseInt(item, 10);
      if (n < 1 || n > TOTAL_NUMEROS) { resultado.foraDoIntervalo.push(n); return; }
      if (vistos.has(n)) { resultado.repetidosNoTexto.push(n); return; }
      vistos.add(n);
      resultado.validos.push(n);
    });
    return resultado;
  }

  /** Erros comuns de leitura (valem para cadastrar e remover). Retorna lista de frases. */
  function errosDeLeitura(lido) {
    const erros = [];
    if (lido.naoNumericos.length) erros.push('Cadastro inválido: "' + lido.naoNumericos.slice(0, 5).join('", "') + '" não é um número.');
    if (lido.foraDoIntervalo.length) erros.push('Fora do intervalo de 1 a ' + TOTAL_NUMEROS + ': ' + listar(lido.foraDoIntervalo) + '.');
    if (lido.repetidosNoTexto.length) erros.push('Número duplicado na lista digitada: ' + listar(lido.repetidosNoTexto) + '.');
    return erros;
  }

  /* ------------------------------------------------------------------------
     7. AÇÕES DE CADASTRO DE VENDAS
     ------------------------------------------------------------------------ */
  function bloqueadoPorSorteio(elementoMsg) {
    if (!sorteioEmAndamento) return false;
    const texto = 'Aguarde o fim do sorteio para fazer alterações.';
    if (elementoMsg) mensagem(elementoMsg, texto, 'aviso'); else avisar(texto, 'aviso');
    return true;
  }

  /**
   * Cadastra números digitados como vendidos.
   * cartelaRestrita (opcional): só aceita números daquela cartela.
   * A operação é "tudo ou nada": havendo qualquer erro, nada é cadastrado.
   */
  function cadastrarLista(texto, elementoMsg, cartelaRestrita) {
    if (bloqueadoPorSorteio(elementoMsg)) return false;
    if (!texto.trim()) {
      mensagem(elementoMsg, 'Digite ao menos um número para cadastrar.', 'erro');
      return false;
    }
    const lido = interpretarNumeros(texto);
    const erros = errosDeLeitura(lido);

    if (cartelaRestrita) {
      const fora = lido.validos.filter((n) => cartelaDe(n) !== cartelaRestrita);
      if (fora.length) {
        erros.push('Os números ' + listar(fora) + ' não pertencem à Cartela ' + pad2(cartelaRestrita) +
          ' (números ' + primeiroDaCartela(cartelaRestrita) + ' a ' + ultimoDaCartela(cartelaRestrita) + ').');
      }
    }
    const jaVendidos = lido.validos.filter((n) => estado.vendidos.has(n));
    if (jaVendidos.length) {
      erros.push('Número duplicado: ' + listar(jaVendidos) + ' já ' + plural(jaVendidos.length, 'está cadastrado', 'estão cadastrados') + ' como ' + plural(jaVendidos.length, 'vendido', 'vendidos') + '.');
    }
    if (erros.length) {
      mensagem(elementoMsg, erros.join(' ') + ' Nada foi cadastrado.', 'erro');
      return false;
    }
    if (lido.validos.length === 0) {
      mensagem(elementoMsg, 'Nenhum número válido foi encontrado.', 'erro');
      return false;
    }

    lido.validos.forEach((n) => estado.vendidos.add(n));
    salvar();
    renderizarTudo();
    mensagem(elementoMsg, lido.validos.length + ' ' + plural(lido.validos.length, 'número cadastrado', 'números cadastrados') + ' como ' + plural(lido.validos.length, 'vendido', 'vendidos') + ': ' + listar(lido.validos) + '.', 'ok');
    return true;
  }

  /** Remove números digitados das vendas (edição posterior). */
  function removerLista(texto, elementoMsg) {
    if (bloqueadoPorSorteio(elementoMsg)) return false;
    if (!texto.trim()) {
      mensagem(elementoMsg, 'Digite ao menos um número para remover.', 'erro');
      return false;
    }
    const lido = interpretarNumeros(texto);
    const erros = errosDeLeitura(lido);
    const sorteados = conjuntoSorteados();

    const naoVendidos = lido.validos.filter((n) => !estado.vendidos.has(n));
    if (naoVendidos.length) erros.push(listar(naoVendidos) + ' ' + plural(naoVendidos.length, 'não está cadastrado', 'não estão cadastrados') + ' como ' + plural(naoVendidos.length, 'vendido', 'vendidos') + '.');
    const jaSorteados = lido.validos.filter((n) => sorteados.has(n));
    if (jaSorteados.length) erros.push(listar(jaSorteados) + ' já ' + plural(jaSorteados.length, 'foi sorteado', 'foram sorteados') + ' e não pode ser removido. Use "Resetar sorteios" antes.');

    if (erros.length) {
      mensagem(elementoMsg, erros.join(' ') + ' Nada foi removido.', 'erro');
      return false;
    }
    if (lido.validos.length === 0) {
      mensagem(elementoMsg, 'Nenhum número válido foi encontrado.', 'erro');
      return false;
    }
    lido.validos.forEach((n) => estado.vendidos.delete(n));
    salvar();
    renderizarTudo();
    mensagem(elementoMsg, lido.validos.length + ' ' + plural(lido.validos.length, 'número removido', 'números removidos') + ' das vendas.', 'ok');
    return true;
  }

  /** Opção A: marca todos os 25 números da cartela como vendidos. */
  function marcarCartelaCompleta(c, elementoMsg) {
    if (bloqueadoPorSorteio(elementoMsg)) return;
    const faltantes = numerosDaCartela(c).filter((n) => !estado.vendidos.has(n));
    if (faltantes.length === 0) {
      mensagem(elementoMsg, 'A Cartela ' + pad2(c) + ' já está totalmente vendida.', 'aviso');
      return;
    }
    faltantes.forEach((n) => estado.vendidos.add(n));
    salvar();
    renderizarTudo();
    const jaTinha = POR_CARTELA - faltantes.length;
    mensagem(elementoMsg,
      jaTinha === 0
        ? 'Cartela ' + pad2(c) + ' marcada como totalmente vendida (25 números).'
        : 'Cartela ' + pad2(c) + ' completada: ' + faltantes.length + ' ' + plural(faltantes.length, 'número foi adicionado', 'números foram adicionados') + ' (os outros ' + jaTinha + ' já estavam cadastrados, sem duplicidade).',
      'ok');
  }

  /** Alterna um número individual (toque no quadradinho). */
  function alternarNumero(n, elementoMsg) {
    if (bloqueadoPorSorteio(elementoMsg)) return;
    if (estado.vendidos.has(n)) {
      if (conjuntoSorteados().has(n)) {
        mensagem(elementoMsg, 'O número ' + n + ' já foi sorteado e não pode ser desmarcado. Use "Resetar sorteios" antes.', 'erro');
        return;
      }
      estado.vendidos.delete(n);
      mensagem(elementoMsg, 'Número ' + n + ' desmarcado (não vendido).', 'aviso');
    } else {
      estado.vendidos.add(n);
      mensagem(elementoMsg, 'Número ' + n + ' cadastrado como vendido.', 'ok');
    }
    salvar();
    renderizarTudo();
  }

  async function limparCartela(c, elementoMsg) {
    if (bloqueadoPorSorteio(elementoMsg)) return;
    const vendidos = numerosDaCartela(c).filter((n) => estado.vendidos.has(n));
    if (vendidos.length === 0) {
      mensagem(elementoMsg, 'A Cartela ' + pad2(c) + ' não tem números vendidos.', 'aviso');
      return;
    }
    const sorteados = conjuntoSorteados();
    if (vendidos.some((n) => sorteados.has(n))) {
      mensagem(elementoMsg, 'A Cartela ' + pad2(c) + ' tem números já sorteados. Use "Resetar sorteios" antes de limpá-la.', 'erro');
      return;
    }
    const sim = await confirmar({
      titulo: 'Limpar Cartela ' + pad2(c) + '?',
      texto: 'Os ' + vendidos.length + ' números vendidos desta cartela serão marcados como não vendidos.',
      botao: 'Limpar cartela',
      perigo: true
    });
    if (!sim) return;
    vendidos.forEach((n) => estado.vendidos.delete(n));
    salvar();
    renderizarTudo();
    mensagem(elementoMsg, 'Cartela ' + pad2(c) + ' limpa.', 'ok');
  }

  /* ------------------------------------------------------------------------
     8. RENDERIZAÇÃO
     ------------------------------------------------------------------------ */
  const refCartelas = {}; // referências aos elementos de cada cartela, criados uma única vez

  /** Cria as 18 cartelas (cada uma com seus 25 números). */
  function construirCartelas() {
    const grade = $('gradeCartelas');
    for (let c = 1; c <= TOTAL_CARTELAS; c++) {
      const card = document.createElement('article');
      card.className = 'cartela';
      card.id = 'cartela-' + pad2(c);

      const topo = document.createElement('div');
      topo.className = 'cartela__topo';
      const titulo = document.createElement('h4');
      titulo.textContent = 'Cartela ' + pad2(c);
      const faixa = document.createElement('span');
      faixa.className = 'cartela__faixa';
      faixa.textContent = 'Números ' + primeiroDaCartela(c) + ' a ' + ultimoDaCartela(c);
      topo.append(titulo, faixa);

      const estadoTxt = document.createElement('p');
      estadoTxt.className = 'cartela__estado';

      const barra = document.createElement('div');
      barra.className = 'barra';
      const preenchida = document.createElement('div');
      preenchida.className = 'barra__preenchida';
      barra.appendChild(preenchida);

      const msg = document.createElement('p');
      msg.className = 'feedback';
      msg.setAttribute('role', 'status');
      msg.setAttribute('aria-live', 'polite');

      const chips = document.createElement('div');
      chips.className = 'chips';
      const botoes = {};
      numerosDaCartela(c).forEach((n) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.textContent = String(n);
        b.addEventListener('click', () => alternarNumero(n, msg));
        chips.appendChild(b);
        botoes[n] = b;
      });

      const acoes = document.createElement('div');
      acoes.className = 'cartela__acoes';
      const btnTodos = document.createElement('button');
      btnTodos.type = 'button';
      btnTodos.className = 'btn btn--primario btn--pequeno';
      btnTodos.textContent = 'Marcar cartela toda como vendida';
      btnTodos.addEventListener('click', () => marcarCartelaCompleta(c, msg));
      const btnLimpar = document.createElement('button');
      btnLimpar.type = 'button';
      btnLimpar.className = 'btn btn--contorno btn--pequeno';
      btnLimpar.textContent = 'Limpar cartela';
      btnLimpar.addEventListener('click', () => limparCartela(c, msg));
      acoes.append(btnTodos, btnLimpar);

      const form = document.createElement('form');
      form.className = 'cartela__lista';
      form.autocomplete = 'off';
      const campo = document.createElement('input');
      campo.type = 'text';
      campo.placeholder = 'Ex.: ' + primeiroDaCartela(c) + ', ' + (primeiroDaCartela(c) + 2) + ', ' + (primeiroDaCartela(c) + 4);
      campo.setAttribute('aria-label', 'Números vendidos da Cartela ' + pad2(c));
      const btnCad = document.createElement('button');
      btnCad.type = 'submit';
      btnCad.className = 'btn btn--primario btn--pequeno';
      btnCad.textContent = 'Cadastrar';
      form.append(campo, btnCad);
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        if (cadastrarLista(campo.value, msg, c)) campo.value = '';
      });

      card.append(topo, estadoTxt, barra, chips, acoes, form, msg);
      grade.appendChild(card);
      refCartelas[c] = { card, estadoTxt, preenchida, botoes };
    }
  }

  function renderizarCartelas() {
    const sorteados = conjuntoSorteados();
    for (let c = 1; c <= TOTAL_CARTELAS; c++) {
      const ref = refCartelas[c];
      const cont = contagemCartela(c);

      numerosDaCartela(c).forEach((n) => {
        const b = ref.botoes[n];
        const vendido = estado.vendidos.has(n);
        const sorteado = sorteados.has(n);
        b.className = 'chip' + (sorteado ? ' chip--sorteado' : vendido ? ' chip--vendido' : '');
        b.setAttribute('aria-pressed', vendido ? 'true' : 'false');
        b.title = sorteado ? 'Número ' + n + ' — sorteado' : vendido ? 'Número ' + n + ' — vendido' : 'Número ' + n + ' — não vendido';
      });

      ref.preenchida.style.width = (cont.vendidos / POR_CARTELA * 100) + '%';
      ref.card.classList.toggle('cartela--completa', cont.vendidos === POR_CARTELA);

      let texto;
      if (cont.vendidos === POR_CARTELA) texto = 'Totalmente vendida (25 de 25)';
      else if (cont.vendidos === 0) texto = 'Nenhum número vendido (0 de 25)';
      else texto = cont.vendidos + ' de 25 vendidos · ' + (POR_CARTELA - cont.vendidos) + ' não vendidos';
      if (cont.sorteados > 0) texto += ' · ' + cont.sorteados + ' ' + plural(cont.sorteados, 'sorteado', 'sorteados');
      ref.estadoTxt.textContent = texto;
    }
  }

  function renderizarPainel() {
    const vendidos = estado.vendidos.size;
    const sorteados = estado.sorteios.length;
    $('statTotal').textContent = TOTAL_NUMEROS;
    $('statVendidos').textContent = vendidos;
    $('statNaoVendidos').textContent = TOTAL_NUMEROS - vendidos;
    $('statDisponiveis').textContent = vendidos - sorteados;
    $('statSorteados').textContent = sorteados;

    const visao = $('visaoCartelas');
    visao.textContent = '';
    for (let c = 1; c <= TOTAL_CARTELAS; c++) {
      const cont = contagemCartela(c);
      const a = document.createElement('a');
      a.href = '#cartela-' + pad2(c);
      let tipo = 'vazia', rotulo = 'Sem vendas';
      if (cont.vendidos === POR_CARTELA) { tipo = 'completa'; rotulo = 'Vendida'; }
      else if (cont.vendidos > 0) { tipo = 'parcial'; rotulo = 'Parcial'; }
      a.className = 'tile tile--' + tipo + (cont.sorteados > 0 ? ' tile--com-sorteado' : '');

      const nome = document.createElement('span');
      nome.className = 'tile__nome';
      nome.textContent = 'Cartela ' + pad2(c);
      const qtd = document.createElement('span');
      qtd.className = 'tile__contagem';
      qtd.textContent = cont.vendidos + ' de 25';
      const est = document.createElement('span');
      est.className = 'tile__estado';
      est.textContent = rotulo;
      const sor = document.createElement('span');
      sor.className = 'tile__sorteados';
      sor.textContent = cont.sorteados > 0 ? '★ ' + cont.sorteados + ' ' + plural(cont.sorteados, 'sorteado', 'sorteados') : '';
      a.append(nome, qtd, est, sor);
      visao.appendChild(a);
    }
  }

  function renderizarInfoSorteio() {
    const disp = numerosDisponiveis().length;
    $('infoSorteio').textContent = estado.vendidos.size === 0
      ? 'Nenhum número vendido cadastrado ainda.'
      : disp + ' ' + plural(disp, 'número disponível', 'números disponíveis') + ' para sorteio.';
    $('qtdGanhadores').value = String(estado.quantidade);
  }

  function formatarData(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
  }

  function renderizarHistorico() {
    const corpo = $('corpoHistorico');
    corpo.textContent = '';
    if (estado.sorteios.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.className = 'vazio';
      td.textContent = 'Nenhum sorteio realizado ainda.';
      tr.appendChild(td);
      corpo.appendChild(tr);
      return;
    }
    // Sorteios mais recentes primeiro; dentro do mesmo sorteio, 1º, 2º, 3º.
    const ordenados = estado.sorteios.slice().sort((a, b) => (b.rodada - a.rodada) || (a.ordem - b.ordem));
    ordenados.forEach((s) => {
      const tr = document.createElement('tr');
      const valores = [
        '#' + s.rodada,
        s.ordem + 'º ganhador',
        String(s.numero),
        'Cartela ' + pad2(s.cartela),
        formatarData(s.data)
      ];
      valores.forEach((v, i) => {
        const td = document.createElement('td');
        td.textContent = v;
        if (i === 2) td.className = 'numero';
        tr.appendChild(td);
      });
      corpo.appendChild(tr);
    });
  }

  function renderizarTudo() {
    renderizarPainel();
    renderizarCartelas();
    renderizarInfoSorteio();
    renderizarHistorico();
  }

  /* ------------------------------------------------------------------------
     9. SORTEIO
     ------------------------------------------------------------------------ */
  function definirSorteando(valor) {
    sorteioEmAndamento = valor;
    document.body.classList.toggle('sorteando', valor);
    $('btnSortear').disabled = valor;
    $('qtdGanhadores').disabled = valor;
    $('btnResetSorteios').disabled = valor;
    $('btnLimparTudo').disabled = valor;
  }

  function reiniciarPalco() {
    const palco = $('palco');
    palco.classList.remove('embaralhando', 'revelado');
    $('palcoRotulo').textContent = 'Pronto para o sorteio';
    $('palcoNumero').textContent = '?';
    $('palcoCartela').innerHTML = '&nbsp;';
    $('palcoParabens').textContent = '';
  }

  /** Animação de números sendo embaralhados (apenas visual; o vencedor é escolhido depois). */
  function embaralhar(ordem, total) {
    return new Promise((resolve) => {
      const palco = $('palco');
      const reduzido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const duracao = reduzido ? 900 : 3600;
      const exibicao = numerosDisponiveis();

      palco.classList.remove('revelado');
      palco.classList.add('embaralhando');
      $('palcoRotulo').textContent = total > 1 ? 'Sorteando o ' + ordem + 'º ganhador…' : 'Sorteando…';
      $('palcoCartela').innerHTML = '&nbsp;';
      $('palcoParabens').textContent = '';

      const inicio = performance.now();
      (function passo() {
        const t = performance.now() - inicio;
        if (t >= duracao) { resolve(); return; }
        $('palcoNumero').textContent = String(exibicao[inteiroAleatorioSeguro(exibicao.length)]);
        const fracao = t / duracao;
        setTimeout(passo, 50 + fracao * fracao * 230); // vai desacelerando
      })();
    });
  }

  function revelar(registro, total) {
    const palco = $('palco');
    palco.classList.remove('embaralhando');
    palco.classList.remove('revelado');
    void palco.offsetWidth; // reinicia a animação CSS
    palco.classList.add('revelado');
    $('palcoRotulo').textContent = total > 1 ? registro.ordem + 'º ganhador' : 'Número sorteado';
    $('palcoNumero').textContent = String(registro.numero);
    $('palcoCartela').textContent = 'Cartela ' + pad2(registro.cartela);
    $('palcoParabens').textContent = 'Parabéns ao ganhador do número ' + registro.numero + '! Que Santa Brígida e Santa Rosa de Lima o abençoem.';

    const card = document.createElement('div');
    card.className = 'ganhador';
    const o = document.createElement('span');
    o.className = 'ganhador__ordem';
    o.textContent = registro.ordem + 'º ganhador';
    const n = document.createElement('span');
    n.className = 'ganhador__numero';
    n.textContent = String(registro.numero);
    const c = document.createElement('span');
    c.className = 'ganhador__cartela';
    c.textContent = 'Cartela ' + pad2(registro.cartela);
    card.append(o, n, c);
    $('resultadosRodada').appendChild(card);
  }

  async function realizarSorteio() {
    if (sorteioEmAndamento) return; // nunca inicia um segundo sorteio durante a animação
    const msg = $('msgSorteio');
    const quantidade = estado.quantidade;
    const disponiveis = numerosDisponiveis();

    // ---- Validações antes de começar ----
    if (estado.vendidos.size === 0) {
      mensagem(msg, 'Nenhum número vendido cadastrado. Cadastre as vendas na seção "Cadastro de vendas" antes de sortear.', 'erro');
      return;
    }
    if (disponiveis.length === 0) {
      mensagem(msg, 'Não há números disponíveis para sorteio: todos os números vendidos já foram sorteados. Use "Resetar sorteios" para liberar os números ou cadastre novas vendas.', 'erro');
      return;
    }
    if (disponiveis.length < quantidade) {
      mensagem(msg, 'Quantidade insuficiente de números: existem apenas ' + disponiveis.length + ' ' + plural(disponiveis.length, 'número disponível', 'números disponíveis') + ' para ' + quantidade + ' ganhadores. Reduza a quantidade de ganhadores ou cadastre mais vendas.', 'erro');
      return;
    }

    // ---- Execução ----
    definirSorteando(true);
    mensagem(msg, '', '');
    $('resultadosRodada').textContent = '';
    const rodada = proximaRodada();

    try {
      for (let ordem = 1; ordem <= quantidade; ordem++) {
        await embaralhar(ordem, quantidade);

        // Escolha do vencedor: apenas vendidos que ainda não foram sorteados.
        const pool = numerosDisponiveis();
        if (pool.length === 0) break; // proteção extra
        const numero = pool[inteiroAleatorioSeguro(pool.length)];
        const registro = {
          numero: numero,
          cartela: cartelaDe(numero),
          ordem: ordem,
          rodada: rodada,
          data: new Date().toISOString()
        };
        estado.sorteios.push(registro);
        salvar();               // grava imediatamente: o número não pode voltar a ser sorteado
        revelar(registro, quantidade);
        renderizarTudo();
        if (ordem < quantidade) await pausa(2600);
      }
      mensagem(msg, 'Sorteio realizado com sucesso!', 'ok');
      avisar('Sorteio realizado com sucesso!', 'ok');
    } finally {
      definirSorteando(false);
      renderizarTudo();
    }
  }

  /* ------------------------------------------------------------------------
     10. RESET
     ------------------------------------------------------------------------ */
  async function resetarSorteios() {
    if (sorteioEmAndamento) return;
    if (estado.sorteios.length === 0) {
      avisar('Não há sorteios realizados para resetar.', 'aviso');
      return;
    }
    const sim = await confirmar({
      titulo: 'Resetar sorteios?',
      texto: 'Todos os números sorteados voltarão a participar e o histórico dos sorteios será apagado. O cadastro dos números vendidos será mantido.',
      botao: 'Resetar sorteios'
    });
    if (!sim) return;
    estado.sorteios = [];
    salvar();
    reiniciarPalco();
    $('resultadosRodada').textContent = '';
    mensagem($('msgSorteio'), '', '');
    renderizarTudo();
    avisar('Sorteios resetados. Os números vendidos foram mantidos.', 'ok');
  }

  async function limparDadosDaRifa() {
    if (sorteioEmAndamento) return;
    const sim = await confirmar({
      titulo: 'Limpar TODOS os dados da rifa?',
      texto: 'Isto apagará todos os números vendidos, o histórico dos sorteios e as configurações. Não é possível desfazer.',
      botao: 'Apagar tudo',
      perigo: true,
      palavra: 'LIMPAR'
    });
    if (!sim) return;
    estado = estadoInicial();
    salvar();
    reiniciarPalco();
    $('resultadosRodada').textContent = '';
    mensagem($('msgSorteio'), '', '');
    mensagem($('feedbackGlobal'), '', '');
    renderizarTudo();
    avisar('Todos os dados da rifa foram apagados.', 'ok');
  }

  /* ------------------------------------------------------------------------
     11. INICIALIZAÇÃO
     ------------------------------------------------------------------------ */
  function iniciar() {
    // Logo: se o arquivo não for encontrado, mostra um símbolo no lugar.
    const logo = $('logo');
    logo.addEventListener('error', () => $('logoMoldura').classList.add('sem-logo'));

    carregar();
    construirCartelas();

    // Cadastro por lista (global)
    $('formGlobal').addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (cadastrarLista($('campoGlobal').value, $('feedbackGlobal'))) $('campoGlobal').value = '';
    });
    $('btnRemoverLista').addEventListener('click', () => {
      if (removerLista($('campoGlobal').value, $('feedbackGlobal'))) $('campoGlobal').value = '';
    });

    // Sorteio
    $('qtdGanhadores').addEventListener('change', (ev) => {
      if (sorteioEmAndamento) { ev.target.value = String(estado.quantidade); return; }
      const q = parseInt(ev.target.value, 10);
      estado.quantidade = q >= 1 && q <= MAX_GANHADORES ? q : 1;
      salvar();
    });
    $('btnSortear').addEventListener('click', realizarSorteio);

    // Reset
    $('btnResetSorteios').addEventListener('click', resetarSorteios);
    $('btnLimparTudo').addEventListener('click', limparDadosDaRifa);

    renderizarTudo();

    if (!armazenamentoOk) {
      avisar('Este navegador bloqueou o armazenamento local. Os dados não ficarão salvos.', 'erro');
    }
  }

  iniciar();
})();
