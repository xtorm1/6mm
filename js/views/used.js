// Market › Usados: anúncios de equipamento usado entre pessoas (vencem em 40 dias; dá para renovar)
import { db, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, limit, getDocs, serverTimestamp, Timestamp } from "../fb.js";
import { S } from "../state.js";
import { esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, when, getUsers, userLink, linkify, SHARE_ICON, shareLink } from "../ui.js";
import { hit, watchViews, fillStats, statsLine, stAttr } from "../adstats.js";
import { UFS, UF_NOMES, ufOptions, regionOf, bindCityPicker, locPicker, bindLocPicker } from "../geo.js";
import { report } from "../data.js";

const DIAS = 40;
export const CATS = {
  replica: "Airsoft longo", pistola: "Pistola de airsoft", tatico: "Equipamento tático", protecao: "Proteção",
  vestuario: "Vestuário / camuflado", radio: "Rádio e comunicação", pecas: "Peças e upgrades", acessorios: "Acessórios"
};
const SIS = { AEG: "AEG", GBB: "GBB", Spring: "Spring", HPA: "HPA", Outro: "Outro" };
const COND = { novo: "Novo", semi: "Seminovo", usado: "Usado", reparo: "Para reparo" };
const ST = { disponivel: "Disponível", reservado: "Reservado", vendido: "Vendido" };
const brl = n => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const expMs = a => a.exp?.toMillis?.() || 0;
const daysLeft = a => Math.ceil((expMs(a) - Date.now()) / 864e5);
const loc = a => a.uf === "EX" ? a.mun : a.mun ? `${a.mun}/${a.uf}` : a.uf || "";
const norm = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function mountUsed(box, alive, openId = "") {
  let all = [], mine = [], users = {};
  const f = { cat: "", where: S.me.uf ? "u:" + S.me.uf : "", cond: "", max: "", troca: false, sis: "", q: "", sort: "rec", meus: false };
  box.innerHTML = `<div class="ufilt">
      <input id="uq" type="search" placeholder="Buscar: M4, Glock, colete…" aria-label="Buscar nos usados">
      <div class="ugrid">
        <select id="ucat" aria-label="Categoria"><option value="">Todas as categorias</option>${Object.entries(CATS).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
        ${locPicker("uwhere", { all: "Todo o Brasil", exterior: false, value: f.where })}
        <select id="ucond" aria-label="Condição"><option value="">Qualquer condição</option>${Object.entries(COND).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
        <input id="umax" type="number" min="0" inputmode="numeric" placeholder="Preço até (R$)" aria-label="Preço máximo">
        <select id="usis" aria-label="Sistema" hidden><option value="">Qualquer sistema</option>${Object.keys(SIS).map(k => `<option>${k}</option>`).join("")}</select>
        <select id="usort" aria-label="Ordenar"><option value="rec">Mais recentes</option><option value="low">Menor preço</option><option value="high">Maior preço</option></select>
      </div>
      <div class="chips" style="margin:8px 0 0"><button id="utroca">🔁 Aceita troca</button><button id="umeus">Meus anúncios</button></div>
    </div>
    <p class="meta uwarn">⚠️ O 6mm não intermedeia pagamentos. Combine em local público e confira o item antes de pagar. Réplicas: venda só para maiores de 18 anos e com ponteira laranja.</p>
    <div class="grid" id="ulist"><p class="meta">Carregando…</p></div>`;
  const $ = s => box.querySelector(s);

  const draw = () => {
    const now = Date.now(), q = norm(f.q);
    let v = f.meus ? mine : all.filter(a => a.status !== "vendido" && expMs(a) > now);
    if (!f.meus) {
      if (f.cat) v = v.filter(a => a.cat === f.cat);
      if (f.where) v = v.filter(a => f.where[0] === "r" ? a.region === f.where.slice(2) : a.uf === f.where.slice(2));
      if (f.cond) v = v.filter(a => a.cond === f.cond);
      if (f.max) v = v.filter(a => a.price <= Number(f.max));
      if (f.troca) v = v.filter(a => a.trade);
      if (f.sis && (f.cat === "replica" || f.cat === "pistola")) v = v.filter(a => a.sys === f.sis);
      if (q) v = v.filter(a => norm(`${a.title} ${a.brand || ""} ${a.desc || ""}`).includes(q));
    }
    v = [...v].sort(f.sort === "low" ? (a, b) => a.price - b.price : f.sort === "high" ? (a, b) => b.price - a.price : (a, b) => (b.ts?.toMillis?.() || 0) - (a.ts?.toMillis?.() || 0));
    queueMicrotask(() => { watchViews($("#ulist")); fillStats($("#ulist")); });
    $("#ulist").innerHTML = v.map(card).join("") || `<div class="empty"><h3>${f.meus ? "Você não tem anúncios" : "Nada encontrado"}</h3><p>${f.meus ? "Toque em <b>+ Anunciar</b> para vender um equipamento." : "Tente mudar os filtros ou escolher Todo o Brasil."}</p></div>`;
  };
  const card = a => {
    const left = daysLeft(a), venc = left <= 0;
    return `<div class="ucw" data-st="${esc(stAttr("used", a.id, a.author))}"><button class="ushare" data-ush="${esc(a.id)}" aria-label="Compartilhar anúncio" title="Compartilhar anúncio">${SHARE_ICON}</button><button class="card ucard" data-u="${esc(a.id)}">
      <div class="upic">${a.media?.[0] ? img(a.media[0], "", a.title) : '<span>📦</span>'}${a.status !== "disponivel" ? `<em class="ust ${a.status}">${ST[a.status]}</em>` : venc ? '<em class="ust vencido">Vencido</em>' : ""}</div>
      <b class="price">${brl(a.price)}</b><span class="ut">${esc(a.title)}</span>
      <small>${esc(COND[a.cond] || "")}${a.trade ? " · 🔁 troca" : ""}</small><small>📍 ${esc(loc(a))}</small>
      ${f.meus ? `<small class="${left <= 7 ? "uexp" : ""}">${venc ? "Vencido — renove" : `Vence em ${left} dia${left === 1 ? "" : "s"}`}</small>` : ""}${a.author === S.user?.uid ? statsLine("used", a.id) : ""}</button></div>`;
  };

  async function load() {
    try {
      const [s, m] = await Promise.all([
        getDocs(query(collection(db, "used"), where("exp", ">=", Timestamp.now()), limit(400))),
        getDocs(query(collection(db, "used"), where("author", "==", S.user.uid), limit(60)))
      ]);
      all = s.docs.map(d => ({ id: d.id, ...d.data() }));
      mine = m.docs.map(d => ({ id: d.id, ...d.data() }));
      users = await getUsers([...new Set(all.map(a => a.author))]);
      if (alive()) draw();
      // link compartilhado (#market/usados/ID): abre o anúncio direto
      if (openId && alive()) {
        const id = openId; openId = "";
        let a = [...mine, ...all].find(x => x.id === id);
        if (!a) { const d = await getDoc(doc(db, "used", id)).catch(() => null); if (d?.exists()) { a = { id, ...d.data() }; Object.assign(users, await getUsers([a.author])); } }
        if (a) detail(a, users[a.author], load); else toast("Este anúncio não existe mais.");
      }
    } catch (e) { if (alive()) $("#ulist").innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; }
  }
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  on("#uq", "input", e => { f.q = e.target.value; draw(); });
  on("#ucat", "change", e => { f.cat = e.target.value; $("#usis").hidden = !(f.cat === "replica" || f.cat === "pistola"); draw(); });
  bindLocPicker($("#uwhere"), v => { f.where = v; draw(); });
  on("#ucond", "change", e => { f.cond = e.target.value; draw(); });
  on("#umax", "input", e => { f.max = e.target.value; draw(); });
  on("#usis", "change", e => { f.sis = e.target.value; draw(); });
  on("#usort", "change", e => { f.sort = e.target.value; draw(); });
  on("#utroca", "click", e => { f.troca = !f.troca; e.target.classList.toggle("on", f.troca); draw(); });
  on("#umeus", "click", e => { f.meus = !f.meus; e.target.classList.toggle("on", f.meus); draw(); });
  on("#ulist", "click", e => {
    const sh = e.target.closest("[data-ush]");
    if (sh) { const a = [...mine, ...all].find(x => x.id === sh.dataset.ush); if (a) shareUsed(a); return; }
    const b = e.target.closest("[data-u]"); if (!b) return;
    const a = [...mine, ...all].find(x => x.id === b.dataset.u); if (a) detail(a, users[a.author], load);
  });
  load();
  return { add: () => usedForm(null, load) };
}

