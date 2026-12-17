// Campos de jogo: cadastro (Equipes, Associações e admin), lista por estado, página do campo com os eventos dele
import { db, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, limit, getDocs, serverTimestamp } from "../fb.js";
import { S } from "../state.js";
import { $, esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, getUsers, userLink, safeUrl, mapsUrl, fmtRange, endMs, linkify, shareLink } from "../ui.js";
import { followBtn, toggleFollow, followersCount } from "../campos.js";
import { UFS, UF_NOMES, ufOptions, regionOf, bindCityPicker } from "../geo.js";
import { ownerBox, bindOwner } from "../owner.js";
import { notify } from "../data.js";

export const canField = () => S.admin || S.me.type === "equipe" || S.me.type === "associacao";
const locOf = f => f.uf === "EX" ? f.mun : `${f.mun}/${f.uf}`;

// lista de campos (cache curto: usada também no formulário de eventos)
let cache = null;
export async function listFields() {
  if (cache && Date.now() - cache.t < 5 * 60e3) return cache.l;
  const s = await getDocs(query(collection(db, "fields"), limit(300)));
  const l = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  cache = { t: Date.now(), l };
  return l;
}

export async function renderFields(el, _, alive) {
  let uf = S.me.uf && S.me.uf !== "EX" ? S.me.uf : "";
  el.innerHTML = `<p style="margin:0 0 10px"><a href="#eventos">← Eventos</a></p>
    <div class="sec"><div><h2>Campos de jogo</h2><p>Onde a gente joga: fotos, regras da casa e os eventos de cada campo.</p></div>${canField() ? '<button class="pri" id="nf">+ Campo</button>' : ""}</div>
    <label>Estado<select id="fuf"><option value="">Todo o Brasil e exterior</option>${Object.entries(UFS).map(([r, l]) => `<optgroup label="${r}">${l.map(u => `<option value="${u}" ${u === uf ? "selected" : ""}>${u} · ${UF_NOMES[u]}</option>`).join("")}</optgroup>`).join("")}<option value="EX">Fora do Brasil</option></select></label>
    <div class="grid" id="flist"><p class="meta">Carregando…</p></div>`;
  let all = [];
  const draw = () => {
    const l = all.filter(f => !uf || f.uf === uf);
    $("#flist", el).innerHTML = l.map(f => `<a class="card fcard" href="#campo/${esc(f.id)}">
        ${f.photos?.[0] ? `<div class="fpic">${img(f.photos[0], "", f.name)}</div>` : '<div class="fpic none">🏞️</div>'}
        <b>${esc(f.name)}</b><small>${esc(locOf(f))}</small></a>`).join("")
      || `<div class="empty"><h3>Nenhum campo ${uf ? "em " + esc(UF_NOMES[uf] || uf) : "cadastrado"}</h3><p>${canField() ? "Cadastre o campo onde sua equipe joga." : "Equipes e Associações cadastram os campos aqui."}</p></div>`;
  };
  try { all = await listFields(); } catch (e) { $("#flist", el).innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; return; }
  if (!alive()) return;
  draw();
  $("#fuf", el).onchange = e => { uf = e.target.value; draw(); };
  $("#nf", el)?.addEventListener("click", () => fieldForm());
}

