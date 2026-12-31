// Market (antes "Produtos") de Lojistas e Armeiros: seções separadas, lojas favoritas, avisos para quem favoritou
import { db, doc, getDoc, setDoc, updateDoc, deleteField, deleteDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp } from "../fb.js";
import { S, track, isType } from "../state.js";
import { $, esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, when, getUsers, userLink, safeUrl, ytEmbed, avatar, VERIF, SHARE_ICON, shareLink } from "../ui.js";
import { notify, report } from "../data.js";
import { MGR, myStores, canManageStore } from "../stores.js";
import { hit, watchViews, fillStats, statsLine, stAttr } from "../adstats.js";

const brl = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function productCard(p, store) {
  const mine = canManageStore(p.author);
  const link = safeUrl(p.link);
  return `<article class="card prod" data-pid="${esc(p.id)}" data-st="${esc(stAttr("product", p.id, p.author))}"><button class="pshare2" data-shprod="${esc(p.id)}" aria-label="Compartilhar anúncio" title="Compartilhar anúncio">${SHARE_ICON}</button>
    ${p.media?.length ? `<div class="pics" style="margin:-14px -14px 10px">${p.media.map(m => img(m, "", p.title)).join("")}</div>` : ""}
    ${p.oldPrice > p.price ? `<span class="promo">PROMOÇÃO −${Math.round((1 - p.price / p.oldPrice) * 100)}%</span>` : ""}
    <p class="price">${p.oldPrice > p.price ? `<s>${brl(p.oldPrice)}</s> ` : ""}${brl(p.price)}</p><h3>${esc(p.title)}</h3>
    ${userLink(store)}
    ${p.desc ? `<p class="txt" style="margin-top:8px">${esc(p.desc)}</p>` : ""}
    ${ytEmbed(p.video)}
    <div class="row" style="justify-content:space-between;align-items:center"><small class="meta">${when(p.ts)}</small>
      <span>${link ? `<a class="pri" style="display:inline-grid;place-items:center;text-decoration:none" href="${esc(link)}" target="_blank" rel="noopener">Comprar</a>` : ""}
      ${mine ? `<button class="ghost" data-editprod="${esc(p.id)}">Editar</button> <button class="x" data-delprod="${esc(p.id)}">Apagar</button>` : `<button class="ghost" data-intprod="${esc(p.id)}">💬 Tenho interesse</button> <button class="x" data-repprod="${esc(p.id)}/${esc(p.author)}">Denunciar</button>`}</span></div>
    ${mine ? statsLine("product", p.id) : ""}
  </article>`;
}

export const shareProduct = (p, store) => (hit(stAttr("product", p.id, p.author), "shares"), shareLink(p.title + " · 6mm Market", `🛒 ${p.title} · ${brl(p.price)}${p.oldPrice > p.price ? ` (antes ${brl(p.oldPrice)})` : ""}${store ? `\n${store.name}` : ""}\nVeja no 6mm Market:`, `#market/produto/${p.id}`, p.media?.[0]));
// "Tenho interesse" em produto: abre a conversa com a loja já com a mensagem e conta para as estatísticas
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-intprod]"); if (!b) return;
  const card = b.closest("[data-st]"), [, id, owner] = (card?.dataset.st || "").split("/"); if (!owner) return;
  if (!S.user) return; // visitante: o app pede para entrar
  hit(card.dataset.st, "interest");
  const t = card.querySelector("h3")?.textContent || "seu produto", pr = card.querySelector(".price")?.textContent.trim() || "";
  try { sessionStorage.setItem("6mm:draft:" + owner, `Olá! Tenho interesse em "${t}"${pr ? ` (${pr})` : ""} que vi no 6mm Market. Ainda está disponível?`); } catch { }
  location.hash = "#msg/" + owner;
});

// Market: duas seções, Lojistas e Armeiros (Operador que também é armeiro conta como Armeiro)
const sideOf = u => u?.type === "armeiro" || (u?.type === "operador" && u?.armeiro) ? "armeiro" : "loja";
const SIDES = { loja: ["Lojistas", "Lojas", "Ofertas e lançamentos das lojas."], armeiro: ["Armeiros", "Armeiros", "Serviços, upgrades e peças dos armeiros."], used: ["Usados", "Usados", "Equipamento usado à venda entre operadores."] };