const shareUsed = a => (hit(stAttr("used", a.id, a.author), "shares"), shareLink(a.title + " · 6mm Market", `📦 ${a.title} · ${brl(a.price)}\n${COND[a.cond] || ""}${a.trade ? " · aceita troca" : ""} · 📍 ${loc(a)}\nVeja o anúncio no 6mm Market:`, `#market/usados/${a.id}`, a.media?.[0]));

function detail(a, seller, reload) {
  const mineAd = a.author === S.user?.uid, left = daysLeft(a);
  hit(stAttr("used", a.id, a.author), "opens");
  const n = Math.min((a.media || []).length, 4);
  modal(a.title, `<div data-st="${esc(stAttr("used", a.id, a.author))}">${n ? `<div class="pics n${n}" style="margin:0 0 10px">${a.media.slice(0, 4).map(m => img(m, "", a.title)).join("")}</div>` : ""}
    <p class="price" style="font-size:24px;margin:0">${brl(a.price)}</p>
    <p class="meta" style="margin:2px 0 8px"><span class="chip">${esc(CATS[a.cat] || "")}</span><span class="chip">${esc(COND[a.cond] || "")}</span>${a.trade ? '<span class="chip o">🔁 Aceita troca</span>' : ""}${a.status !== "disponivel" ? `<span class="chip ust-${a.status}">${ST[a.status]}</span>` : ""}</p>
    ${a.sys || a.brand || a.fps ? `<p style="margin:0 0 6px">${a.sys ? `<b>Sistema:</b> ${esc(a.sys)} ` : ""}${a.brand ? `<b>Marca/modelo:</b> ${esc(a.brand)} ` : ""}${a.fps ? `<b>FPS:</b> ${esc(/^\d+([.,]\d+)?$/.test(String(a.fps).trim()) ? a.fps + " (BBs 0,20 g)" : a.fps)}` : ""}</p>` : ""}
    ${a.cat === "replica" || a.cat === "pistola" ? `<p class="legalbox">⚖️ <b>Antes de comprar:</b> a venda é só para maiores de 18 anos. Peça a <b>nota fiscal</b> ou o comprovante de origem lícita e guarde. No transporte, leve o airsoft desmuniciado e guardado, sem ficar à mostra (<a class="portlink" title="Abrir a Portaria no site da DFPC (Exército)" href="https://www.dfpc.eb.mil.br/index.php/downloads/summary/3-legislacao/207-portaria-02-colog-simulacro-e-armas-de-presso-pdf" target="_blank" rel="noopener">Portaria nº 002-COLOG/2010</a>).${a.decl ? "<br>✅ O vendedor declarou ter o comprovante de origem lícita." : ""}</p>` : ""}
    ${a.desc ? `<p class="txt">${linkify(a.desc)}</p>` : ""}
    <p class="meta">📍 ${esc(loc(a))} · anunciado ${when(a.ts)}${mineAd ? ` · ${left > 0 ? `vence em ${left} dia${left === 1 ? "" : "s"}` : "vencido"}` : ""}</p>
    ${seller ? userLink(seller) : ""}${mineAd ? statsLine("used", a.id) : ""}</div>
    <div class="row" style="justify-content:flex-start;flex-wrap:wrap">${mineAd ? `
      <button class="pri" data-x="renew">↻ Renovar (+${DIAS} dias)</button>
      ${a.status !== "disponivel" ? '<button class="ghost" data-x="disponivel">Disponível</button>' : ""}
      ${a.status !== "reservado" ? '<button class="ghost" data-x="reservado">Reservado</button>' : ""}
      ${a.status !== "vendido" ? '<button class="ghost" data-x="vendido">✓ Vendido</button>' : ""}
      <button class="ghost" data-x="edit">Editar</button><button class="x" data-x="del">Apagar</button>`
      : `${a.status !== "vendido" ? '<button class="pri" data-x="chat">💬 Tenho interesse</button>' : ""}<button class="x" data-x="rep">Denunciar</button>`}
      <button class="ghost" data-x="share" style="display:inline-flex;align-items:center;gap:6px">${SHARE_ICON} Compartilhar</button>
      ${S.admin && !mineAd ? '<button class="x" data-x="del">Apagar (admin)</button>' : ""}</div>`, (b, close) => {
    fillStats(b);
    b.onclick = async e => {
      const x = e.target.closest("[data-x]")?.dataset.x; if (!x) return;
      const ref = doc(db, "used", a.id);
      try {
        if (x === "chat") {
          hit(stAttr("used", a.id, a.author), "interest");
          try { sessionStorage.setItem("6mm:draft:" + a.author, `Olá! Tenho interesse no seu anúncio "${a.title}" (${brl(a.price)}) no 6mm. Ainda está disponível?`); } catch { }
          close(); location.hash = "#msg/" + a.author; return;
        }
        if (x === "share") return shareUsed(a);
        if (x === "rep") { close(); return report("used", a.id, a.author); }
        if (x === "edit") { close(); return usedForm(a, reload); }
        if (x === "del") { if (!await confirmBox("Apagar este anúncio?", "Apagar")) return; await deleteDoc(ref); dropMedia(a.media); toast("Anúncio apagado."); }
        else if (x === "renew") { await updateDoc(ref, { exp: Timestamp.fromMillis(Date.now() + DIAS * 864e5), ts: serverTimestamp() }); toast(`Renovado por mais ${DIAS} dias e voltou para o topo!`); }
        else { await updateDoc(ref, { status: x }); toast(`Marcado como ${ST[x].toLowerCase()}.`); }
        close(); reload();
      } catch (err) { toast(errMsg(err)); }
    };
  });
}

