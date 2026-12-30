/* =====================================================================
   ROBÔ DO WHATSAPP · sistema Lima Tech
   As falas e o passo a passo do pedido. O MESMO arquivo roda no servidor (WhatsApp de verdade)
   e no simulador (demonstração): o que se testa aqui é o que o cliente vai receber.

   Regras da Meta respeitadas: até 3 botões (20 letras), lista de até 10 linhas (24 letras + 72 de detalhe).
   Cada resposta do robô é UMA mensagem só, porque a Meta cobra por mensagem depois das mil grátis do mês.
   ===================================================================== */
(function (g) {
"use strict";
const nk = s => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9/ ]+/g, " ").replace(/\s+/g, " ").trim();
const brl = v => "R$ " + (Number(v) || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const corta = (s, n) => { s = String(s || ""); return s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…"; };
const cent = v => Math.round(v * 100) / 100;
const num = s => { let x = String(s || "").replace(/[^\d,.]/g, ""); if (x.includes(",")) x = x.replace(/\./g, "").replace(",", "."); return parseFloat(x); };
/* número brasileiro com ou sem o 9: DDD + 8 últimos dígitos é a chave da conversa */
const chave = t => { let d = String(t || "").replace(/\D/g, ""); if (d.length > 11 && d.startsWith("55")) d = d.slice(2); return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : ""; };
const telBR = t => { const c = chave(t); return c ? `(${c.slice(0, 2)}) ${/^[6-9]/.test(c[2]) ? "9" : ""}${c.slice(2, 6)}-${c.slice(6)}` : String(t || ""); };
const nome1 = n => { const x = String(n || "").replace(/[^\p{L}\p{M}' -]/gu, "").trim().split(/\s+/)[0] || ""; return x.length > 1 ? x[0].toUpperCase() + x.slice(1) : ""; };

/* ---------- Comercial D'Mãe: partes do cardápio (iguais ao SEC do gestao.js), com as promoções do dia na frente ---------- */
const SECOES = [["promo", "Promoções do dia"], ["dia", "Pratos do dia"], ["esp", "Especiais"], ["fds", "Fim de semana"]];
/* fim de semana e feriado: a mesma regra e a mesma lista do index.html (CONFIG.feriados) */
const FERIADOS = ["2026-12-25", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-26", "2027-04-21", "2027-05-01", "2027-05-27", "2027-09-05", "2027-09-07", "2027-10-12", "2027-10-24", "2027-11-02", "2027-11-15", "2027-11-20", "2027-12-08", "2027-12-25"];
function ehFds(x) { const f = nk((x.menu.config || {}).feriado_hoje || "AUTO"); if (f === "sim") return true; if (f === "nao") return false; const iso = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date(x.agora)), d = new Date(iso + "T12:00:00Z").getUTCDay(); return d === 0 || d === 6 || FERIADOS.includes(iso); }
/* o que o cliente escolhe em cada prato e tamanho: as mesmas regras do index.html (usaOp, acDe, qOpc, temPor) */
const usaOp = (p, t, dia) => { const e = p.esc12; if (Array.isArray(e)) return e.some(y => nk(y) === nk(t)); const k = nk(e); if (!k) return dia; if (["nao", "n"].includes(k)) return false; if (["sim", "s", "x", "todas", "todos"].includes(k)) return true; return String(e).split(",").some(y => nk(y) === nk(t)); };
function escolhas(p, t, dia, x, fds) {
  const m = x.menu, off = x.off || {}, uo = usaOp(p, t, dia), E = [], fixo = [];
  if (uo) { const td = (m.acomp || []).filter(a => a && a.nome), so = Array.isArray(p.acs) ? td.filter(a => p.acs.some(n => nk(n) === nk(a.nome))) : [], l = (so.length ? so : td).filter(a => !off["Acompanhamentos|" + a.nome] && (!a.fds || fds));
    if (!l.length) return null;   /* sem acompanhamento hoje: o cardápio também não deixa pedir */
    if (l.length === 1) fixo.push(l[0].nome + ": " + l[0].itens); else E.push(["Acompanhamento", l.map(a => a.nome), 1, Object.fromEntries(l.map(a => [a.nome, a.itens]))]); }
  const q = uo ? (p.opcU === undefined ? 2 : +p.opcU || 0) : +p.opc || 0, op = (m.opcionais || []).filter(o => o && !off["Opcionais|" + o]);
  if (q) { if (!op.length) return null; E.push(["Opcionais", op, q]); }
  return { E, fixo };
}
/* ---------- taxa pelo mapa (mesma conta do area.js, que só roda no navegador) ---------- */
const nf = v => typeof v === "number" ? v : parseFloat(String(v == null ? "" : v).replace(",", "."));
const temMapa = x => { const a = x.menu && x.menu.area; return !!a && !!a.loja && !!a.ori && nf(a.passo) > 0 && Array.isArray(a.faixas) && a.faixas.length > 0; };
function faixa(x, p) { const a = x.menu.area, k = Math.floor((p.lng - a.ori.lng) / a.passo) + "," + Math.floor((a.ori.lat - p.lat) / a.passo), f = a.faixas.find(y => String(y.c || "").split(";").includes(k)); return f ? { km: f.km, t: f.taxa == null || f.taxa === "" ? null : nf(f.taxa) } : null; }
const gratis = (x, s) => { const g = temMapa(x) && x.menu.area.gratis; return !!g && !!g.on && s >= (+g.min || 0); };

/* ---------- cardápio: cada tamanho vira uma linha; na lista do WhatsApp o item aparece uma vez só e o tamanho vira botão ---------- */
function linhas(x) {
  const c = x.menu, off = x.off || {}, L = [], secs = (c.secoes || x.secoes || SECOES).map(([k, t]) => ({ k, t, l: [] }));
  const poe = (k, e) => { const s = secs.find(y => y.k === k); if (s) s.l.push(e); };
  const fds = ehFds(x), vende = (c.pratos || []).filter(p => p && p.n && !p.oculto && !p.off && !off["Pratos|" + p.n]);
  const um = (p, sec, nome, precos) => { const tam = Array.isArray(p.tam) && p.tam.length ? p.tam : [["", p.p]], dia = p.s === "dia";
    tam.forEach((t, j) => { const k = escolhas(p, t[0], dia, x, fds); if (!k) return; const v = +(precos || [])[j] > 0 ? +precos[j] : +t[1] || 0, vem = t[2] || (p.fixo && (p.fixoSo === undefined || j === 0) ? p.fixo : "");
      poe(sec, { id: `i|${sec}~${p.n}|${j}`, n: nome, g: tam.length > 1 ? `${sec}~${p.n}` : "", tn: t[0], curto: nome + (tam.length > 1 ? " " + t[0] : ""), busca: `${nome} ${tam.length > 1 ? t[0] : ""}`, det: [...(tam.length > 1 ? [t[0]] : []), ...(t[2] ? ["Acompanha: " + t[2]] : []), ...k.fixo], p: v, d: vem || p.d || "", esc: k.E }); }); };
  (c.promos || []).forEach(y => { const p = y && vende.find(q => q.n === y.n); if (p) um(p, "promo", p.n + " (promoção)", y.precos); });
  vende.forEach(p => { if (p.s !== "fds" || fds) um(p, p.s, p.n); });
  /* porções extras: no cardápio vêm dentro do prato; aqui são um item à parte, e o valor é o "tamanho" */
  { const l = [], vs = (c.valoresPorcao || []).map(Number).filter(v => v > 0).slice(0, 10); (c.porcoes || []).filter(y => y && y[0] && !off["Porcoes|" + y[0]]).forEach(([n]) => { const nome = "Porção de " + String(n).toLowerCase(); vs.forEach((v, j) => l.push({ id: `i|por~${n}|${j}`, n: nome, g: vs.length > 1 ? "por~" + n : "", tn: "Porção de " + brl(v), curto: nome + " " + brl(v), busca: nome, det: ["Porção de " + brl(v)], p: v, d: "", esc: [] })); }); if (l.length) secs.push({ k: "por", t: "Porções extras", l }); }
  const simples = (gs, K, k, t) => { const l = []; (gs || []).forEach(([, its]) => (its || []).forEach(b => { if (off[K + "|" + b[0]]) return; const tem = (b[2] || []).length, fl = (b[2] || []).filter(o => !off["Sabores|" + b[0] + "|" + o]); if (tem && !fl.length) return;
    l.push({ id: `b|${b[0]}`, n: b[0], curto: b[0], busca: b[0], det: [], p: +b[1] || 0, d: fl.join(", "), esc: fl.length ? [["Sabor", fl]] : [] }); })); if (l.length) secs.push({ k, t, l }); };
  simples(c.bebidas, "Bebidas", "beb", "Bebidas"); simples(c.sobremesas, "Sobremesas", "sob", "Sobremesas");
  return secs.filter(s => s.l.length);
}
const curtaN = n => corta(n, 24), inteiro = n => String(n).length > 24 ? n + " · " : "";   /* nome comprido: vai inteiro no detalhe */
const linha = e => ({ id: e.id, t: e.g ? corta(e.curto, 24) : curtaN(e.n), d: corta((e.g ? "" : inteiro(e.n)) + brl(e.p) + (e.d ? " · " + e.d : ""), 72) });
/* junta os tamanhos do mesmo item numa linha só */
const junta = l => { const v = new Set(), o = []; l.forEach(e => { if (!e.g) return o.push(linha(e)); if (v.has(e.g)) return; v.add(e.g); const t = l.filter(y => y.g === e.g); o.push({ id: "g|" + e.g, t: curtaN(e.n), d: corta(inteiro(e.n) + "A partir de " + brl(Math.min(...t.map(y => y.p))) + (e.d ? " · " + e.d : ""), 72) }); }); return o; };
/* 10 linhas no máximo: as primeiras partes já aparecem com os itens; o resto vira "Ver porções", "Ver bebidas" */
function listaMenu(x) {
  const S = linhas(x); let vagas = 10; const sec = [], extra = [];
  S.forEach((s, i) => { const resta = S.length - i - 1; if (!extra.length && junta(s.l).length + resta <= vagas) { const r = junta(s.l); sec.push({ t: corta(s.t, 24), r }); vagas -= r.length; } else { extra.push({ id: "c|" + s.k + "|0", t: corta("Ver " + s.t.toLowerCase(), 24), d: corta([...new Set(s.l.map(e => e.n))].join(", "), 72) }); vagas--; } });
  if (extra.length) sec.push({ t: "Mais opções", r: extra.slice(0, 10) }); return sec;
}
function listaCat(x, k, pag) { const s = linhas(x).find(y => y.k === k); if (!s) return null; const T = junta(s.l), r = T.length <= 10 ? T : T.slice(pag * 9, pag * 9 + 9); if (T.length > 10 && T.length > (pag + 1) * 9) r.push({ id: `c|${k}|${pag + 1}`, t: "Ver mais", d: "" }); return { s, sec: [{ t: corta(s.t, 24), r }] }; }

/* ---------- contas ---------- */
const sub = c => cent(c.reduce((a, i) => a + i.p * i.q, 0));
const pct = (x, pag) => pag === "Débito" ? +(x.menu.config || {}).taxaDebito || 0 : pag === "Crédito" ? +(x.menu.config || {}).taxaCredito || 0 : 0;
function contas(e, x) { const s = sub(e.c), z = !!(e.loc && e.loc.z) && gratis(x, s), t = z ? 0 : e.loc && e.loc.t || 0, tc = cent(s * pct(x, e.pag) / 100); return { ac: !!(e.loc && e.loc.ac) && !z, s, t, tc, tot: cent(s + t + tc) }; }
const txtItens = c => c.map(i => `${i.q}x ${i.n}${i.det.filter(d => !/^Acompanha/.test(d)).length ? ` (${i.det.filter(d => !/^Acompanha/.test(d)).join(", ")})` : ""}  ${brl(i.p * i.q)}`).join("\n");
const PAGS = [["Pix", "Pix"], ["Débito", "Cartão de débito"], ["Crédito", "Cartão de crédito"], ["Dinheiro", "Dinheiro"]];
const pagsHoje = x => { const c = x.menu.config || {}, l = PAGS.filter(([k]) => !Array.isArray(c.pags) || c.pags.includes(k)), p = l.length ? l : PAGS; return c.pix && c.pix.chave ? p : p.filter(([k]) => k !== "Pix"); };   /* as formas marcadas em Pagamento e Pix, no painel */

/* ---------- entender o que foi escrito ---------- */
const NUMS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
const VAZIAS = new Set("de da do das dos com e a o as os um uma quero queria me ve manda por favor pra para mais gostaria pedir sem".split(" "));
const raiz = w => w.length > 4 ? w.replace(/(oes|ao|os|as|es|o|a|s)$/, "").slice(0, 6) : w.replace(/s$/, "");
function acha(x, txt) {
  const m = nk(txt).match(/^(?:quero |queria |me ve |manda |pedir )*(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis)\s+([a-z].*)/), w = (m ? m[2] : nk(txt)).split(" "), pal = w.filter(y => !VAZIAS.has(y)).map(raiz).filter(Boolean); if (!pal.length) return null;
  let best = 0, l = []; linhas(x).forEach(s => s.l.forEach(e => { const b = nk(e.busca).split(" ").filter(y => !VAZIAS.has(y)).map(raiz), pr = f => e.esc.filter(f).flatMap(E => E[1]).flatMap(o => nk(o).split(" ")).map(raiz), sb = pr(E => E[0] === "Sabor"), fl = pr(() => true);
    const ok = pal.filter(y => b.includes(y) || fl.includes(y)).length, forte = pal.some(y => y.length > 2 && !/^\d/.test(y) && (b.includes(y) || sb.includes(y))); if (!forte) return; const nota = ok * 10 - b.filter(y => !pal.includes(y)).length * 3; if (ok / pal.length < .5) return;
    if (nota > best + 2) { best = nota; l = [e]; } else if (Math.abs(nota - best) <= 2) { best = Math.max(best, nota); l.push(e); } }));
  if (!l.length) return null; return { l, q: m ? Math.min(50, NUMS[m[1]] || +m[1] || 1) : 1 };
}

/* ---------- falas ---------- */
const B = (id, t) => ({ id, t });
const fMenu = (x, t) => ({ t, l: { b: "Ver o cardápio", sec: listaMenu(x) } });
const fCarr = (e, t) => ({ t: `${t}\n\n${txtItens(e.c)}\n\n*Até aqui: ${brl(sub(e.c))}*${e.obs ? `\nRecado: ${e.obs}` : ""}\n\nSe quiser mais de um do último item, mande só o número.`, b: [B("mais", "Pedir mais"), B("fechar", "Fechar pedido"), B("tirar", "Tirar o último")] });
const bairros = x => (x.menu.locais || []).flatMap(G => (G.l || []).map(y => Array.isArray(y) ? [y[0], +y[1] || 0, !!G.c] : [y, +G.t || 0, !!G.c])).filter(y => y[0]);
const nomeB = b => (b[2] ? "Condomínio " : "") + b[0];
const fLocal = (x, t) => { const bs = bairros(x), b = [B("l|ret", "Retirar na loja")]; if (bs.some(y => y[2])) b.push(B("lc|c|0", "Condomínio")); if (bs.some(y => !y[2])) b.push(B("lc|b|0", bs.some(y => y[2]) ? "Casa ou bairro" : "Entrega")); return { t: t || "Boa! Vai retirar aqui ou quer que a gente leve?", b }; };
const linhaB = b => ({ id: "l|" + b[0], t: corta(b[0], 24), d: (b[0].length > 24 ? b[0] + " · " : "") + (b[1] ? "Entrega " + brl(b[1]) : "Entrega grátis") });
const fBairros = (x, c, pg) => { const T = bairros(x).filter(y => y[2] === (c === "c")), r = (T.length <= 10 ? T : T.slice(pg * 9, pg * 9 + 9)).map(linhaB); if (T.length > 10 && T.length > (pg + 1) * 9) r.push({ id: `lc|${c}|${pg + 1}`, t: "Ver mais", d: "" }); return { t: c === "c" ? "Qual é o condomínio?" : "Qual é o bairro?", l: { b: "Escolher", sec: [{ t: c === "c" ? "Condomínios" : "Bairros", r }] } }; };
const fPag = (e, x) => ({ t: `${e.loc.ret ? "Combinado, retirada na loja." : "Endereço anotado."} Como você prefere pagar?`, l: { b: "Forma de pagamento", sec: [{ t: "Pagamento", r: pagsHoje(x).map(([k, t]) => ({ id: "p|" + k, t, d: pct(x, k) ? `Taxa da maquininha: ${String(pct(x, k)).replace(".", ",")}%` : "" })) }] } });
const nLoc = l => (l.c ? "Condomínio " : "") + l.n;
function fResumo(e, x) { const k = contas(e, x); return { t: `Confere pra mim?\n\n${txtItens(e.c)}\n\n${e.loc.ret ? "Retirada na loja" : `Entrega: ${e.end}, ${nLoc(e.loc)}\n${e.gps ? "Localização recebida 📍\n" : ""}Taxa de entrega: ${k.ac ? "a combinar" : k.t ? brl(k.t) : "grátis"}`}\nPagamento: ${PAGS.find(p => p[0] === e.pag)[1]}${k.tc ? ` (taxa ${brl(k.tc)})` : ""}${e.troco ? `, troco para ${brl(e.troco)}` : ""}${e.obs ? `\nRecado: ${e.obs}` : ""}\n\n*Total: ${brl(k.tot)}*${k.ac ? " + entrega" : ""}`, b: [B("confirma", "Confirmar pedido"), B("mais", "Mudar o pedido"), B("cancela", "Cancelar")] }; }
const fPix = (e, x, t) => { const px = x.menu.config.pix; return { t: `${t || "Falta só o Pix para o seu pedido ir para a loja."}\n\n*Valor: ${brl(contas(e, x).tot)}*\nChave Pix${px.nome ? ` de ${px.nome}` : ""}:\n${px.chave}\n\nDepois de pagar, mande a foto ou o PDF do comprovante aqui.`, b: [B("mudapag", "Mudar pagamento"), B("cancela", "Cancelar")] }; };
const ST = { recebido: "já chegou na loja e está esperando o aceite", preparo: "está sendo preparado", pronto: "está pronto", saiu: "saiu para entrega", entregue: "foi entregue", cancelado: "foi cancelado" };

const recebeu = (raw, x) => !!x.ativo && x.ativo.status === "saiu" && !/\?/.test(raw || "") && /^(ja )?(recebi|chegou)( (sim|aqui|certinho|tudo|o pedido|obrigad\w*|valeu))*$/.test(nk(raw));

/* mensagens que a loja liga ou desliga no painel (tela WhatsApp). Sem nada salvo, vale o modo econômico: as duas desligadas */
const liga = (x, k) => !!(((x.menu || {}).config || {}).zap || {})[k];

/* ---------- cérebro: recebe uma mensagem e devolve o que responder ----------
   en: {id (botão ou linha), t (texto), midia, loc:{lat,lng}}   ·   v: conversa   ·   x: {menu, off, aberto, nomeLoja, link, ativo, diaSemana, novoNumero, hojeISO, lojaId, agora} */
function responde(en, v, x) {
  const e = v.est && v.est.p ? JSON.parse(JSON.stringify(v.est)) : { p: "inicio", c: [] }, id = en.id || "", raw = String(en.t || "").trim(), t = id ? "" : nk(raw), n1 = nome1(v.nome), oi = n1 ? `Oi, ${n1}!` : "Oi!";
  const R = (msg, mais) => ({ est: e, msg, ...(mais || {}) });
  /* sem atendente no robô (pedido do Lucas). A Meta exige um caminho para falar com uma pessoa: aqui é a loja física */
  const semAtd = () => R({ t: `Por aqui o atendimento é automático, mas eu te ajudo com o pedido. Se precisar falar com alguém, é só vir na loja: ${(x.menu.config || {}).endereco}.`, b: [B("mais", e.c.length ? "Seguir o pedido" : "Fazer um pedido")] });
  const ola = () => { e.p = "inicio"; e.erros = 0; if (!x.aberto) return R({ t: `${oi} Aqui é do *${x.nomeLoja}*. Agora estamos fechados, mas dá pra ver o cardápio:\n${x.link}\n\nAssim que abrirmos, é só chamar.` });
    const a = x.ativo; if (a) return R({ t: `${oi} O seu pedido *#${a.num}* ${ST[a.status] || "está com a loja"}. Quer mais alguma coisa?`, b: [B("mais", "Fazer outro pedido")] });
    return R({ t: `${oi} Que bom te ver por aqui 😊\nEu sou o assistente do *${x.nomeLoja}*.\n\nMonte o seu pedido no cardápio:\n${x.link}\n\nO link não abriu? Dá pra pedir por aqui mesmo.`, b: [B("mais", "Pedir por aqui")] }); };
  const cardapio = f => { if (!x.aberto) return ola(); if (!linhas(x).length) return R({ t: `O cardápio está sendo atualizado agora. Tente de novo daqui a pouco${n1 ? ", " + n1 : ""}.` }); e.p = "itens"; return R(fMenu(x, f || (e.c.length ? "O que mais vai querer?" : "Vamos lá! Escolha na lista ou escreva o que você quer."))); };
  const poe = (it, sab, q) => { const det = [...it.det, ...sab.map((s, i) => it.esc[i][3] ? `${s}: ${it.esc[i][3][s]}` : `${it.esc[i][0]}: ${s}`)], k = it.n + "|" + det.join("|"), ja = e.c.find(i => i.n + "|" + i.det.join("|") === k); if (ja) { ja.q += q || 1; e.c = [...e.c.filter(i => i !== ja), ja]; } else e.c.push({ n: it.n, det, q: q || 1, p: it.p }); e.p = "carrinho"; delete e.sel; return R(fCarr(e, ["Anotado!", "Boa escolha!", "Anotei aqui!"][e.c.length % 3])); };
  /* opções que o cliente já escreveu na mensagem ("com salada e purê") */
  const lidas = (E, txt) => { const w = nk(txt || "").split(" ").map(raiz); return E[1].filter(o => nk(o).split(" ").map(raiz).every(y => w.includes(y))); };
  const escolhe = (it, q, dica) => { const sab = []; for (const E of it.esc) { const a = lidas(E, dica); if (!a.length) break; sab.push(E[2] > 1 ? a.slice(0, E[2]).join(", ") : a[0]); } return sab.length < it.esc.length ? pede(it, sab, q) : poe(it, sab, q); };
  /* tamanhos: até 3 viram botões */
  const tamanhos = (l, q) => { e.p = "tam"; e.sel = { g: l[0].g, q: q || 1 }; const txt = `*${l[0].n}*. Qual tamanho?\n\n${l.map(y => `${y.tn}: ${brl(y.p)}`).join("\n")}`; return R(l.length <= 3 && l.every(y => y.tn.length <= 20) ? { t: txt, b: l.map(y => B(y.id, y.tn)) } : { t: txt, l: { b: "Escolher", sec: [{ t: "Tamanho", r: l.map(y => ({ id: y.id, t: corta(y.tn, 24), d: brl(y.p) })) }] } }); };
  const opcoes = (it, sab, q, a) => { const E = it.esc[sab.length], resta = E[1].filter(o => !a.includes(o)), r = resta.slice(0, a.length ? 9 : 10); e.p = "sabor"; e.sel = { id: it.id, sab, q: q || 1, ...(a.length ? { a } : {}) };
    const ds = o => E[3] ? corta(E[3][o] || "", 72) : "", nm = E[0].toLowerCase();
    if (a.length) return R({ t: `${a.join(" e ")}, anotado! Quer mais um opcional?${E[2] - a.length > 1 ? ` Ainda pode escolher ${E[2] - a.length}.` : ""}`, l: { b: "Escolher", sec: [{ t: corta(E[0], 24), r: [{ id: "s2|", t: "Só isso", d: a.join(", ") }, ...r.map(o => ({ id: "s2|" + o, t: corta(o, 24), d: "" }))] }] } });
    const txt = `*${it.curto}*, ${brl(it.p)}. ${E[0] === "Opcionais" ? `Escolha ${E[2] === 1 ? "1 opcional" : E[2] === 2 ? "1 ou 2 opcionais" : `de 1 a ${E[2]} opcionais`}${it.esc.length ? " (já incluso)" : ""}:` : `Qual ${nm}?`}${E[3] ? "\n\n" + E[1].map(o => `${o}: ${E[3][o]}`).join("\n") : ""}`;
    return R(r.length <= 3 && r.every(y => y.length <= 20) ? { t: txt, b: r.map(y => B("s|" + y, y)) } : { t: txt, l: { b: "Escolher", sec: [{ t: corta(E[0], 24), r: r.map(y => ({ id: "s|" + y, t: corta(y, 24), d: ds(y) })) }] } }); };
  const pede = (it, sab, q) => opcoes(it, sab, q, []);
  const todas = () => linhas(x).flatMap(s => s.l);
  const naoSei = () => { e.erros = (e.erros || 0) + 1; if (e.erros > 1) { e.erros = 0; return R({ t: `Ainda não entendi, desculpa 😅 Fica mais fácil escolher na lista ou pelo cardápio:\n${x.link}`, b: [B("mais", e.c.length ? "Seguir o pedido" : "Ver a lista")] }); } return null; };

  const criaPedido = comp => { const k = contas(e, x), agora = x.agora, nPag = PAGS.find(p => p[0] === e.pag)[1], pc = pct(x, e.pag), numP = x.novoNumero(), px = (x.menu.config || {}).pix;
    const pedido = { loja: x.lojaId, num: numP, dia: x.hojeISO(), criado: agora, status: "recebido", hist: { recebido: agora }, canal: "whatsapp", cliente: { nome: v.nome || telBR(v.tel), tel: telBR(v.tel) },
      modo: e.loc.ret ? "balcao" : "entrega", ret: !!e.loc.ret, mesa: "", end: e.loc.ret ? null : { rua: e.end, num: "", bairro: nLoc(e.loc), comp: e.loc.c ? "Deixar a portaria liberada" : "", ref: "", loc: e.gps ? `https://maps.google.com/?q=${e.gps.lat},${e.gps.lng}` : "" }, taxaCombinar: k.ac,
      itens: e.c.map(i => ({ n: i.n, det: i.det, q: i.q, p: i.p })), subtotal: k.s, taxa: k.t, taxaCartao: k.tc, total: k.tot, pag: nPag + (pc ? ` (+${pc}% maquininha = ${brl(k.tc)})` : ""), troco: e.troco ? e.troco.toFixed(2).replace(".", ",") : "", obs: e.obs || "", ...(comp ? { comp } : {}) };
    const prox = e.loc.ret ? "Eu aviso quando estiver pronto." : "Eu aviso quando sair para entrega.";
    const fala = comp ? `Recebi o comprovante${n1 ? ", " + n1 : ""}! O seu pedido *#${numP}* foi para a loja. Eles vão conferir o Pix no banco${liga(x, "aceito") ? " e, assim que confirmarem, eu te aviso por aqui." : `. ${prox}`}`
      : `Prontinho${n1 ? ", " + n1 : ""}! O seu pedido *#${numP}* chegou na loja. ${e.pag === "Pix" ? `${e.loc.z ? "A taxa de entrega ainda vai ser combinada: eles" : "Como o seu bairro está fora da lista, eles"} combinam a taxa de entrega com você antes do Pix.\n\nChave Pix: ${px.chave}${px.nome ? ` (${px.nome})` : ""}` : liga(x, "aceito") ? "Assim que aceitarem, eu te aviso por aqui." : prox}`;
    return { est: { p: "fim", c: [] }, pedido, msg: { t: fala } }; };

  /* o cardápio abre o WhatsApp do cliente com o resumo do pedido pronto: não é um pedido novo, só confirma */
  if (!id && raw.length > 60 && /comercial d.?mae.{0,8}(pedido|novo pedido)|^alteracao do pedido/.test(t)) { const nu = (raw.match(/PEDIDO #(\d+)/) || [])[1], a = x.ativo, ped = { est: { p: "fim", c: [] } }, px = (x.menu.config || {}).pix;
    if (!nu) return { ...ped, olha: true, msg: { t: `Recebi${n1 ? ", " + n1 : ""}! A loja vai conferir o seu pedido e já te responde por aqui.` } };
    if (/^alteracao/.test(t)) return { ...ped, msg: { t: `Recebi! A mudança do pedido *#${nu}* já está com a loja.` } };
    const pix = /pagamento:? pix/.test(t) && px && px.chave; return { ...ped, msg: { t: `Recebi${n1 ? ", " + n1 : ""}! O seu pedido *#${nu}* já está com a loja.${pix ? `\n\nChave Pix${px.nome ? ` de ${px.nome}` : ""}:\n${px.chave}\n\nDepois de pagar, mande o comprovante aqui.` : a && a.modo === "entrega" ? " Eu aviso quando sair para entrega." : " Eu aviso quando estiver pronto."}` } }; }
  /* comandos que valem em qualquer momento */
  if (id === "atendente" || /\b(atendente|humano|pessoa|alguem da loja|falar com)\b/.test(t)) return semAtd();
  if (en.midia && en.midia !== "audio" && e.p === "pix" && e.c.length) { if (!["image", "document"].includes(en.midia)) return R(fPix(e, x, "Preciso da foto ou do PDF do comprovante.")); return criaPedido({ tipo: en.midia, ...(en.mid ? { mid: en.mid, conv: v.id } : {}), ...(en.img ? { img: en.img } : {}) }); }
  if (en.midia) { if (x.ativo && /Pix/.test(x.ativo.pag || "") && en.midia !== "audio") return { est: e, msg: { t: "Recebi! Vou deixar o comprovante com a loja para conferir." }, olha: true }; return R({ t: "Ainda não consigo ouvir áudio nem abrir arquivo. Pode escrever pra mim?" }); }
  if (id === "cancela" || /^(cancelar?|desistir|esquece|deixa pra la)( (o )?pedido)?$/.test(t)) { const a = x.ativo; if (!e.c.length && a) return R({ t: `Para cancelar o pedido *#${a.num}*, abra o acompanhamento e toque em Cancelar:\n${x.link}${x.link.includes("?") ? "&" : "?"}pedido=${a.id}` }); e.c = []; e.p = "inicio"; ["loc", "end", "pag", "troco", "obs", "sel", "gps"].forEach(k => delete e[k]); return R({ t: "Sem problema, cancelei. Quando quiser, é só chamar.", b: [B("mais", "Começar de novo")] }); }
  if (id === "mais" || /^(cardapio|menu|pedir|quero pedir|pedir por aqui|quero fazer um pedido por aqui)$/.test(t)) return cardapio();
  /* "tem promoção hoje?": mostra todas, em vez de escolher uma */
  if (!id && /\bpromo/.test(t) && !t.split(" ").filter(w => !/^(promo\w*|tem|ha|qual|quais|que|ver|me|mostra|a|as|o|os|e|sao|de|do|da|no|dia|hoje|alguma|algum|voces|vcs|ai|oi|ola|bom|boa|tarde|noite|quero)$/.test(w)).length) { if (!x.aberto) return ola(); const c = listaCat(x, "promo", 0); if (!c) return cardapio("Hoje não tem promoção, mas olha o que temos:"); e.p = "itens"; return R({ t: "Temos, sim! Promoções de hoje:", l: { b: "Ver promoções", sec: c.sec } }); }
  if (id.startsWith("c|")) { const [, k, pg] = id.split("|"), c = listaCat(x, k, +pg || 0); if (!c) return cardapio(); e.p = "itens"; return R({ t: `${c.s.t}: o que vai ser?`, l: { b: "Ver opções", sec: c.sec } }); }
  if (id.startsWith("g|")) { if (!x.aberto) return ola(); const l = todas().filter(y => y.g && y.g === id.slice(2)); return l.length ? tamanhos(l, 1) : cardapio("Esse item acabou agora há pouco. Tem estes aqui:"); }
  if (/^[ib]\|/.test(id)) { if (!x.aberto) return ola(); const it = todas().find(y => y.id === id); return it ? escolhe(it, e.p === "tam" && e.sel && e.sel.g === it.g ? e.sel.q : 1) : cardapio("Esse item acabou agora há pouco. Tem estes aqui:"); }

  if (!id && recebeu(raw, x)) return { ...R(!liga(x, "obrigado") ? null : { t: `Que bom${n1 ? ", " + n1 : ""}! Bom apetite, e obrigado por pedir no *${x.nomeLoja}*. 😊` }), entregue: x.ativo.id };

  /* respostas do passo em que o cliente está */
  if (e.p === "tam" && e.sel && t) { const l = todas().filter(y => y.g === e.sel.g), f = l.filter(y => nk(y.tn).includes(t)); if (f.length === 1) return escolhe(f[0], e.sel.q); if (l.length && !acha(x, t)) return tamanhos(l, e.sel.q); }
  if (e.p === "sabor" && e.sel && (id.startsWith("s|") || id.startsWith("s2|") || t)) { const s = e.sel, it = todas().find(y => y.id === s.id), E = it && it.esc[s.sab.length]; if (!it || !E) return cardapio("Esse item acabou agora há pouco. Tem estes aqui:");
    const a = Array.isArray(s.a) ? s.a.filter(o => E[1].includes(o)) : [], max = E[2] || 1, segue = l => { const n = [...s.sab, l.join(", ")]; return n.length < it.esc.length ? pede(it, n, s.q) : poe(it, n, s.q); };
    if (a.length && (id === "s2|" || /^(so|nao|n|nenhum|pronto|chega)\b/.test(t))) return segue(a);
    if (!id && !a.length && E[0] === "Opcionais" && /^(nenhum|nada|nao|n|nao quero|sem|pode ser sem|so isso)( (nenhum |os |o |as )?(opcional|opcionais|nada))?$/.test(t)) return segue(["nenhum"]);
    const livre = E[1].filter(o => !a.includes(o)), bt = id ? E[1].find(o => id === "s|" + o || id === "s2|" + o) : null;
    let nv = bt ? [bt] : []; if (!id) { { const d = (t.match(/^(?:a |o |numero |op )?(\d)$/) || [])[1]; nv = livre.filter(o => nk(o) === t || d && nk(o).endsWith(" " + d)); } if (!nv.length) nv = lidas([0, livre], t); if (!nv.length && t.length > 2) nv = livre.filter(o => nk(o).includes(t)).slice(0, 1); if (!nv.length && E[3]) { const p = livre.filter(o => t.length > 3 && nk(E[3][o]).includes(t)); if (p.length === 1) nv = p; } }
    if (nv.length) { const l = [...new Set([...a, ...nv])].slice(0, max); return l.length >= max || l.length >= E[1].length || !id && nv.length > 1 ? segue(l) : opcoes(it, s.sab, s.q, l); }
    if (id || !acha(x, t)) return opcoes(it, s.sab, s.q, a); }
  if (e.c.length) {
    if (id === "tirar" || /^(tirar?|remover?)\b/.test(t)) { const f = e.c.pop(); if (!e.c.length) return cardapio(`Tirei ${f.n}. Quer escolher outra coisa?`); e.p = "carrinho"; return R(fCarr(e, `Tirei ${f.n}.`)); }
    if (e.p === "carrinho" && /^\d{1,2}$/.test(t) && +t > 0) { e.c[e.c.length - 1].q = Math.min(50, +t); return R(fCarr(e, "Certo!")); }
    if (e.p === "carrinho" && /^(sem|com|bem|pouc\w|menos|capricha\w*|separad\w)\b/.test(t)) { e.obs = corta((e.obs ? e.obs + "; " : "") + raw, 140); return R(fCarr(e, "Anotei o recado para a cozinha.")); }
    if (id === "fechar" || /^(fechar|fecha|finalizar|so isso|e so|pronto|so|e isso|nao|nao obrigad[oa]|pode fechar)( (o )?pedido)?$/.test(t) && e.p === "carrinho") { if (!x.aberto) return ola(); e.p = "local"; return R(fLocal(x)); }
    if (temMapa(x) && (e.p === "local" || id.startsWith("l|"))) {
      if (id === "l|ret" || /\b(retir|busc|pegar)/.test(t)) { e.loc = { ret: 1, t: 0 }; delete e.end; delete e.gps; e.p = "pag"; return R(fPag(e, x)); }
      if (id === "l|mapa" || en.loc || t && /\b(entreg|leva|casa|delivery)/.test(t)) { e.loc = { z: 1, n: "", t: 0 }; e.p = "end"; delete e.end; delete e.gps; if (!en.loc) return R({ loc: 1, t: "A taxa sai pela distância. Toque em Enviar localização aqui embaixo e mande o ponto da entrega." }); }
      else return R(fLocal(x)); }
    if (e.p === "end" && e.loc && e.loc.z) {
      const pula = /^sem localizacao\b/.test(t);
      if (en.loc) { const f = faixa(x, en.loc); if (!f) return R({ t: "Esse ponto fica fora da nossa área de entrega. Você pode mandar outra localização ou retirar aqui na loja.", b: [B("l|ret", "Retirar na loja"), B("cancela", "Cancelar")] }); e.gps = en.loc; e.loc = { z: 1, n: "faixa " + f.km, t: f.t || 0, ...(f.t == null ? { ac: 1 } : {}) }; const k = contas(e, x);
        const tx = `Peguei a localização! Taxa de entrega: *${k.ac ? "a combinar" : k.t ? brl(k.t) : "grátis"}*.`; if (e.end) { e.p = "pag"; const p = fPag(e, x); return R({ ...p, t: tx + "\n\nComo você prefere pagar?" }); } return R({ t: tx + "\n\nAgora escreva a rua, o número da casa e um ponto de referência." }); }
      if (pula) { e.loc = { z: 1, n: "Sem localização", t: 0, ac: 1 }; e.semL = 1; if (e.end) { delete e.semL; e.p = "pag"; return R(fPag(e, x)); } return R({ t: "Sem problema, a loja combina a taxa com você. Escreva o bairro, a rua, o número da casa e um ponto de referência." }); }
      if (raw.length > 4 && (/\d|s\/n|sem numero/.test(t) || e.semN)) { e.end = corta(raw.replace(/\s*\n\s*/g, ", "), 160); delete e.semN; if (e.gps || e.semL) { delete e.semL; e.p = "pag"; return R(fPag(e, x)); } return R({ loc: 1, t: "Endereço anotado! Falta só a localização, para eu calcular a taxa. Toque em Enviar localização aqui embaixo.\n\nNão consegue enviar? Escreva: sem localização" }); }
      if (raw && !id) { e.semN = 1; return R({ t: "Faltou o número da casa. Manda a rua e o número? Se não tiver, escreva s/n." }); } return R({ loc: 1, t: "Toque em Enviar localização aqui embaixo e mande o ponto da entrega." }); }
    if (id.startsWith("lc|")) { e.p = "local"; const [, c, pg] = id.split("|"); return R(fBairros(x, c, +pg || 0)); }
    if (e.p === "local" || id.startsWith("l|")) { const bs = bairros(x), k = id.slice(2); let b = null;
      if (id === "l|ret" || /\b(retir\w*|busc\w*|pegar)\b/.test(t)) { e.loc = { ret: 1, t: 0 }; delete e.end; delete e.gps; e.p = "pag"; return R(fPag(e, x)); }
      if (id) b = bs.find(([n]) => n === k); else if (t) { const w = t.replace(/^(condominio|bairro|e|no|na|o|a|moro) /g, ""), cabe = bs.filter(([n]) => (" " + t + " ").includes(" " + nk(n) + " ")).sort((p, q) => q[0].length - p[0].length), parte = w.length > 3 ? bs.filter(([n]) => nk(n).includes(w)) : [];
        if (cabe.length) b = cabe[0]; else if (parte.length === 1) b = parte[0]; else if (parte.length) return R({ t: "Qual destes?", l: { b: "Escolher", sec: [{ t: "Onde entregar", r: parte.slice(0, 10).map(linhaB) }] } });
        else if (/^condominio\b/.test(t) && bs.some(y => y[2])) return R(fBairros(x, "c", 0)); else if (/\b(entreg\w*|leva\w*|casa|delivery|bairro)\b/.test(t) && bs.some(y => !y[2])) return R(fBairros(x, "b", 0)); }
      if (b) { e.loc = { n: b[0], t: b[1], ...(b[2] ? { c: 1 } : {}) }; delete e.gps; delete e.end; e.p = "end"; const tx = `${nomeB(b)}: ${b[1] ? "entrega de " + brl(b[1]) : "entrega grátis"}.`;
        return R(b[2] ? { t: `${tx}\n\nEscreva o bloco e o apartamento. Deixe a portaria liberada para o entregador.` } : { loc: 1, t: `${tx}\n\nPara o entregador achar a sua casa, toque em Enviar localização aqui embaixo.\n\nSe preferir, escreva a rua, o número e um ponto de referência.` }); }
      return R(fLocal(x, t && t.length > 3 ? "Não achei esse lugar na nossa lista de entrega. Escolha uma opção:" : "")); }
    if (e.p === "end") { if (en.loc) { e.gps = en.loc; return R({ t: `Peguei a localização! Agora escreva ${e.loc.c ? "o bloco e o apartamento" : "a rua, o número da casa e um ponto de referência"}.` }); }
      if (!id && (raw.length > 4 || e.loc.c && raw.length > 1) && (/\d|s\/n|sem numero/.test(t) || e.semN)) { e.end = corta(raw.replace(/\s*\n\s*/g, ", "), 160); delete e.semN; e.p = "pag"; return R(fPag(e, x)); }
      if (raw && !id) { e.semN = 1; return R({ t: e.loc.c ? "Faltou o número. Manda o bloco e o apartamento?" : "Faltou o número da casa. Manda a rua e o número? Se não tiver, escreva s/n." }); } }
    if (id === "mudapag" && e.loc) { e.p = "pag"; delete e.pag; return R({ ...fPag(e, x), t: "Sem problema. Como você prefere pagar?" }); }
    if (e.p === "pix") { if (/^(pagar no |quero |vou pagar (no|em|com) )?(cartao|debito|credito|dinheiro)\b/.test(t)) { e.p = "pag"; } else return R(fPix(e, x, "Ainda não recebi o comprovante. O pedido só vai para a loja depois dele.")); }
    if (en.loc && e.loc && e.loc.z && ["pag", "troco", "resumo", "pix"].includes(e.p)) { const f = faixa(x, en.loc); if (!f) return R({ t: "Esse ponto fica fora da nossa área de entrega. Mantive a localização anterior.", b: [B("mudapag", "Seguir o pedido"), B("cancela", "Cancelar")] }); e.gps = en.loc; e.loc = { z: 1, n: "faixa " + f.km, t: f.t || 0, ...(f.t == null ? { ac: 1 } : {}) }; if (e.p === "troco") delete e.troco; if (e.p !== "resumo" || !e.pag) { e.p = "pag"; const p = fPag(e, x); return R({ ...p, t: "Atualizei a localização e a taxa. Como você prefere pagar?" }); } return R(fResumo(e, x)); }
    if (en.loc && e.loc && !e.loc.ret && ["pag", "troco", "resumo", "pix"].includes(e.p)) { e.gps = en.loc; return R(e.p === "pix" ? fPix(e, x, "Guardei a localização. Falta só o Pix.") : e.p === "resumo" ? fResumo(e, x) : fPag(e, x)); }   /* mandou a localização mais tarde: vale também */
    if (e.p === "pag" || id.startsWith("p|")) { const l = pagsHoje(x), k = id.slice(2), f = l.find(p => p[0] === k || t && (t.includes(nk(p[0])) || t === "cartao" && p[0] === "Crédito")); if (!e.loc) { e.p = "local"; return R(fLocal(x)); }
      if (f) { e.pag = f[0]; delete e.troco; if (f[0] === "Dinheiro") { e.p = "troco"; return R({ t: `O total fica ${brl(contas(e, x).tot)}. Precisa de troco? Me diz a nota que você vai usar.`, b: [B("t|0", "Não preciso")] }); } e.p = "resumo"; return R(fResumo(e, x)); } if (e.p === "pag") return R(fPag(e, x)); }
    if (e.p === "troco") { const v0 = num(t), tot = contas(e, x).tot; if (id === "t|0" || /^(nao|sem troco|n)\b/.test(t)) { e.p = "resumo"; return R(fResumo(e, x)); } if (v0 > 0) { if (v0 < tot) return R({ t: `O total é ${brl(tot)}, então a nota precisa ser desse valor para cima. Qual vai ser?`, b: [B("t|0", "Não preciso")] }); if (v0 > tot) e.troco = v0; e.p = "resumo"; return R(fResumo(e, x)); } }
    if (id === "confirma" || e.p === "resumo" && /^(sim|confirm\w*|ok|certo|isso|pode|ta certo|tudo certo|s)\b/.test(t)) {
      if (!e.loc || !e.pag) { e.p = "local"; return R(fLocal(x)); } if (!x.aberto) return ola();
      const some = e.c.filter(i => !todas().some(y => y.n === i.n)); if (some.length) { e.c = e.c.filter(i => !some.includes(i)); return cardapio(`Acabou de esgotar: ${some.map(i => i.n).join(", ")}. Tirei do pedido. Quer trocar por outra coisa?`); }
      if (e.pag === "Pix" && !contas(e, x).ac) { e.p = "pix"; return R(fPix(e, x)); }   /* só vai para a loja depois do comprovante */
      return criaPedido(null); }
  }

  /* conversa solta */
  if (!t && !id) return ola();
  if (/^(obrigad\w*|valeu|vlw|brigad\w*|ok|blz|beleza|show|top|certo|amem)\b/.test(t) && t.length < 30 && (x.ativo || e.p === "fim")) return R({ t: "Eu que agradeço! 😊" });
  if (/\b(cade|status|demora\w*|falta muito|chegou|saiu|andamento)\b/.test(t) || /meu pedido/.test(t)) return x.ativo ? R({ t: `O seu pedido *#${x.ativo.num}* ${ST[x.ativo.status] || "está com a loja"}. Quando mudar, eu te aviso por aqui.` }) : R({ t: "Não achei pedido em aberto neste número. Quer fazer um agora?", b: [B("mais", "Pedir por aqui")] });
  if (/\b(endereco|onde fica|localizacao|onde voces)\b/.test(t)) return R({ t: `Ficamos em: ${(x.menu.config || {}).endereco}`, b: [B("mais", e.c.length ? "Seguir o pedido" : "Pedir por aqui")] });
  if (/\b(taxa|frete|entregam?|entrega)\b/.test(t) && !acha(x, t)) { if (temMapa(x)) { const v = x.menu.area.faixas.map(f => f.taxa).filter(y => y != null && y !== "").map(nf); return R({ t: `Entregamos, sim! A taxa sai pela distância${v.length ? `, de ${brl(Math.min(...v))} a ${brl(Math.max(...v))}` : ""}. No pedido, você manda a localização e eu já digo o valor.`, b: [B("mais", e.c.length ? "Seguir o pedido" : "Pedir por aqui")] }); } return R({ t: `Entregamos, sim:\n${bairros(x).map(b => `${nomeB(b)}: ${b[1] ? brl(b[1]) : "grátis"}`).join("\n")}`, b: [B("mais", e.c.length ? "Seguir o pedido" : "Pedir por aqui")] }); }
  if (/\b(pix|cartao|pagamento|dinheiro|pagar)\b/.test(t)) return R({ t: `Hoje dá pra pagar com ${pagsHoje(x).map(p => p[1].toLowerCase()).join(", ").replace(/, ([^,]*)$/, " ou $1")}.`, b: [B("mais", e.c.length ? "Seguir o pedido" : "Pedir por aqui")] });
  if (/^(oi+|ola|opa|e ai|bom dia|boa tarde|boa noite|hey|alo|tudo bem|oie)\b/.test(t) && t.split(" ").length < 5 && e.p !== "carrinho") return ola();
  const a = t && x.aberto && acha(x, t);
  if (a) { e.erros = 0; if (a.l.length === 1) return escolhe(a.l[0], a.q, t); if (a.l[0].g && a.l.every(y => y.g === a.l[0].g)) return tamanhos(a.l, a.q); { const r = junta(a.l).slice(0, 10); e.p = "itens"; return R({ t: "Tenho estes. Qual deles?", l: { b: "Escolher", sec: [{ t: "Opções", r }] } }); } }
  if (/pedido|pedir|fome|cardapio|marmita|almoco|quentinha/.test(t)) return ola();
  if (e.p === "carrinho" && raw.length > 2 && !/\?$/.test(raw)) { e.obs = corta((e.obs ? e.obs + "; " : "") + raw, 140); return R(fCarr(e, "Anotei o recado para a cozinha.")); }
  if (e.p === "inicio" && !(v.msgs || []).some(m => m.q === "r")) return ola();
  return naoSei() || (e.p === "resumo" ? R({ ...fResumo(e, x) }) : e.p === "carrinho" ? R(fCarr(e, "Essa eu não entendi. O seu pedido está assim:")) : R({ t: "Essa eu não entendi. Quer ver o cardápio?", b: [B("mais", "Ver o cardápio")] }));
}

/* ---------- a conversa inteira: guarda o que chegou e o que saiu ---------- */
const LIM = 60, HUM = 3 * 36e5, JANELA = 24 * 36e5;
const nova = (tel, nome) => ({ id: chave(tel), tel: String(tel).replace(/\D/g, ""), nome: nome || "", modo: "robo", espera: false, naoLidas: 0, em: 0, ultCli: 0, est: null, msgs: [] });
const guarda = (v, m) => { v.msgs = [...(v.msgs || []), m].slice(-LIM); v.em = m.em; };
const plano = (q, m, em) => ({ q, em, t: m.t || "", ...(m.b ? { b: m.b } : {}), ...(m.l ? { l: m.l } : {}), ...(m.loc ? { loc: 1 } : {}) });
function processa(v0, en, x) {
  const v = JSON.parse(JSON.stringify(v0)), out = [], em = x.agora; if (en.nome && !v.nome) v.nome = en.nome;
  if (v.modo === "humano" && em - (v.em || 0) > HUM) { v.modo = "robo"; v.espera = false; v.est = null; }
  if (v.est && em - (v.em || 0) > 6 * 36e5) v.est = null;   /* conversa velha: começa do zero */
  const rot = { audio: "🎤 Áudio", image: "📷 Foto", document: "📎 Arquivo", video: "🎬 Vídeo", sticker: "Figurinha" };
  guarda(v, { q: "c", em, t: en.midia ? rot[en.midia] || "📎 Arquivo" : en.loc ? "📍 Localização" : en.rotulo || en.t || "", ...(en.mid ? { mid: en.mid } : {}), ...(en.img ? { img: en.img } : {}) }); v.ultCli = em;
  /* botão "Já recebi" (cliente) ou "Marcar entregue" (motoboy). x.ped é o pedido do botão, lido na hora */
  const bt = /^(rec|ent)\|(.+)$/.exec(en.id || "");
  if (bt) { const p = x.ped, moto = bt[1] === "ent", dono = p && (moto ? !!x.moto && nk(p.entregador) === nk(x.moto) : chave(p.cliente && p.cliente.tel) === v.id), n = nome1(v.nome); let m = null, entregue = null;
    if (moto) v.moto = x.moto || v.moto;
    if (dono && p.modo === "entrega" && ["pronto", "saiu"].includes(p.status)) { entregue = { id: p.id, por: moto ? "motoboy" : "cliente" }; if (liga(x, "obrigado")) m = { t: moto ? `Anotado! Pedido *#${p.num}* entregue. 👍` : `Que bom${n ? ", " + n : ""}! Bom apetite, e obrigado por pedir no *${x.nomeLoja}*. 😊` }; }
    else if (dono && p.status === "cancelado") m = { t: `O pedido *#${p.num}* foi cancelado pela loja.` };
    else if (p && moto && !dono) m = { t: `O pedido *#${p.num}* não está mais com você.` };
    if (m) { out.push(m); guarda(v, plano("r", m, em + 1)); } return { v, out, entregue }; }   /* se já estava entregue, não gasta mensagem */
  /* motoboy da loja: o "oi" do começo do turno libera as entregas por 24 horas (regra da Meta). Não recebe cardápio. */
  if (x.moto) { v.moto = x.moto; v.modo = "robo"; v.espera = false; v.est = null; v.naoLidas = (v.naoLidas || 0) + 1; const velho = em - (v0.ultCli || 0) > 12 * 36e5, oi = /^(oi+|ola|opa|bom dia|boa tarde|boa noite|cheguei|e ai|fala)\b/.test(nk(en.t));
    if (velho || oi) { const m = { t: `Oi, ${nome1(x.moto) || "tudo bem"}! Você já está pronto para receber as entregas de hoje. 🛵\nEu mando cada uma por aqui, com o endereço e o total.` }; out.push(m); guarda(v, plano("r", m, em + 1)); }
    return { v, out }; }
  if (v.moto) { delete v.moto; v.est = null; }
  const comPix = !!v.est && v.est.p === "pix" && !!en.midia && en.midia !== "audio";   /* a loja está conversando, mas o comprovante chegou: o pedido segue */
  if (v.modo === "humano" && !comPix) { v.espera = true; v.naoLidas = (v.naoLidas || 0) + 1; return { v, out, entregue: recebeu(en.t, x) ? { id: x.ativo.id, por: "cliente" } : null }; }
  const r = responde(en, v, x); v.est = r.est; if (r.chama) v.modo = "humano"; if (r.chama || r.olha) { v.espera = true; v.naoLidas = (v.naoLidas || 0) + 1; }
  if (r.msg) { out.push(r.msg); guarda(v, plano("r", r.msg, em + 1)); }
  return { v, out, pedido: r.pedido || null, entregue: r.entregue ? { id: r.entregue, por: "cliente" } : null };
}
/* avisos automáticos: aceito, pronto (retirada), saiu para entrega e cancelado */
function aviso(p, st, link) { const n = nome1(p.cliente && p.cliente.nome), a = n ? n + ", o" : "O", seg = link && p.id ? `\n\nAcompanhe aqui: ${link}${link.includes("?") ? "&" : "?"}pedido=${p.id}` : "";
  if (st === "preparo") return `${n ? n + ", s" : "S"}eu pedido *#${p.num}* foi aceito e já vai para a cozinha! 🔥${p.modo === "entrega" ? " Eu aviso quando sair para entrega." : p.modo === "mesa" ? "" : " Eu aviso quando estiver pronto."}${seg}`;
  if (st === "saiu") return `${a} seu pedido *#${p.num}* saiu para entrega! 🛵${p.troco ? ` O entregador leva o troco para R$ ${p.troco}.` : ""} Quando chegar, toque em Já recebi.`;
  if (st === "pronto" && p.modo !== "entrega" && p.modo !== "mesa") return `${a} seu pedido *#${p.num}* está pronto. Pode vir buscar! 😊`;
  if (st === "pixnao") return `${n ? n + ", a" : "A"} loja ainda não encontrou o Pix do pedido *#${p.num}*. Confira no seu banco se ele foi concluído e para qual chave, e mande o comprovante de novo aqui.`;
  if (st === "cancelado") return `${a} seu pedido *#${p.num}* foi cancelado pela loja. Se quiser entender o motivo, é só responder aqui.`;
  return ""; }
/* botões que confirmam a entrega */
const botAviso = (p, st) => st === "saiu" && p.id ? [B("rec|" + p.id, "Já recebi")] : null, botEntrega = p => [B("ent|" + p.id, "Marcar entregue")];
/* a entrega, do jeito que o motoboy recebe */
function entrega(p, loja, max) { const e = p.end || {}, L = [`🛵 *ENTREGA · Pedido #${p.num}*`, loja, "", `*Cliente:* ${p.cliente.nome}`]; if (p.cliente.tel) L.push(`*Telefone:* ${p.cliente.tel}`);
  L.push("", `*Endereço:* ${e.rua || ""}${e.num ? ", nº " + e.num : ""}, ${e.bairro || ""}`); if (e.comp) L.push(`*Complemento:* ${e.comp}`); if (e.ref) L.push(`*Referência:* ${e.ref}`);
  L.push(e.loc ? `Localização do cliente: ${e.loc}` : `Abrir no mapa: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.rua || ""} ${e.num || ""}, ${e.bairro || ""}, Manaus`)}`);
  L.push("", "*Itens:*", ...p.itens.slice(0, max || 99).map(i => `${i.q}x ${i.n}${(i.det || []).filter(d => !/^Acompanha/.test(d)).length ? ` (${i.det.filter(d => !/^Acompanha/.test(d)).join(", ")})` : ""}`), ...(max && max < p.itens.length ? [`e mais ${p.itens.length - max}: veja na comanda`] : []), "", `*Total: ${brl(p.total)}*${p.taxaCombinar && !+p.taxa ? " + entrega a combinar" : ""}`, `*Pagamento:* ${p.pag}`);
  const tr = num(p.troco); if (tr > p.total) L.push(`*Levar de troco: ${brl(tr - p.total)}* (o cliente paga com ${brl(tr)})`); if (p.obs) L.push(`*Recado:* ${corta(p.obs, 140)}`); const t = L.join("\n"), q = max || p.itens.length; return t.length > 1000 && q > 1 ? entrega(p, loja, q - 1) : t; }   /* mensagem com botão: 1.024 letras no máximo */
const naJanela = (v, agora) => !!v && agora - (v.ultCli || 0) < JANELA;
g.ROBO = { responde, processa, aviso, entrega, botAviso, botEntrega, nova, guarda, plano, chave, telBR, nome1, brl, naJanela, linhas, SECOES, faixa };
})(typeof globalThis !== "undefined" ? globalThis : window);
