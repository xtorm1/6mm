// Market (antes "Produtos") de Lojistas e Armeiros: seções separadas, lojas favoritas, avisos para quem favoritou
import { db, doc, getDoc, setDoc, deleteDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp } from "../fb.js";
import { S, track, isType } from "../state.js";
import { $, esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, when, getUsers, userLink, safeUrl, ytEmbed, avatar, VERIF, SHARE_ICON, shareLink } from "../ui.js";
import { notify, report } from "../data.js";

const brl = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function productCard(p, store) {
  const mine = p.author === S.user.uid;
  const link = safeUrl(p.link);
  return `<article class="card prod" data-pid="${esc(p.id)}"><button class="pshare2" data-shprod="${esc(p.id)}" aria-label="Compartilhar anúncio" title="Compartilhar anúncio">${SHARE_ICON}</button>
    ${p.media?.length ? `<div class="pics" style="margin:-14px -14px 10px">${p.media.map(m => img(m, "", p.title)).join("")}</div>` : ""}
    ${p.oldPrice > p.price ? `<span class="promo">PROMOÇÃO −${Math.round((1 - p.price / p.oldPrice) * 100)}%</span>` : ""}
    <p class="price">${p.oldPrice > p.price ? `<s>${brl(p.oldPrice)}</s> ` : ""}${brl(p.price)}</p><h3>${esc(p.title)}</h3>
    ${userLink(store)}
    ${p.desc ? `<p class="txt" style="margin-top:8px">${esc(p.desc)}</p>` : ""}
    ${ytEmbed(p.video)}
    <div class="row" style="justify-content:space-between;align-items:center"><small class="meta">${when(p.ts)}</small>
      <span>${link ? `<a class="pri" style="display:inline-grid;place-items:center;text-decoration:none" href="${esc(link)}" target="_blank" rel="noopener">Comprar</a>` : ""}
      ${mine || S.admin ? `<button class="x" data-delprod="${esc(p.id)}">Apagar</button>` : `<button class="x" data-repprod="${esc(p.id)}/${esc(p.author)}">Denunciar</button>`}</span></div>
  </article>`;
}

export const shareProduct = (p, store) => shareLink(p.title + " · 6mm Market", `🛒 ${p.title} · ${brl(p.price)}${p.oldPrice > p.price ? ` (antes ${brl(p.oldPrice)})` : ""}${store ? `\n${store.name}` : ""}\nVeja no 6mm Market:`, `#market/produto/${p.id}`, p.media?.[0]);

// Market: duas seções, Lojistas e Armeiros (Operador que também é armeiro conta como Armeiro)
const sideOf = u => u?.type === "armeiro" || (u?.type === "operador" && u?.armeiro) ? "armeiro" : "loja";
const SIDES = { loja: ["Lojistas", "Lojas", "Ofertas e lançamentos das lojas."], armeiro: ["Armeiros", "Armeiros", "Serviços, upgrades e peças dos armeiros."], used: ["Usados", "Usados", "Equipamento usado à venda entre operadores."] };

