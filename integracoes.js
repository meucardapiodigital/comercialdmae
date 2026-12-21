/* =====================================================================
   INTEGRAÇÕES · iFood e 99Food (Lima Tech) · 21/12/2026
   • Botões "iFood" e "99Food" no menu do painel, acima de "Sair".
   • Cada um abre uma janela com o passo a passo para o dono autorizar a loja dele.
   • O código que o dono cola fica salvo em lojas/<LOJA_ID>/config/integracoes
     (no modo demonstração, só neste aparelho).
   • A conexão de verdade (pedidos do iFood/99 caindo no painel) é ligada pela Lima Tech
     no servidor: quando estiver ativa, o campo <plataforma>.conectado vira true e o painel mostra "Conectado".
   • Precisa no painel.html: os botões #bIfood e #b99food e as logos img/ifood.png e img/99food.png.
   ===================================================================== */
(function () {
  const PLAT = {
    ifood: {
      nome: "iFood", logo: "img/ifood.png", cor: "#ea1d2c",
      intro: "Ligue a sua loja do iFood a este painel. Os pedidos do iFood vão aparecer aqui junto com os do cardápio digital.",
      passos: [
        "Entre no <b>Portal do Parceiro iFood</b> (portal.ifood.com.br) com o login da sua loja.",
        "Vá em <b>Apps</b> (ou Aplicativos) e procure o aplicativo da <b>Lima Tech</b>.",
        "Toque em <b>Autorizar</b> e confirme o acesso à sua loja.",
        "O portal mostra um <b>código de autorização</b>. Copie e cole aqui embaixo."
      ],
      campo: "Código de autorização do iFood", ph: "Ex.: ABCD-EFGH"
    },
    food99: {
      nome: "99Food", logo: "img/99food.png", cor: "#ffd000",
      intro: "Ligue a sua loja da 99Food a este painel. Os pedidos da 99 vão aparecer aqui junto com os do cardápio digital.",
      passos: [
        "A sua loja precisa estar cadastrada e aprovada no <b>Portal 99Food</b>.",
        "Toque em <b>Pedir link de integração</b>. A Lima Tech manda o link para você.",
        "Abra o link com o login da sua loja na 99Food e toque em <b>Permitir</b>.",
        "Se a 99 mostrar um código ou o número da loja, cole aqui embaixo."
      ],
      campo: "Código ou número da loja na 99Food", ph: "Ex.: 123456", pedir: true
    }
  };

  /* ---------- onde salvar ---------- */
  const LS = "integracoes_" + LOJA_ID;
  let DADOS = {};
  try { DADOS = JSON.parse(localStorage.getItem(LS) || "{}"); } catch (e) {}
  const docRef = () => { try { return (!MODO_DEMO && window.FBAPP) ? FBAPP.firestore().collection("lojas").doc(LOJA_ID).collection("config").doc("integracoes") : null; } catch (e) { return null; } };
  const guardaLocal = () => { try { localStorage.setItem(LS, JSON.stringify(DADOS)); } catch (e) {} };
  async function salva(k, v) {
    DADOS[k] = Object.assign({}, DADOS[k], v, { atualizado: Date.now() });
    guardaLocal(); marca();
    const d = docRef(); if (!d) return true;
    try { await d.set({ [k]: DADOS[k] }, { merge: true }); return true; } catch (e) { return false; }
  }
  let ouvindo = false;
  function ouve() {
    if (ouvindo) return; const d = docRef(); if (!d) return; ouvindo = true;
    d.onSnapshot(s => { if (s.exists) { DADOS = Object.assign({}, DADOS, s.data()); guardaLocal(); marca(); if (ABERTA) desenha(ABERTA); } }, () => { ouvindo = false; });
  }

  /* ---------- situação ---------- */
  const situ = k => { const x = DADOS[k] || {};
    if (x.conectado) return ["ok", "Conectado"];
    if (x.codigo) return ["esp", "Código enviado · aguardando a Lima Tech ligar"];
    if (x.pedido) return ["esp", "Link pedido · aguardando a Lima Tech"];
    return ["off", "Não conectado"]; };
  function marca() {
    [["ifood", "#nIfood"], ["food99", "#n99food"]].forEach(([k, s]) => { const e = document.querySelector(s); if (!e) return;
      const [t] = situ(k); e.textContent = t === "ok" ? "on" : t === "esp" ? "…" : ""; e.className = "est it-" + t; });
  }

  /* ---------- janela ---------- */
  const css = document.createElement("style");
  css.textContent = `.nv .lgx{width:20px;height:20px;flex:none;border-radius:5px;object-fit:cover}body.sbMin .sb .nv .lgx{width:24px;height:24px}
.nv em.it-ok{background:#0a8f1e!important;color:#fff!important}.nv em.it-esp{background:#f59e0b!important;color:#fff!important}
#mInteg .bx{width:min(500px,100%)}#mInteg .ih{display:flex;align-items:center;gap:12px}#mInteg .ih img{width:44px;height:44px;border-radius:11px;flex:none}
#mInteg .ist2{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;background:var(--cbg2,rgba(127,127,127,.12));font-weight:700;font-size:14px;margin:4px 0 14px}
#mInteg .ist2 i{width:10px;height:10px;border-radius:50%;background:#9ca3af;flex:none}#mInteg .ist2.ok i{background:#0a8f1e}#mInteg .ist2.esp i{background:#f59e0b}
#mInteg ol{margin:0 0 14px;padding-left:22px;line-height:1.55;font-size:14px}#mInteg ol li{margin-bottom:6px}
#mInteg label{display:block;font-weight:700;font-size:13.5px;margin-bottom:6px}#mInteg input{width:100%;padding:12px;border-radius:12px;border:1px solid var(--ln2,#ccc);font-size:15px;background:transparent;color:inherit;margin-bottom:10px}
#mInteg .ibt{display:flex;flex-direction:column;gap:8px}#mInteg .ims{min-height:18px;font-size:13.5px;font-weight:600;margin-top:8px}#mInteg .ims.er{color:#dc2626}#mInteg .ims.ok{color:#0a8f1e}
#mInteg .inota{color:var(--mu,#777);font-size:12.5px;line-height:1.5;margin-top:12px}`;
  document.head.appendChild(css);
  const m = document.createElement("div"); m.id = "mInteg"; m.className = "mdl";
  m.innerHTML = `<div class="bx"><div class="mh"><div class="ih" style="flex:1"><img id="iLogo" alt=""><h3 id="iTit" style="flex:1"></h3></div><button class="xx" data-fecha="mInteg" aria-label="Fechar">✕</button></div><div id="iCorpo"></div></div>`;
  document.body.appendChild(m);
  let ABERTA = null;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function desenha(k) {
    const p = PLAT[k], x = DADOS[k] || {}, [t, txt] = situ(k);
    const lg = document.querySelector(k === "ifood" ? "#bIfood .lgx" : "#b99food .lgx"); /* mesma logo do menu (img/ ou raiz) */
    m.querySelector("#iLogo").src = lg ? lg.getAttribute("src") : p.logo; m.querySelector("#iLogo").alt = p.nome; m.querySelector("#iTit").textContent = p.nome;
    m.querySelector("#iCorpo").innerHTML = `<p class="mp">${p.intro}</p>
<div class="ist2 ${t}"><i></i><span>${txt}</span></div>
${x.conectado ? `<p class="mp">Tudo certo. Os pedidos do ${p.nome} chegam neste painel.</p>` : `<ol>${p.passos.map(s => `<li>${s}</li>`).join("")}</ol>
<label for="iCod">${p.campo}</label><input id="iCod" autocomplete="off" spellcheck="false" placeholder="${p.ph}" value="${esc(x.codigo)}">
<div class="ibt"><button class="big" id="iSalva">Salvar código</button>${p.pedir ? `<button class="tb" id="iPede">${x.pedido ? "Pedir o link de novo" : "Pedir link de integração"}</button>` : ""}</div>
<div class="ims" id="iMsg"></div>`}
<p class="inota">A integração é feita pela Lima Tech. Depois que você autorizar, a Lima Tech confere e liga. Pode levar até 1 dia útil.${MODO_DEMO ? " <b>Modo demonstração:</b> o código fica salvo só neste aparelho." : ""}</p>`;
    const b = m.querySelector("#iSalva"), msg = m.querySelector("#iMsg");
    if (b) b.onclick = async () => { const v = m.querySelector("#iCod").value.trim();
      if (v.length < 4) { msg.className = "ims er"; msg.textContent = "Cole o código que aparece no portal."; return; }
      b.disabled = true; const ok = await salva(k, { codigo: v }); b.disabled = false; desenha(k);
      const n = m.querySelector("#iMsg"); n.className = "ims " + (ok ? "ok" : "er"); n.textContent = ok ? "Código salvo. A Lima Tech vai ligar a integração." : "Salvo neste aparelho, mas não chegou ao servidor. Confira a internet e tente de novo."; };
    const pd = m.querySelector("#iPede");
    if (pd) pd.onclick = async () => { pd.disabled = true; const ok = await salva(k, { pedido: Date.now() }); desenha(k);
      const n = m.querySelector("#iMsg"); n.className = "ims " + (ok ? "ok" : "er"); n.textContent = ok ? "Pedido registrado. A Lima Tech vai mandar o link no seu WhatsApp." : "Não chegou ao servidor. Confira a internet e tente de novo."; };
  }
  function abre(k) { ouve(); ABERTA = k; desenha(k); m.classList.add("on"); }
  const bI = document.querySelector("#bIfood"), b9 = document.querySelector("#b99food");
  if (bI) bI.onclick = () => abre("ifood");
  if (b9) b9.onclick = () => abre("food99");
  marca();
  /* o login do Firebase pode chegar depois: começa a ouvir quando entrar */
  try { if (window.FBAPP) FBAPP.auth().onAuthStateChanged(u => { if (u) ouve(); }); } catch (e) {}
})();
