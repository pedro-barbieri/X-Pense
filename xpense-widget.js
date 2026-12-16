// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-purple; icon-glyph: wallet;
/*
 * X-Pense · widget do iPhone (app Scriptable, grátis)
 * Pense, planeje, aproveite.
 *
 * O que faz:
 *  - Widget na tela de início (pequeno, médio, grande) e na tela bloqueada com o resumo do mês.
 *  - Botões no widget para lançar gasto, entrada ou foto da nota em poucos toques.
 *  - Lê print de notificação do banco pelo menu Compartilhar (escolha "Run Script" > X-Pense).
 *  - Funciona com a Siri pelo app Atalhos (ação "Run Script").
 *
 * Não precisa editar nada aqui: na primeira vez, o script pede a chave que o app X-Pense gera
 * em Ajustes > Widget do iPhone. A chave fica guardada nas Chaves do iPhone (Keychain).
 */

const VERSAO_WIDGET = 1;
const KC = 'xpense-widget-chave';
const CACHE = 'xpense-widget-cache.json';
const PALETAS = {
  roxo: ['#7C3AED', '#C026D3', '#F97316'], oceano: ['#1D4ED8', '#2563EB', '#06B6D4'], indigo: ['#3730A3', '#4F46E5', '#6366F1'],
  esmeralda: ['#047857', '#0D9488', '#06B6D4'], dourado: ['#B45309', '#D97706', '#F59E0B'], grafite: ['#1E293B', '#334155', '#475569']
};
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const BRANCO = Color.white();
const SUAVE = new Color('#FFFFFF', 0.78);
const NOME_SCRIPT = Script.name();

/* ======================= chave e servidor ======================= */

function lerChave() {
  if (!Keychain.contains(KC)) return null;
  try { return JSON.parse(Keychain.get(KC)); } catch (e) { return null; }
}

function decodificarChave(txt) {
  const s = String(txt || '').trim();
  if (!/^xpw1\./.test(s)) return null;
  try {
    const o = JSON.parse(Data.fromBase64String(s.slice(5)).toRawString());
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(o.u) || !o.t) return null;
    return o;
  } catch (e) { return null; }
}

async function api(fn, ...args) {
  const cfg = lerChave();
  if (!cfg) { const e = new Error('Configure a chave do widget.'); e.semChave = true; throw e; }
  const r = new Request(cfg.u);
  r.method = 'POST';
  r.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
  r.body = JSON.stringify({ fn: fn, args: args, token: cfg.t });
  r.timeoutInterval = 40;
  const j = await r.loadJSON();
  if (!j || !j.ok) { const e = new Error((j && j.erro) || 'O servidor não respondeu.'); e.sessao = !!(j && j.sessao); throw e; }
  return j.r;
}

function fm() { return FileManager.local(); }
function caminhoCache() { return fm().joinPath(fm().documentsDirectory(), CACHE); }
function lerCache() { try { return JSON.parse(fm().readString(caminhoCache())); } catch (e) { return null; } }
function salvarCache(d) { try { fm().writeString(caminhoCache(), JSON.stringify(d)); } catch (e) {} }

/** Resumo do servidor; sem internet usa o último guardado. */
async function resumo() {
  try { const d = await api('resumoWidget'); salvarCache(d); return d; }
  catch (e) {
    if (e.semChave || e.sessao) throw e;
    const c = lerCache();
    if (c) { c.offline = true; return c; }
    throw e;
  }
}

/* ======================= formatos ======================= */

