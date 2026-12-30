/* =====================================================================
   GESTÃO · Comercial D'Mãe   (sistema Lima Tech)
   Cardápio editável (sem planilha) + Fotos + Bairros e taxas + Mesas
   + Vendas no financeiro + Relatório do contador
   • Usa o mesmo banco (DB) do cardápio e do painel.
   • No cardápio (index.html): entrega as edições feitas pelo dono.
   • No painel (painel.html): cria as telas "Editar cardápio",
     "Bairros e taxas", "Financeiro" e "Contador / IR".
   ===================================================================== */
(function () {
"use strict";
const ID = LOJA_ID, ON = DB.modo === "online", DEMO = DB.modo === "demo", FIN_ID = "comercial-dmae";
/* cardápio, painel e financeiro usam a conexão padrão do Firebase (o mesmo login vale para o painel e o financeiro) */
const FS = ON ? (window.FBAPP || firebase.app()).firestore() : null, LJ = ON ? FS.collection("lojas").doc(ID) : null;
const FIN = ON ? FS.collection("financeiro").doc(FIN_ID).collection("registros") : null;
const lsG = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const lsRm = k => { try { localStorage.removeItem(k); } catch (e) {} };
const clone = o => JSON.parse(JSON.stringify(o == null ? {} : o));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- modo demonstração: guarda no navegador e avisa as outras abas ---------- */
const SUBS = {}; let BC = null;
try { BC = new BroadcastChannel("gestao_" + ID); BC.onmessage = e => avisa(e.data); } catch (e) {}
function avisa(k) { (SUBS[k] || []).forEach(f => f()); }
addEventListener("storage", e => { for (const k in SUBS) if (e.key === "demo_" + k + "_" + ID) avisa(k); });
function dSub(k, d, cb) { const f = () => cb(lsG("demo_" + k + "_" + ID, d)); (SUBS[k] = SUBS[k] || new Set()).add(f); setTimeout(f, 0); return () => SUBS[k].delete(f); }
function dSet(k, v) { const ok = lsS("demo_" + k + "_" + ID, v); BC && BC.postMessage(k); avisa(k); if (!ok) throw new Error("Sem espaço neste navegador para salvar (fotos muito grandes?)."); }
const semServidor = () => { throw new Error("Sem conexão com o servidor. Verifique a internet e recarregue a página."); };

/* ---------- banco ---------- */
const lerMenu = d => { if (!d || !d.json) return null; try { const m = JSON.parse(d.json); m._em = d.atualizado || 0; return m; } catch (e) { return null; } };
const API = {
  /* cardápio inteiro num documento (lojas/{loja}/config/cardapio = { json, atualizado }) */
  ouvirCardapio(cb) {
    const c = lsG("cache_cardapio_" + ID, null); if (c) setTimeout(() => cb(c), 0);
    const f = d => { const m = lerMenu(d); if (m) lsS("cache_cardapio_" + ID, m); else lsRm("cache_cardapio_" + ID); cb(m || {}); };
    if (ON) return LJ.collection("config").doc("cardapio").onSnapshot(s => f(s.exists ? s.data() : null), e => console.warn(e));
    if (DEMO) return dSub("cardapio", null, f); return () => {};
  },
  async salvarCardapio(m) {
    const x = { ...m }; delete x._em; const d = { json: JSON.stringify(x), atualizado: Date.now() };
    if (ON) return LJ.collection("config").doc("cardapio").set(d);
    if (DEMO) return dSet("cardapio", d); semServidor();
  },
  ouvirFotos(cb) {
    const c = lsG("cache_fotos_" + ID, null); if (c) setTimeout(() => cb(c), 0);
    const f = o => { if (!lsS("cache_fotos_" + ID, o)) lsRm("cache_fotos_" + ID); cb(o); };
    if (ON) return LJ.collection("config").where("tipo", "==", "foto").onSnapshot(q => { const o = {}; q.forEach(d => o[d.id] = d.data().img); f(o); }, e => console.warn(e));
    if (DEMO) return dSub("fotos", {}, f); return () => {};
  },
  async salvarFoto(id, img) {
    if (ON) return LJ.collection("config").doc(id).set({ tipo: "foto", img, em: Date.now() });
    if (DEMO) { const o = lsG("demo_fotos_" + ID, {}); o[id] = img; return dSet("fotos", o); } semServidor();
  },
  async apagarFoto(id) {
    if (!id || !/^foto_/.test(id)) return;
    if (ON) return LJ.collection("config").doc(id).delete();
    if (DEMO) { const o = lsG("demo_fotos_" + ID, {}); delete o[id]; dSet("fotos", o); }
  },
  /* mesas do salão (lojas/{loja}/config/mesas = { lista:["1","2",…] }) · null = nunca salvo (usa o padrão) */
  ouvirMesas(cb) {
    if (ON) return LJ.collection("config").doc("mesas").onSnapshot(s => cb(s.exists && Array.isArray(s.data().lista) ? s.data().lista.map(String) : null), () => cb(null));
    if (DEMO) return dSub("mesas", null, cb); cb(null); return () => {};
  },
  async salvarMesas(l) {
    const lista = l.map(String);
    if (ON) return LJ.collection("config").doc("mesas").set({ lista, atualizado: Date.now() });
    if (DEMO) return dSet("mesas", lista); semServidor();
  },
  /* financeiro (o mesmo do financeiro.html: financeiro/comercial-dmae/registros) */
  ouvirRegistros(cb) {
    /* só receitas, despesas e contas (o estoque fica na mesma coleção, mas não entra no relatório) */
    const soFin = l => (l || []).filter(r => r && r.tipo !== "estoque");
    if (ON) return FIN.onSnapshot(q => cb(soFin(q.docs.filter(d => /^[a-zA-Z0-9]{20}$/.test(d.id)).map(d => ({ ...d.data(), id: d.id })))), e => { console.warn(e); cb(null, e); });
    if (DEMO) return dSub("fin_registros", [], l => cb(soFin(l))); cb(null); return () => {};
  },
  async pedidos(a, b) {
    let l;
    if (ON) { const q = await LJ.collection("pedidos").where("dia", ">=", a).where("dia", "<=", b).get(); l = q.docs.map(d => d.data()); }
    else l = lsG("demo_pedidos_" + ID, []).filter(p => p.dia >= a && p.dia <= b);
    return l.filter(p => !p.alteraDe && !p.alteracaoDe);
  }
};

/* ---------- venda concluída → receita no financeiro (sem duplicar) ---------- */
const pagCurto = s => String(s || "").replace(/\s*\(.*\)\s*$/, "").trim();
const FP_NOME = { "Crédito": "Cartão de crédito", "Débito": "Cartão de débito" };
async function idReceita(chave) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(chave));
  return Array.from(new Uint8Array(h).slice(0, 10), b => b.toString(16).padStart(2, "0")).join("");
}
async function existeReg(id) {
  if (ON) return (await FIN.doc(id).get()).exists;
  return lsG("demo_fin_registros_" + ID, []).some(r => r.id === id);
}
async function gravaReg(id, reg) {
  if (ON) return FIN.doc(id).set(reg);
  if (DEMO) { const a = lsG("demo_fin_registros_" + ID, []); a.push({ ...reg, id }); dSet("fin_registros", a); return; }
  semServidor();
}
async function lancaReceita(p) {
  if (!p || !p.id || p.status === "cancelado" || !(+p.total > 0) || (!ON && !DEMO)) return 0;
  const proj = (typeof FIREBASE_CONFIG !== "undefined" && FIREBASE_CONFIG && FIREBASE_CONFIG.projectId) || "demo";
  const base = `AGC/${proj}/${ID}/${p.id}`, idUnico = await idReceita(base);
  if (await existeReg(idUnico)) return 0; /* já lançada (inclusive Pix confirmado no painel antigo) */
  const pg = Array.isArray(p.pagamentos) ? p.pagamentos : [], soma = pg.reduce((a, x) => a + (+x.v || 0), 0);
  let partes;
  if (pg.length && Math.abs(soma - p.total) < 0.02) { const g = {}; pg.forEach(x => { const k = FP_NOME[x.fp] || x.fp || "Outros"; g[k] = (g[k] || 0) + (+x.v || 0); }); partes = Object.entries(g).map(([c, v]) => ({ c, v: Math.round(v * 100) / 100 })); }
  else partes = [{ c: pagCurto(p.pag) || "Outros", v: Math.round(p.total * 100) / 100 }];
  const unico = partes.length === 1, data = p.dia || hojeISO(); let n = 0;
  /* taxa de entrega: sai do valor da venda e entra separada, na categoria "Taxa de entrega" (a soma continua igual ao total do pedido) */
  const taxa = p.modo === "entrega" ? Math.round(Math.min(+p.taxa || 0, p.total) * 100) / 100 : 0;
  if (taxa > 0) {
    const idTx = await idReceita(base + "/taxa-entrega");
    if (!await existeReg(idTx)) { await gravaReg(idTx, { tipo: "receita", descricao: `Taxa de entrega · Pedido #${String(p.num).slice(0, 80)}`, valor: taxa, categoria: "Taxa de entrega", data }); n++; }
    let falta = taxa; partes.sort((a, b) => b.v - a.v).forEach(x => { const t = Math.min(x.v, falta); x.v = Math.round((x.v - t) * 100) / 100; falta = Math.round((falta - t) * 100) / 100; });
  }
  for (const x of partes) {
    if (!(x.v > 0)) continue;
    const id = unico ? idUnico : await idReceita(base + "/" + x.c);
    if (!unico && await existeReg(id)) continue;
    await gravaReg(id, { tipo: "receita", descricao: `Venda SGE · Pedido #${String(p.num).slice(0, 80)}${unico ? "" : " · " + x.c}`, valor: x.v, categoria: x.c.slice(0, 60), data });
    n++;
  }
  return n;
}

window.EDICOES = { api: API, ouvirCardapio: API.ouvirCardapio, ouvirFotos: API.ouvirFotos, ouvirMesas: API.ouvirMesas, lancaReceita };

/* =====================================================================
   PAINEL DO DONO
   ===================================================================== */
if (!document.getElementById("sb") || typeof mostra !== "function") return;

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const R = v => (Number(v) < -0.004 ? "− " : "") + "R$ " + Math.abs(Number(v || 0)).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const R2 = v => Number(v || 0).toFixed(2).replace(".", ",");
const num = s => { s = String(s ?? "").trim().replace(/[^\d,.-]/g, ""); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); const n = parseFloat(s); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hoje = () => hojeISO();
const fimMes = ym => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const dBR = iso => iso ? iso.split("-").reverse().join("/") : "";
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = ym => { const [y, m] = ym.split("-"); return MESES[+m - 1] + " de " + y; };
const semAc = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const lista = s => String(s || "").split(/[,\n]/).map(x => x.trim()).filter(Boolean);
function aviso(t, ms) { const e = $("#gToast"); e.textContent = t; e.classList.add("on"); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove("on"), ms || 2400); }
const erroTxt = e => { const c = (e && (e.code || e.message)) || ""; return /permission/i.test(c) ? "O banco recusou a gravação (permissão). Confira as regras do Firestore para esta loja." : (e && e.message) || "Não foi possível salvar."; };

