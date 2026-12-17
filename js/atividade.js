// Atividade da equipe: registro permanente de quem fez o quê em nome da equipe
// (publicações, jogos marcados, propostas, novas datas, aprovação de membros).
// Só a conta da equipe, os Team Leaders e o admin leem. Ninguém edita nem apaga.
import { db, doc, getDocs, setDoc, collection, query, limit, serverTimestamp } from "./fb.js";
import { S } from "./state.js";
import { esc, modal, getUsers, when } from "./ui.js";

// id = tempo invertido: a ordem natural já traz os mais recentes primeiro
const rid = () => String(9e15 - Date.now()).padStart(16, "0") + Math.random().toString(36).slice(2, 6);
export function logTeam(team, acao, texto = "", ref = "") {
  if (!team || !S.user) return;
  setDoc(doc(db, "users", team, "atividade", rid()), { by: S.user.uid, acao, texto: String(texto).slice(0, 140), ref: String(ref || ""), ts: serverTimestamp() }).catch(() => { });
}

const FRASE = {
  post: "publicou no feed", evento: "marcou o jogo", proposta_ok: "aprovou a proposta de evento", proposta_no: "recusou a proposta de evento",
  data_ok: "aprovou a nova data de", membro_ok: "aprovou a entrada de", membro_no: "recusou o pedido de"
};
const LINK = { post: r => "#post/" + r, evento: r => "#evento/" + r, proposta_ok: r => "#evento/" + r, data_ok: r => "#evento/" + r, membro_ok: r => "#perfil/" + r };

export async function openActivity(team) {
  const close = modal("📜 Atividade da equipe", `<p class="meta" style="margin:0 0 8px">Quem fez o quê em nome da equipe. Visível só para a equipe, os Team Leaders e a administração.</p><div class="atl" id="atl"><p class="meta">Carregando…</p></div>`, async b => {
    try {
      const s = await getDocs(query(collection(db, "users", team, "atividade"), limit(100)));
      const rows = s.docs.map(d => d.data()), us = await getUsers([...new Set(rows.map(r => r.by))]);
      b.querySelector("#atl").innerHTML = rows.map(r => {
        const quem = r.by === team ? "A própria equipe" : esc(us[r.by]?.name || "—"), link = r.ref && LINK[r.acao]?.(r.ref);
        return `<div><b>${quem}</b> ${FRASE[r.acao] || esc(r.acao)}${r.texto ? `: ${link ? `<a href="${esc(link)}">${esc(r.texto)}</a>` : `“${esc(r.texto)}”`}` : ""}<small>${when(r.ts)}</small></div>`;
      }).join("") || '<p class="meta">Nenhuma atividade registrada ainda.</p>';
    } catch { b.querySelector("#atl").innerHTML = '<p class="meta">Só a equipe, os Team Leaders e a administração veem a atividade.</p>'; }
  });
  return close;
}
