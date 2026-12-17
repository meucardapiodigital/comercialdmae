/* =====================================================================
   COBRANÇA LIMA TECH · aviso de vencimento e bloqueio do painel
   Lê o documento cobranca/<LOJA_ID> no Firebase (quem escreve é só a Lima Tech).
   - 1 dia antes e no dia do vencimento: aviso na frente da tela, com a forma de pagamento.
   - Do dia seguinte em diante (ou bloqueado: true): painel bloqueado até a Lima Tech dar baixa.
   Não muda nada do visual do painel. Se o documento não existir ou não puder ser lido, não faz nada.
   ===================================================================== */
(function () {
  "use strict";
  if (!window.FBAPP || !window.firebase || typeof LOJA_ID === "undefined") return; /* modo demonstração */
  var db = FBAPP.firestore(), parar = null, dados = null, el = null, timer = null;
  var hoje = function () { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date()); };
  var dias = function (a, b) { return Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 864e5); };
  var br = function (iso) { var p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : ""; };
  var reais = function (n) { return (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  var css = "#ltCob{position:fixed;inset:0;z-index:2147483000;background:rgba(10,8,14,.72);display:grid;place-items:center;padding:18px;font:15px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1d1a24}" +
    "#ltCob .c{width:min(460px,100%);max-height:94vh;overflow:auto;background:#fff;border-radius:20px;padding:24px 22px 20px;box-shadow:0 20px 60px rgba(0,0,0,.45)}" +
    "#ltCob h2{margin:0 0 6px;font-size:21px;line-height:1.25}#ltCob p{margin:0 0 12px;color:#4a4556}" +
    "#ltCob .v{display:flex;justify-content:space-between;gap:10px;padding:12px 14px;border-radius:12px;background:#f4f2f8;margin:0 0 12px;font-weight:700}" +
    "#ltCob .f{border:1px solid #e4e0ec;border-radius:14px;padding:12px 14px;margin:0 0 10px}#ltCob .f small{display:block;color:#6d6780;font-size:12.5px;margin-bottom:4px}" +
    "#ltCob .f b{display:block;font-size:16px;word-break:break-all}#ltCob .f .o{color:#4a4556;font-weight:400;font-size:13.5px;margin-top:4px;white-space:pre-wrap}" +
    "#ltCob button{min-height:44px;border-radius:12px;border:1px solid #d9d4e4;background:#fff;color:#1d1a24;font:600 15px system-ui,sans-serif;padding:0 16px;cursor:pointer;margin-top:8px}" +
    "#ltCob button.p{background:#1d1a24;border-color:#1d1a24;color:#fff;width:100%}#ltCob .x{width:100%;margin-top:6px}" +
    "#ltCob .tag{display:inline-block;font-size:12.5px;font-weight:700;border-radius:999px;padding:3px 10px;margin-bottom:10px}" +
    "#ltCob .a{background:#fff3d6;color:#8a5a00}#ltCob .b{background:#ffe1e1;color:#a01818}#ltCob .r{font-size:12.5px;color:#7a748a;margin:12px 0 0;text-align:center}";

  function some() { if (el) { el.remove(); el = null; } }
  function mostra(tipo) {
    var d = dados, venc = br(d.vencimento), formas = Array.isArray(d.formas) ? d.formas : [];
    var tit = tipo === "amanha" ? "Sua mensalidade vence amanhã" : tipo === "hoje" ? "Sua mensalidade vence hoje" : "Painel bloqueado";
    var txt = tipo === "bloq"
      ? "A mensalidade do sistema venceu" + (venc ? " em " + venc : "") + " e ainda não consta o pagamento. Faça o pagamento e envie o comprovante: assim que for confirmado, o painel é liberado na hora."
      : "Para o seu painel continuar funcionando sem interrupção, faça o pagamento até " + (tipo === "hoje" ? "hoje" : "amanhã") + (venc ? " (" + venc + ")" : "") + ".";
    var h = '<div class="c" role="dialog" aria-modal="true" aria-labelledby="ltCobT">' +
      '<span class="tag ' + (tipo === "bloq" ? "b" : "a") + '">' + (tipo === "bloq" ? "Pagamento pendente" : "Lembrete de pagamento") + "</span>" +
      '<h2 id="ltCobT">' + tit + "</h2><p>" + esc(txt) + "</p>" +
      '<div class="v"><span>Mensalidade' + (venc ? " · " + venc : "") + "</span><span>" + esc(reais(d.mensalidade)) + "</span></div>" +
      formas.map(function (f, i) {
        return '<div class="f"><small>' + esc(f.tipo || "Pagamento") + "</small>" + (f.chave ? "<b>" + esc(f.chave) + "</b>" : "") +
          (f.obs ? '<div class="o">' + esc(f.obs) + "</div>" : "") +
          (f.chave ? '<button type="button" class="p" data-cp="' + i + '">Copiar ' + esc(/pix/i.test(f.tipo || "") ? "chave Pix" : "") + "</button>" : "") + "</div>";
      }).join("") +
      (tipo === "bloq" ? "" : '<button type="button" class="x" data-fecha="1">Fechar e continuar usando</button>') +
      '<p class="r">' + esc(d.recebedor || "Lima Tech") + (d.contato ? " · " + esc(d.contato) : "") + "</p></div>";
    if (!el) { el = document.createElement("div"); el.id = "ltCob"; document.body.appendChild(el); }
    el.style.background = tipo === "bloq" ? "rgba(10,8,14,.94)" : "";
    el.innerHTML = h;
  }
  function avalia() {
    if (!dados || !dados.vencimento) return some();
    var falta = dias(dados.vencimento, hoje());
    if (dados.bloqueado === true || falta < 0) return mostra("bloq");
    if (falta <= 1) {
      var k = "ltCob_" + LOJA_ID + "_" + hoje();
      var fechou = false; try { fechou = sessionStorage.getItem(k) === "1"; } catch (e) {}
      return fechou ? some() : mostra(falta === 0 ? "hoje" : "amanha");
    }
    some();
  }
  document.addEventListener("click", function (e) {
    if (!el || !el.contains(e.target)) return;
    var cp = e.target.closest("[data-cp]"), fe = e.target.closest("[data-fecha]");
    if (cp) {
      var f = (dados.formas || [])[+cp.dataset.cp] || {}, b = cp, t = b.textContent;
      var ok = function () { b.textContent = "Copiado ✓"; setTimeout(function () { b.textContent = t; }, 1800); };
      try { navigator.clipboard.writeText(String(f.chave || "")).then(ok, function () { prompt("Copie:", f.chave); }); } catch (x) { prompt("Copie:", f.chave); }
    }
    if (fe) { try { sessionStorage.setItem("ltCob_" + LOJA_ID + "_" + hoje(), "1"); } catch (x) {} some(); }
  });
  var s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
  FBAPP.auth().onAuthStateChanged(function (u) {
    if (parar) { parar(); parar = null; } dados = null; some();
    if (!u) return;
    parar = db.collection("cobranca").doc(LOJA_ID).onSnapshot(function (d) { dados = d.exists ? d.data() : null; avalia(); }, function () { dados = null; some(); });
  });
  clearInterval(timer); timer = setInterval(avalia, 60000);
})();
