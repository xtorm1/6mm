// Inscrição com Pix: o organizador informa valor e chave; o operador copia o "Pix copia e cola"
// e avisa que pagou; o organizador confirma na lista de confirmados.
import { db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, limit, serverTimestamp } from "./fb.js";
import { S } from "./state.js";
import { esc, toast, errMsg, modal } from "./ui.js";
import { notify } from "./data.js";

export const brl = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const tira = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .\-@+]/g, "").trim();
const f = (id, v) => id + String(v.length).padStart(2, "0") + v;
function crc16(s) {
  let c = 0xFFFF;
  for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) c = c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1; c &= 0xFFFF; }
  return c.toString(16).toUpperCase().padStart(4, "0");
}
// chave: e-mail, chave aleatória, CPF/CNPJ (só números) ou telefone (+55…)
export function normChave(k) {
  k = String(k || "").trim();
  if (k.includes("@")) return k.toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return k.toLowerCase();
  if (k.startsWith("+")) return "+" + k.replace(/\D/g, "");
  return k.replace(/\D/g, "");
}
// "Pix copia e cola" (BR Code estático com valor)
export function brCode({ chave, nome, cidade, valor, txid }) {
  const mai = f("00", "br.gov.bcb.pix") + f("01", normChave(chave));
  let p = f("00", "01") + f("26", mai) + f("52", "0000") + f("53", "986") + (valor > 0 ? f("54", Number(valor).toFixed(2)) : "") +
    f("58", "BR") + f("59", tira(nome).slice(0, 25) || "6mm") + f("60", tira(cidade).slice(0, 15) || "BRASIL") +
    f("62", f("05", (tira(txid).replace(/[^A-Za-z0-9]/g, "").slice(0, 25)) || "***")) + "6304";
  return p + crc16(p);
}

// operador: pagar a inscrição
export async function payModal(ev) {
  const px = ev.pix; if (!px?.chave) return;
  const me = S.user?.uid, ref = doc(db, "pagamentos", `${ev.id}_${me}`);
  const cur = me ? await getDoc(ref).then(s => s.data()).catch(() => null) : null;
  const code = brCode({ chave: px.chave, nome: px.nome, cidade: px.cidade || ev.city, valor: px.valor, txid: "6MM" + ev.id.slice(0, 18) });
  modal("💰 Inscrição", `<p style="margin-top:0"><b>${brl(px.valor)}</b> para <b>${esc(px.nome || "o organizador")}</b>${px.obs ? `<br><span class="meta">${esc(px.obs)}</span>` : ""}</p>
    <ol class="instp"><li>Toque em <b>Copiar Pix copia e cola</b>.</li><li>No app do seu banco, escolha <b>Pix › Copia e cola</b> e cole. O valor já vem preenchido.</li><li>Depois de pagar, volte aqui e toque em <b>Já paguei</b>.</li></ol>
    <div class="agl"><button class="pri" id="pxcc">📋 Copiar Pix copia e cola</button><button class="ghost" id="pxk">Copiar só a chave (${esc(px.chave)})</button></div>
    <p class="meta" id="pxst" style="margin:4px 0 10px">${cur?.status === "confirmado" ? "✅ Pagamento confirmado pelo organizador." : cur?.status === "informado" ? "⏳ Você avisou que pagou. Aguardando o organizador confirmar." : ""}</p>
    <div class="row"><button class="ghost" data-close>Fechar</button>${cur ? "" : '<button class="pri" id="pxok">✓ Já paguei</button>'}</div>`, (b, close) => {
    const cp = (t, m) => navigator.clipboard?.writeText(t).then(() => toast(m), () => toast(t));
    b.querySelector("#pxcc").onclick = () => cp(code, "Pix copiado! Cole no app do seu banco.");
    b.querySelector("#pxk").onclick = () => cp(px.chave, "Chave Pix copiada!");
    b.querySelector("#pxok")?.addEventListener("click", async e => {
      e.currentTarget.disabled = true;
      try {
        await setDoc(ref, { ev: ev.id, uid: me, status: "informado", ts: serverTimestamp() });
        notify(ev.author, "pixinfo", ev.id, ev.name); if (ev.team) notify(ev.team, "pixinfo", ev.id, ev.name);
        toast("Pronto! O organizador vai confirmar o pagamento."); close();
      } catch (err) { toast(errMsg(err)); e.currentTarget.disabled = false; }
    });
  });
}

// organizador: pagamentos do evento { uid: status }
export async function paymentsOf(evId) {
  const m = {};
  try { (await getDocs(query(collection(db, "pagamentos"), where("ev", "==", evId), limit(400)))).docs.forEach(d => { m[d.data().uid] = d.data().status; }); } catch { }
  return m;
}
// organizador: confirmar / desfazer (também para quem pagou em dinheiro)
export async function setPaid(ev, uid, pago) {
  const ref = doc(db, "pagamentos", `${ev.id}_${uid}`);
  if (pago) { await setDoc(ref, { ev: ev.id, uid, status: "confirmado", by: S.user.uid, ts: serverTimestamp() }); notify(uid, "pixok", ev.id, ev.name); }
  else await deleteDoc(ref);
}
