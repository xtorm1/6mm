// Buscar: encontre operadores, equipes, associações, lojas e armeiros
import { db, collection, query, where, orderBy, limit, getDocs, getDoc, doc, startAfter } from "../fb.js";
import { S } from "../state.js";
import { $, esc, errMsg, userLink, TYPES } from "../ui.js";
import { UFS, UF_NOMES } from "../geo.js";

export async function renderSearch(el, _, alive) {
  let tf = "todos", q = "", timer = 0, seq = 0, loc = "", rec = false;
  el.innerHTML = `<div class="col">
    <div class="sec"><div><h2>Buscar</h2><p>Encontre equipes, operadores, associações, lojas e armeiros.</p></div></div>
    <input id="sq" type="search" placeholder="Digite o nome…" aria-label="Buscar pelo nome" autocomplete="off">
    <div class="chips" id="st" style="margin-top:10px">${[["todos", "Todos"], ...Object.entries(TYPES), ["campos", "🏞️ Campos"]].map(([k, l]) => `<button data-t="${k}" class="${k === tf ? "on" : ""}">${l}</button>`).join("")}</div>
    <label id="locw" style="margin-top:10px">Localização<select id="loc"><option value="">Todo o Brasil e exterior</option><optgroup label="Regiões">${Object.keys(UFS).map(r => `<option value="r:${r}">${r}</option>`).join("")}<option value="r:Exterior">Exterior</option></optgroup>${Object.entries(UFS).map(([r, l]) => `<optgroup label="${r}">${l.map(u => `<option value="u:${u}">${u} · ${UF_NOMES[u]}</option>`).join("")}</optgroup>`).join("")}</select></label>
    <label id="recw" class="inline" style="display:none;margin:8px 0 0"><input type="checkbox" id="rec"> Só equipes <b>recrutando</b></label>
    <div class="people" id="sr"><p class="meta">Carregando…</p></div></div>`;
  const col = collection(db, "users");
  const PAGE = 30; let pager = null, base = null, io = null;
  // cidade na mesma linha do tipo/classes (o @ fica no perfil, para economizar espaço)
  const item = u => `<div class="sres">${userLink(u, { badge: u.id === S.user.uid ? '<small class="chip o eu">você</small>' : "", after: u.city ? `<small class="ucity">📍 ${esc(u.city)}</small>` : "" })}</div>`;
  const filt = docs => {
    let list = docs.map(d => ({ id: d.id, ...d.data() }));
    if (tf === "armeiro") list = list.filter(u => u.type === "armeiro" || u.armeiro);
    else if (tf !== "todos" && tf !== "campos") list = list.filter(u => u.type === tf);
    if (tf === "equipe" && rec) list = list.filter(u => u.recruiting);
    if (loc) list = list.filter(u => loc[0] === "r" ? u.region === loc.slice(2) : u.uf === loc.slice(2));
    return list;
  };
  // rolagem infinita: quando o aviso "Carregando mais…" aparece na tela, busca a próxima página
  function watchMore(my) {
    io?.disconnect();
    const m = $("#smore", el); if (!m || !pager) return;
    io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting || !pager || my !== seq) return;
      io.disconnect();
      const p = pager; pager = null;
      try {
        const ds = (await getDocs(query(collection(db, "users"), ...p.base, startAfter(p.last), limit(PAGE)))).docs;
        if (!alive() || my !== seq) return;
        if (ds.length === PAGE) pager = { base: p.base, last: ds[ds.length - 1] };
        m.insertAdjacentHTML("beforebegin", filt(ds).filter(u => u.id !== S.user.uid).map(item).join(""));
        if (pager) watchMore(my); else m.remove();
      } catch { m.textContent = "Não foi possível carregar mais."; }
    }, { rootMargin: "300px" });
    io.observe(m);
  }
  async function run() {
    const my = ++seq, box = $("#sr", el);
    // campos de jogo: busca pelo nome e pela cidade, com o filtro de localização
    if (tf === "campos") {
      box.innerHTML = '<p class="meta">Buscando…</p>';
      try {
        const { listFields } = await import("./fields.js");
        const nq = x => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const t = nq(q.replace(/^@/, ""));
        let l = await listFields();
        if (my !== seq) return;
        if (t) l = l.filter(f => nq(`${f.name} ${f.mun}`).includes(t));
        if (loc) l = l.filter(f => loc[0] === "r" ? f.region === loc.slice(2) : f.uf === loc.slice(2));
        box.innerHTML = l.map(f => `<a class="sres sfield" href="#campo/${esc(f.id)}"><span class="fic">🏞️</span><span><b>${esc(f.name)}</b><small>📍 ${esc(f.uf === "EX" ? f.mun : f.mun + "/" + f.uf)}</small></span></a>`).join("")
          || `<div class="empty"><h3>Nenhum campo encontrado</h3><p>Equipes e Associações cadastram campos em <a href="#campos">Eventos › Campos</a>.</p></div>`;
      } catch (e) { box.innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; }
      return;
    }
    base = null; io?.disconnect();
    try {
      let qq;
      if (q.startsWith("@")) qq = null;
      else if (q) qq = query(col, where("searchName", ">=", q), where("searchName", "<=", q + ""), orderBy("searchName"), limit(60));
      else if (tf === "armeiro") qq = null; // armeiros: perfis de Armeiro + Operadores que também são armeiros
      // listas sem busca por nome vêm em páginas de 30, carregando mais ao rolar
      else {
        const L = loc ? [where(loc[0] === "r" ? "region" : "uf", "==", loc.slice(2))] : [];
        base = tf === "equipe" && rec ? [where("type", "==", "equipe"), where("recruiting", "==", true), ...L]
          : tf !== "todos" ? [where("type", "==", tf), ...L]
          : L.length ? L : [orderBy("createdAt", "desc")];
        qq = query(col, ...base, limit(PAGE));
      }
      let docs; pager = null;
      // busca por @nome (link curto)
      if (q.startsWith("@")) {
        const h = await getDoc(doc(db, "handles", q.slice(1))).catch(() => null);
        const u = h?.exists() ? await getDoc(doc(db, "users", h.data().uid)) : null;
        docs = u?.exists() ? [u] : [];
      }
      else if (qq) { docs = (await getDocs(qq)).docs; if (base && docs.length === PAGE) pager = { base, last: docs[docs.length - 1] }; }
      else {
        const [a, b] = await Promise.all([getDocs(query(col, where("type", "==", "armeiro"), limit(60))), getDocs(query(col, where("armeiro", "==", true), limit(60)))]);
        docs = [...a.docs, ...b.docs];
      }
      if (!alive() || my !== seq) return;
      let list = filt(docs);
      // o seu próprio perfil aparece primeiro
      list.sort((x, y) => (y.id === S.user.uid) - (x.id === S.user.uid));
      box.innerHTML = list.length ? list.map(item).join("") + (pager ? '<p class="meta smore" id="smore">Carregando mais…</p>' : "")
        : `<div class="empty"><h3>Ninguém encontrado</h3><p>${q ? "Confira o nome ou digite só o começo dele." : "Ainda não há perfis desse tipo."}</p></div>`;
      watchMore(my);
    } catch (e) { if (alive() && my === seq) box.innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; }
  }
  $("#sq", el).addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); clearTimeout(timer); timer = setTimeout(run, 300); });
  $("#st", el).onclick = e => { const b = e.target.closest("button"); if (!b) return; tf = b.dataset.t; $("#recw", el).style.display = tf === "equipe" ? "block" : "none"; el.querySelectorAll("#st button").forEach(x => x.classList.toggle("on", x === b)); run(); };
  $("#loc", el).onchange = e => { loc = e.target.value; run(); };
  $("#rec", el).onchange = e => { rec = e.target.checked; run(); };
  run();
}