/* ---------- estilos das telas novas ---------- */
const css = document.createElement("style");
css.textContent = `
.gv{display:none}
.gk{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:4px 0 14px}
.gk div{padding:13px 15px;border-radius:16px;background:var(--cbg,var(--pn));border:1px solid var(--ln2,var(--ln))}
.gk small{display:block;font-size:12px;font-weight:700;color:var(--mu)}.gk b{display:block;font-size:21px;font-weight:800;margin-top:2px;font-variant-numeric:tabular-nums}
.gk .pos b{color:#22c55e}.gk .neg b{color:#ef4444}
.gcard{padding:14px 16px;border-radius:16px;background:var(--cbg,var(--pn));border:1px solid var(--ln2,var(--ln));margin-bottom:14px}
.gcard h4{font-size:14.5px;margin-bottom:10px;color:var(--tx)}
.ggrid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px}.ggrid .gcard{margin-bottom:0}
.gbar{display:grid;grid-template-columns:140px 1fr 100px;gap:10px;align-items:center;font-size:13px;margin:7px 0}
.gbar i{display:block;height:10px;border-radius:6px;background:var(--y);min-width:2px}.gbar.r i{background:#ef4444}
.gbar span:last-child{text-align:right;font-weight:800;font-variant-numeric:tabular-nums}
.gtb{width:100%;border-collapse:collapse;font-size:13px}.gtb th{text-align:left;color:var(--mu);font-weight:700;padding:6px 8px;border-bottom:1px solid var(--ln2,var(--ln))}
.gtb td{padding:8px;border-bottom:1px solid var(--ln2,var(--ln));vertical-align:middle}.gtb td.v,.gtb th.v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.gtb .neg{color:#ef4444}.gtb .pos{color:#22c55e}
.gx{padding:7px 10px;border-radius:10px;border:1px solid var(--ln2,var(--ln));font-size:12.5px;font-weight:700;background:var(--cbg2,transparent);color:var(--tx)}
.gx:hover{border-color:var(--y)}.gx.rm{color:#ef4444}
.gvz{color:var(--mu);font-size:13px;padding:6px 0}
.gir{display:flex;align-items:center;gap:12px;padding:10px 14px;border-top:1px solid var(--ln2,var(--ln))}
.gir .ft{width:56px;height:56px;border-radius:12px;object-fit:cover;flex:none;background:rgba(255,255,255,.06);display:grid;place-items:center;font-size:24px}
.gir .nm{flex:1;min-width:0}.gir .nm b{display:block;font-size:14.5px}.gir .nm small{display:block;color:var(--mu);font-size:12.5px;margin-top:2px;line-height:1.4}
.gir.off{opacity:.5}.gtag{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:800;background:rgba(212,170,92,.18);color:var(--y2);vertical-align:middle}
.gtag.oc{background:rgba(239,68,68,.18);color:#f87171}
.gbt{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
#gMdl .bx{width:min(600px,100%);max-height:92vh;overflow:auto}
.gfm label{display:block;font-size:12.5px;font-weight:800;color:var(--mu);margin:12px 0 5px}
.gfm input:not([type=checkbox]):not([type=file]),.gfm textarea,.gfm select,#gCard .ih input,#gCont input,#gCont select,#gBair input:not([type=checkbox]){width:100%;padding:11px 12px;border-radius:12px;border:1px solid var(--ln2,var(--ln));background:var(--mbg,#110505);color:var(--tx);font:inherit;font-size:14.5px}
#gCard .ih input,#gCont .ih input,#gCont .ih select{width:auto;flex:1 1 180px}
.gfm textarea{resize:vertical;min-height:64px}
.gfoto{display:flex;gap:14px;align-items:center}.gfoto .pv{width:110px;height:110px;border-radius:16px;object-fit:cover;flex:none;background:rgba(255,255,255,.06);display:grid;place-items:center;font-size:40px}
.gfoto .bt{display:flex;flex-direction:column;gap:6px;align-items:flex-start}.gfoto small{color:var(--mu);font-size:12px}
.gseg{display:inline-flex;padding:3px;border-radius:12px;border:1px solid var(--ln2,var(--ln));gap:3px}.gseg button{padding:8px 12px;border-radius:9px;font-weight:800;font-size:13px;color:var(--mu)}.gseg button.on{background:var(--y);color:#1a1205}
.grw{display:grid;gap:8px;margin-bottom:8px;align-items:center}
.grw.t3{grid-template-columns:1.3fr 110px 1.3fr 34px}.grw.b3{grid-template-columns:1.4fr 100px 1.4fr 34px}.grw.a3{grid-template-columns:1fr 1.6fr auto 34px}.grw.l2{grid-template-columns:1fr 120px 34px}
.gpz{padding:12px;border-radius:14px;border:1px solid var(--ln2,var(--ln));margin-bottom:10px}
.gpz .top2{display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap}.gpz .top2 input:not([type=checkbox]){flex:1 1 200px;width:auto!important}
.gfb{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}.gfb .big{flex:1 1 200px;width:auto}
.gck{display:flex!important;align-items:center;gap:8px;font-size:13.5px;font-weight:700;color:var(--tx)!important;margin:0!important;white-space:nowrap}.gck input{width:18px;height:18px;accent-color:#16a34a}
.gerr{color:#f87171;font-size:13px;font-weight:700;margin-top:10px;min-height:16px}
.gdica{font-size:12.5px;color:var(--mu);line-height:1.5;margin-top:6px}
.gsum{display:flex;flex-wrap:wrap;gap:6px;padding:10px 14px;border-top:1px solid var(--ln2,var(--ln));font-size:13px;color:var(--mu)}.gsum span{padding:4px 9px;border-radius:999px;background:var(--cbg2,rgba(255,255,255,.05));border:1px solid var(--ln2,var(--ln))}
#gfFrame{display:block;width:100%;height:calc(100vh - 120px);min-height:620px;border:0;border-radius:16px;background:#0d0705}
#gToast{position:fixed;left:50%;bottom:22px;z-index:95;transform:translate(-50%,160%);padding:12px 18px;border-radius:14px;background:#16a34a;color:#fff;font-weight:800;font-size:14px;transition:transform .3s;box-shadow:0 10px 24px rgba(0,0,0,.3);max-width:92vw}
#gToast.on{transform:translate(-50%,0)}
@media(max-width:700px){.ggrid{grid-template-columns:1fr}.gbar{grid-template-columns:100px 1fr 86px}.gfoto .pv{width:90px;height:90px}
 .grw.t3,.grw.b3{grid-template-columns:1fr 90px 34px}.grw.t3 .x3,.grw.b3 .x3{grid-column:1/3}.grw.a3{grid-template-columns:1fr 34px}.grw.a3>*:nth-child(2),.grw.a3>*:nth-child(3){grid-column:1/2}
 .gir{flex-wrap:wrap}.gir .gbt{flex:1 1 100%}#gfFrame{height:calc(100vh - 90px)}}
`;
document.head.appendChild(css);

/* ---------- menu e telas ---------- */
/* os botões do menu ficam no painel.html */
$(".mn").insertAdjacentHTML("beforeend", `
<section id="gCard" class="vw gv">
  <div class="ih"><input id="gcBusca" placeholder="Buscar prato ou bebida" aria-label="Buscar no cardápio"><button class="tb vm" id="gcNovo">Adicionar prato</button><button class="tb" id="gcItens">Itens do dia<b id="gcNi"></b></button><button class="tb" id="gcPromo">Promoções do dia</button><button class="tb" id="gcBeb">Bebidas</button><button class="tb" id="gcSob">Sobremesas</button><button class="tb" id="gcExt">Acompanhamentos e extras</button></div>
  <div class="inf"><b>Disponível</b> ou <b>Esgotado</b> muda na hora no cardápio de todos os clientes. Em <b>Editar</b> você troca nome, descrição, preço e <b>foto</b>. <b>Ocultar</b> tira o prato do cardápio até você mostrar de novo. Para esgotar bebidas, sabores e acompanhamentos, use <b>Itens do dia</b>.</div>
  <div id="gcLista"><div class="vazio">Carregando cardápio…</div></div>
</section>
<section id="gLoja" class="gv">
  <div class="lja"><button class="btb" id="gbBair"><span><b>Bairros, condomínios e taxas</b><small>Onde a loja entrega e o valor de cada lugar</small></span><em aria-hidden="true">➜</em></button>
  <button class="btb b2" id="gcPag"><span><b>Pagamento e Pix</b><small>Formas de pagamento aceitas hoje e a chave Pix</small></span><em aria-hidden="true">➜</em></button></div>
  <div id="glCorpo" class="gfm"><div class="vazio">Carregando…</div></div>
</section>
<section id="gBair" class="vw gv">
  <div class="ih"><button class="tb" id="gbVolta">← Dados da loja</button></div>
  <div class="inf">Estes são os locais de entrega que aparecem para o cliente no cardápio, com a taxa de cada um. Cada grupo vira uma lista (ex.: <b>Condomínios</b>, <b>Bairro Lago Azul</b>). Em grupos marcados como <b>Condomínio</b>, o cliente informa bloco e apartamento. Taxa <b>0</b> = entrega grátis.</div>
  <div id="gbLista"><div class="vazio">Carregando…</div></div>
  <div class="gfb"><button class="tb" id="gbGrupo">Novo grupo</button><button class="big" id="gbSalva">Salvar bairros e taxas</button></div>
  <div class="gerr" id="gbErr"></div>
</section>
<section id="gFin" class="vw gv">
  <div class="inf">As <b>vendas entram sozinhas</b> no financeiro quando o pedido é concluído no painel (entregue, retirado ou mesa liberada), separadas pela forma de pagamento. Aqui você lança o resto (compras, gás, salários, aluguel e contas), controla o <b>estoque</b>, vê o ranking dos <b>mais vendidos</b> e a <b>carteira de cada funcionário</b>.</div>
  <iframe id="gfFrame" title="Financeiro"></iframe>
</section>
<section id="gCont" class="vw gv">
  <div class="ih"><select id="gtTipo" aria-label="Tipo de relatório"><option value="mes">Relatório do mês</option><option value="ano">Relatório do ano (imposto de renda)</option></select><input type="month" id="gtMes" aria-label="Mês"><select id="gtAno" aria-label="Ano" style="display:none"></select></div>
  <div class="ih"><button class="tb" id="gtPdf">Gerar PDF para o contador</button><button class="tb" id="gtCsv">Baixar planilha (Excel)</button></div>
  <div class="inf">Escolha o mês (ou o ano, para a declaração), confira o resumo e envie o <b>PDF</b> ou a <b>planilha</b> para o seu contador. No PDF, escolha <b>Salvar como PDF</b> na janela de impressão. Os números vêm do <b>Financeiro</b> (receitas, despesas e contas) e dos <b>pedidos</b> do sistema. É um relatório gerencial: não substitui nota fiscal.</div>
  <div id="gtPrev"><div class="vazio">Carregando…</div></div>
</section>
<div id="gMdl" class="mdl"><div class="bx"><div class="mh"><h3 id="gMt"></h3><button class="xx" data-gx aria-label="Fechar">✕</button></div><div id="gMb" class="gfm"></div></div></div>
<div id="gToast" role="status"></div>`);

const VIEWS = { gcard: ["gCard", "gbCard", "Editar cardápio"], gloja: ["gLoja", "gbLoja", "Dados da loja"], gbair: ["gBair", "gbLoja", "Bairros, condomínios e taxas"], gfin: ["gFin", "gbFin", "Financeiro"], gcont: ["gCont", "gbCont", "Contador / IR"] };
const M0 = mostra;
mostra = function (v) {
  const g = VIEWS[v]; M0(g ? "__g" : v);
  Object.entries(VIEWS).forEach(([k, [s]]) => { $("#" + s).style.display = k === v ? "block" : "none"; });
  ["gbCard", "gbLoja", "gbFin", "gbCont"].forEach(b => $("#" + b).classList.toggle("on", !!g && g[1] === b));
  if (g) { VIEW = v; $("#vt").textContent = g[2]; ABRE[v](); }
};
[["gbCard", "gcard"], ["gbLoja", "gloja"], ["gbBair", "gbair"], ["gbVolta", "gloja"], ["gbFin", "gfin"], ["gbCont", "gcont"], ["gcItens", "itens"]].forEach(([b, v]) => { $("#" + b).onclick = () => mostra(v); });
const abreM = (t, h) => { $("#gMt").textContent = t; $("#gMb").innerHTML = h; $("#gMdl").classList.add("on"); $("#gMdl .bx").scrollTop = 0; };
const fechaM = () => $("#gMdl").classList.remove("on");
$("#gMdl").addEventListener("click", e => { if (e.target.id === "gMdl" || e.target.closest("[data-gx]")) fechaM(); });

/* =====================================================================
   CARDÁPIO (o cardápio inteiro agora é do painel; a planilha foi desligada)
   ===================================================================== */
