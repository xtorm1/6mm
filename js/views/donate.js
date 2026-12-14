// Apoie o 6mm: contribuição via Pix (copia e cola e QR Code) para manter o site
import { esc, toast, modal } from "../ui.js";

const CHAVE = "+5544999122366"; // chave Pix (celular)
const PIX = {
  "2": "00020126520014br.gov.bcb.pix0114+55449991223660212Apoio ao 6mm52040000530398654042.005802BR59156MM REDE SOCIAL6008DOURADOS62070503***6304F52D",
  "5": "00020126520014br.gov.bcb.pix0114+55449991223660212Apoio ao 6mm52040000530398654045.005802BR59156MM REDE SOCIAL6008DOURADOS62070503***63042059",
  "10": "00020126520014br.gov.bcb.pix0114+55449991223660212Apoio ao 6mm520400005303986540510.005802BR59156MM REDE SOCIAL6008DOURADOS62070503***630423FC",
  "livre": "00020126520014br.gov.bcb.pix0114+55449991223660212Apoio ao 6mm5204000053039865802BR59156MM REDE SOCIAL6008DOURADOS62070503***630454ED"
};

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch { }
    t.remove(); return ok;
  }
}
let qrLib = null;
function loadQR() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  if (!qrLib) qrLib = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
    s.onload = () => res(window.qrcode); s.onerror = rej; document.head.append(s);
  });
  return qrLib;
}

export function openDonate() {
  const opts = [["2", "R$ 2"], ["5", "R$ 5"], ["10", "R$ 10"], ["livre", "Outro valor"]];
  modal("Apoie o 6mm", `<button class="ghost" id="pixback" style="margin-bottom:10px">← Voltar</button><p>O 6mm é gratuito e feito por quem joga Airsoft. Se quiser ajudar a manter e melhorar o site, contribua com qualquer valor via Pix.</p>
    <div class="pixopts" role="group" aria-label="Escolha o valor">${opts.map(([k, l], i) => `<button class="ghost ${i === 1 ? "on" : ""}" data-v="${k}">${l}</button>`).join("")}</div>
    <div class="pixbox"><div id="pixqr" class="pixqr" aria-label="QR Code Pix"></div>
      <p class="meta" id="pixtip"></p>
      <textarea id="pixcode" rows="3" readonly aria-label="Código Pix copia e cola"></textarea>
      <button class="pri" id="pixcopy" style="width:100%;margin-top:8px">Copiar código Pix</button>
      <p class="meta" style="margin-top:12px">Chave Pix (celular): <b>${esc(CHAVE)}</b> <button class="x" id="keycopy">copiar chave</button></p></div>
    <button class="ghost" id="pixhome" style="width:100%;margin-top:14px">← Voltar à tela inicial</button>`, (b, close) => {
    b.querySelector("#pixhome").onclick = () => { close(); location.hash = "#feed"; };
    b.querySelector("#pixback").onclick = () => { close(); location.hash = "#feed"; };
    const show = v => {
      const code = PIX[v];
      b.querySelector("#pixcode").value = code;
      b.querySelector("#pixtip").textContent = v === "livre"
        ? "Abra o app do seu banco, escolha Pix › Copia e cola (ou leia o QR Code) e digite o valor que quiser."
        : `Abra o app do seu banco, escolha Pix › Copia e cola e cole o código, ou leia o QR Code. O valor de R$ ${v},00 já vem preenchido.`;
      b.querySelectorAll(".pixopts button").forEach(x => x.classList.toggle("on", x.dataset.v === v));
      const box = b.querySelector("#pixqr");
      box.innerHTML = '<p class="meta">Gerando QR Code…</p>';
      loadQR().then(qrcode => { const q = qrcode(0, "M"); q.addData(code); q.make(); box.innerHTML = q.createSvgTag(4, 2); })
        .catch(() => { box.innerHTML = ""; });
    };
    b.querySelector(".pixopts").onclick = e => { const x = e.target.closest("button"); if (x) show(x.dataset.v); };
    b.querySelector("#pixcopy").onclick = async () => toast(await copy(b.querySelector("#pixcode").value) ? "Código Pix copiado! Cole no app do seu banco." : "Não deu para copiar. Selecione o código e copie manualmente.");
    b.querySelector("#keycopy").onclick = async () => toast(await copy(CHAVE) ? "Chave Pix copiada!" : "Não deu para copiar.");
    show("5");
  });
}
