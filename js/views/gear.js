// "Meu equipamento" (loadout do operador) e avaliações de lojas e armeiros
import { db, doc, getDoc, setDoc, deleteDoc, collection, query, where, limit, getDocs, serverTimestamp } from "../fb.js";
import { S } from "../state.js";
import { esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, when, getUsers, userLink } from "../ui.js";
import { notify } from "../data.js";

// ---------- Meu equipamento ----------
const CATS = { principal: "Réplica principal", secundaria: "Réplica secundária", tatico: "Equipamento tático", protecao: "Proteção", acessorio: "Acessório" };
const MAX = 20;

export async function mountLoadout(box, id, mine) {
  let items = [];
  try { const s = await getDoc(doc(db, "loadouts", id)); items = s.exists() ? s.data().items || [] : []; }
  catch { box.innerHTML = '<p class="meta">Equipamento visível só para quem segue este perfil.</p>'; return; }
  const save = async next => {
    await setDoc(doc(db, "loadouts", S.user.uid), { items: next, ts: serverTimestamp() });
    const kept = new Set(next.map(x => x.photo));
    dropMedia(items.map(x => x.photo).filter(p => p && !kept.has(p)));
    items = next; draw();
  };
  const draw = () => {
    box.innerHTML = (items.length ? `<div class="gear">${items.map((it, i) => `<div class="card gitem">
        ${it.photo ? `<div class="gpic">${img(it.photo, "", it.name)}</div>` : ""}
        <span class="chip">${esc(CATS[it.cat] || "Item")}</span><b>${esc(it.name)}</b>
        ${it.fps ? `<span class="fpsb">⚡ ${esc(/^\d+([.,]\d+)?$/.test(String(it.fps).trim()) ? `${String(it.fps).trim()} FPS (BBs 0,20 g)` : it.fps)}</span>` : ""}${it.desc ? `<small>${esc(it.desc)}</small>` : ""}
        ${mine ? `<span class="gact"><button class="ghost" data-gedit="${i}">Editar</button><button class="x" data-gdel="${i}">Remover</button></span>` : ""}</div>`).join("")}</div>`
      : `<p class="meta">${mine ? "Mostre suas réplicas, seu equipamento tático e o FPS (BBs 0,20 g)." : "Nenhum equipamento cadastrado."}</p>`)
      + (mine && items.length < MAX ? `<button class="pri" data-gadd style="margin-top:10px">+ Adicionar equipamento</button><small class="meta" style="display:block;margin-top:4px">${items.length} de ${MAX} itens</small>` : "");
    box.querySelector("[data-gadd]")?.addEventListener("click", () => itemForm(null, it => save([...items, it])));
    box.querySelectorAll("[data-gedit]").forEach(b => b.onclick = () => { const i = +b.dataset.gedit; itemForm(items[i], it => save(items.map((x, j) => j === i ? it : x))); });
    box.querySelectorAll("[data-gdel]").forEach(b => b.onclick = async () => {
      const i = +b.dataset.gdel;
      if (!await confirmBox(`Remover "${items[i].name}" do seu equipamento?`, "Remover")) return;
      try { await save(items.filter((_, j) => j !== i)); toast("Item removido."); } catch (e) { toast(errMsg(e)); }
    });
  };
  draw();
}

// um equipamento por vez (novo ou edição)
function itemForm(it, done) {
  const ed = !!it; it = it || {};
  modal(ed ? "Editar equipamento" : "Adicionar equipamento", `<form>
    <label>Tipo<select name="cat">${Object.entries(CATS).map(([k, l]) => `<option value="${k}" ${k === it.cat ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label>Nome / modelo<input name="nm" maxlength="80" required value="${esc(it.name || "")}" placeholder="Ex.: M4 CQB Tokyo Marui"></label>
    <label>FPS com BBs 0,20 g (réplicas)<input name="fps" maxlength="40" inputmode="numeric" value="${esc(it.fps || "")}" placeholder="Ex.: 380"><small class="meta">Medido no cronógrafo com BBs de 0,20 g.</small></label>
    <label>Detalhes (upgrades, marca, cor…)<input name="desc" maxlength="200" value="${esc(it.desc || "")}"></label>
    ${it.photo ? `<span class="covprev" style="max-width:160px">${img(it.photo, "", "")}</span>` : ""}
    <label>Foto${it.photo ? " (envie outra só para trocar)" : " (opcional)"}<input type="file" name="photo" accept="image/*"></label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">${ed ? "Salvar" : "Adicionar"}</button></div></form>`, (b, close) => {
    b.querySelector("form").onsubmit = async e => {
      e.preventDefault(); const f = e.target, btn = f.querySelector(".pri"), label = btn.textContent; btn.disabled = true; btn.textContent = "Salvando…";
      try {
        let photo = it.photo || "";
        if (f.photo.files[0]) photo = await saveMedia(f.photo.files[0], S.user.uid, 900);
        await done({ cat: f.cat.value, name: f.nm.value.trim(), fps: f.fps.value.trim(), desc: f.desc.value.trim(), photo });
        close(); toast(ed ? "Equipamento atualizado!" : "Equipamento adicionado!");
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = label; }
    };
  });
}