let M = null, SALVO = false, BASE = null, IMGS = {}, FT = {}, PRONTO = false, baseP = null;
const SEC = [["dia", "Pratos do dia"], ["esp", "Especiais"], ["fds", "Fim de semana"]];
const secNome = s => (SEC.find(x => x[0] === s) || [, s])[1];
const naoPronto = () => { if (PRONTO) return false; alert("Aguarde um instante: o cardápio ainda está carregando. Se demorar, confira a internet e recarregue a página."); return true; };

/* lê o cardápio padrão e as fotos que já vêm no cardápio (abrindo o index.html escondido) */
function carregaBase() {
  if (baseP) return baseP;
  baseP = new Promise((ok, er) => {
    const f = document.createElement("iframe");
    f.src = "index.html?base=1"; f.style.cssText = "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;border:0;left:-9px;top:-9px"; f.setAttribute("aria-hidden", "true"); f.tabIndex = -1;
    let n = 0; const tenta = () => {
      try { const w = f.contentWindow; if (w && w.MENU_BASE) { BASE = clone(w.MENU_BASE); IMGS = w.MENU_IMG || {}; f.remove(); ok(BASE); return; } } catch (e) { f.remove(); er(e); return; }
      if (++n > 120) { f.remove(); er(new Error("tempo")); return; } setTimeout(tenta, 150);
    };
    f.onload = tenta; document.body.appendChild(f);
  });
  baseP.catch(() => { baseP = null; });
  return baseP;
}
function usaMenu(m, salvo) { M = m; SALVO = salvo; PRONTO = true; montaCatalogo(); if (VIEW === "gcard") desenhaCard(); if (VIEW === "gbair") abreBair(true); if (VIEW === "gloja" && !(document.activeElement && document.activeElement.closest("#glCorpo"))) abreLoja(); }
API.ouvirCardapio(m => {
  if (m && Array.isArray(m.pratos) && m.pratos.length) { usaMenu(m, true); return; }
  if (SALVO && M) return; /* cache antigo: ignora */
  carregaBase().then(b => { if (!SALVO) usaMenu(clone(b), false); }).catch(e => { console.warn(e); if (VIEW === "gcard") $("#gcLista").innerHTML = `<div class="vazio">Não consegui abrir o cardápio para editar. Abra o painel pelo endereço do site (https://…/painel.html), não pelo arquivo do computador.</div>`; });
});
API.ouvirFotos(f => { FT = f || {}; if (VIEW === "gcard") desenhaCard(); });
const fotoSrc = k => FT[k] || IMGS[k] || (/^https:\/\//i.test(String(k || "")) ? k : "");
const fotoHtml = (k, cls) => { const s = fotoSrc(k); return s ? `<img class="${cls}" src="${esc(s)}" alt="" loading="lazy">` : `<span class="${cls}">🍽️</span>`; };
const precoTxt = p => Array.isArray(p.tam) && p.tam.length ? p.tam.map(t => `${t[0]} ${R(t[1])}`).join(" · ") : R(p.p);

/* "Itens do dia" e a busca do "Editar pedido" usam o cardápio atual */
function montaCatalogo() {
  if (!M || typeof CATALOGO === "undefined") return;
  const L = [];
  SEC.forEach(([s, t]) => (M.pratos || []).filter(p => p.s === s && !p.oculto).forEach(p => {
    const tm = Array.isArray(p.tam) && p.tam.length ? p.tam : [["", p.p]];
    L.push({ cat: t, nome: p.n, preco: tm.map(x => R2(x[1])).join(" / "), tams: tm.map(x => x[0]), key: "Pratos|" + p.n, planilha: true });
  }));
  const grp = (gs, K) => (gs || []).forEach(([g, its]) => (its || []).forEach(x => {
    L.push({ cat: (K === "Bebidas" ? "Bebidas · " : "Sobremesas · ") + g, nome: x[0], preco: R2(x[1]), key: K + "|" + x[0], planilha: true });
    (x[2] || []).forEach(f => L.push({ cat: "Sabores · " + x[0], nome: f, preco: "", key: "Sabores|" + x[0] + "|" + f, planilha: true, venda: false }));
  }));
  grp(M.bebidas, "Bebidas"); grp(M.sobremesas, "Sobremesas");
  (M.acomp || []).forEach(a => L.push({ cat: "Acompanhamentos", nome: a.nome + (a.itens ? " · " + a.itens : ""), preco: "", key: "Acompanhamentos|" + a.nome, planilha: true, venda: false }));
  (M.opcionais || []).forEach(x => L.push({ cat: "Opcionais", nome: x, preco: "", key: "Opcionais|" + x, planilha: true, venda: false }));
  (M.porcoes || []).forEach(x => L.push({ cat: "Porções extras", nome: x[0], preco: "", key: "Porcoes|" + x[0], planilha: true, venda: false }));
  CATALOGO.itens.splice(0, CATALOGO.itens.length, ...L);
  if (typeof CAT !== "undefined" && (CAT.length || VIEW === "itens")) { CAT = CATALOGO.itens; if (VIEW === "itens") desenhaItens(); }
  if (typeof desenhaRes === "function") desenhaRes();
}
async function salvaMenu(novo, msg) {
  if (naoPronto()) return false;
  try { await API.salvarCardapio(novo); usaMenu(novo, true); msg && aviso(msg); return true; }
  catch (e) { console.warn(e); alert(erroTxt(e)); return false; }
}

/* ---------- lista do cardápio ---------- */
async function abreCard() { if (!M) $("#gcLista").innerHTML = `<div class="vazio">Carregando cardápio…</div>`; carregaBase().then(() => { if (VIEW === "gcard") desenhaCard(); }).catch(() => {}); desenhaCard(); }
const bDisp = key => { const off = !!OFFP[key]; return `<button class="dsp${off ? "" : " lig"}" data-tg="${esc(key)}" aria-pressed="${!off}"><u class="chv"><s></s></u>${off ? "Esgotado" : "Disponível"}</button>`; };
window.redesenhaCard = () => { const n = Object.keys(OFFP).filter(k => OFFP[k]).length; $("#gcNi").textContent = n ? n + (n > 1 ? " esgotados" : " esgotado") : ""; if (VIEW === "gcard") desenhaCard(); };
function desenhaCard() {
  if (!M) return;
  const q = semAc($("#gcBusca").value.trim()), ok = t => !q || semAc(t).includes(q);
  let h = SEC.map(([s, tit]) => {
    const l = (M.pratos || []).map((p, i) => ({ p, i })).filter(x => x.p.s === s && (ok(x.p.n) || ok(x.p.d)));
    if (!l.length && q) return "";
    return `<div class="grp"><h3>${esc(tit)}<small>${l.length} prato(s)</small></h3>${l.map(({ p, i }) => `<div class="gir${p.oculto ? " off" : ""}">${fotoHtml(p.img, "ft")}<div class="nm"><b>${esc(p.n)}${p.oculto ? `<span class="gtag oc">oculto</span>` : ""}${p.tag ? `<span class="gtag">${esc(p.tag)}</span>` : ""}</b><small>${esc(precoTxt(p))}${p.d ? " · " + esc(p.d) : ""}</small></div>
      <div class="gbt">${p.oculto ? "" : bDisp("Pratos|" + p.n)}<button class="gx" data-gpe="${i}">Editar</button><button class="gx" data-gpo="${i}">${p.oculto ? "Mostrar" : "Ocultar"}</button></div></div>`).join("") || `<div class="gir"><div class="nm"><small>Nenhum prato aqui. Toque em Novo prato.</small></div></div>`}</div>`;
  }).join("");
  const grpTxt = (gs, K, tit, bt) => { const its = (gs || []).flatMap(([g, l]) => (l || []).map(x => ({ g, x }))).filter(({ g, x }) => ok(x[0]) || ok(g)); if (!its.length && q) return "";
    return `<div class="grp"><h3>${tit}<small>${its.length} item(ns)</small></h3><div class="gsum">${its.map(({ x }) => `<span>${esc(x[0])} · ${R(x[1])}${x[2] && x[2].length ? " · " + esc(x[2].join(", ")) : ""}</span>`).join("") || "Nenhum item."}</div><div class="gir"><div class="nm"><small>Grupos: ${esc((gs || []).map(g => g[0]).join(" · ") || "—")}</small></div><div class="gbt"><button class="gx" id="${bt}">Editar ${tit.toLowerCase().replace(/^\W+/, "")}</button></div></div></div>`; };
  h += grpTxt(M.bebidas, "Bebidas", "🥤 Bebidas", "gcBeb2") + grpTxt(M.sobremesas, "Sobremesas", "🍮 Sobremesas", "gcSob2");
  if (!q) h += `<div class="grp"><h3>🍚 Acompanhamentos e extras</h3><div class="gsum">${(M.acomp || []).map(a => `<span><b>${esc(a.nome)}</b>: ${esc(a.itens)}${a.fds ? " (só fim de semana)" : ""}</span>`).join("")}<span>Opcionais: ${esc((M.opcionais || []).join(", ") || "—")}</span><span>Porções: ${esc((M.porcoes || []).map(x => x[0]).join(", ") || "—")} · ${esc((M.valoresPorcao || []).map(R).join(" / "))}</span></div><div class="gir"><div class="nm"><small>Opção 1/2 dos pratos do dia, opcionais grátis e porções extras.</small></div><div class="gbt"><button class="gx" id="gcExt2">Editar</button></div></div></div>`;
  if (!q) h = grpPromo() + h;
  $("#gcLista").innerHTML = h || `<div class="vazio">Nada encontrado.</div>`;
}
$("#gcBusca").oninput = desenhaCard;

/* ---------- fotos: reduz no próprio celular antes de salvar ---------- */
function reduzFoto(file) {
  return new Promise((ok, er) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const tenta = (Mx, q) => { const s = Math.min(1, Mx / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
        const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
        let d = c.toDataURL("image/webp", q); if (!d.startsWith("data:image/webp")) d = c.toDataURL("image/jpeg", q); return d; };
      let d = tenta(720, .76); if (d.length > 200000) d = tenta(560, .68); if (d.length > 200000) d = tenta(440, .6);
      URL.revokeObjectURL(u); ok(d);
    };
    im.onerror = () => { URL.revokeObjectURL(u); er(new Error("Não consegui abrir essa imagem. Tente uma foto JPG ou PNG.")); };
    im.src = u;
  });
}

