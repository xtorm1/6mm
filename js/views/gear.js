// "Meu equipamento" (loadout do operador) e avaliações de lojas e armeiros
import { db, doc, getDoc, setDoc, deleteDoc, collection, query, where, limit, getDocs, serverTimestamp } from "../fb.js";
import { S } from "../state.js";
import { esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, when, getUsers, userLink } from "../ui.js";
import { notify } from "../data.js";

// ---------- Meu equipamento ----------
const CATS = { principal: "Réplica principal", secundaria: "Réplica secundária", tatico: "Equipamento tático", protecao: "Proteção", acessorio: "Acessório" };
const MAX = 12;

export async function mountLoadout(box, id, mine) {
  let items = [];
  try { const s = await getDoc(doc(db, "loadouts", id)); items = s.exists() ? s.data().items || [] : []; }
  catch { box.innerHTML = '<p class="meta">Equipamento visível só para quem segue este perfil.</p>'; return; }
  const draw = () => {
    box.innerHTML = (items.length ? `<div class="gear">${items.map(it => `<div class="card gitem">
        ${it.photo ? `<div class="gpic">${img(it.photo, "", it.name)}</div>` : ""}
        <span class="chip">${esc(CATS[it.cat] || "Item")}</span><b>${esc(it.name)}</b>
        ${it.fps ? `<span class="fpsb">⚡ ${esc(it.fps)}</span>` : ""}${it.desc ? `<small>${esc(it.desc)}</small>` : ""}</div>`).join("")}</div>`
      : `<p class="meta">${mine ? "Mostre sua réplica, seu equipamento tático e o FPS cronografado." : "Nenhum equipamento cadastrado."}</p>`)
      + (mine ? `<button class="ghost" data-gedit style="margin-top:8px;background:var(--card);color:var(--ink);text-shadow:none">${items.length ? "Editar equipamento" : "+ Adicionar equipamento"}</button>` : "");
    box.querySelector("[data-gedit]")?.addEventListener("click", () => editLoadout(items, v => { items = v; draw(); }));
  };
  draw();
}

function editLoadout(items, done) {
  const row = (it = {}, i) => `<fieldset class="grow" data-i="${i}"><legend>Item ${i + 1}</legend>
    <label>Tipo<select name="cat">${Object.entries(CATS).map(([k, l]) => `<option value="${k}" ${k === it.cat ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label>Nome / modelo<input name="name" maxlength="80" required value="${esc(it.name || "")}" placeholder="Ex.: M4 CQB Tokyo Marui"></label>
    <label>FPS cronografado (réplicas)<input name="fps" maxlength="40" value="${esc(it.fps || "")}" placeholder="Ex.: 380 FPS com 0,20 g"></label>
    <label>Detalhes (upgrades, marca, cor…)<input name="desc" maxlength="200" value="${esc(it.desc || "")}"></label>
    ${it.photo ? `<span class="covprev" style="max-width:140px">${img(it.photo, "", "")}</span>` : ""}
    <label>Foto${it.photo ? " (envie outra só para trocar)" : ""}<input type="file" name="photo" accept="image/*"></label>
    <button type="button" class="x" data-rmitem>Remover este item</button></fieldset>`;
  let list = items.map(x => ({ ...x }));
  modal("Meu equipamento", `<form><div id="gl">${list.map(row).join("")}</div>
    <button type="button" class="ghost" id="gadd" style="background:var(--card);color:var(--ink);text-shadow:none">+ Adicionar item</button>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Salvar</button></div></form>`, (b, close) => {
    const gl = b.querySelector("#gl");
    const sync = () => gl.querySelectorAll(".grow").forEach((fs, i) => { fs.dataset.i = i; fs.querySelector("legend").textContent = "Item " + (i + 1); });
    b.querySelector("#gadd").onclick = () => {
      if (gl.children.length >= MAX) return toast(`Até ${MAX} itens.`);
      gl.insertAdjacentHTML("beforeend", row({}, gl.children.length)); list.push({});
    };
    gl.onclick = e => { const x = e.target.closest("[data-rmitem]"); if (!x) return; const fs = x.closest(".grow"); list.splice(+fs.dataset.i, 1); fs.remove(); sync(); };
    b.querySelector("form").onsubmit = async e => {
      e.preventDefault(); const btn = e.target.querySelector(".pri"); btn.disabled = true; btn.textContent = "Salvando…";
      try {
        const out = [];
        for (const fs of gl.querySelectorAll(".grow")) {
          const prev = list[+fs.dataset.i] || {}, q = n => fs.querySelector(`[name="${n}"]`);
          let photo = prev.photo || "";
          if (q("photo").files[0]) photo = await saveMedia(q("photo").files[0], S.user.uid, 900);
          out.push({ cat: q("cat").value, name: q("name").value.trim(), fps: q("fps").value.trim(), desc: q("desc").value.trim(), photo });
        }
        await setDoc(doc(db, "loadouts", S.user.uid), { items: out, ts: serverTimestamp() });
        const kept = new Set(out.map(x => x.photo));
        dropMedia(items.map(x => x.photo).filter(p => p && !kept.has(p)));
        close(); toast("Equipamento salvo!"); done(out);
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = "Salvar"; }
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