export async function renderProducts(el, arg, alive) {
  // links: #market/armeiros, #market/usados, #market/usados/ID (anúncio), #market/produto/ID
  const [sec, oid = ""] = String(arg || "").split("/");
  let openProd = sec === "produto" ? oid : "";
  let all = [], favs = new Set(), filt = "todos", users = {}, side = sec === "armeiros" ? "armeiro" : sec === "usados" ? "used" : "loja";
  const sellers = {};
  let seller = isType("lojista", "armeiro") || !!S.me.armeiro || S.admin, stores = [];
  el.innerHTML = `<div class="sec"><div><h2>Market</h2><p id="mdesc"></p></div></div>
    <p class="legalnote">⚖️ O 6mm não vende, não recebe pagamentos e não faz entregas: só aproxima quem anuncia e quem procura. A venda, a nota fiscal e o transporte são responsabilidade de quem negocia, conforme a <a class="portlink" title="Abrir a Portaria no site da DFPC (Exército)" href="https://www.dfpc.eb.mil.br/index.php/downloads/summary/3-legislacao/207-portaria-02-colog-simulacro-e-armas-de-presso-pdf" target="_blank" rel="noopener">Portaria nº 002-COLOG/2010</a>.</p>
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
    queueMicrotask(() => { watchViews($("#plist", el)); fillStats($("#plist", el)); });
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
      hit(stAttr("product", p.id, p.author), "opens");
      modal(p.title, `<div class="prodone">${productCard(p, users[p.author])}</div>`, bx => bx.addEventListener("click", e => {
        if (e.target.closest("[data-shprod]")) shareProduct(p, users[p.author]);
        const r = e.target.closest("[data-repprod]"); if (r) { const [ref, tg] = r.dataset.repprod.split("/"); report("product", ref, tg); }
      }));
    }
  }, err => { if (alive()) $("#plist", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; }));
  $("#mside", el).onclick = e => { const b = e.target.closest("button"); if (!b || b.dataset.side === side) return; side = b.dataset.side; history.replaceState(null, "", side === "armeiro" ? "#market/armeiros" : side === "used" ? "#market/usados" : "#market"); draw(); if (side !== "used") people().catch(() => { }); };
  $("#pf", el).onclick = e => { const b = e.target.closest("button"); if (!b) return; filt = b.dataset.f; el.querySelectorAll("#pf button").forEach(x => x.classList.toggle("on", x === b)); draw(); };
  draw(); if (side !== "used") people().catch(() => { });
  // operador que administra uma loja: anuncia em nome dela
  myStores().then(l => { stores = l; if (l.length) seller = true; if (alive()) draw(); }).catch(() => { });
  $("#np", el)?.addEventListener("click", () => side === "used" ? (usedCtl ? usedCtl.add() : toast("Carregando…")) : productForm(null, stores));
  el.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.delprod) { if (!await confirmBox("Apagar este produto?", "Apagar")) return; const gone = all.find(x => x.id === b.dataset.delprod); await deleteDoc(doc(db, "products", b.dataset.delprod)); dropMedia(gone?.media); toast("Produto apagado."); }
      if (b.dataset.editprod) { const p = all.find(x => x.id === b.dataset.editprod); if (p && canManageStore(p.author)) productForm(p); return; }
      if (b.dataset.shprod) { const p = all.find(x => x.id === b.dataset.shprod); if (p) shareProduct(p, users[p.author]); return; }
      if (b.dataset.repprod) { const [ref, tg] = b.dataset.repprod.split("/"); report("product", ref, tg); }
    } catch (err) { toast(errMsg(err)); }
  };
}

// novo produto ou edição (p): preço normal + preço promocional opcional (mostra "PROMOÇÃO −X%")
function productForm(p = null, stores = []) {
  // "Anunciar como": a própria conta (se for loja/armeiro) e as lojas que o operador administra
  const own = isType("lojista", "armeiro") || !!S.me.armeiro;
  const como = [...(own ? [{ id: S.user.uid, name: S.me.name + " (você)" }] : []), ...stores];
  const ed = !!p, promo = ed && p.oldPrice > p.price, old = ed ? p.media || [] : [];
  const v = k => esc(ed ? p[k] || "" : "");
  modal(ed ? "Editar produto" : "Novo produto", `<form>
    ${!ed && como.length > 1 ? `<label>Anunciar como<select name="como">${como.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></label>` : ""}
    ${!ed && !own && como.length === 1 ? `<p class="recbox" style="margin:0 0 12px"><b>Anunciando como ${esc(como[0].name)}</b><span>Você administra esta ${como[0].type === "armeiro" ? "oficina" : "loja"}.</span></p>` : ""}
    <label>Nome do produto<input name="t" required maxlength="120" value="${v("title")}"></label>
    <div class="row" style="justify-content:stretch;margin:0;gap:10px">
      <label style="flex:1">Preço normal (R$)<input name="n" type="number" min="0" step="0.01" inputmode="decimal" required value="${ed ? esc(promo ? p.oldPrice : p.price) : ""}"></label>
      <label style="flex:1">Preço promocional (R$)<input name="pr" type="number" min="0" step="0.01" inputmode="decimal" placeholder="opcional" value="${promo ? esc(p.price) : ""}"></label></div>
    <p class="meta" style="margin:-6px 0 10px">Em promoção? Coloque o valor com desconto no <b>preço promocional</b>. O anúncio mostra o preço normal riscado e o selo <b>PROMOÇÃO −%</b>. Deixe em branco quando a promoção acabar.</p>
    <label>Descrição<textarea name="d" rows="4" maxlength="2000">${v("desc")}</textarea></label>
    ${old.length ? `<p class="meta" style="margin:0 0 4px">Fotos: toque em <b>Tirar</b> nas que quiser remover.</p><div class="epics">${old.map(m => `<label class="epic">${img(m, "", "")}<span><input type="checkbox" name="rm" value="${esc(m)}"> Tirar</span></label>`).join("")}</div>` : ""}
    <label>${ed ? "Acrescentar fotos (o total fica em até 4)" : "Fotos (até 4)"}<input name="f" type="file" accept="image/*" multiple ${ed ? "" : "required"}></label>
    <label>Vídeo (link do YouTube, opcional)<input name="v" type="url" maxlength="300" placeholder="https://youtube.com/…" value="${v("video")}"></label>
    <label>Link para comprar no e-commerce (opcional)<input name="l" type="url" maxlength="300" placeholder="https://…" value="${v("link")}"></label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">${ed ? "Salvar" : "Publicar"}</button></div></form>`, (b, close) => {
    b.querySelector("form").onsubmit = async e => {
      e.preventDefault(); const f = e.target, btn = f.querySelector(".pri"), label = btn.textContent;
      if (f.l.value && !safeUrl(f.l.value)) return toast("O link precisa começar com https://");
      const normal = Number(f.n.value), pr = f.pr.value === "" ? null : Number(f.pr.value);
      if (pr !== null && !(pr < normal)) return toast("O preço promocional precisa ser menor que o preço normal.");
      const rm = new Set([...f.querySelectorAll('[name="rm"]:checked')].map(x => x.value));
      const keep = old.filter(m => !rm.has(m)), add = [...f.f.files];
      if (keep.length + add.length > 4) return toast(`Ficariam ${keep.length + add.length} fotos. O limite é 4.`);
      if (!keep.length && !add.length) return toast("Coloque pelo menos uma foto.");
      btn.disabled = true; btn.textContent = ed ? "Salvando…" : "Publicando…";
      try {
        const media = [...keep];
        for (const file of add) media.push(await saveMedia(file, S.user.uid));
        const title = f.t.value.trim();
        const data = { title, price: pr ?? normal, desc: f.d.value.trim(), media, video: safeUrl(f.v.value), link: safeUrl(f.l.value) };
        if (ed) {
          await updateDoc(doc(db, "products", p.id), { ...data, oldPrice: pr !== null ? normal : deleteField(), edited: serverTimestamp() });
          dropMedia([...rm]);
          close(); toast("Produto atualizado!");
          return;
        }
        const ref = doc(collection(db, "products")), author = f.como?.value || (!own && como[0]?.id) || S.user.uid;
        await setDoc(ref, { author, ...data, ...(pr !== null ? { oldPrice: normal } : {}), ts: serverTimestamp() });
        close(); toast("Produto publicado!");
        // avisa quem favoritou a loja
        const loja = como.find(c => c.id === author);
        getDocs(query(collection(db, "favorites"), where("store", "==", author), limit(300)))
          .then(fs => fs.docs.forEach(d => notify(d.data().user, "product", ref.id, author === S.user.uid ? title : `${title} · ${loja?.name || ""}`))).catch(() => { });
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = label; }
    };
  });
}