/* ---------- formulário de prato ---------- */
/* o mesmo formulário serve para prato do dia, especial, fim de semana e promoção: todas as opções do cardápio em qualquer um */
let FP = null;
const modo12 = p => { const e = p.esc12; if (Array.isArray(e)) return ["alguns", e]; const k = semAc(String(e || "").trim()); if (!k) return [p.s === "dia" ? "todos" : "nao", []]; if (["nao", "n"].includes(k)) return ["nao", []]; if (["sim", "s", "x", "todas", "todos"].includes(k)) return ["todos", []]; return ["alguns", lista(e)]; };
function formPrato(i, s0) {
  if (naoPronto()) return;
  const p = i >= 0 ? clone(M.pratos[i]) : { s: s0 || "dia", n: "", d: "", p: "", img: "", esc12: "SIM" }, temT = Array.isArray(p.tam) && p.tam.length;
  let [e12, quais] = modo12(p); if (e12 === "alguns" && !temT) e12 = "nao"; quais = quais.map(semAc);
  const opc = +p.opc || 0, opcU = p.opcU === undefined ? 2 : +p.opcU || 0;
  FP = { i, p, fotoNova: "", removeFoto: false, modo: temT ? "tam" : "un", tam: temT ? p.tam.map(t => [t[0], t[1], t[2] || "", quais.includes(semAc(t[0]))]) : [["", "", ""], ["", "", ""]],
    e12, o1: e12 === "nao" ? opc : opcU, o2: opc, ac: [p.fixo, p.extra].map(x => String(x || "").trim()).filter(Boolean).join(", "), so1: p.fixoSo !== undefined };
  FP.por = p.por === undefined ? (e12 === "nao" ? FP.o1 : Math.max(FP.o1, FP.o2)) > 0 : !!p.por;
  /* opções (1, 2…) marcadas neste prato; sem "acs" salvo = todas */
  const tem = Array.isArray(p.acs) && (M.acomp || []).some(a => p.acs.map(semAc).includes(semAc(a.nome)));
  FP.ops = (M.acomp || []).map(a => e12 !== "nao" && (!tem || p.acs.map(semAc).includes(semAc(a.nome))));
  desenhaFP();
}
function leFP() {
  if (!$("#gpN")) return; const p = FP.p;
  p.s = $("#gpS").value; p.n = $("#gpN").value; p.d = $("#gpD").value; p.tag = $("#gpT").value; if ($("#gpDe")) p.de = $("#gpDe").value;
  if ($("#gpP")) p.p = $("#gpP").value; if ($("#gpTam")) FP.tam = $$("#gpTam .grw").map((r, k) => { const c = r.querySelector(".k12 input"); return [r.querySelector(".t1").value, r.querySelector(".t2").value, r.querySelector(".x3").value, c ? c.checked : !!(FP.tam[k] || [])[3]]; });
  const antes = FP.e12; FP.o1 = +$("#gpO").value; FP.ops = $$("#gMb .gpOp").map(x => x.checked); FP.e12 = !FP.ops.some(Boolean) ? "nao" : $("#gpE12") ? $("#gpE12").value : "todos"; if ($("#gpO2")) FP.o2 = +$("#gpO2").value; FP.por = $("#gpPor").checked; FP.ac = $("#gpA").value; if ($("#gpSo")) FP.so1 = $("#gpSo").checked;
  if (antes === "nao" && FP.e12 !== "nao" && !FP.o1) { FP.o1 = 2; FP.por = true; }   /* ligou as opções: já vem completo, igual aos pratos do dia */
}
function desenhaFP() {
  const p = FP.p, src = FP.fotoNova || (!FP.removeFoto && fotoSrc(p.img)) || "", tams = FP.modo === "tam"; if (!tams && FP.e12 === "alguns") FP.e12 = "todos"; const al = FP.e12 === "alguns";
  const qtd = (id, v) => `<select id="${id}">${[0, 1, 2, 3, 4].map(n => `<option value="${n}"${+v === n ? " selected" : ""}>${n ? n === 1 ? "Escolhe 1" : "Escolhe até " + n : "Não mostrar"}</option>`).join("")}</select>`;
  abreM(p.s === "promo" ? (FP.i >= 0 ? "Editar promoção" : "Nova promoção do dia") : FP.i >= 0 ? "Editar prato" : "Adicionar prato", `
    ${p.s === "promo" ? `<div class="gdica" style="margin:0 0 10px">A promoção aparece <b>no topo do cardápio</b>, em destaque, com a faixa vermelha <b>PROMOÇÃO DO DIA</b>. O cliente pede igual a um prato normal.</div>` : ""}
    <div class="gfoto">${src ? `<img class="pv" src="${esc(src)}" alt="">` : `<span class="pv">🍽️</span>`}
      <div class="bt"><label class="tb vm" style="cursor:pointer">${src ? "Trocar foto" : "Colocar foto"}<input type="file" accept="image/*" id="gfFile" hidden></label>${src ? `<button class="tb" id="gfRm">Remover foto</button>` : ""}<small>Pode tirar a foto na hora com o celular. Ela é reduzida sozinha.</small></div></div>
    <label for="gpS">Onde aparece no cardápio</label><select id="gpS">${(p.s === "promo" ? [["promo", "Promoção do dia"], ...SEC] : SEC).map(([s, t]) => `<option value="${s}"${s === p.s ? " selected" : ""}>${t}${s === "fds" ? " (sábado, domingo e feriados)" : ""}</option>`).join("")}</select>
    <label for="gpN">Nome do prato</label><input id="gpN" value="${esc(p.n)}" maxlength="80" placeholder="Ex.: Frango Frito">
    <label for="gpD">Descrição (opcional)</label><textarea id="gpD" maxlength="300" placeholder="Ex.: Frango frito sequinho, com limão">${esc(p.d || "")}</textarea>
    <label for="gpT">Selo na foto (opcional)</label><input id="gpT" value="${esc(p.tag || "")}" maxlength="30" placeholder="Ex.: Serve até 3">
    <label>Preço</label><div class="gseg"><button type="button" data-pm="un" class="${tams ? "" : "on"}">Preço único</button><button type="button" data-pm="tam" class="${tams ? "on" : ""}">Vários tamanhos</button></div>
    ${!tams ? `<div style="margin-top:8px;max-width:180px"><input id="gpP" inputmode="decimal" aria-label="Preço" value="${p.p || p.p === 0 ? esc(typeof p.p === "number" ? R2(p.p) : p.p) : ""}" placeholder="0,00"></div>`
      : `<div id="gpTam" style="margin-top:8px">${FP.tam.map((t, k) => `<div class="grw t3"><input class="t1" value="${esc(t[0])}" placeholder="Tamanho (ex.: Serve 1 pessoa)"><input class="t2" inputmode="decimal" value="${t[1] === "" ? "" : esc(typeof t[1] === "number" ? R2(t[1]) : t[1])}" placeholder="0,00"><input class="x3" value="${esc(t[2] || "")}" placeholder="Acompanha só neste tamanho (opcional)"><button type="button" class="gx rm" data-gtr="${k}" aria-label="Tirar tamanho">✕</button>${al ? `<label class="gck k12"><input type="checkbox"${t[3] ? " checked" : ""}> Neste tamanho o cliente escolhe Opção 1 ou 2</label>` : ""}</div>`).join("")}</div><button type="button" class="gx" id="gpMaisT">Outro tamanho</button>`}
    ${p.s === "promo" ? `<label for="gpDe">Preço normal, sem a promoção (opcional, aparece riscado)</label><div style="max-width:180px"><input id="gpDe" inputmode="decimal" value="${p.de || p.de === 0 ? esc(typeof p.de === "number" ? R2(p.de) : p.de) : ""}" placeholder="0,00"></div>` : ""}
    <div class="gcx"><h4>O que o cliente marca neste prato</h4>
      <label>Acompanhamento (o cliente escolhe 1)</label>${(M.acomp || []).map((a, k) => `<label class="gop${FP.ops[k] ? " on" : ""}"><input type="checkbox" class="gpOp"${FP.ops[k] ? " checked" : ""}><span><b>${esc(a.nome)}</b><small>${esc(a.itens)}${a.fds ? " · só sábado, domingo e feriado" : ""}</small></span></label>`).join("")}
      <div class="gdica">${FP.e12 === "nao" ? "Nenhuma marcada: o cliente não escolhe acompanhamento neste prato." : p.s !== "fds" && (M.acomp || []).every((a, k) => !FP.ops[k] || a.fds) ? "<b>Atenção:</b> só ficou marcada opção de fim de semana. Nos outros dias o cliente não consegue pedir este prato." : "Desmarque a opção que não vale para este prato."}</div>
      ${tams && FP.e12 !== "nao" ? `<label for="gpE12">Em quais tamanhos</label><select id="gpE12">${[["todos", "Em todos os tamanhos"], ["alguns", "Só em alguns tamanhos (marque acima)"]].map(([v, t]) => `<option value="${v}"${FP.e12 === v ? " selected" : ""}>${t}</option>`).join("")}</select>` : ""}
      <label for="gpO">Opcionais grátis${al ? " nos tamanhos marcados acima" : ""}</label>${qtd("gpO", FP.o1)}
      ${al ? `<label for="gpO2">Opcionais grátis nos outros tamanhos</label>${qtd("gpO2", FP.o2)}` : ""}
      <div class="gdica">${esc((M.opcionais || []).join(", ") || "Nenhum opcional cadastrado")}</div>
      <label class="gck"><input type="checkbox" id="gpPor"${FP.por ? " checked" : ""}> Oferecer porções extras pagas</label>
      <div class="gdica">${esc((M.porcoes || []).map(x => x[0]).join(", ") || "Nenhuma porção cadastrada")} · ${esc((M.valoresPorcao || []).map(R).join(" / "))}</div>
      <label for="gpA">Já vem junto no prato (separe por vírgula)</label><input id="gpA" value="${esc(FP.ac)}" placeholder="Ex.: Arroz, Feijão, Farofa, Limão">
      ${tams ? `<label class="gck"><input type="checkbox" id="gpSo"${FP.so1 ? " checked" : ""}> Vem junto só no primeiro tamanho</label>` : ""}
      <div class="gdica">Para mudar os nomes e os itens dessas opções, use <b>Acompanhamentos e extras</b>. A observação do cliente aparece em todos os pratos.</div></div>
    <div class="gerr" id="gfErr"></div>
    <div class="gfb"><button class="big" id="gpSalva">Salvar no cardápio</button>${FP.i >= 0 ? `<button class="tb" id="gpDel" style="color:var(--vet)">Excluir prato</button>` : ""}</div>`);
}
async function salvaPrato() {
  if (naoPronto()) return; leFP();
  const f = FP, p = f.p, err = t => { $("#gfErr").textContent = t; };
  const n = String(p.n || "").trim(); if (!n) return err("Escreva o nome do prato.");
  if ((M.pratos || []).some((x, k) => k !== f.i && semAc(x.n) === semAc(n))) return err("Já existe um prato com esse nome. Use um nome diferente.");
  const novo = { s: p.s, n, d: String(p.d || "").trim(), img: p.img || "" };
  if (String(p.tag || "").trim()) novo.tag = String(p.tag).trim();
  if (p.s === "promo" && String(p.de || "").trim()) { const de = num(p.de); if (!(de > 0)) return err("Confira o preço normal (ex.: 30,00) ou deixe em branco."); novo.de = de; }
  let e12 = f.e12, marc = [];
  if (f.modo === "un") { const v = num(p.p); if (!(v > 0)) return err("Confira o preço (ex.: 25,00)."); novo.p = v; }
  else {
    const usa = f.tam.filter(x => String(x[0]).trim() || String(x[1]).trim()), t = usa.map(x => { const r = [String(x[0]).trim(), num(x[1])]; if (String(x[2] || "").trim()) r.push(String(x[2]).trim()); return r; });
    if (!t.length) return err("Coloque pelo menos um tamanho com preço.");
    if (t.some(x => !x[0])) return err("Dê um nome para cada tamanho (ex.: Serve 1 pessoa).");
    if (t.some(x => !(x[1] > 0))) return err("Confira os preços dos tamanhos (ex.: 35,00).");
    novo.tam = t; marc = t.filter((x, k) => usa[k][3]).map(x => x[0]);
    if (e12 === "alguns") { if (!marc.length) return err("Marque em quais tamanhos o cliente escolhe Opção 1 ou 2."); if (marc.length === t.length) e12 = "todos"; }
  }
  if (e12 === "nao") { if (p.s === "dia") novo.esc12 = "NÃO"; if (f.o1) novo.opc = f.o1; }
  else { if (e12 === "alguns") { novo.esc12 = marc; if (f.o2) novo.opc = f.o2; } else if (p.s !== "dia") novo.esc12 = "SIM"; if (f.o1 !== 2) novo.opcU = f.o1; if (!f.ops.every(Boolean)) novo.acs = (M.acomp || []).filter((x, k) => f.ops[k]).map(x => x.nome); }
  if (f.por !== ((e12 === "alguns" ? Math.max(f.o1, f.o2) : f.o1) > 0)) novo.por = f.por; else if (p.por !== undefined && e12 === "alguns") novo.por = f.por;
  const a = String(f.ac || "").trim();
  if (p.s === "dia" && e12 === "todos" && !(f.so1 && novo.tam)) { if (a) novo.extra = a; } else { if (a || p.s !== "dia") novo.fixo = a; if (f.so1 && novo.tam) novo.fixoSo = 0; }
  if (f.i >= 0 && M.pratos[f.i].oculto) novo.oculto = true;
  const b = $("#gpSalva"); b.disabled = true; b.textContent = "Salvando…";
  try {
    const antiga = f.i >= 0 ? M.pratos[f.i].img : "";
    if (f.fotoNova) { const id = "foto_" + uid(); await API.salvarFoto(id, f.fotoNova); novo.img = id; }
    else if (f.removeFoto) novo.img = "";
    const m = clone(M); if (f.i >= 0) m.pratos[f.i] = novo; else m.pratos.push(novo);
    if (f.i >= 0 && Array.isArray(m.promos)) m.promos.forEach(x => { if (x.n === M.pratos[f.i].n) x.n = novo.n; });   /* renomeou: a promoção acompanha */
    if (await salvaMenu(m, "Prato salvo: o cardápio dos clientes já mudou")) { fechaM(); if (antiga && antiga !== novo.img) API.apagarFoto(antiga).catch(() => {}); return; }
  } catch (e) { console.warn(e); err(erroTxt(e)); }
  b.disabled = false; b.textContent = "Salvar no cardápio";
}
/* ---------- bebidas e sobremesas (grupos → itens com preço e sabores) ---------- */
let GF = null;
function abreGrupos(k) { if (naoPronto()) return; GF = { k, gs: clone(M[k] || []).map(([g, its]) => [g, (its || []).map(x => [x[0], x[1], (x[2] || []).join(", ")])]) }; desenhaGF(); }
function leGF() { if (!$("#gMb .gpz")) return; GF.gs = $$("#gMb .gpz").map(b => [b.querySelector(".gg").value, [...b.querySelectorAll(".grw")].map(r => [r.querySelector(".t1").value, r.querySelector(".t2").value, r.querySelector(".x3").value])]); }
function desenhaGF() {
  const beb = GF.k === "bebidas";
  abreM(beb ? "🥤 Bebidas" : "🍮 Sobremesas", `<p class="mp">Cada grupo é um bloco no cardápio (ex.: ${beb ? "Refrigerantes 1 L, Lata, Sucos" : "Doces da casa"}). Em <b>sabores</b>, separe por vírgula: o cliente escolhe um.</p>
    ${GF.gs.map(([g, its], gi) => `<div class="gpz"><div class="top2"><input class="gg" value="${esc(g)}" placeholder="Nome do grupo"><button type="button" class="gx rm" data-ggdel="${gi}">Tirar grupo</button></div>
      ${its.map((x, ii) => `<div class="grw b3"><input class="t1" value="${esc(x[0])}" placeholder="Nome (ex.: Coca-Cola 1 L)"><input class="t2" inputmode="decimal" value="${x[1] === "" ? "" : esc(typeof x[1] === "number" ? R2(x[1]) : x[1])}" placeholder="0,00"><input class="x3" value="${esc(x[2])}" placeholder="Sabores (opcional)"><button type="button" class="gx rm" data-gidel="${gi}|${ii}" aria-label="Tirar item">✕</button></div>`).join("")}
      <button type="button" class="gx" data-giadd="${gi}">Item neste grupo</button></div>`).join("")}
    <button type="button" class="gx" id="ggAdd">Novo grupo</button>
    <div class="gerr" id="gfErr"></div><div class="gfb"><button class="big" id="ggSalva">Salvar ${beb ? "bebidas" : "sobremesas"}</button></div>`);
}
async function salvaGF() {
  leGF(); const err = t => { $("#gfErr").textContent = t; }, out = [];
  for (const [g, its] of GF.gs) {
    const l = its.filter(x => String(x[0]).trim() || String(x[1]).trim());
    if (!l.length) continue; if (!String(g).trim()) return err("Dê um nome para cada grupo.");
    const it = [];
    for (const x of l) { const n = String(x[0]).trim(), v = num(x[1]); if (!n) return err("Tem item sem nome no grupo " + g + "."); if (!(v > 0)) return err(`Confira o preço de "${n}".`); const fl = lista(x[2]); it.push(fl.length ? [n, v, fl] : [n, v]); }
    out.push([String(g).trim(), it]);
  }
  const m = clone(M); m[GF.k] = out; if (await salvaMenu(m, "Salvo: o cardápio dos clientes já mudou")) fechaM();
}

