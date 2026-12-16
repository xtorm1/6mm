// Admin: escolher a Equipe/Associação dona de um cadastro (busca por nome ou @nome)
import { db, doc, getDoc, getDocs, collection, query, where, orderBy, limit } from "./fb.js";
import { esc, getUsers, avatar, TYPES } from "./ui.js";

export const ownerBox = (titulo = "Responsável (só admin)") => `<fieldset class="ownf"><legend>${titulo}</legend>
  <div class="owncur meta" style="margin:0 0 6px"></div>
  <input class="ownq" autocomplete="off" placeholder="Transferir para: nome da equipe ou @nome">
  <div class="ownres"></div></fieldset>`;

// liga a caixa; devolve uma função que diz o dono escolhido (ou null se não mudou)
export function bindOwner(root, currentId) {
  const cur = root.querySelector(".owncur"), q = root.querySelector(".ownq"), res = root.querySelector(".ownres");
  let chosen = null, t = 0;
  const show = async () => {
    const id = chosen?.id || currentId;
    const us = chosen ? { [id]: chosen } : await getUsers([id]);
    cur.innerHTML = `Atual: <b>${esc(us[id]?.name || "—")}</b>${chosen && chosen.id !== currentId ? ' <span class="chip o">vai mudar</span>' : ""}`;
  };
  show();
  q.oninput = () => {
    clearTimeout(t);
    const v = q.value.trim().toLowerCase();
    if (v.replace("@", "").length < 2) { res.innerHTML = ""; return; }
    t = setTimeout(async () => {
      let list = [];
      try {
        if (v.startsWith("@")) {
          const h = await getDoc(doc(db, "handles", v.slice(1)));
          if (h.exists()) { const us = await getUsers([h.data().uid]); if (us[h.data().uid]) list = [{ id: h.data().uid, ...us[h.data().uid] }]; }
        } else {
          const sn = await getDocs(query(collection(db, "users"), where("searchName", ">=", v), where("searchName", "<=", v + ""), orderBy("searchName"), limit(20)));
          list = sn.docs.map(x => ({ id: x.id, ...x.data() }));
        }
      } catch { }
      list = list.filter(x => x.type === "equipe" || x.type === "associacao");
      res.innerHTML = list.map(x => `<button type="button" data-own="${esc(x.id)}">${avatar(x)}<span><b>${esc(x.name)}</b><small>${esc(TYPES[x.type])}${x.city ? " · " + esc(x.city) : ""}</small></span></button>`).join("") || '<p class="meta">Nenhuma Equipe ou Associação encontrada.</p>';
      res.onclick = e => { const b = e.target.closest("[data-own]"); if (!b) return; chosen = list.find(x => x.id === b.dataset.own); res.innerHTML = ""; q.value = ""; show(); };
    }, 300);
  };
  return () => chosen && chosen.id !== currentId ? chosen.id : null;
}