function fmt(v, curto) {
  const n = Math.abs(Number(v) || 0), neg = (Number(v) || 0) < 0;
  const semCent = curto && n >= 1000;
  let s = (semCent ? Math.round(n) : n).toFixed(semCent ? 0 : 2).replace('.', ',');
  s = s.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '−' : '') + 'R$ ' + s;
}
function hojeIso() { const d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function isoDe(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function dataBr(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }
function nomeMes(ym) { return MESES[Number(ym.slice(5, 7)) - 1] || ''; }
function lerValor(txt) {
  let s = String(txt || '').replace(/[^\d,.]/g, '');
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\.(?=.*\.)/g, '');
  const n = Math.round(Number(s) * 100) / 100;
  return n > 0 ? n : 0;
}
function quando(faltam) { return faltam < 0 ? 'atrasada' : faltam === 0 ? 'hoje' : faltam === 1 ? 'amanhã' : 'em ' + faltam + ' dias'; }

/* ======================= desenho ======================= */

function fundo(w, d) {
  const p = PALETAS[(d && d.cor) || 'roxo'] || PALETAS.roxo;
  const g = new LinearGradient();
  g.colors = [new Color(p[0]), new Color(p[1]), new Color(p[2])];
  g.locations = [0, 0.6, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
}

function barra(pct, largura, altura, corCheia) {
  const c = new DrawContext();
  c.size = new Size(largura, altura);
  c.opaque = false;
  c.respectScreenScale = true;
  const r = altura / 2;
  const trilho = new Path(); trilho.addRoundedRect(new Rect(0, 0, largura, altura), r, r);
  c.addPath(trilho); c.setFillColor(new Color('#FFFFFF', 0.25)); c.fillPath();
  const w = Math.max(altura, Math.min(1, Math.max(0, pct)) * largura);
  if (pct > 0) {
    const cheio = new Path(); cheio.addRoundedRect(new Rect(0, 0, w, altura), r, r);
    c.addPath(cheio); c.setFillColor(corCheia || BRANCO); c.fillPath();
  }
  return c.getImage();
}

function anel(pct, lado, grossura) {
  const c = new DrawContext();
  c.size = new Size(lado, lado);
  c.opaque = false;
  c.respectScreenScale = true;
  const cx = lado / 2, cy = lado / 2, raio = (lado - grossura) / 2;
  function arco(de, ate, cor) {
    const p = new Path(), passos = 72;
    for (let i = 0; i <= passos; i++) {
      const a = -Math.PI / 2 + (de + (ate - de) * i / passos) * 2 * Math.PI;
      const pt = new Point(cx + raio * Math.cos(a), cy + raio * Math.sin(a));
      if (i === 0) p.move(pt); else p.addLine(pt);
    }
    c.addPath(p); c.setStrokeColor(cor); c.setLineWidth(grossura); c.strokePath();
  }
  arco(0, 1, new Color('#FFFFFF', 0.3));
  if (pct > 0) arco(0, Math.min(1, pct), BRANCO);
  return c.getImage();
}

function texto(pai, s, tam, peso, cor, linhas) {
  const t = pai.addText(String(s));
  t.font = peso === 'b' ? Font.boldRoundedSystemFont(tam) : peso === 's' ? Font.semiboldRoundedSystemFont(tam) : Font.mediumRoundedSystemFont(tam);
  t.textColor = cor || BRANCO;
  t.lineLimit = linhas || 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

function link(acao) { return 'scriptable:///run/' + encodeURIComponent(NOME_SCRIPT) + '?acao=' + acao; }

function botao(pai, rotulo, acao, largura, altura) {
  const b = pai.addStack();
  b.size = new Size(largura, altura);
  b.backgroundColor = new Color('#FFFFFF', 0.2);
  b.cornerRadius = 12;
  b.centerAlignContent();
  b.url = link(acao);
  texto(b, rotulo, 13, 's');
  return b;
}

/* ======================= widgets ======================= */

function blocoSaldo(w, d, grande) {
  texto(w, 'Saldo de ' + nomeMes(d.mes), 12, 'm', SUAVE);
  texto(w, fmt(d.saldo, true), grande ? 30 : 24, 'b');
  if (d.previsto !== d.saldo) texto(w, 'Previsto no fim: ' + fmt(d.previsto, true), 11, 'm', SUAVE);
}

function blocoLimite(w, d, largura, curto) {
  if (!(d.orc > 0)) {
    texto(w, '↑ ' + fmt(d.entrou, true) + '   ↓ ' + fmt(d.gasto, true), 12, 's');
    return;
  }
  const pct = d.gastoOrc / d.orc;
  texto(w, d.resta >= 0 ? (curto ? 'Livre: ' : 'Dá para gastar ') + fmt(d.resta, true) : 'Passou ' + fmt(-d.resta, true) + (curto ? '' : ' dos limites'), 12, 's');
  w.addSpacer(4);
  const img = w.addImage(barra(pct, largura, 6, pct > 1 ? new Color('#FECACA') : BRANCO));
  img.imageSize = new Size(largura, 6);
  if (d.porDia > 0) { w.addSpacer(3); texto(w, '≈ ' + fmt(d.porDia) + ' por dia', 11, 'm', SUAVE); }
}

function rodape(w, d) {
  const hora = (d.atualizado || '').slice(11, 16);
  const t = texto(w, (d.offline ? 'sem internet · ' : '') + (d.nAlertas ? '⚠︎ ' + d.nAlertas + (d.nAlertas > 1 ? ' alertas · ' : ' alerta · ') : '') + 'atualizado ' + hora, 9, 'm', new Color('#FFFFFF', 0.65));
  return t;
}

function widgetPequeno(d, param) {
  const w = new ListWidget();
  fundo(w, d);
  w.setPadding(14, 14, 12, 14);
  const cab = w.addStack(); cab.centerAlignContent();
  texto(cab, 'X-Pense', 12, 'b');
  cab.addSpacer();
  texto(cab, param === 'resumo' ? '' : '＋', 16, 'b');
  w.addSpacer(6);
  blocoSaldo(w, d, false);
  w.addSpacer();
  blocoLimite(w, d, 128, true);
  w.url = link(param === 'resumo' ? 'menu' : param === 'entrada' ? 'entrada' : 'saida');
  return w;
}

function widgetMedio(d) {
  const w = new ListWidget();
  fundo(w, d);
  w.setPadding(14, 16, 12, 14);
  const lin = w.addStack();
  const esq = lin.addStack(); esq.layoutVertically();
  const cab = esq.addStack(); cab.centerAlignContent();
  texto(cab, 'X-Pense', 12, 'b');
  esq.addSpacer(4);
  blocoSaldo(esq, d, false);
  esq.addSpacer();
  blocoLimite(esq, d, 180);
  esq.addSpacer(3);
  rodape(esq, d);
  lin.addSpacer();
  const dir = lin.addStack(); dir.layoutVertically(); dir.spacing = 7;
  botao(dir, '− Gasto', 'saida', 104, 38);
  botao(dir, '+ Entrada', 'entrada', 104, 38);
  botao(dir, '📷 Nota', 'foto', 104, 38);
  w.url = link('menu');
  return w;
}

function widgetGrande(d) {
  const w = new ListWidget();
  fundo(w, d);
  w.setPadding(16, 16, 14, 16);
  const cab = w.addStack(); cab.centerAlignContent();
  texto(cab, 'X-Pense', 13, 'b');
  cab.addSpacer();
  rodape(cab, d);
  w.addSpacer(8);

  const topo = w.addStack();
  const esq = topo.addStack(); esq.layoutVertically();
  blocoSaldo(esq, d, true);
  topo.addSpacer();
  const kp = topo.addStack(); kp.layoutVertically(); kp.spacing = 3;
  texto(kp, '↑ ' + fmt(d.entrou, true), 12, 's');
  texto(kp, '↓ ' + fmt(d.gasto, true), 12, 's');
  texto(kp, 'hoje ' + fmt(d.gastoHoje, true), 11, 'm', SUAVE);
  w.addSpacer(8);
  blocoLimite(w, d, 296);
  w.addSpacer(10);

  // maiores gastos
  if (d.top && d.top.length) {
    texto(w, 'MAIORES GASTOS', 10, 's', SUAVE);
    w.addSpacer(4);
    const maior = d.top[0].valor || 1;
    d.top.slice(0, 3).forEach(function (c) {
      const r = w.addStack(); r.centerAlignContent(); r.spacing = 6;
      const nome = r.addStack(); nome.size = new Size(116, 18); nome.centerAlignContent();
      texto(nome, (c.icone ? c.icone + ' ' : '') + c.nome, 12, 'm');
      nome.addSpacer();
      const pct = c.limite > 0 ? c.valor / c.limite : c.valor / maior;
      const img = r.addImage(barra(pct, 92, 5, c.limite > 0 && c.valor > c.limite ? new Color('#FECACA') : BRANCO));
      img.imageSize = new Size(92, 5);
      r.addSpacer();
      texto(r, fmt(c.valor, true), 12, 's');
      w.addSpacer(3);
    });
    w.addSpacer(6);
  }

  // o que pede atenção: alertas, contas e faturas
  const itens = [];
  (d.alertas || []).slice(0, 1).forEach(function (a) { itens.push(['⚠︎ ' + a, '']); });
  (d.proximas || []).forEach(function (x) { itens.push(['📅 ' + x.nome + ' · ' + quando(x.faltam), fmt(x.valor, true)]); });
  (d.faturas || []).forEach(function (f) { if (f.faltam != null && f.faltam >= 0) itens.push(['💳 Fatura ' + f.nome + ' · ' + quando(f.faltam), fmt(f.valor, true)]); });
  if (itens.length) {
    texto(w, 'PRÓXIMOS', 10, 's', SUAVE);
    w.addSpacer(4);
    itens.slice(0, 2).forEach(function (it) {
      const r = w.addStack(); r.centerAlignContent();
      texto(r, it[0], 12, 'm');
      r.addSpacer();
      if (it[1]) texto(r, it[1], 12, 's');
      w.addSpacer(3);
    });
  }

  w.addSpacer();
  const bts = w.addStack(); bts.spacing = 8;
  botao(bts, '− Gasto', 'saida', 68, 36);
  botao(bts, '+ Entrada', 'entrada', 76, 36);
  botao(bts, '📷 Nota', 'foto', 68, 36);
  botao(bts, '🧾 Print', 'print', 68, 36);
  w.url = link('menu');
  return w;
}

function widgetTelaBloqueada(d, familia) {
  const w = new ListWidget();
  w.url = link('saida');
  if (familia === 'accessoryInline') {
    texto(w, d.orc > 0 ? (d.resta >= 0 ? fmt(d.resta, true) + ' livres · ' + fmt(d.porDia, true) + '/dia' : 'Passou ' + fmt(-d.resta, true)) : 'Saldo ' + fmt(d.saldo, true), 12, 's');
    return w;
  }
  if (familia === 'accessoryCircular') {
    w.addAccessoryWidgetBackground = true;
    const pct = d.orc > 0 ? d.gastoOrc / d.orc : (d.entrou > 0 ? d.gasto / d.entrou : 0);
    const pilha = w.addStack(); pilha.size = new Size(58, 58); pilha.centerAlignContent();
    pilha.backgroundImage = anel(pct, 58, 6);
    texto(pilha, Math.round(pct * 100) + '%', 13, 'b');
    return w;
  }
  // accessoryRectangular
  texto(w, 'X-Pense · ' + nomeMes(d.mes), 12, 'b');
  if (d.orc > 0) {
    texto(w, d.resta >= 0 ? 'Livre: ' + fmt(d.resta, true) : 'Passou ' + fmt(-d.resta, true), 13, 's');
    texto(w, (d.porDia > 0 ? fmt(d.porDia, true) + '/dia · ' : '') + 'saldo ' + fmt(d.saldo, true), 11, 'm');
  } else {
    texto(w, 'Saldo ' + fmt(d.saldo, true), 13, 's');
    texto(w, 'Gasto ' + fmt(d.gasto, true) + ' · hoje ' + fmt(d.gastoHoje, true), 11, 'm');
  }
  return w;
}

function widgetAviso(msg, acao, familia) {
  const w = new ListWidget();
  if (!/^accessory/.test(familia || '')) { fundo(w, null); w.setPadding(14, 14, 14, 14); texto(w, 'X-Pense', 13, 'b'); w.addSpacer(6); }
  texto(w, msg, 12, 'm', BRANCO, 4);
  w.url = link(acao);
  return w;
}

async function montarWidget(familia, param) {
  let d;
  try { d = await resumo(); }
  catch (e) {
    if (e.semChave) return widgetAviso('Toque para ligar o widget ao app.', 'config', familia);
    if (e.sessao) return widgetAviso('A chave do widget foi desligada. Toque para colar uma nova.', 'config', familia);
    return widgetAviso('Não consegui atualizar: ' + e.message, 'menu', familia);
  }
  let w;
  if (/^accessory/.test(familia)) w = widgetTelaBloqueada(d, familia);
  else if (familia === 'large' || familia === 'extraLarge') w = widgetGrande(d);
  else if (familia === 'medium') w = widgetMedio(d);
  else w = widgetPequeno(d, param);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  return w;
}

/* ======================= lançamento rápido (dentro do app Scriptable) ======================= */

async function escolher(titulo, mensagem, opcoes, cancelar) {
  const a = new Alert();
  a.title = titulo;
  if (mensagem) a.message = mensagem;
  opcoes.forEach(function (o) { a.addAction(o); });
  a.addCancelAction(cancelar || 'Cancelar');
  return await a.presentSheet(); // -1 = cancelou
}

async function aviso(titulo, mensagem, botoes) {
  const a = new Alert();
  a.title = titulo; a.message = mensagem || '';
  (botoes || ['OK']).forEach(function (b) { a.addAction(b); });
  return await a.presentAlert();
}

async function opcoesLanc() {
  const c = lerCache();
  if (c && c.opcoes && c.opcoes.catsSaida && c.opcoes.catsSaida.length && !c.offline) return c.opcoes;
  const d = await resumo();
  return d.opcoes;
}

/**
 * Lança um gasto ou entrada em poucos toques: valor → categoria → forma → confirmar.
 * pre = valores já conhecidos (da foto, do atalho da Siri...).
 */
async function lancar(tipo, pre) {
  pre = pre || {};
  const op = await opcoesLanc();
  const saida = tipo === 'Saída';
  const L = { tipo: tipo, valor: pre.valor || 0, descricao: pre.descricao || '', categoria: '', forma: '', cartao: '', parcelas: 1, data: pre.data && pre.data <= hojeIso() ? pre.data : hojeIso(), origem: pre.origem || 'Manual' };

  // 1. valor e descrição
  const a = new Alert();
  a.title = pre.origem && pre.origem !== 'Manual' ? 'Confira o que eu li' : saida ? 'Novo gasto' : 'Nova entrada';
  a.message = saida ? 'Quanto foi e com o quê?' : 'Quanto entrou e de onde?';
  const tv = a.addTextField('Valor (ex.: 45,90)', L.valor ? L.valor.toFixed(2).replace('.', ',') : '');
  try { tv.setDecimalPadKeyboard(); } catch (e) {}
  a.addTextField(saida ? 'Descrição (ex.: Padaria)' : 'Descrição (ex.: Salário)', L.descricao);
  a.addAction('Continuar');
  a.addCancelAction('Cancelar');
  if (await a.presentAlert() < 0) return null;
  L.valor = lerValor(a.textFieldValue(0));
  L.descricao = a.textFieldValue(1).trim();
  if (!L.valor) { await aviso('Faltou o valor', 'Digite um valor maior que zero.'); return lancar(tipo, Object.assign({}, pre, { descricao: L.descricao })); }

  // 2. categoria (com os lançamentos de sempre no topo)
  const cats = saida ? op.catsSaida : op.catsEntrada;
  const freq = saida ? (op.frequentes || []).filter(function (f) { return !L.descricao || f.descricao.toLowerCase().indexOf(L.descricao.toLowerCase()) === 0; }).slice(0, 4) : [];
  const sugerida = pre.categoria && cats.some(function (c) { return c.nome === pre.categoria; }) ? pre.categoria : '';
  const rot = [], acoes = [];
  freq.forEach(function (f) { rot.push('⭐ ' + f.descricao + ' · ' + f.categoria + ' · ' + (f.cartao || f.forma)); acoes.push({ f: f }); });
  if (sugerida) { const c0 = cats.find(function (c) { return c.nome === sugerida; }); rot.push('✓ ' + (c0.icone ? c0.icone + ' ' : '') + c0.nome + ' (sugerida)'); acoes.push({ c: sugerida }); }
  cats.forEach(function (c) { if (c.nome !== sugerida) { rot.push((c.icone ? c.icone + '  ' : '') + c.nome); acoes.push({ c: c.nome }); } });
  const ic = await escolher(fmt(L.valor) + (L.descricao ? ' · ' + L.descricao : ''), 'Escolha a categoria', rot);
  if (ic < 0) return null;
  const esc = acoes[ic];
  if (esc.f) {
    L.categoria = esc.f.categoria; L.forma = esc.f.forma; L.cartao = esc.f.cartao || '';
    if (!L.descricao) L.descricao = esc.f.descricao;
  } else L.categoria = esc.c;

  // 3. forma de pagamento, cartão e parcelas
  if (!L.forma) {
    let formas = (saida ? op.formasSaida : op.formasEntrada).slice();
    if (pre.forma && formas.indexOf(pre.forma) > 0) formas = [pre.forma].concat(formas.filter(function (x) { return x !== pre.forma; }));
    const ifo = await escolher(fmt(L.valor) + ' · ' + L.categoria, saida ? 'Como pagou?' : 'Como recebeu?', formas);
    if (ifo < 0) return null;
    L.forma = formas[ifo];
  }
  if (saida && L.forma === 'Crédito') {
    if (!L.cartao && op.cartoes.length > 1) {
      const icar = await escolher('Qual cartão?', '', op.cartoes);
      if (icar < 0) return null;
      L.cartao = op.cartoes[icar];
    } else if (!L.cartao) L.cartao = op.cartoes[0] || '';
    const parc = ['À vista', '2x', '3x', '4x', '5x', '6x', '10x', '12x'];
    const ip = await escolher('Parcelas', fmt(L.valor) + ' no ' + (L.cartao || 'cartão'), parc);
    if (ip < 0) return null;
    L.parcelas = ip === 0 ? 1 : parseInt(parc[ip], 10);
  }

  // 4. confirmar (dá para trocar a data)
  for (;;) {
    const msg = [
      fmt(L.valor) + (L.parcelas > 1 ? ' em ' + L.parcelas + 'x de ' + fmt(L.valor / L.parcelas) : ''),
      L.categoria + ' · ' + (L.forma === 'Crédito' && L.cartao ? 'Crédito ' + L.cartao : L.forma),
      L.data === hojeIso() ? 'Hoje' : dataBr(L.data),
      L.descricao
    ].filter(Boolean).join('\n');
    const r = await aviso(saida ? 'Salvar gasto?' : 'Salvar entrada?', msg, ['Salvar', 'Mudar a data', 'Cancelar']);
    if (r === 2 || r < 0) return null;
    if (r === 1) {
      const dp = new DatePicker();
      dp.initialDate = new Date(Number(L.data.slice(0, 4)), Number(L.data.slice(5, 7)) - 1, Number(L.data.slice(8, 10)));
      try { L.data = isoDe(await dp.pickDate()); } catch (e) {}
      continue;
    }
    break;
  }

  // 5. salvar
  for (;;) {
    try {
      await api('salvarLancamento', L);
      break;
    } catch (e) {
      if (e.sessao) { await aviso('Chave desligada', 'Gere uma nova chave no app (Ajustes > Widget do iPhone) e toque em Trocar a chave.'); return null; }
      const r = await aviso('Não salvou', e.message, ['Tentar de novo', 'Cancelar']);
      if (r !== 0) return null;
    }
  }
  try { await resumo(); } catch (e) {} // atualiza o cache para o próximo widget
  return L;
}

/** Foto da nota (câmera), print (fotos) ou imagem recebida pelo Compartilhar. */
async function lerImagemELancar(modo, imagem) {
  let img = imagem;
  try {
    if (!img) img = modo === 'foto' ? await Photo.fromCamera() : await Photo.fromLibrary();
  } catch (e) { return null; } // cancelou
  if (!img) return null;
  const max = 1600, s = img.size, k = Math.min(1, max / Math.max(s.width, s.height));
  const c = new DrawContext();
  c.size = new Size(Math.round(s.width * k), Math.round(s.height * k));
  c.respectScreenScale = false;
  c.drawImageInRect(img, new Rect(0, 0, c.size.width, c.size.height));
  const b64 = Data.fromJPEG(c.getImage()).toBase64String();
  let r = {};
  try { r = await api('lerImagem', b64, 'image/jpeg', modo === 'foto' ? 'foto' : 'print') || {}; }
  catch (e) {
    if (e.sessao) throw e;
    await aviso('Não consegui ler a imagem', e.message + '\nVocê pode digitar os dados.');
  }
  const tipo = r.tipo === 'Entrada' ? 'Entrada' : 'Saída';
  return lancar(tipo, { valor: r.valor || 0, descricao: r.descricao || '', categoria: r.categoria || '', forma: r.forma || '', data: r.data || '', origem: modo === 'foto' ? 'Foto da nota' : 'Print do banco' });
}

async function configurar() {
  let sugestao = '';
  try { const p = Pasteboard.paste(); if (decodificarChave(p)) sugestao = p; } catch (e) {}
  const a = new Alert();
  a.title = 'Ligar ao X-Pense';
  a.message = sugestao ? 'Achei uma chave copiada. Toque em Ligar.' : 'No app X-Pense, abra Ajustes > Widget do iPhone > Copiar chave. Depois cole aqui.';
  a.addTextField('Chave (começa com xpw1.)', sugestao);
  a.addAction('Ligar');
  a.addCancelAction('Cancelar');
  if (await a.presentAlert() < 0) return false;
  const cfg = decodificarChave(a.textFieldValue(0));
  if (!cfg) { await aviso('Chave inválida', 'Copie de novo no app, em Ajustes > Widget do iPhone.'); return false; }
  Keychain.set(KC, JSON.stringify(cfg));
  try {
    const d = await resumo();
    await aviso('Pronto, ' + (d.eu || '') + '!', 'Agora adicione o widget: segure a tela de início > Editar > Adicionar widget > Scriptable, e em "Script" escolha ' + NOME_SCRIPT + '.');
    return true;
  } catch (e) {
    Keychain.remove(KC);
    await aviso('Não funcionou', e.message);
    return false;
  }
}

async function menu() {
  const op = ['➖  Novo gasto', '➕  Nova entrada', '📷  Foto da nota', '🧾  Print do banco', '📊  Ver o resumo', '🌐  Abrir o X-Pense', '🔑  Trocar a chave'];
  const i = await escolher('X-Pense', 'O que você quer fazer?', op, 'Fechar');
  if (i === 0) return finalizar(await lancar('Saída'));
  if (i === 1) return finalizar(await lancar('Entrada'));
  if (i === 2) return finalizar(await lerImagemELancar('foto'));
  if (i === 3) return finalizar(await lerImagemELancar('print'));
  if (i === 4) { const w = await montarWidget('large'); await w.presentLarge(); return; }
  if (i === 5) { const c = lerCache(); if (c && c.app) Safari.open(c.app); else await aviso('Link do app', 'O link do app ainda não foi configurado no servidor (propriedade PWA_URL).'); return; }
  if (i === 6) return configurar();
}

async function finalizar(L) {
  if (!L) return;
  const r = await aviso('Lançado ✓', fmt(L.valor) + ' em ' + L.categoria + '.\nO widget atualiza em alguns minutos.', ['OK', 'Lançar outro']);
  if (r === 1) return finalizar(await lancar(L.tipo));
}

/* ======================= início ======================= */

async function principal() {
  if (config.runsInWidget || config.runsInAccessoryWidget) {
    const w = await montarWidget(config.widgetFamily || 'small', (args.widgetParameter || '').toLowerCase().trim());
    Script.setWidget(w);
    return;
  }
  if (!lerChave()) { if (!(await configurar())) return; }
  const q = (args.queryParameters || {});
  let acao = q.acao || '';
  // Siri / Atalhos: parâmetro "gasto", "entrada", "foto", "print" ou um valor (ex.: 45,90)
  const sp = args.shortcutParameter;
  let valorAtalho = 0;
  if (!acao && sp != null) {
    const s = String(sp).toLowerCase().trim();
    if (/^(gasto|saida|saída)$/.test(s)) acao = 'saida';
    else if (/^entrada$/.test(s)) acao = 'entrada';
    else if (/^(foto|nota)$/.test(s)) acao = 'foto';
    else if (/^print$/.test(s)) acao = 'print';
    else if (lerValor(s)) { acao = 'saida'; valorAtalho = lerValor(s); }
  }
  try {
    // Compartilhar uma imagem (print da notificação) com o script
    if (!acao && args.images && args.images.length) { await finalizar(await lerImagemELancar('print', args.images[0])); return; }
    if (acao === 'saida') await finalizar(await lancar('Saída', { valor: valorAtalho }));
    else if (acao === 'entrada') await finalizar(await lancar('Entrada'));
    else if (acao === 'foto' || acao === 'print') await finalizar(await lerImagemELancar(acao));
    else if (acao === 'config') await configurar();
    else await menu();
  } catch (e) {
    if (e.sessao) { await aviso('Chave desligada', 'Gere uma nova no app (Ajustes > Widget do iPhone).'); await configurar(); }
    else await aviso('Algo deu errado', e.message);
  }
  if (config.runsWithSiri) Script.setShortcutOutput('Pronto');
}

await principal();
Script.complete();