/* ---------- acompanhamentos, opcionais e porções ---------- */
let EX = null;
function abreExtras() { if (naoPronto()) return; EX = { acomp: clone(M.acomp || []) }; desenhaEX(); }
function leEX() { if (!$("#exAc")) return; EX.acomp = $$("#exAc .grw").map(r => ({ nome: r.querySelector(".t1").value, itens: r.querySelector(".t2").value, fds: r.querySelector(".t3").checked })); EX.op = $("#exOp").value; EX.po = $("#exPo").value; EX.pv = $("#exPv").value; }
function desenhaEX() {
  const op = EX.op != null ? EX.op : (M.opcionais || []).join("\n"), po = EX.po != null ? EX.po : (M.porcoes || []).map(x => x[0]).join("\n"), pv = EX.pv != null ? EX.pv : (M.valoresPorcao || []).map(R2).join("; ");
  abreM("🍚 Acompanhamentos e extras", `<p class="mp">Vale para os <b>pratos do dia</b> (e para os especiais que pedem opcionais).</p>
    <label>Acompanhamentos (o cliente escolhe 1)</label><div id="exAc">${EX.acomp.map((a, i) => `<div class="grw a3"><input class="t1" value="${esc(a.nome)}" placeholder="Ex.: Opção 1"><input class="t2" value="${esc(a.itens)}" placeholder="Ex.: Arroz, feijão e macarrão"><label class="gck"><input type="checkbox" class="t3"${a.fds ? " checked" : ""}> Só fim de semana</label><button type="button" class="gx rm" data-exdel="${i}" aria-label="Tirar">✕</button></div>`).join("")}</div>
    <button type="button" class="gx" id="exAdd">Outro acompanhamento</button>
    <label for="exOp">Opcionais grátis (o cliente escolhe até 2) · um por linha</label><textarea id="exOp" rows="4">${esc(op)}</textarea>
    <label for="exPo">Porções extras (pagas) · uma por linha</label><textarea id="exPo" rows="3">${esc(po)}</textarea>
    <label for="exPv">Valores que o cliente pode escolher para a porção (separe por ponto e vírgula)</label><input id="exPv" value="${esc(pv)}" placeholder="5,00; 10,00; 15,00; 20,00">
    <div class="gerr" id="gfErr"></div><div class="gfb"><button class="big" id="exSalva">Salvar</button></div>`);
}
async function salvaEX() {
  leEX(); const err = t => { $("#gfErr").textContent = t; };
  const ac = EX.acomp.map(a => ({ nome: String(a.nome).trim(), itens: String(a.itens).trim(), fds: !!a.fds })).filter(a => a.nome || a.itens);
  if (!ac.length) return err("Deixe pelo menos um acompanhamento (ex.: Opção 1).");
  if (ac.some(a => !a.nome)) return err("Dê um nome para cada acompanhamento (ex.: Opção 1).");
  const pv = String(EX.pv).split(/[;\/]/).map(num).filter(v => v > 0);
  if (!pv.length) return err("Coloque pelo menos um valor para as porções (ex.: 5,00).");
  const ic = n => /banana/i.test(n) ? "🍌" : /batata/i.test(n) ? "🍟" : /ovo/i.test(n) ? "🍳" : "🍽️";
  const m = clone(M); if (ac.length === (M.acomp || []).length) (m.pratos || []).forEach(p => { if (Array.isArray(p.acs)) p.acs = p.acs.map(n => { const k = M.acomp.findIndex(a => semAc(a.nome) === semAc(n)); return k >= 0 ? ac[k].nome : n; }); });   /* mudou o nome da opção: os pratos acompanham */
  m.acomp = ac; m.opcionais = lista(EX.op); m.porcoes = lista(EX.po).map(n => [n, ic(n)]); m.valoresPorcao = pv;
  if (await salvaMenu(m, "Acompanhamentos e extras salvos")) fechaM();
}