export async function renderField(el, id, alive) {
  const s = await getDoc(doc(db, "fields", id)).catch(() => null);
  if (!alive()) return;
  if (!s?.exists()) { el.innerHTML = '<p style="margin:0 0 10px"><a href="#campos">← Campos</a></p><div class="empty"><h3>Campo não encontrado</h3></div>'; return; }
  const f = { id, ...s.data() }, mine = f.author === S.user.uid;
  const [us, evs] = await Promise.all([
    getUsers([f.author]),
    getDocs(query(collection(db, "events"), where("field", "==", id), limit(60))).then(r => r.docs.map(d => ({ id: d.id, ...d.data() }))).catch(() => [])
  ]);
  if (!alive()) return;
  evs.sort((a, b) => b.start.toMillis() - a.start.toMillis());
  const prox = evs.filter(e => endMs(e) >= Date.now()).reverse(), past = evs.filter(e => endMs(e) < Date.now());
  const evRow = e => `<a class="card evrow" href="#evento/${esc(e.id)}"><b>${esc(e.name)}</b><small>${esc(fmtRange(e.start, e.end))}</small></a>`;
  el.innerHTML = `<p style="margin:0 0 10px"><a href="#campos">← Campos</a></p>
    <article class="card">
      ${f.photos?.length ? `<div class="covers ${f.photos.length === 1 ? "one" : ""}" style="margin:-14px -14px 12px">${f.photos.map(p => img(p, "", f.name)).join("")}</div>` : ""}
      <div class="fhead"><h2 style="margin:0">🏞️ ${esc(f.name)}</h2><button class="fshare" id="fsh" aria-label="Compartilhar campo" title="Compartilhar campo"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></button></div>
      ${S.user ? `<div class="fsegrow">${followBtn(id)}<small class="meta" id="fsegn"></small></div>` : ""}
      <p class="meta" style="margin:4px 0 8px">${esc(locOf(f))}${f.uf !== "EX" ? " · " + esc(regionOf(f.uf)) : ""}</p>
      ${f.address ? `<p style="margin:0 0 8px">${esc(f.address)} · <a href="${esc(safeUrl(f.maps) || mapsUrl(f.address + " " + locOf(f)))}" target="_blank" rel="noopener">Abrir no Google Maps</a></p>` : ""}
      ${f.desc ? `<p class="txt">${linkify(f.desc)}</p>` : ""}
      ${f.rules ? `<h3 class="sub" style="margin-top:12px">Regras da casa</h3><p class="txt">${linkify(f.rules)}</p>` : ""}
      <p class="meta" style="margin-top:10px">Cadastrado por</p>${userLink(us[f.author])}
      ${mine || S.admin ? `<div class="row" style="justify-content:flex-start"><button class="ghost" id="fe">Editar</button><button class="x" id="fd">Apagar</button></div>` : ""}
    </article>
    <h3 class="sub">Próximos eventos aqui</h3>${prox.length ? `<div class="col">${prox.map(evRow).join("")}</div>` : '<p class="meta">Nenhum evento marcado neste campo.</p>'}
    <h3 class="sub">Eventos que já aconteceram</h3>${past.length ? `<div class="col">${past.map(evRow).join("")}</div>` : '<p class="meta">Nenhum ainda.</p>'}`;
  $("#fe", el)?.addEventListener("click", () => fieldForm(f));
  $("#fsh", el)?.addEventListener("click", () => shareField(f, us[f.author], prox));
  // seguir campo: sem aprovação; os jogos do campo aparecem no Feed de quem segue
  let nSeg = null;
  const drawN = () => { const n = $("#fsegn", el); if (n && nSeg !== null) n.textContent = `${nSeg} ${nSeg === 1 ? "seguidor" : "seguidores"}`; };
  followersCount(id).then(n => { nSeg = n; drawN(); });
  el.querySelector(".fsegrow")?.addEventListener("click", e => { const b = e.target.closest("#fseg"); if (b) toggleFollow(id, b, d => { if (nSeg !== null) { nSeg = Math.max(0, nSeg + d); drawN(); } }); });
  $("#fd", el)?.addEventListener("click", async () => {
    if (!await confirmBox("Apagar este campo? Os eventos continuam, mas perdem o vínculo com ele.", "Apagar")) return;
    try { await deleteDoc(doc(db, "fields", id)); dropMedia(f.photos); cache = null; toast("Campo apagado."); location.hash = "#campos"; } catch (e) { toast(errMsg(e)); }
  });
}

// compartilhar campo: story com a foto ou só o link
async function shareField(f, owner, prox) {
  const pick = await new Promise(res => modal("Compartilhar campo", `<div class="shopts">
    <button class="pri" data-pick="story">📲 Story do campo<small>Imagem pronta para Instagram ou WhatsApp Status</small></button>
    <button class="ghost" data-pick="link">🔗 Enviar o link<small>WhatsApp, Direct, Telegram…</small></button></div>`,
    (bx, close) => bx.onclick = e => { const p = e.target.closest("[data-pick]"); if (p) { res(p.dataset.pick); close(); } }, () => res(null)));
  const nx = prox[0];
  if (pick === "story") {
    import("../story.js").then(m => m.shareStory("evento", {
      label: "CAMPO DE AIRSOFT", ownerLabel: "Responsável", name: f.name, cover: f.photos?.[0],
      user: owner ? { id: f.author, ...owner } : null,
      lines: [locOf(f), f.desc || "", nx ? "Próximo jogo: " + nx.name : ""].filter(Boolean)
    }));
    return;
  }
  if (pick !== "link") return;
  const text = `🏞️ ${f.name} · ${locOf(f)}${nx ? `\nPróximo jogo: ${nx.name}` : ""}\nVeja fotos, regras e eventos no 6mm:`;
  return shareLink(f.name + " · 6mm", text, `#campo/${f.id}`, f.photos?.[0]);
}

