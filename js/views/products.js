// Produtos de Lojistas e Armeiros: feed separado, lojas favoritas, avisos para quem favoritou
import { db, doc, setDoc, deleteDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp } from "../fb.js";
import { S, track, isType } from "../state.js";
import { $, esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, when, getUsers, userLink, safeUrl, ytEmbed } from "../ui.js";
import { notify, report } from "../data.js";

const brl = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function productCard(p, store) {
  const mine = p.author === S.user.uid;
  const link = safeUrl(p.link);
  return `<article class="card prod" data-pid="${esc(p.id)}">
    ${p.media?.length ? `<div class="pics" style="margin:-14px -14px 10px">${p.media.map(m => img(m, "", p.title)).join("")}</div>` : ""}
    <p class="price">${brl(p.price)}</p><h3>${esc(p.title)}</h3>
    ${userLink(store)}
    ${p.desc ? `<p class="txt" style="margin-top:8px">${esc(p.desc)}</p>` : ""}
    ${ytEmbed(p.video)}
    <div class="row" style="justify-content:space-between;align-items:center"><small class="meta">${when(p.ts)}</small>
      <span>${link ? `<a class="pri" style="display:inline-grid;place-items:center;text-decoration:none" href="${esc(link)}" target="_blank" rel="noopener">Comprar</a>` : ""}
      ${mine || S.admin ? `<button class="x" data-delprod="${esc(p.id)}">Apagar</button>` : `<button class="x" data-repprod="${esc(p.id)}/${esc(p.author)}">Denunciar</button>`}</span></div>
  </article>`;
}

export async function renderProducts(el, _, alive) {
  let all = [], favs = new Set(), filt = "todos", users = {};
  const seller = isType("lojista", "armeiro") || !!S.me.armeiro || S.admin;
  el.innerHTML = `<div class="sec"><div><h2>Produtos</h2><p>Lançamentos e ofertas das lojas e armeiros.</p></div>${seller ? '<button class="pri" id="np">+ Produto</button>' : ""}</div>
    <div class="chips" id="pf"><button data-f="todos" class="on">Todos</button><button data-f="fav">Lojas favoritas</button></div>
    <div class="grid" id="plist"><p class="meta">Carregando…</p></div>`;
  const draw = () => {
    const v = filt === "fav" ? all.filter(p => favs.has(p.author)) : all;
    $("#plist", el).innerHTML = v.map(p => productCard(p, users[p.author])).join("") ||
      `<div class="empty"><h3>Nada por aqui</h3><p>${filt === "fav" ? "Favorite lojas no perfil delas para ver os produtos aqui." : "Nenhum produto publicado ainda."}</p></div>`;
  };
  getDocs(query(collection(db, "favorites"), where("user", "==", S.user.uid), limit(500))).then(s => { favs = new Set(s.docs.map(d => d.data().store)); if (alive() && filt === "fav") draw(); }).catch(() => { });
  track(onSnapshot(query(collection(db, "products"), orderBy("ts", "desc"), limit(80)), async s => {
    all = s.docs.map(d => ({ id: d.id, ...d.data() }));
    Object.assign(users, await getUsers(all.map(p => p.author)));
    if (alive()) draw();
  }, err => { if (alive()) $("#plist", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; }));
  $("#pf", el).onclick = e => { const b = e.target.closest("button"); if (!b) return; filt = b.dataset.f; el.querySelectorAll("#pf button").forEach(x => x.classList.toggle("on", x === b)); draw(); };
  $("#np", el)?.addEventListener("click", newProduct);
  el.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.delprod) { if (!await confirmBox("Apagar este produto?", "Apagar")) return; const gone = all.find(x => x.id === b.dataset.delprod); await deleteDoc(doc(db, "products", b.dataset.delprod)); dropMedia(gone?.media); toast("Produto apagado."); }
      if (b.dataset.repprod) { const [ref, tg] = b.dataset.repprod.split("/"); report("product", ref, tg); }
    } catch (err) { toast(errMsg(err)); }
  };
}

function newProduct() {
  modal("Novo produto", `<form>
    <label>Nome do produto<input name="t" required maxlength="120"></label>
    <label>Preço (R$)<input name="p" type="number" min="0" step="0.01" inputmode="decimal" required></label>
    <label>Descrição<textarea name="d" rows="4" maxlength="2000"></textarea></label>
    <label>Fotos (até 4)<input name="f" type="file" accept="image/*" multiple required></label>
    <label>Vídeo (link do YouTube, opcional)<input name="v" type="url" maxlength="300" placeholder="https://youtube.com/…"></label>
    <label>Link para comprar no e-commerce (opcional)<input name="l" type="url" maxlength="300" placeholder="https://…"></label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Publicar</button></div></form>`, (b, close) => {
    b.querySelector("form").onsubmit = async e => {
      e.preventDefault(); const f = e.target, btn = f.querySelector(".pri");
      if (f.l.value && !safeUrl(f.l.value)) return toast("O link precisa começar com https://");
      btn.disabled = true; btn.textContent = "Publicando…";
      try {
        const media = [];
        for (const file of [...f.f.files].slice(0, 4)) media.push(await saveMedia(file, S.user.uid));
        const ref = doc(collection(db, "products"));
        const title = f.t.value.trim();
        await setDoc(ref, { author: S.user.uid, title, price: Number(f.p.value), desc: f.d.value.trim(), media, video: safeUrl(f.v.value), link: safeUrl(f.l.value), ts: serverTimestamp() });
        close(); toast("Produto publicado!");
        // avisa quem favoritou a loja
        const fs = await getDocs(query(collection(db, "favorites"), where("store", "==", S.user.uid), limit(300)));
        fs.docs.forEach(d => notify(d.data().user, "product", ref.id, title));
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = "Publicar"; }
    };
  });
}