/* ---------- dados da loja ---------- */
function abreLoja() {
  if (!M) { carregaBase().catch(() => {}); return; } const c = M.config || {};
  $("#glCorpo").innerHTML = `<div class="lj">
    <div class="gcard"><h4>Contato e endereço</h4>
      <label for="glZap">WhatsApp que recebe os pedidos (com DDD)</label><input id="glZap" inputmode="tel" value="${esc(String(c.whatsapp || "").replace(/^55/, ""))}" placeholder="92 9 0000-0000">
      <label for="glEnd">Endereço (aparece no topo do cardápio)</label><input id="glEnd" value="${esc(c.endereco || "")}">
      <label for="glAv">Aviso no topo do cardápio (opcional)</label><input id="glAv" value="${esc(c.aviso || "")}" maxlength="160" placeholder="Ex.: Hoje tem feijoada!"></div>
    <div class="gcard"><h4>Maquininha e fim de semana</h4>
      <div class="grw" style="grid-template-columns:1fr 1fr"><div><label for="glTd">Taxa do débito (%)</label><input id="glTd" inputmode="decimal" value="${esc(R2(c.taxaDebito ?? 2))}"></div><div><label for="glTc">Taxa do crédito (%)</label><input id="glTc" inputmode="decimal" value="${esc(R2(c.taxaCredito ?? 5))}"></div></div><div class="gdica">Taxa cobrada do cliente. Use 0 para não cobrar.</div>
      <label for="glFds">Cardápio de fim de semana</label><select id="glFds">${[["AUTO", "Automático: sábado, domingo e feriados"], ["SIM", "Liberar hoje (ex.: feriado que não está na lista)"], ["NÃO", "Não liberar hoje"]].map(([v, t]) => `<option value="${v}"${String(c.feriado_hoje || "AUTO").toUpperCase() === v ? " selected" : ""}>${t}</option>`).join("")}</select></div></div>
    <div class="gerr" id="glErr"></div><div class="gfb"><button class="big" id="glSalva" style="max-width:340px">Salvar dados da loja</button></div>`;
}
async function salvaLoja() {
  const err = t => { $("#glErr").textContent = t; }; err(""); if (naoPronto()) return;
  let z = $("#glZap").value.replace(/\D/g, ""); if (z.length === 10 || z.length === 11) z = "55" + z;
  if (!/^55\d{10,11}$/.test(z)) return err("Confira o WhatsApp: DDD e número (ex.: 92 9 8601-4944).");
  const td = num($("#glTd").value), tc = num($("#glTc").value);
  if (!(td >= 0) || !(tc >= 0) || td > 20 || tc > 20) return err("Confira as taxas da maquininha (entre 0 e 20%).");
  const m = clone(M); m.config = { ...(m.config || {}), whatsapp: z, endereco: $("#glEnd").value.trim() || (m.config || {}).endereco || "", aviso: $("#glAv").value.trim(), taxaDebito: td, taxaCredito: tc, feriado_hoje: $("#glFds").value };
  await salvaMenu(m, "Dados da loja salvos: o cardápio já mudou");
}
/* usados pelo botão WhatsApp e pelo resumo do dia */
EDICOES.zapLoja = () => ((M && M.config) || {}).whatsapp || "";
EDICOES.salvaZap = async z => { if (naoPronto()) return false; const m = clone(M); m.config = { ...(m.config || {}), whatsapp: z }; return salvaMenu(m, "WhatsApp da loja salvo"); };
/* robô do WhatsApp (zap.js) e mensagens automáticas (tela WhatsApp) */
EDICOES.menu = () => M;
EDICOES.zapCfg = () => ((M && M.config) || {}).zap || {};
EDICOES.salvaZapCfg = async (z, msg) => { if (naoPronto()) return false; const m = clone(M); m.config = { ...(m.config || {}), zap: { ...((m.config || {}).zap || {}), ...z } }; return salvaMenu(m, msg); };
EDICOES.fotoDe = n => { const s = semAc(n), p = M && ((M.pratos || []).find(x => semAc(x.n) === s) || (M.pratos || []).find(x => s.startsWith(semAc(x.n)))); return p ? fotoSrc(p.img) : ""; };
/* ---------- promoções do dia: um prato que já está no cardápio, com preço de promoção ---------- */
let PF2 = null;
const pratoDe = n => (M.pratos || []).find(p => p.n === n && p.s !== "promo");
const tamsDe = p => Array.isArray(p.tam) && p.tam.length ? p.tam : [["", p.p]];
const promoTxt = (x, p) => p ? tamsDe(p).map((t, i) => { const v = (x.precos || [])[i]; return (t[0] ? esc(t[0]) + " " : "") + (v > 0 ? `<s>${R(t[1])}</s> → <b>${R(v)}</b>` : R(t[1])); }).join(" · ") : "";
function grpPromo() {
  const PR = M.promos || [], leg = (M.pratos || []).map((p, i) => ({ p, i })).filter(x => x.p.s === "promo");
  return `<div class="grp"><h3>🔥 Promoções do dia<small>${PR.length + leg.length} em promoção</small></h3>${PR.map((x, k) => { const p = pratoDe(x.n);
    return `<div class="gir${!p || p.oculto ? " off" : ""}">${fotoHtml(p && p.img, "ft")}<div class="nm"><b>${esc(x.n)}<span class="gtag" style="background:#b91c1c;color:#fff">promoção</span>${!p ? `<span class="gtag oc">o prato saiu do cardápio</span>` : p.oculto ? `<span class="gtag oc">prato oculto</span>` : ""}</b><small>${promoTxt(x, p)}</small></div>
      <div class="gbt"><button class="gx" data-gpre="${k}">Editar</button><button class="gx" data-gprd="${k}">Tirar da promoção</button></div></div>`; }).join("")}${leg.map(({ p, i }) => `<div class="gir${p.oculto ? " off" : ""}">${fotoHtml(p.img, "ft")}<div class="nm"><b>${esc(p.n)}${p.oculto ? `<span class="gtag oc">oculto</span>` : ""}</b><small>${esc(precoTxt(p))}</small></div><div class="gbt"><button class="gx" data-gpe="${i}">Editar</button><button class="gx" data-gpo="${i}">${p.oculto ? "Mostrar" : "Ocultar"}</button></div></div>`).join("")}
    <div class="gir"><div class="nm"><small>${PR.length + leg.length ? "" : "Nenhum prato em promoção agora. "}Escolha um prato que já está no cardápio e coloque o preço da promoção: ele aparece no topo do cardápio com a faixa vermelha <b>PROMOÇÃO DO DIA</b> e o preço normal riscado.</small></div><div class="gbt"><button class="gx" id="gcPromo2">Colocar prato em promoção</button></div></div></div>`;
}
function abrePromo(k) { if (naoPronto()) return; PF2 = { k, x: k >= 0 ? clone(M.promos[k]) : { n: "", precos: [] } }; desenhaPromo(); }
function lePromo() { if (!$("#gyVals")) return; PF2.x.precos = $$("#gyVals .t2").map(i => i.value); }
function desenhaPromo() {
  const x = PF2.x, p = pratoDe(x.n), em = (M.promos || []).map(y => y.n);
  const opts = SEC.map(([s, t]) => { const l = (M.pratos || []).filter(q => q.s === s && !q.oculto); return l.length ? `<optgroup label="${esc(t)}">${l.map(q => `<option value="${esc(q.n)}"${q.n === x.n ? " selected" : ""}>${esc(q.n)} — ${esc(precoTxt(q))}${q.n !== x.n && em.includes(q.n) ? " (já em promoção)" : ""}</option>`).join("")}</optgroup>` : ""; }).join("");
  abreM(PF2.k >= 0 ? "🔥 Editar promoção" : "🔥 Promoção do dia", `<div class="gdica" style="margin:0 0 6px">Escolha um prato que <b>já está no cardápio</b> e coloque o preço da promoção. Ele aparece <b>no topo do cardápio</b>, com a faixa vermelha <b>PROMOÇÃO DO DIA</b> e o preço normal riscado.</div>
    <label for="gyPr">Prato</label><select id="gyPr"><option value="">Escolha o prato…</option>${opts}</select>
    ${p ? `<div class="gfoto" style="margin-top:12px">${fotoHtml(p.img, "pv")}<div class="bt"><b>${esc(p.n)}</b><small>Preço normal: ${esc(precoTxt(p))}</small></div></div>
      <label>Preço da promoção${tamsDe(p).length > 1 ? " <em style='font-weight:600'>(em cada tamanho · deixe em branco para manter o preço normal)</em>" : ""}</label>
      <div id="gyVals">${tamsDe(p).map((t, i) => { const v = (x.precos || [])[i]; return `<div class="grw" style="grid-template-columns:1fr 150px;align-items:center"><span>${esc(t[0] || "Preço da promoção")} <small style="opacity:.7">(normal ${R(t[1])})</small></span><input class="t2" inputmode="decimal" value="${v === "" || v == null ? "" : esc(typeof v === "number" ? R2(v) : v)}" placeholder="0,00"></div>`; }).join("")}</div>` : ""}
    <div class="gerr" id="gfErr"></div><div class="gfb"><button class="big" id="gySalvaPr">Salvar promoção</button>${PF2.k >= 0 ? `<button class="tb" id="gyTiraPr" style="color:#ef4444">Tirar da promoção</button>` : ""}</div>`);
}
async function salvaPromo() {
  lePromo(); const err = t => { $("#gfErr").textContent = t; }, x = PF2.x, p = pratoDe(x.n);
  if (!p) return err("Escolha o prato que vai entrar na promoção.");
  const tams = tamsDe(p), precos = tams.map((t, i) => { const v = String((x.precos || [])[i] ?? "").trim(); return v === "" ? null : num(v); });
  if (precos.every(v => v === null)) return err("Coloque o preço da promoção (ex.: 19,90).");
  if (precos.some(v => v !== null && !(v > 0))) return err("Confira o preço da promoção (ex.: 19,90).");
  if (precos.some((v, i) => v !== null && v >= tams[i][1])) return err("O preço da promoção precisa ser menor que o preço normal.");
  const lista = clone(M.promos || []);
  if (lista.some((y, k) => k !== PF2.k && y.n === p.n)) return err("Esse prato já está em promoção. Feche e toque em Editar nele.");
  const novo = { n: p.n, precos }; if (PF2.k >= 0) lista[PF2.k] = novo; else lista.push(novo);
  const b = $("#gySalvaPr"); b.disabled = true;
  const m = clone(M); m.promos = lista; if (await salvaMenu(m, "🔥 Promoção salva: já aparece no topo do cardápio")) fechaM(); else b.disabled = false;
}
async function tiraPromo(k) {
  const x = (M.promos || [])[k]; if (!x || !confirm(`Tirar "${x.n}" da promoção do dia?\n\nO prato continua no cardápio com o preço normal.`)) return;
  const m = clone(M); m.promos.splice(k, 1); if (await salvaMenu(m, "Promoção retirada: o prato voltou ao preço normal")) fechaM();
}

/* ---------- pagamento e Pix (o que o cliente pode escolher hoje) ---------- */
const PAGS_TODAS = [["Pix", "💠 Pix"], ["Débito", "💳 Cartão de débito"], ["Crédito", "💳 Cartão de crédito"], ["Dinheiro", "💵 Dinheiro"]];
async function abrePag() {
  if (naoPronto()) return; const c = M.config || {};
  if (!c.pix && !BASE) { try { await carregaBase(); } catch (e) { } }
  const px = c.pix || (BASE && BASE.config && BASE.config.pix) || {}, on = Array.isArray(c.pags) && c.pags.length ? c.pags : PAGS_TODAS.map(x => x[0]);
  abreM("💳 Pagamento e Pix", `<p class="mp">Marque as formas de pagamento que o cliente pode escolher <b>hoje</b> no cardápio. O que ficar desmarcado some na hora do cardápio, em todos os celulares.</p>
    <div style="display:grid;gap:8px">${PAGS_TODAS.map(([v, t]) => `<label class="gck" style="display:flex;align-items:center;gap:10px;padding:12px 14px;border:1px solid rgba(127,127,127,.35);border-radius:12px;font-weight:800;font-size:15px;cursor:pointer"><input type="checkbox" class="gyP" value="${v}" style="width:22px;height:22px"${on.includes(v) ? " checked" : ""}> ${t}</label>`).join("")}</div>
    <label for="gyTp" style="margin-top:16px">Tipo da chave Pix</label><select id="gyTp">${[["celular", "Celular"], ["cpf", "CPF"], ["cnpj", "CNPJ"], ["email", "E-mail"], ["aleatoria", "Chave aleatória"]].map(([v, t]) => `<option value="${v}"${(px.tipo || "celular") === v ? " selected" : ""}>${t}</option>`).join("")}</select>
    <label for="gyCh">Chave Pix</label><input id="gyCh" value="${esc(px.chave || "")}" placeholder="Ex.: (92) 99227-0395" autocomplete="off">
    <label for="gyNm">Nome de quem recebe</label><input id="gyNm" value="${esc(px.nome || "")}" maxlength="80">
    <label for="gyBc">Banco</label><input id="gyBc" value="${esc(px.banco || "")}" maxlength="40" placeholder="Ex.: Nubank">
    <div class="gdica">Quando o cliente escolhe Pix, ele vê a chave, o nome e o banco, e copia a chave com um toque. A taxa da maquininha fica em Dados da loja. Confira bem a chave antes de salvar.</div>
    <div class="gerr" id="gfErr"></div><div class="gfb"><button class="big" id="gySalva">Salvar pagamento</button></div>`);
}
async function salvaPag() {
  const err = t => { $("#gfErr").textContent = t; };
  const pags = $$("#gMb .gyP").filter(x => x.checked).map(x => x.value);
  if (!pags.length) return err("Deixe pelo menos uma forma de pagamento marcada.");
  const tipo = $("#gyTp").value, ch = $("#gyCh").value.trim(), d = ch.replace(/\D/g, "");
  if (pags.includes("Pix") && !ch) return err("Coloque a chave Pix (ou desmarque o Pix).");
  if (ch) {
    if (tipo === "celular" && !(d.length === 10 || d.length === 11 || ((d.length === 12 || d.length === 13) && d.startsWith("55")))) return err("Confira o celular da chave Pix: DDD + número (ex.: 92 99227-0395).");
    if (tipo === "cpf" && d.length !== 11) return err("O CPF precisa ter 11 números.");
    if (tipo === "cnpj" && d.length !== 14) return err("O CNPJ precisa ter 14 números.");
    if (tipo === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ch)) return err("Confira o e-mail da chave Pix.");
  }
  const b = $("#gySalva"); b.disabled = true;
  const m = clone(M); m.config = { ...(m.config || {}), pags, pix: { tipo, chave: ch, nome: $("#gyNm").value.trim(), banco: $("#gyBc").value.trim() } };
  if (await salvaMenu(m, "Pagamento salvo: o cardápio dos clientes já mudou")) fechaM(); else b.disabled = false;
}

/* =====================================================================
   BAIRROS E TAXAS
   ===================================================================== */
