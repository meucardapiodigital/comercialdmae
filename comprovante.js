/* =====================================================================
   COMPROVANTE DO PIX   (sistema Lima Tech)
   Diminui a foto no próprio celular (fica com uns 100 KB) e aceita PDF pequeno.
   ===================================================================== */
(function (g) {
"use strict";
const MAXPDF = 350 * 1024;
const ok = s => /^data:(image\/(jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(s || "");
const ler = f => new Promise((o, n) => { const r = new FileReader(); r.onload = () => o(r.result); r.onerror = () => n(new Error("Não consegui abrir o arquivo.")); r.readAsDataURL(f); });
async function prepara(f) {
  if (f.type === "application/pdf") { if (f.size > MAXPDF) throw new Error("Este PDF é grande demais. Mande um print da tela do comprovante."); return { tipo: "document", img: await ler(f) }; }
  const u = URL.createObjectURL(f); try { const i = await new Promise((o, n) => { const x = new Image(); x.onload = () => o(x); x.onerror = () => n(new Error("Não consegui abrir essa foto. Mande um print da tela.")); x.src = u; });
    let l = 1100, q = .72, d = ""; for (let k = 0; k < 6; k++) { const e = Math.min(1, l / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(i.naturalWidth * e)); c.height = Math.max(1, Math.round(i.naturalHeight * e)); const t = c.getContext("2d"); t.fillStyle = "#fff"; t.fillRect(0, 0, c.width, c.height); t.drawImage(i, 0, 0, c.width, c.height); d = c.toDataURL("image/jpeg", q); if (d.length < 170000) break; l *= .8; q -= .06; }
    return { tipo: "image", img: d }; } finally { URL.revokeObjectURL(u); } }
/* só na demonstração: uma imagem marcada como simulação, para não precisar pagar nada */
function exemplo() { const c = document.createElement("canvas"); c.width = 420; c.height = 300; const t = c.getContext("2d"); t.fillStyle = "#fff"; t.fillRect(0, 0, 420, 300); t.fillStyle = "#b45309"; t.fillRect(0, 0, 420, 58); t.fillStyle = "#fff"; t.font = "bold 24px sans-serif"; t.textAlign = "center"; t.fillText("SIMULAÇÃO", 210, 38); t.fillStyle = "#222"; t.font = "bold 22px sans-serif"; t.fillText("Aqui aparece a foto", 210, 130); t.fillText("do comprovante do cliente", 210, 160); t.font = "17px sans-serif"; t.fillStyle = "#666"; t.fillText("Nenhum pagamento foi feito", 210, 215); return { tipo: "image", img: c.toDataURL("image/jpeg", .8) }; }
g.COMPROVANTE = { ok, prepara, exemplo };
})(window);