function fieldForm(f = null) {
  const ed = !!f, v = k => esc(ed ? f[k] || "" : "");
  modal(ed ? "Editar campo" : "Novo campo de jogo", `<form>
    ${S.admin ? ownerBox(ed ? "Responsável (só admin)" : "Equipe ou Associação responsável (obrigatório)") : ""}
    <label>Nome do campo<input name="n" required maxlength="80" value="${v("name")}"></label>
    <label>Estado<select name="uf" required>${ufOptions(ed ? f.uf : (S.me.uf || ""))}</select></label>
    <label>Cidade<span class="citw"></span></label>
    <label>Endereço ou referência<input name="a" maxlength="200" value="${v("address")}"></label>
    <label>Link do Google Maps (opcional)<input name="m" type="url" maxlength="400" value="${v("maps")}"></label>
    <label>Sobre o campo (tipo de terreno, estrutura, estacionamento…)<textarea name="d" rows="3" maxlength="1500">${v("desc")}</textarea></label>
    <label>Regras da casa (FPS, proteção obrigatória, horários…)<textarea name="r" rows="3" maxlength="1500">${v("rules")}</textarea></label>
    <label>Fotos (até 3)${ed && f.photos?.length ? " — envie novas só se quiser trocar todas" : ""}<input type="file" name="p" accept="image/*" multiple></label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">${ed ? "Salvar" : "Cadastrar campo"}</button></div></form>`, (b, close) => {
    const fm = b.querySelector("form");
    const newOwner = S.admin ? bindOwner(fm, ed ? f.author : S.user.uid) : () => null;
    bindCityPicker(fm, ed ? f.mun : "");
    fm.onsubmit = async e => {
      e.preventDefault(); const btn = fm.querySelector(".pri"); btn.disabled = true;
      try {
        const uf = fm.uf.value, mun = (fm.mun?.value || "").trim();
        if (!uf || !mun) throw new Error("Escolha o estado e a cidade.");
        const files = [...fm.p.files].slice(0, 3), photos = [];
        for (const x of files) photos.push(await saveMedia(x, S.user.uid, 1280));
        const data = { name: fm.n.value.trim(), uf, mun, region: regionOf(uf), address: fm.a.value.trim(), maps: safeUrl(fm.m.value), desc: fm.d.value.trim(), rules: fm.r.value.trim(), ...(photos.length || !ed ? { photos } : {}) };
        const owner = newOwner();
        // campo sempre pertence a uma Equipe ou Associação: o admin só cadastra em nome de uma delas
        if (!ed && S.admin && !owner && !["equipe", "associacao"].includes(S.me.type)) throw new Error("Escolha a Equipe ou Associação responsável pelo campo.");
        if (ed) {
          await updateDoc(doc(db, "fields", f.id), { ...data, ...(owner ? { author: owner } : {}) });
          if (photos.length) dropMedia(f.photos);
          if (owner) notify(owner, "fieldtransfer", f.id, data.name);
        } else {
          const ref = doc(collection(db, "fields"));
          await setDoc(ref, { ...data, author: owner || S.user.uid, ts: serverTimestamp() });
          if (owner) notify(owner, "fieldtransfer", ref.id, data.name);
          location.hash = "#campo/" + ref.id;
        }
        cache = null; close(); toast(ed ? "Campo atualizado." : "Campo cadastrado!");
        if (ed) dispatchEvent(new HashChangeEvent("hashchange"));
      } catch (err) { toast(errMsg(err)); btn.disabled = false; }
    };
  });
}