let BF = null;
function abreBair(re) {
  if (!M) { $("#gbLista").innerHTML = `<div class="vazio">Carregando…</div>`; return; }
  if (re && BF && VIEW === "gbair" && document.activeElement && document.activeElement.closest && document.activeElement.closest("#gBair")) return; /* não atrapalha quem está digitando */
  BF = clone(M.locais || []).map(G => ({ g: G.g, c: !!G.c, l: (G.l || []).map(x => Array.isArray(x) ? [x[0], x[1]] : [x, G.t || 0]) }));
  desenhaBF();
}
function leBF() { if (!$("#gbLista .gpz")) return; BF = $$("#gbLista .gpz").map(b => ({ g: b.querySelector(".gg").value, c: b.querySelector(".gc").checked, l: [...b.querySelectorAll(".grw")].map(r => [r.querySelector(".t1").value, r.querySelector(".t2").value]) })); }
function desenhaBF() {
  $("#gbErr").textContent = "";
  $("#gbLista").innerHTML = BF.map((G, gi) => `<div class="gpz"><div class="top2"><input class="gg" value="${esc(G.g)}" placeholder="Nome do grupo (ex.: Condomínios)"><label class="gck"><input type="checkbox" class="gc"${G.c ? " checked" : ""}> Condomínio (pede bloco e apto)</label><button type="button" class="gx rm" data-bgdel="${gi}">Tirar grupo</button></div>
    ${G.l.map((x, ii) => `<div class="grw l2"><input class="t1" value="${esc(x[0])}" placeholder="${G.c ? "Nome do condomínio" : "Nome do bairro"}"><input class="t2" inputmode="decimal" value="${x[1] === "" ? "" : esc(typeof x[1] === "number" ? R2(x[1]) : x[1])}" placeholder="Taxa R$"><button type="button" class="gx rm" data-bidel="${gi}|${ii}" aria-label="Tirar">✕</button></div>`).join("")}
    <button type="button" class="gx" data-biadd="${gi}">${G.c ? "Condomínio" : "Bairro"} neste grupo</button></div>`).join("") || `<div class="vazio">Nenhum local de entrega. Toque em Novo grupo.</div>`;
}
async function salvaBF() {
  leBF(); const err = t => { $("#gbErr").textContent = t; }, out = [], vistos = new Set();
  for (const G of BF) {
    const l = G.l.filter(x => String(x[0]).trim() || String(x[1]).trim()); if (!l.length) continue;
    if (!String(G.g).trim()) return err("Dê um nome para cada grupo.");
    const it = [];
    for (const x of l) { const n = String(x[0]).trim(), t = String(x[1]).trim() === "" ? 0 : num(x[1]);
      if (!n) return err(`Tem local sem nome no grupo ${G.g}.`); if (!(t >= 0)) return err(`Confira a taxa de "${n}".`);
      if (vistos.has(semAc(n))) return err(`"${n}" aparece duas vezes. Cada local só pode aparecer uma vez.`); vistos.add(semAc(n)); it.push([n, t]); }
    const o = { g: String(G.g).trim(), l: it }; if (G.c) o.c = 1; out.push(o);
  }
  if (!out.length) return err("Deixe pelo menos um local de entrega.");
  const m = clone(M); m.locais = out; const b = $("#gbSalva"); b.disabled = true;
  if (await salvaMenu(m, "Bairros e taxas salvos: o cardápio já mostra")) { BF = null; abreBair(); }
  b.disabled = false;
}

/* =====================================================================
   FINANCEIRO (o financeiro completo do D'Mãe, dentro do painel)
   ===================================================================== */
/* o financeiro.html continua o mesmo; aqui só entra uma folha de cores para ele acompanhar o modo claro / escuro do painel */
const FIN_CLARO = `html.pclaro{--bg:#fff;--panel:#fff;--panel2:#f5f5f5;--line:#e4e4e4;--gold:#c8281b;--light:#141414;--text:#141414;--muted:#646464;--green:#0a7a1c;--red:#b3200f;color-scheme:light}
.pclaro body{background:#fff!important}.pclaro aside{background:#fff!important;box-shadow:none!important;border-color:#e4e4e4!important}.pclaro .top{background:#fff!important}
.pclaro .card,.pclaro .box,.pclaro .hero,.pclaro .quick-actions button,.pclaro dialog,.pclaro .ecat,.pclaro .fnome{background:#fff!important;border-color:#e4e4e4!important;box-shadow:0 1px 2px rgba(0,0,0,.04),0 6px 18px rgba(0,0,0,.05)!important;color:#141414!important}
.pclaro .hero h2,.pclaro .quick-actions b,.pclaro h2,.pclaro h3{color:#141414!important;text-shadow:none!important}.pclaro .quick-actions button{color:#c8281b!important}.pclaro .quick-actions small,.pclaro .period{color:#646464!important}
.pclaro .eyebrow,.pclaro .hero-tag{color:#8a5f12!important}.pclaro .periods{background:#f5f5f5!important;border-color:#e4e4e4!important}
.pclaro nav button.active,.pclaro nav button:hover,.pclaro .period.active,.pclaro .cwav{background:#c8281b!important;color:#fff!important}
.pclaro input,.pclaro select,.pclaro textarea{background:#fff!important;color:#141414!important;border-color:#dcdcdc!important}.pclaro .track{background:#ececec!important}.pclaro .btn:not(.secondary):not(.ghost):not(.alt){color:#fff}.pclaro .chart-legend,.pclaro .chart-foot{color:#646464!important}`;
const FIN_ESCURO = `html:not(.pclaro){--bg:#000;--panel:#000;--panel2:#141414;--line:#2c2c2c;--gold:#c8281b;--light:#fff;--text:#fff;--muted:#a6a6a6;color-scheme:dark}
html:not(.pclaro) body,html:not(.pclaro) aside,html:not(.pclaro) .top{background:#000!important;box-shadow:none!important}
html:not(.pclaro) :is(.card,.box,.hero,.quick-actions button,dialog,.ecat,.fnome){background:#000!important;border-color:#2c2c2c!important;box-shadow:none!important;color:#fff!important}
html:not(.pclaro) :is(.hero h2,h2,h3,.quick-actions b){color:#fff!important;text-shadow:none!important}html:not(.pclaro) .quick-actions button{color:#ff6b6b!important}html:not(.pclaro) :is(.quick-actions small,.period,.chart-legend,.chart-foot){color:#a6a6a6!important}
html:not(.pclaro) .periods{background:#141414!important;border-color:#2c2c2c!important}html:not(.pclaro) :is(nav button.active,nav button:hover,.period.active,.cwav){background:#c8281b!important;color:#fff!important}
html:not(.pclaro) :is(input,select,textarea){background:#000!important;color:#fff!important;border-color:#2c2c2c!important}html:not(.pclaro) .track{background:#262626!important}html:not(.pclaro) .btn:not(.alt){color:#fff}`;
function temaFin() {
  try { const d = $("#gfFrame").contentDocument; if (!d || !d.head || !d.querySelector("aside")) return;
    if (!d.getElementById("pclaroCss")) { const s = d.createElement("style"); s.id = "pclaroCss"; s.textContent = FIN_CLARO + FIN_ESCURO + "@media(min-width:700px){.embed nav{flex-wrap:wrap}}.embed nav button{padding:11px 10px}"; d.head.appendChild(s); }
    d.documentElement.classList.toggle("pclaro", document.body.classList.contains("claro")); } catch (e) { }
}
new MutationObserver(temaFin).observe(document.body, { attributes: true, attributeFilter: ["class"] });
function abreFin() { const f = $("#gfFrame"); if (!f.src) { f.onload = temaFin; f.src = "financeiro.html?embed=1"; } else temaFin(); }

/* =====================================================================
   CONTADOR / IR
   ===================================================================== */
let REG = null, regLig = false, contT = 0;
function ligaReg() { if (regLig) return; regLig = true; API.ouvirRegistros((l, e) => { REG = l || []; if (e) REG.erro = e; if (VIEW === "gcont") agendaCont(); }); }
const agendaCont = () => { clearTimeout(contT); contT = setTimeout(desenhaCont, 300); };
function montaAnos() { const y = +hoje().slice(0, 4); $("#gtAno").innerHTML = [y, y - 1, y - 2].map(a => `<option>${a}</option>`).join(""); }
function periodoRel() {
  const tipo = $("#gtTipo").value;
  if (tipo === "ano") { const y = $("#gtAno").value; return { tipo, a: y + "-01-01", b: y + "-12-31", tit: "Ano de " + y, ref: y }; }
  const ym = $("#gtMes").value || hoje().slice(0, 7); return { tipo, a: ym + "-01", b: fimMes(ym), tit: nomeMes(ym).replace(/^./, c => c.toUpperCase()), ref: ym };
}
async function dadosRel() {
  const P = periodoRel(), regs = (REG || []).filter(r => r.data >= P.a && r.data <= P.b);
  let peds = []; try { peds = (await API.pedidos(P.a, P.b)).filter(p => p.status !== "cancelado"); } catch (e) { console.warn(e); }
  const soma = l => l.reduce((a, r) => a + (+r.valor || 0), 0), grupo = l => { const o = {}; l.forEach(r => o[r.categoria || "Outros"] = (o[r.categoria || "Outros"] || 0) + (+r.valor || 0)); return o; };
  const rec = regs.filter(r => r.tipo === "receita"), desp = regs.filter(r => r.tipo === "despesa"), contas = regs.filter(r => r.tipo === "conta");
  const canal = { entrega: 0, balcao: 0, mesa: 0 }, canalV = { entrega: 0, balcao: 0, mesa: 0 };
  peds.forEach(p => { const k = p.modo === "entrega" ? "entrega" : p.modo === "mesa" ? "mesa" : "balcao"; canal[k]++; canalV[k] += +p.total || 0; });
  const fat = peds.reduce((a, p) => a + (+p.total || 0), 0);
  const meses = P.tipo === "ano" ? Array.from({ length: 12 }, (_, i) => { const ym = P.ref + "-" + String(i + 1).padStart(2, "0"), l = regs.filter(r => r.data.startsWith(ym));
    return { ym, r: soma(l.filter(r => r.tipo === "receita")), d: soma(l.filter(r => r.tipo === "despesa")), n: peds.filter(p => p.dia.startsWith(ym)).length }; }) : null;
  return { ...P, rec: soma(rec), desp: soma(desp), res: soma(rec) - soma(desp), contas: soma(contas), porR: grupo(rec), porD: grupo(desp), nC: contas.length,
    lanc: regs.slice().sort((a, b) => a.data.localeCompare(b.data) || String(a.tipo).localeCompare(String(b.tipo))), peds: peds.length, fat, ticket: peds.length ? fat / peds.length : 0, canal, canalV,
    taxaEnt: peds.reduce((a, p) => a + (+p.taxa || 0), 0), taxaCart: peds.reduce((a, p) => a + (+p.taxaCartao || 0), 0), meses };
}
const barras = (o, red) => { const e = Object.entries(o).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]), mx = Math.max(...e.map(x => x[1]), 1);
  return e.map(([k, v]) => `<div class="gbar${red ? " r" : ""}"><span>${esc(k)}</span><span><i style="width:${Math.max(2, v / mx * 100)}%"></i></span><span>${R(v)}</span></div>`).join("") || `<div class="gvz">Nada no período.</div>`; };
