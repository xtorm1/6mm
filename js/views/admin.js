// Área do Administrador: estatísticas, denúncias e exclusão de perfis
import {
  db, doc, setDoc, deleteDoc, collection, query, where, orderBy, limit, getDocs, getCountFromServer, serverTimestamp, writeBatch, Timestamp
} from "../fb.js";
import { S } from "../state.js";
import { $, esc, toast, errMsg, confirmBox, getUsers, userLink, when, TYPES, NORMAS } from "../ui.js";

const cnt = async q => { try { return (await getCountFromServer(q)).data().count; } catch { return null; } };

export async function adminDeleteProfile(uid) {
  if (!S.admin) return false;
  if (!await confirmBox("Excluir este perfil e todo o conteúdo dele (publicações, produtos, eventos)? A pessoa fica bloqueada e não consegue criar outro perfil com a mesma conta.", "Excluir e bloquear")) return false;
  try {
    await setDoc(doc(db, "banned", uid), { by: S.user.uid, ts: serverTimestamp() });
    for (const c of ["posts", "products", "events"]) {
      const s = await getDocs(query(collection(db, c), where("author", "==", uid)));
      for (let i = 0; i < s.docs.length; i += 400) { const b = writeBatch(db); s.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
    }
    await deleteDoc(doc(db, "details", uid));
    await deleteDoc(doc(db, "users", uid));
    toast("Perfil excluído e bloqueado.");
    return true;
  } catch (err) { toast(errMsg(err)); return false; }
}

export async function renderAdmin(el, _, alive) {
  if (!S.admin) { el.innerHTML = `<div class="empty"><h3>Acesso restrito</h3><p>Esta área é exclusiva do Administrador.</p></div>`; return; }
  el.innerHTML = `<div class="sec"><div><h2>Administração</h2><p>Estatísticas do app, denúncias e moderação de perfis.</p></div></div>
    <div class="kpis" id="k"><p class="meta">Calculando…</p></div>
    <div class="card"><h3 class="sub" style="margin-top:0">Perfis por tipo</h3><div class="bars" id="bt"></div></div>
    <h3 class="sub">Denúncias</h3><div class="card" id="rp"><p class="meta">Carregando…</p></div>
    <h3 class="sub">Perfis</h3>
    <form id="sf" class="cf" style="margin-bottom:10px"><input name="q" placeholder="Buscar pelo nome (início)…" aria-label="Buscar perfil"><button class="pri">Buscar</button></form>
    <div class="card scroll" style="overflow-x:auto"><table><thead><tr><th>Perfil</th><th>Desde</th><th></th></tr></thead><tbody id="ul"></tbody></table></div>
    <details class="card"><summary><b>Normas da comunidade</b></summary><ul>${NORMAS.map(n => `<li>${esc(n)}</li>`).join("")}</ul></details>`;

  const col = c => collection(db, c);
  const week = Timestamp.fromMillis(Date.now() - 7 * 864e5);
  const [users, posts, events, products, chs, follows, reports, banned, novos, ...byType] = await Promise.all([
    cnt(col("users")), cnt(col("posts")), cnt(col("events")), cnt(col("products")),
    cnt(query(col("chancelas"), where("status", "==", "accepted"))), cnt(col("follows")), cnt(col("reports")), cnt(col("banned")),
    cnt(query(col("users"), where("createdAt", ">=", week))),
    ...Object.keys(TYPES).map(t => cnt(query(col("users"), where("type", "==", t))))
  ]);
  if (!alive()) return;
  const k = [["Perfis", users], ["Novos (7 dias)", novos], ["Publicações", posts], ["Eventos", events], ["Produtos", products], ["Chancelas", chs], ["Conexões", follows == null ? null : Math.round(follows / 2)], ["Denúncias", reports], ["Bloqueados", banned]];
  $("#k", el).innerHTML = k.map(([l, v]) => `<div class="kpi"><b>${v ?? "–"}</b>${l}</div>`).join("");
  const max = Math.max(1, ...byType.map(v => v || 0));
  $("#bt", el).innerHTML = Object.values(TYPES).map((l, i) => `<div><span>${l}</span><i style="width:${(byType[i] || 0) / max * 70}%"></i><b>${byType[i] ?? "–"}</b></div>`).join("");

  // denúncias
  const loadReports = async () => {
    const s = await getDocs(query(col("reports"), orderBy("ts", "desc"), limit(50)));
    const rs = s.docs.map(d => ({ id: d.id, ...d.data() }));
    const us = await getUsers(rs.flatMap(r => [r.by, r.target]));
    const link = r => ({ post: "#post/" + r.ref, user: "#perfil/" + r.ref, product: "#perfil/" + r.target, event: "#eventos" }[r.kind] || "#perfil/" + r.target);
    if (!alive()) return;
    $("#rp", el).innerHTML = rs.length ? `<table><tbody>${rs.map(r => `<tr><td><b>${esc(r.reason)}</b><br><small class="meta">${esc(r.kind)} · ${when(r.ts)} · por ${esc(us[r.by]?.name || "?")}</small>${r.details ? `<br>${esc(r.details)}` : ""}</td>
      <td>${us[r.target] ? userLink(us[r.target]) : ""}</td><td><a class="ghost" style="display:inline-grid;place-items:center;text-decoration:none" href="${esc(link(r))}">Ver</a> <button class="x" data-done="${esc(r.id)}">Resolvida</button></td></tr>`).join("")}</tbody></table>` : '<p class="meta">Nenhuma denúncia pendente.</p>';
  };
  loadReports().catch(e => { $("#rp", el).innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; });

  // perfis
  const drawUsers = async q => {
    const s = await getDocs(q);
    const list = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!alive()) return;
    $("#ul", el).innerHTML = list.map(u => `<tr><td>${userLink(u)}</td><td>${when(u.createdAt)}</td><td><button class="ghost danger" data-del="${esc(u.id)}">Excluir</button></td></tr>`).join("") || '<tr><td colspan="3" class="meta">Nenhum perfil encontrado.</td></tr>';
  };
  drawUsers(query(col("users"), orderBy("createdAt", "desc"), limit(50))).catch(e => toast(errMsg(e)));
  $("#sf", el).onsubmit = e => {
    e.preventDefault(); const t = e.target.q.value.trim().toLowerCase();
    drawUsers(t ? query(col("users"), where("searchName", ">=", t), where("searchName", "<=", t + ""), orderBy("searchName"), limit(50)) : query(col("users"), orderBy("createdAt", "desc"), limit(50))).catch(err => toast(errMsg(err)));
  };
  el.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.done) { try { await deleteDoc(doc(db, "reports", b.dataset.done)); loadReports(); } catch (err) { toast(errMsg(err)); } }
    if (b.dataset.del && b.dataset.del !== S.user.uid) { if (await adminDeleteProfile(b.dataset.del)) b.closest("tr").remove(); }
  };
}