export async function renderProducts(el, arg, alive) {
  // links: #market/armeiros, #market/usados, #market/usados/ID (anúncio), #market/produto/ID
  const [sec, oid = ""] = String(arg || "").split("/");
  let openProd = sec === "produto" ? oid : "";
  let all = [], favs = new Set(), filt = "todos", users = {}, side = sec === "armeiros" ? "armeiro" : sec === "usados" ? "used" : "loja";
  const sellers = {};
  const seller = isType("lojista", "armeiro") || !!S.me.armeiro || S.admin;
  el.innerHTML = `<div class="sec"><div><h2>Market</h2><p id="mdesc"></p></div></div>
    <div class="mbar"><div class="seg" id="mside" role="tablist">${Object.entries(SIDES).map(([k, [l]]) => `<button role="tab" data-side="${k}">${l}</button>`).join("")}</div><button class="pri" id="np">+ Anunciar</button></div>
    <div id="mpeople" class="mpeople"></div>
    <div class="chips" id="pf"><button data-f="todos" class="on">Todos</button><button data-f="fav">Favoritos</button></div>
    <div class="grid" id="plist"><p class="meta">Carregando…</p></div><div id="uwrap" hidden></div>`;
  let usedCtl = null;
  // lojas ou armeiros cadastrados (faixa de perfis no topo de cada seção)
  async function people() {
    const box = $("#mpeople", el);
    if (!sellers[side]) {
      const col = collection(db, "users");
      const qs = side === "loja" ? [query(col, where("type", "==", "lojista"), limit(40))] : [query(col, where("type", "==", "armeiro"), limit(40)), query(col, where("armeiro", "==", true), limit(40))];
      const ds = (await Promise.all(qs.map(q => getDocs(q).catch(() => null)))).flatMap(x => x ? x.docs : []);
      sellers[side] = ds.map(d => ({ id: d.id, ...d.data() })).filter(u => sideOf(u) === side);
    }
    if (!alive()) return;
    const l = [...sellers[side]].sort((a, b) => (S.me.uf && b.uf === S.me.uf) - (S.me.uf && a.uf === S.me.uf) || (b.verified ? 1 : 0) - (a.verified ? 1 : 0));
    box.innerHTML = l.length ? l.map(u => `<a href="#perfil/${esc(u.id)}" title="${esc(u.name)}">${avatar(u)}<span>${esc(u.name)}${u.verified ? " " + VERIF : ""}</span>${u.city ? `<small>${esc(u.city)}</small>` : ""}</a>`).join("")
      : `<p class="meta">Nenhum ${side === "loja" ? "lojista" : "armeiro"} cadastrado ainda.${seller ? " Seja o primeiro a anunciar!" : ' Conhece algum? Convide pelo seu Perfil (📣 Convidar amigos).'}</p>`;
  }
  const draw = () => {
    $("#mdesc", el).textContent = SIDES[side][2];
    el.querySelectorAll("#mside button").forEach(b => b.setAttribute("aria-selected", b.dataset.side === side));
    // Usados: lista e filtros próprios (todo mundo pode anunciar)
    const u = side === "used";
    ["#mpeople", "#pf", "#plist"].forEach(x => $(x, el).hidden = u);
    $("#uwrap", el).hidden = !u;
    $("#np", el).hidden = !u && !seller;
    if (u) { if (!usedCtl) import("./used.js").then(m => { usedCtl = m.mountUsed($("#uwrap", el), alive, sec === "usados" ? oid : ""); }); return; }
    const uf = S.me.uf, near = p => uf && users[p.author]?.uf === uf ? 0 : 1;
    let v = all.filter(p => sideOf(users[p.author]) === side).sort((a, b) => near(a) - near(b)); // do seu estado primeiro (mantém a ordem por data)
    if (filt === "fav") v = v.filter(p => favs.has(p.author));
    $("#plist", el).innerHTML = v.map(p => productCard(p, users[p.author])).join("") ||
      `<div class="empty"><h3>Nada por aqui</h3><p>${filt === "fav" ? `Favorite ${side === "loja" ? "lojas" : "armeiros"} no perfil deles para ver os anúncios aqui.` : `Nenhum anúncio de ${side === "loja" ? "loja" : "armeiro"} ainda.`}</p></div>`;
  };
  getDocs(query(collection(db, "favorites"), where("user", "==", S.user.uid), limit(500))).then(s => { favs = new Set(s.docs.map(d => d.data().store)); if (alive() && filt === "fav") draw(); }).catch(() => { });
  track(onSnapshot(query(collection(db, "products"), orderBy("ts", "desc"), limit(120)), async s => {
    all = s.docs.map(d => ({ id: d.id, ...d.data() }));
    Object.assign(users, await getUsers(all.map(p => p.author)));
    if (alive()) draw();
    // link compartilhado de produto: vai para a seção certa e abre o anúncio
    if (openProd && alive()) {
      const id = openProd; openProd = "";
      let p = all.find(x => x.id === id);
      if (!p) { const d = await getDoc(doc(db, "products", id)).catch(() => null); if (d?.exists()) { p = { id, ...d.data() }; Object.assign(users, await getUsers([p.author])); } }
      if (!p) return toast("Este anúncio não existe mais.");
      const sd = sideOf(users[p.author]); if (sd !== side) { side = sd; draw(); people().catch(() => { }); }
      history.replaceState(null, "", side === "armeiro" ? "#market/armeiros" : "#market");
      modal(p.title, `<div class="prodone">${productCard(p, users[p.author])}</div>`, bx => bx.addEventListener("click", e => {
        if (e.target.closest("[data-shprod]")) shareProduct(p, users[p.author]);
        const r = e.target.closest("[data-repprod]"); if (r) { const [ref, tg] = r.dataset.repprod.split("/"); report("product", ref, tg); }
      }));
    }
  }, err => { if (alive()) $("#plist", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; }));
  $("#mside", el).onclick = e => { const b = e.target.closest("button"); if (!b || b.dataset.side === side) return; side = b.dataset.side; history.replaceState(null, "", side === "armeiro" ? "#market/armeiros" : side === "used" ? "#market/usados" : "#market"); draw(); if (side !== "used") people().catch(() => { }); };
  $("#pf", el).onclick = e => { const b = e.target.closest("button"); if (!b) return; filt = b.dataset.f; el.querySelectorAll("#pf button").forEach(x => x.classList.toggle("on", x === b)); draw(); };
  draw(); if (side !== "used") people().catch(() => { });
  $("#np", el)?.addEventListener("click", () => side === "used" ? (usedCtl ? usedCtl.add() : toast("Carregando…")) : newProduct());
  el.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.delprod) { if (!await confirmBox("Apagar este produto?", "Apagar")) return; const gone = all.find(x => x.id === b.dataset.delprod); await deleteDoc(doc(db, "products", b.dataset.delprod)); dropMedia(gone?.media); toast("Produto apagado."); }
      if (b.dataset.shprod) { const p = all.find(x => x.id === b.dataset.shprod); if (p) shareProduct(p, users[p.author]); return; }
      if (b.dataset.repprod) { const [ref, tg] = b.dataset.repprod.split("/"); report("product", ref, tg); }
    } catch (err) { toast(errMsg(err)); }
  };
}

function newProduct() {
  modal("Novo produto", `<form>
    <label>Nome do produto<input name="t" required maxlength="120"></label>
    <label>Preço (R$)<input name="p" type="number" min="0" step="0.01" inputmode="decimal" required></label>
    <label>Preço antigo (opcional, para mostrar como promoção)<input name="op" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Ex.: 899,90"></label>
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
        await setDoc(ref, { author: S.user.uid, title, price: Number(f.p.value), ...(Number(f.op.value) > Number(f.p.value) ? { oldPrice: Number(f.op.value) } : {}), desc: f.d.value.trim(), media, video: safeUrl(f.v.value), link: safeUrl(f.l.value), ts: serverTimestamp() });
        close(); toast("Produto publicado!");
        // avisa quem favoritou a loja
        const fs = await getDocs(query(collection(db, "favorites"), where("store", "==", S.user.uid), limit(300)));
        fs.docs.forEach(d => notify(d.data().user, "product", ref.id, title));
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = "Publicar"; }
    };
  });
}