function usedForm(a, reload) {
  const ed = !!a; a = a || {};
  const v = k => esc(a[k] ?? "");
  modal(ed ? "Editar anúncio" : "Anunciar equipamento usado", `<form>
    <p class="legalbox">⚖️ <b>Proibido anunciar:</b> simulacros (réplicas que não disparam, de treino ou decoração), armas de fogo, munição real ou peças de arma de fogo. Airsoft só com ponteira laranja ou vermelha.</p>
    <label>Título<input name="t" required maxlength="80" placeholder="Ex.: M4 CQB Tokyo Marui com 3 magazines" value="${v("title")}"></label>
    <label>Categoria<select name="c" required>${Object.entries(CATS).map(([k, l]) => `<option value="${k}" ${k === a.cat ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <div class="usys"><label>Sistema<select name="s"><option value="">—</option>${Object.keys(SIS).map(k => `<option ${k === a.sys ? "selected" : ""}>${k}</option>`).join("")}</select></label>
      <label>FPS (BBs 0,20 g)<input name="fps" maxlength="40" inputmode="numeric" placeholder="Ex.: 370" value="${v("fps")}"></label>
      <label class="inline decl"><input type="checkbox" name="decl" ${a.decl ? "checked" : ""}> Declaro que sou maior de 18 anos e que tenho a nota fiscal ou outro comprovante de origem lícita deste airsoft, que vou repassar ao comprador.</label></div>
    <label>Marca / modelo (opcional)<input name="b" maxlength="80" value="${v("brand")}"></label>
    <label>Condição<select name="co">${Object.entries(COND).map(([k, l]) => `<option value="${k}" ${k === (a.cond || "usado") ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label>Preço (R$)<input name="p" type="number" min="0" step="0.01" inputmode="decimal" required value="${v("price")}"></label>
    <label class="inline"><input type="checkbox" name="tr" ${a.trade ? "checked" : ""}> Aceito troca</label>
    <label>Descrição (estado, o que acompanha, upgrades, defeitos…)<textarea name="d" rows="4" maxlength="2000">${v("desc")}</textarea></label>
    <label>Estado<select name="uf" required>${ufOptions(a.uf || S.me.uf || "")}</select></label>
    <label>Cidade<span class="citw"></span></label>
    <label>Fotos (até 4)${ed && a.media?.length ? " — envie novas só se quiser trocar todas" : ""}<input type="file" name="f" accept="image/*" multiple ${ed ? "" : "required"}></label>
    <p class="meta">O 6mm não vende, não recebe pagamentos e não faz entregas: só aproxima quem anuncia e quem procura. A venda, a nota fiscal e o transporte são responsabilidade de quem negocia, conforme a <a class="portlink" title="Abrir a Portaria no site da DFPC (Exército)" href="https://www.dfpc.eb.mil.br/index.php/downloads/summary/3-legislacao/207-portaria-02-colog-simulacro-e-armas-de-presso-pdf" target="_blank" rel="noopener">Portaria nº 002-COLOG/2010</a>.</p>
    <p class="meta">O anúncio fica no ar por ${DIAS} dias. Depois, é só tocar em <b>Renovar</b>.</p>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">${ed ? "Salvar" : "Publicar anúncio"}</button></div></form>`, (b, close) => {
    const fm = b.querySelector("form"), sysBox = fm.querySelector(".usys");
    const tog = () => { const arma = fm.c.value === "replica" || fm.c.value === "pistola"; sysBox.hidden = !arma; fm.decl.required = arma; };
    fm.c.onchange = tog; tog();
    bindCityPicker(fm, a.mun || (a.uf ? "" : S.me.mun || ""));
    fm.onsubmit = async e => {
      e.preventDefault(); const btn = fm.querySelector(".pri"), label = btn.textContent;
      const uf = fm.uf.value, mun = (fm.mun?.value || "").trim();
      if (!uf || !mun) return toast("Escolha o estado e a cidade.");
      const files = [...fm.f.files];
      if (files.length > 4) return toast("No máximo 4 fotos.");
      btn.disabled = true; btn.textContent = "Publicando…";
      try {
        const media = [];
        for (const x of files) media.push(await saveMedia(x, S.user.uid, 1280));
        const arma = fm.c.value === "replica" || fm.c.value === "pistola";
        const data = {
          title: fm.t.value.trim(), cat: fm.c.value, sys: arma ? fm.s.value : "", fps: arma ? fm.fps.value.trim() : "", brand: fm.b.value.trim(), decl: arma ? fm.decl.checked : false,
          cond: fm.co.value, price: Number(fm.p.value), trade: fm.tr.checked, desc: fm.d.value.trim(), uf, mun, region: regionOf(uf),
          ...(media.length ? { media } : {})
        };
        if (ed) { await updateDoc(doc(db, "used", a.id), data); if (media.length) dropMedia(a.media); }
        else await setDoc(doc(collection(db, "used")), { ...data, media, author: S.user.uid, status: "disponivel", ts: serverTimestamp(), exp: Timestamp.fromMillis(Date.now() + DIAS * 864e5) });
        close(); toast(ed ? "Anúncio atualizado." : "Anúncio publicado!"); reload();
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = label; }
    };
  });
}
