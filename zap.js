/* =====================================================================
   CONVERSAS DO WHATSAPP · onde ficam guardadas   (sistema Lima Tech)
   • Demonstração: ficam neste navegador e o robô responde aqui mesmo (robo.js).
   • Online: ficam em lojas/<LOJA_ID>/conversas no Firebase. Quem recebe e envia de verdade é o
     servidor no Cloudflare (pasta "servidor"), que usa este mesmo robo.js.
   ===================================================================== */
(function (g) {
"use strict";
/* endereço do servidor do robô. Preencher quando ele for publicado, ex.: "https://robo-limatech.SEUNOME.workers.dev" */
const SERVIDOR = "";
/* QR Code: o painel aberto pelo programa do computador da loja. As conversas ficam neste computador e os pedidos vão para o Firebase */
const demo = DB.modo === "demo", qr = !!g.ROBO_QR && !demo, aqui = demo || qr, fb = () => (g.FBAPP || firebase.app()), K = (qr ? "qr" : "demo") + "_conversas_" + LOJA_ID;
const col = () => fb().firestore().collection("lojas").doc(LOJA_ID).collection("conversas");
const KM = (qr ? "qr" : "demo") + "_motoboys_" + LOJA_ID, KS = (qr ? "qr_" : "") + "painel_motos_enviados_" + LOJA_ID;
const NOME = "Comercial D'Mãe";
/* cardápio salvo antes da tela "Pagamento e Pix" não traz a chave: vale a mesma que o cardápio mostra (PIX no index.html) */
const PIX_PADRAO = { tipo: "celular", chave: "(92) 99227-0395", nome: "Moranil Santos De Oliveira Junior", banco: "Nubank" };
const linkCardapio = () => demo ? new URL("index.html", location.href).href.split("#")[0] : "https://meucardapiodigital.github.io/comercialdmae/";

/* ---------- demonstração ---------- */
/* se o navegador recusar a gravação, RESERVA guarda as conversas até a página ser recarregada: o robô não esquece o pedido no meio */
let RESERVA = null;
/* todo dia às 6h (hora de Manaus, UTC-4) as conversas são apagadas e o robô começa do zero, junto com a virada do dia no painel. Os pedidos ficam no Firebase */
const virada = () => { const h6 = 10 * 36e5; return Math.floor((Date.now() - h6) / 864e5) * 864e5 + h6; };
const ler = () => { let o = {}; try { o = JSON.parse(RESERVA || localStorage.getItem(K) || "{}") || {}; } catch (e) {} if (!qr) return o; const d = virada(); return Object.fromEntries(Object.entries(o).filter(([, v]) => v && v.em >= d)); };
const subs = new Set(); let bc = null; try { bc = new BroadcastChannel(K); bc.onmessage = () => avisa(); } catch (e) {}
const avisa = () => subs.forEach(f => f()); addEventListener("storage", e => { if (e.key === K) avisa(); });
/* O navegador guarda uns 5 MB. Ficam as conversas de hoje e só as fotos mais novas (o comprovante de cada pedido já vai junto com o pedido). */
const MAXCONV = 300, MAXFOTOS = 1500000;
function enxuga(o, maxConv, maxFotos) {
  const r = Object.fromEntries(Object.entries(o).sort((a, b) => b[1].em - a[1].em).slice(0, maxConv)); let soma = 0;
  Object.values(r).flatMap(v => (v.msgs || []).filter(m => m.img)).sort((a, b) => b.em - a.em).forEach((m, i) => { soma += m.img.length; if (i && soma > maxFotos) { delete m.img; m.t += " (antiga, veja no celular da loja)"; } });
  return r; }
function gravaD(o) {
  let ok = false; for (const [c, f] of [[MAXCONV, MAXFOTOS], [100, 400000], [40, 0]]) { try { localStorage.setItem(K, JSON.stringify(enxuga(o, c, f))); ok = true; break; } catch (e) {} }
  RESERVA = ok ? null : JSON.stringify(enxuga(o, MAXCONV, MAXFOTOS)); semEspaco(!ok); bc && bc.postMessage(1); avisa(); }
function semEspaco(sim) { let e = document.getElementById("zMem"); if (!sim) { if (e) e.remove(); return; } if (e) return; console.warn("conversas: navegador sem espaço");
  e = document.createElement("div"); e.id = "zMem"; e.setAttribute("role", "alert"); e.style.cssText = "position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:90;max-width:92vw;padding:11px 18px;border-radius:12px;background:#c40000;color:#fff;font-weight:700;font-size:14px;box-shadow:0 4px 16px rgba(0,0,0,.35)";
  e.textContent = "A memória deste navegador está cheia. Os pedidos continuam chegando, mas avise a Lima Tech e não recarregue a página."; document.body.appendChild(e); }
if (qr) { let dia = virada(); gravaD(ler()); setInterval(() => { if (virada() !== dia) { dia = virada(); gravaD(ler()); } }, 30000); }   /* limpa ao abrir o painel e às 6h, mesmo com ele aberto a noite toda */
const J = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
/* cardápio em uso no painel (gestao.js), com as partes. Aqui a entrega é por bairro e condomínio (sem mapa) */
const menuAgora = () => { const m = window.EDICOES && EDICOES.menu && EDICOES.menu(); if (!m) throw new Error("O cardápio ainda está carregando. Tente de novo em alguns segundos."); const c = m.config || {}; return { ...m, secoes: ROBO.SECOES, area: null, config: { ...c, pix: c.pix || PIX_PADRAO, taxaDebito: c.taxaDebito ?? 2, taxaCredito: c.taxaCredito ?? 5 } }; };
function contexto(id) {
  if (qr) { const dt = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Manaus" })); if (dt.getHours() < 6) dt.setDate(dt.getDate() - 1);
    const ped = PED.filter(p => p.cliente && ROBO.chave(p.cliente.tel) === id && !["entregue", "cancelado"].includes(p.status)).sort((a, b) => b.criado - a.criado)[0] || null;
    return { menu: menuAgora(), off: OFFP || {}, aberto: LOJA_ABERTA !== false, nomeLoja: NOME, link: linkCardapio(), ativo: ped, diaSemana: dt.getDay(), novoNumero, hojeISO, lojaId: LOJA_ID, moto: (J(KM) || {})[id] || "", agora: Date.now() }; }   /* o mesmo que o servidor monta lendo o Firebase */
  const menu = menuAgora();
  const ped = (J("demo_pedidos_" + LOJA_ID) || []).filter(p => !p.alteraDe && p.cliente && ROBO.chave(p.cliente.tel) === id && !["entregue", "cancelado"].includes(p.status)).sort((a, b) => b.criado - a.criado)[0] || null;
  const dt = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Manaus" })); if (dt.getHours() < 6) dt.setDate(dt.getDate() - 1);
  return { menu, off: J("demo_pedidos_" + LOJA_ID + "_off") || {}, aberto: (J("demo_loja_" + LOJA_ID) || {}).aberto !== false, nomeLoja: NOME, link: linkCardapio(), ativo: ped, diaSemana: dt.getDay(), novoNumero, hojeISO, lojaId: LOJA_ID, moto: (J(KM) || {})[id] || "", agora: Date.now() };
}
function entregueD(e) { const venda = () => { const p = PED.find(y => y.id === e.id); if (p) lancaVenda({ ...p, status: "entregue" }); };   /* confirmou pelo WhatsApp: a venda entra no financeiro, igual ao botão Entregue */
  if (qr) return DB.atualizar(e.id, { status: "entregue", entreguePor: e.por, "hist.entregue": Date.now() }).then(venda); const k = "demo_pedidos_" + LOJA_ID, l = (J(k) || []).map(p => p.id === e.id ? { ...p, status: "entregue", entreguePor: e.por, hist: { ...p.hist, entregue: Date.now() } } : p); localStorage.setItem(k, JSON.stringify(l)); try { const c = new BroadcastChannel(k); c.postMessage(1); setTimeout(() => c.close(), 200); } catch (x) {} venda(); }
/* faz o papel do WhatsApp: chega uma mensagem do cliente e o robô responde */
async function receber(tel, nome, en) {
  const id = ROBO.chave(tel), o = ler(), bt = /^(rec|ent)\|(.+)$/.exec(en.id || ""), x = contexto(id); if (bt) x.ped = qr ? PED.find(p => p.id === bt[2]) || null : (J("demo_pedidos_" + LOJA_ID) || []).find(p => p.id === bt[2]) || null;
  const r = ROBO.processa(o[id] || ROBO.nova(tel, nome), { ...en, nome }, x); const rb = r.v.msgs.filter(m => m.q === "r").length ? r.v.msgs[r.v.msgs.length - 1] : null;
  if (r.out.length && rb && rb.q === "r") { const antes = JSON.parse(JSON.stringify(r.v)); antes.msgs.pop(); antes.digita = Date.now(); o[id] = antes; gravaD(o); await new Promise(f => setTimeout(f, 750)); }
  const o2 = ler(); delete r.v.digita; o2[id] = r.v; gravaD(o2); if (r.pedido) await DB.criar(r.pedido); if (r.entregue) await entregueD(r.entregue); return r;
}

/* ---------- servidor (online) ---------- */
async function chama(caminho, corpo) {
  if (!SERVIDOR) throw new Error("O robô ainda não foi ligado nesta loja.");
  const u = fb().auth().currentUser; if (!u) throw new Error("Entre no painel de novo."); const r = await fetch(SERVIDOR + caminho, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await u.getIdToken() }, body: JSON.stringify({ loja: LOJA_ID, ...corpo }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw Object.assign(new Error(j.erro || "O WhatsApp não aceitou a mensagem."), { motivo: j.motivo }); return j;
}
let ULT = [];
const ZAP = {
  demo, qr, chaveLocal: K, ligado: aqui || !!SERVIDOR, receber,
  /* só as 30 conversas mais recentes, para gastar poucas leituras do Firebase */
  ouvir(cb) { const manda = l => { ULT = l.sort((a, b) => b.em - a.em); cb(ULT); };
    if (aqui) { const f = () => manda(Object.values(ler())); subs.add(f); f(); return () => subs.delete(f); }
    if (!SERVIDOR) { cb([]); return () => {}; } return col().orderBy("em", "desc").limit(30).onSnapshot(q => manda(q.docs.map(d => d.data())), e => { console.warn("conversas", e); cb([], e); }); },
  acha: tel => ULT.find(v => v.id === ROBO.chave(tel)) || (aqui && ler()[ROBO.chave(tel)]) || null,
  async enviar(id, t) { t = String(t || "").trim().slice(0, 1500); if (!t) return;
    if (!aqui) return chama("/enviar", { id, t }); const o = ler(), v = o[id]; if (!v) return; if (!ROBO.naJanela(v, Date.now())) throw Object.assign(new Error("Passaram 24 horas"), { motivo: "janela" });
    ROBO.guarda(v, { q: "l", em: Date.now(), t }); v.modo = "humano"; v.espera = false; v.naoLidas = 0; gravaD(o); },
  async modo(id, m) { const v0 = ULT.find(x => x.id === id), pix = !!v0 && !!v0.est && v0.est.p === "pix", c = { modo: m, espera: false, ...(pix ? {} : { est: null }) };   /* quem está para mandar o comprovante não perde o pedido */
    if (!aqui) return col().doc(id).update(c); const o = ler(); if (o[id]) { Object.assign(o[id], c); gravaD(o); } },
  async lida(id) { const v = ULT.find(x => x.id === id); if (!v || !v.naoLidas && !(v.espera && v.modo !== "humano")) return; const c = { naoLidas: 0, ...(v.modo === "humano" ? {} : { espera: false }) }; if (!aqui) return col().doc(id).update(c); const o = ler(); if (o[id]) { Object.assign(o[id], c); gravaD(o); } },
  /* aviso automático ao cliente. Devolve true se saiu pelo WhatsApp da loja; false = o painel usa o jeito antigo */
  async avisa(p, st) { const t = ROBO.aviso(p, st, ""); if (!t || !(p.cliente && p.cliente.tel)) return false;
    if (!aqui) { if (!SERVIDOR) return false; try { await chama("/aviso", { pedido: p.id, st }); return true; } catch (e) { console.warn("aviso", e); return false; } }
    const v = this.acha(p.cliente.tel); if (!v || !ROBO.naJanela(v, Date.now())) return false; const o = ler(); if (!o[v.id]) return false; ROBO.guarda(o[v.id], { q: "r", em: Date.now(), t: ROBO.aviso(p, st, st === "preparo" ? linkCardapio() : ""), ...(ROBO.botAviso(p, st) ? { b: ROBO.botAviso(p, st) } : {}) }); gravaD(o); return true; },
  /* a lista de motoboys (só nome e número) vai para o servidor, para o robô saber quem é motoboy. Junta com a de outros aparelhos da loja. */
  async motoboys(l) { const novo = Object.fromEntries(l.map(m => [ROBO.chave(m.tel), m.nome]).filter(x => x[0])), antes = J(KS) || {}; if (JSON.stringify(novo) === JSON.stringify(antes)) return; const sai = Object.keys(antes).filter(k => !(k in novo));
    if (aqui) { const o = { ...(J(KM) || {}), ...novo }; sai.forEach(k => delete o[k]); localStorage.setItem(KM, JSON.stringify(o)); }
    else { if (!SERVIDOR) return; const F = firebase.firestore.FieldValue; await fb().firestore().collection("lojas").doc(LOJA_ID).collection("privado").doc("motoboys").set({ m: { ...novo, ...Object.fromEntries(sai.map(k => [k, F.delete()])) } }, { merge: true }); }
    localStorage.setItem(KS, JSON.stringify(novo)); },
  /* manda a entrega para o motoboy sem abrir janela. true = foi; false = ele ainda não mandou "oi" nas últimas 24 horas (ou o servidor não respondeu) */
  async entrega(p, m) { const id = ROBO.chave(m.tel); if (!id) return false;
    if (!aqui) { try { await chama("/entrega", { pedido: p.id, tel: m.tel }); return true; } catch (e) { console.warn("entrega", e); return false; } }
    const o = ler(), v = o[id]; if (!v || !v.moto || !ROBO.naJanela(v, Date.now())) return false; ROBO.guarda(v, { q: "r", em: Date.now(), t: ROBO.entrega(p, NOME), b: ROBO.botEntrega(p) }); gravaD(o); return true; },
  /* abre o comprovante. pedido = {comp} ou mensagem da conversa = {id, mid} */
  async midia(o) { if (o.img) { if (!COMPROVANTE.ok(o.img)) throw new Error("Arquivo inválido."); const r = await fetch(o.img).catch(() => null); if (r) return r.blob(); const [a, b] = o.img.split(","); return new Blob([Uint8Array.from(atob(b), x => x.charCodeAt(0))], { type: a.slice(5).split(";")[0] }); }
    if (aqui || !SERVIDOR) throw new Error("O robô ainda não foi ligado nesta loja."); const u = fb().auth().currentUser; if (!u) throw new Error("Entre no painel de novo.");
    const r = await fetch(SERVIDOR + "/midia", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await u.getIdToken() }, body: JSON.stringify({ loja: LOJA_ID, pedido: o.pedido || "", id: o.id || "", mid: o.mid || "" }) }); if (!r.ok) throw new Error("Não consegui abrir o comprovante. Veja pelo WhatsApp do celular."); return r.blob(); },
  zera() { if (aqui) gravaD({}); }
};
g.ZAP = ZAP;
})(window);