// ---------- Avaliações (lojas e armeiros) ----------
const stars = n => `<span class="stars" aria-label="${n} de 5 estrelas">${"★".repeat(Math.round(n))}${"☆".repeat(5 - Math.round(n))}</span>`;

export async function mountReviews(box, id, u) {
  let revs = [];
  try { const s = await getDocs(query(collection(db, "reviews"), where("target", "==", id), limit(100))); revs = s.docs.map(d => ({ id: d.id, ...d.data() })); }
  catch (e) { box.innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; return; }
  revs.sort((a, b) => (b.ts?.toMillis?.() || 0) - (a.ts?.toMillis?.() || 0));
  const users = await getUsers(revs.map(r => r.author));
  const me = S.user.uid, mineRev = revs.find(r => r.author === me);
  const avg = revs.length ? revs.reduce((t, r) => t + r.stars, 0) / revs.length : 0;
  box.innerHTML = `<div class="revhead">${revs.length ? `<b class="avg">${avg.toFixed(1).replace(".", ",")}</b>${stars(avg)}<span class="meta">${revs.length} avaliaç${revs.length === 1 ? "ão" : "ões"}</span>` : '<span class="meta">Ainda sem avaliações.</span>'}
      ${id !== me ? `<button class="pri" data-rev>${mineRev ? "Editar minha avaliação" : "Avaliar"}</button>` : ""}</div>
    ${revs.slice(0, 20).map(r => `<div class="card rev">${userLink(users[r.author])}<div>${stars(r.stars)} <small class="meta">${when(r.ts)}</small></div>${r.text ? `<p class="txt">${esc(r.text)}</p>` : ""}
      ${r.author === me || S.admin ? `<button class="x" data-revdel="${esc(r.id)}">Apagar</button>` : ""}</div>`).join("")}`;
  box.querySelector("[data-rev]")?.addEventListener("click", () => reviewForm(id, u, mineRev, () => mountReviews(box, id, u)));
  box.querySelectorAll("[data-revdel]").forEach(b => b.onclick = async () => {
    if (!await confirmBox("Apagar esta avaliação?", "Apagar")) return;
    try { await deleteDoc(doc(db, "reviews", b.dataset.revdel)); mountReviews(box, id, u); } catch (e) { toast(errMsg(e)); }
  });
}

function reviewForm(target, u, prev, done) {
  modal(`Avaliar ${u?.name || ""}`, `<form>
    <div class="starpick">${[5, 4, 3, 2, 1].map(n => `<input type="radio" name="s" id="s${n}" value="${n}" ${prev?.stars === n ? "checked" : ""} required><label for="s${n}" title="${n} estrela${n > 1 ? "s" : ""}">★</label>`).join("")}</div>
    <label>Comentário (opcional)<textarea name="t" rows="3" maxlength="500" placeholder="Como foi o atendimento, o serviço, o prazo…">${esc(prev?.text || "")}</textarea></label>
    <label class="inline"><input type="checkbox" name="used" required ${prev ? "checked" : ""}> Comprei ou usei o serviço</label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Enviar avaliação</button></div></form>`, (b, close) => {
    b.querySelector("form").onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try {
        await setDoc(doc(db, "reviews", S.user.uid + "_" + target), { author: S.user.uid, target, stars: Number(f.s.value), text: f.t.value.trim(), used: true, ts: serverTimestamp() });
        if (!prev) notify(target, "review", target, String(f.s.value));
        close(); toast("Avaliação enviada!"); done();
      } catch (err) { toast(errMsg(err)); }
    };
  });
}