const TIPO_NM = { receita: "Receita", despesa: "Despesa", conta: "Conta a pagar" };
function relHtml(r, imp) {
  const tb = (rows, cab) => `<table class="gtb"><thead><tr>${cab.map((c, i) => `<th${i === cab.length - 1 ? ' class="v"' : ""}>${c}</th>`).join("")}</tr></thead><tbody>${rows.join("") || `<tr><td colspan="${cab.length}" class="gvz">Nada no período.</td></tr>`}</tbody></table>`;
  const cat = o => Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="v">${R(v)}</td></tr>`);
  return `${imp ? `<h1>Comercial D’Mãe · Relatório para o contador</h1><p class="sub">${esc(r.tit)} · ${dBR(r.a)} a ${dBR(r.b)} · gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Manaus" })}</p>` : ""}
  <div class="gk"><div class="pos"><small>Receitas</small><b>${R(r.rec)}</b></div><div class="neg"><small>Despesas</small><b>${R(r.desp)}</b></div><div class="${r.res >= 0 ? "pos" : "neg"}"><small>Resultado</small><b>${R(r.res)}</b></div><div><small>Contas a pagar lançadas</small><b>${R(r.contas)}</b></div></div>
  <div class="ggrid"><div class="gcard"><h4>Receitas por categoria / forma de pagamento</h4>${imp ? tb(cat(r.porR), ["Categoria", "Valor"]) : barras(r.porR)}</div><div class="gcard"><h4>Despesas por categoria</h4>${imp ? tb(cat(r.porD), ["Categoria", "Valor"]) : barras(r.porD, 1)}</div></div>
  <div class="gcard"><h4>Vendas registradas no sistema (pedidos)</h4>${tb([
    `<tr><td>Pedidos concluídos ou em andamento (sem cancelados)</td><td class="v">${r.peds}</td></tr>`, `<tr><td>Valor total dos pedidos</td><td class="v">${R(r.fat)}</td></tr>`, `<tr><td>Ticket médio</td><td class="v">${R(r.ticket)}</td></tr>`,
    `<tr><td>🛵 Delivery (${r.canal.entrega} pedidos)</td><td class="v">${R(r.canalV.entrega)}</td></tr>`, `<tr><td>🏪 Retirada no balcão (${r.canal.balcao})</td><td class="v">${R(r.canalV.balcao)}</td></tr>`, `<tr><td>🍽️ Mesas (${r.canal.mesa})</td><td class="v">${R(r.canalV.mesa)}</td></tr>`,
    `<tr><td>Taxas de entrega recebidas</td><td class="v">${R(r.taxaEnt)}</td></tr>`, `<tr><td>Taxas de cartão repassadas ao cliente</td><td class="v">${R(r.taxaCart)}</td></tr>`], ["Item", "Valor"])}</div>
  ${r.meses ? `<div class="gcard"><h4>Mês a mês</h4>${tb(r.meses.map(x => `<tr><td>${esc(nomeMes(x.ym))}</td><td class="v">${x.n}</td><td class="v pos">${R(x.r)}</td><td class="v neg">${R(x.d)}</td><td class="v">${R(x.r - x.d)}</td></tr>`).concat([`<tr><td><b>Total</b></td><td class="v"><b>${r.peds}</b></td><td class="v pos"><b>${R(r.rec)}</b></td><td class="v neg"><b>${R(r.desp)}</b></td><td class="v"><b>${R(r.res)}</b></td></tr>`]), ["Mês", "Pedidos", "Receitas", "Despesas", "Resultado"])}</div>` : ""}
  <div class="gcard"><h4>Lançamentos do período (${r.lanc.length})</h4>${tb(r.lanc.map(x => `<tr><td>${dBR(x.data)}</td><td>${TIPO_NM[x.tipo] || esc(x.tipo)}</td><td>${esc(x.descricao)}</td><td>${esc(x.categoria)}</td><td class="v ${x.tipo === "receita" ? "pos" : "neg"}">${x.tipo === "receita" ? "" : "− "}${R(x.valor)}</td></tr>`), ["Data", "Tipo", "Descrição", "Categoria", "Valor"])}</div>
  ${imp ? `<p class="sub">Relatório gerencial gerado pelo sistema Lima Tech. Receitas automáticas = pedidos concluídos no painel; demais lançamentos feitos pela loja no Financeiro. Não substitui nota fiscal.</p>` : ""}`;
}
async function desenhaCont() {
  if (!REG) { $("#gtPrev").innerHTML = `<div class="vazio">Carregando o financeiro…</div>`; return; }
  if (REG.erro) { $("#gtPrev").innerHTML = `<div class="vazio">Não consegui ler o financeiro (${esc(erroTxt(REG.erro))}).</div>`; return; }
  const r = await dadosRel(); $("#gtPrev").innerHTML = relHtml(r, false);
}
async function pdfRel() {
  const r = await dadosRel(), w = window.open("", "relatorio_contador"); if (!w) { alert("O navegador bloqueou a janela. Libere as janelas (pop-ups) deste site e tente de novo."); return; }
  w.document.open(); w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório ${esc(r.tit)} · Comercial D’Mãe</title><style>
    body{font:13px/1.45 Arial,sans-serif;color:#111;margin:18px}h1{font-size:19px;margin:0 0 2px}.sub{color:#555;margin:2px 0 14px}
    .gk{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}.gk div{border:1px solid #ccc;border-radius:8px;padding:8px 10px}.gk small{display:block;color:#555;font-size:11px}.gk b{font-size:16px}
    .ggrid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.gcard{border:1px solid #ccc;border-radius:8px;padding:8px 10px;margin-bottom:10px;break-inside:avoid}.gcard h4{margin:0 0 6px;font-size:13.5px}
    .gtb{width:100%;border-collapse:collapse}.gtb th,.gtb td{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left}.gtb .v{text-align:right;white-space:nowrap}.neg{color:#b91c1c}.pos{color:#15803d}.gvz{color:#777}
    @page{margin:12mm}</style></head><body>${relHtml(r, true)}<script>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
}
async function csvRel() {
  const r = await dadosRel(), q = v => `"${String(v ?? "").replace(/"/g, '""')}"`, n = v => Number(v || 0).toFixed(2).replace(".", ",");
  const L = [["Comercial D'Mãe - relatório para o contador"], [r.tit, dBR(r.a) + " a " + dBR(r.b)], [],
    ["Receitas", n(r.rec)], ["Despesas", n(r.desp)], ["Resultado", n(r.res)], ["Contas a pagar lançadas", n(r.contas)], [],
    ["Pedidos (sem cancelados)", r.peds], ["Valor dos pedidos", n(r.fat)], ["Ticket médio", n(r.ticket)], ["Delivery", r.canal.entrega, n(r.canalV.entrega)], ["Balcão", r.canal.balcao, n(r.canalV.balcao)], ["Mesas", r.canal.mesa, n(r.canalV.mesa)], [],
    ["Receitas por categoria"], ...Object.entries(r.porR).map(([k, v]) => [k, n(v)]), [], ["Despesas por categoria"], ...Object.entries(r.porD).map(([k, v]) => [k, n(v)]), []];
  if (r.meses) { L.push(["Mês", "Pedidos", "Receitas", "Despesas", "Resultado"]); r.meses.forEach(x => L.push([nomeMes(x.ym), x.n, n(x.r), n(x.d), n(x.r - x.d)])); L.push([]); }
  L.push(["Data", "Tipo", "Descrição", "Categoria", "Valor"]); r.lanc.forEach(x => L.push([dBR(x.data), TIPO_NM[x.tipo] || x.tipo, x.descricao, x.categoria, n(x.tipo === "receita" ? x.valor : -x.valor)]));
  const blob = new Blob(["﻿" + L.map(l => l.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }), a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `contador-comercial-dmae-${r.ref}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function abreCont() { ligaReg(); if (!$("#gtMes").value) { $("#gtMes").value = hoje().slice(0, 7); montaAnos(); } desenhaCont(); }
$("#gtTipo").onchange = () => { const a = $("#gtTipo").value === "ano"; $("#gtMes").style.display = a ? "none" : ""; $("#gtAno").style.display = a ? "" : "none"; desenhaCont(); };
$("#gtMes").onchange = desenhaCont; $("#gtAno").onchange = desenhaCont;
$("#gtPdf").onclick = pdfRel; $("#gtCsv").onclick = csvRel;

/* ---------- abrir cada tela ---------- */
setTimeout(() => carregaBase().then(() => { if (typeof desenhaRes === "function") desenhaRes(); }).catch(() => {}), 2500); /* fotos do cardápio para o resumo do dia */
const ABRE = { gcard: abreCard, gloja: abreLoja, gbair: () => { carregaBase().catch(() => {}); abreBair(); }, gfin: abreFin, gcont: abreCont };

/* ---------- cliques ---------- */
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  /* cardápio */
  if (d.gpe != null) { formPrato(+d.gpe); return; }
  if (d.gpo != null) { if (naoPronto()) return; const m = clone(M), p = m.pratos[+d.gpo]; if (!p) return; p.oculto = !p.oculto; if (!p.oculto) delete p.oculto; salvaMenu(m, p.oculto ? `${p.n} saiu do cardápio` : `${p.n} voltou para o cardápio`); return; }
  if (d.pm && FP) { leFP(); FP.modo = d.pm; desenhaFP(); return; }
  if (d.gtr != null && FP) { leFP(); FP.tam.splice(+d.gtr, 1); if (!FP.tam.length) FP.tam.push(["", "", ""]); desenhaFP(); return; }
  if (d.ggdel != null && GF) { leGF(); if (GF.gs[+d.ggdel][1].some(x => String(x[0]).trim()) && !confirm("Tirar este grupo inteiro do cardápio?")) return; GF.gs.splice(+d.ggdel, 1); desenhaGF(); return; }
  if (d.gidel && GF) { leGF(); const [g, i] = d.gidel.split("|").map(Number); GF.gs[g][1].splice(i, 1); desenhaGF(); return; }
  if (d.giadd != null && GF) { leGF(); GF.gs[+d.giadd][1].push(["", "", ""]); desenhaGF(); setTimeout(() => { const r = $$(`#gMb .gpz`)[+d.giadd]; const l = r && r.querySelectorAll(".t1"); l && l.length && l[l.length - 1].focus(); }, 30); return; }
  if (d.exdel != null && EX) { leEX(); EX.acomp.splice(+d.exdel, 1); desenhaEX(); return; }
  if (d.gpre != null) { abrePromo(+d.gpre); return; }
  if (d.gprd != null) { tiraPromo(+d.gprd); return; }
  /* bairros */
  if (d.bgdel != null && BF) { leBF(); if (!confirm("Tirar este grupo de locais de entrega?")) return; BF.splice(+d.bgdel, 1); desenhaBF(); return; }
  if (d.bidel && BF) { leBF(); const [g, i] = d.bidel.split("|").map(Number); BF[g].l.splice(i, 1); desenhaBF(); return; }
  if (d.biadd != null && BF) { leBF(); BF[+d.biadd].l.push(["", ""]); desenhaBF(); const r = $$("#gbLista .gpz")[+d.biadd]; const l = r && r.querySelectorAll(".t1"); l && l.length && l[l.length - 1].focus(); return; }
  switch (b.id) {
    case "gcNovo": formPrato(-1); return;
    case "gcPromo": case "gcPromo2": abrePromo(-1); return;
    case "gySalvaPr": salvaPromo(); return;
    case "gyTiraPr": if (PF2 && PF2.k >= 0) tiraPromo(PF2.k); return;
    case "gcPag": abrePag(); return;
    case "gySalva": salvaPag(); return;
    case "gcBeb": case "gcBeb2": abreGrupos("bebidas"); return;
    case "gcSob": case "gcSob2": abreGrupos("sobremesas"); return;
    case "gcExt": case "gcExt2": abreExtras(); return;

    case "gfRm": if (FP) { leFP(); FP.fotoNova = ""; FP.removeFoto = true; desenhaFP(); } return;
    case "gpMaisT": if (FP) { leFP(); FP.tam.push(["", "", ""]); desenhaFP(); } return;
    case "gpSalva": salvaPrato(); return;
    case "gpDel": if (FP && FP.i >= 0 && confirm(`Excluir "${M.pratos[FP.i].n}" do cardápio?\n\nSe for só por um tempo, use Ocultar.`)) { const m = clone(M), img = m.pratos[FP.i].img; const nm = m.pratos[FP.i].n; m.pratos.splice(FP.i, 1); if (Array.isArray(m.promos)) m.promos = m.promos.filter(x => x.n !== nm); salvaMenu(m, "Prato excluído").then(ok => { if (ok) { fechaM(); API.apagarFoto(img).catch(() => {}); } }); } return;
    case "ggAdd": if (GF) { leGF(); GF.gs.push(["", [["", "", ""]]]); desenhaGF(); } return;
    case "ggSalva": salvaGF(); return;
    case "exAdd": if (EX) { leEX(); EX.acomp.push({ nome: "Opção " + (EX.acomp.length + 1), itens: "", fds: false }); desenhaEX(); } return;
    case "exSalva": salvaEX(); return;
    case "glSalva": salvaLoja(); return;
    case "gbGrupo": if (BF) { leBF(); BF.push({ g: "", c: false, l: [["", ""]] }); desenhaBF(); } return;
    case "gbSalva": salvaBF(); return;
  }
});
document.addEventListener("change", async e => {
  if (e.target.id === "gfFile" && FP) {
    const f = e.target.files && e.target.files[0]; if (!f) return; leFP();
    try { FP.fotoNova = await reduzFoto(f); FP.removeFoto = false; desenhaFP(); } catch (er) { alert(er.message); }
  }
  if ((e.target.id === "gpS" || e.target.id === "gpE12" || e.target.classList.contains("gpOp")) && FP) { const y = $("#gMdl .bx").scrollTop; leFP(); desenhaFP(); $("#gMdl .bx").scrollTop = y; }
  if (e.target.id === "gyPr" && PF2) { PF2.x = { n: e.target.value, precos: [] }; desenhaPromo(); }
});

/* mesas do salão (a tela Mesas fica no painel) */
if (typeof ligaMesas === "function") ligaMesas(API);
})();
