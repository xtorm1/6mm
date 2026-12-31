// Área do Administrador: estatísticas, denúncias e exclusão de perfis
import {
  db, doc, setDoc, deleteDoc, collection, query, where, orderBy, limit, getDocs, getCountFromServer, serverTimestamp, writeBatch, Timestamp
} from "../fb.js";
import { S } from "../state.js";
import { $, esc, toast, errMsg, confirmBox, getUsers, userLink, when, TYPES, NORMAS, normaHtml, forgetUser, SHARE_ICON } from "../ui.js";
import { UF_NOMES, regionOf, norm, loadAllCities } from "../geo.js";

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
  el.innerHTML = `<div class="sec"><div><h2>Administração</h2><p>Estatísticas do app, denúncias e moderação de perfis.</p></div><button class="pri" id="shst" disabled style="display:inline-flex;align-items:center;gap:6px">${SHARE_ICON} Compartilhar números</button></div>
    <div class="card prevc" style="display:flex;align-items:center;gap:12px;margin-bottom:12px"><div style="flex:1"><b>👀 Ver como visitante</b><p class="meta" style="margin:2px 0 0">Veja o 6mm como quem não tem conta, sem sair da sua. Volte pelo botão no topo.</p></div><button class="ghost" id="asvis">Ver</button></div>
    <div class="kpis" id="k"><p class="meta">Calculando…</p></div>
    <div class="card"><h3 class="sub" style="margin-top:0">Perfis por tipo</h3><div class="bars" id="bt"></div></div>
    <h3 class="sub">Localização de Equipes, Associações e Lojas</h3>
    <div class="card" id="locfix"><p class="meta" style="margin-top:0">Enquadra os perfis de Equipes, Associações e Lojistas cadastrados antes no padrão Estado › Cidade (IBGE). O app sugere pela cidade que cada equipe digitou; você confere e aplica.</p><button class="pri" id="locscan">Verificar perfis</button></div>
    <h3 class="sub">Denúncias</h3><div class="card" id="rp"><p class="meta">Carregando…</p></div>
    <h3 class="sub">Perfis</h3>
    <form id="sf" class="cf" style="margin-bottom:10px"><input name="q" placeholder="Buscar pelo nome (início)…" aria-label="Buscar perfil"><button class="pri">Buscar</button></form>
    <div class="card scroll" style="overflow-x:auto"><table><thead><tr><th>Perfil</th><th>Desde</th><th></th></tr></thead><tbody id="ul"></tbody></table></div>
    <details class="card"><summary><b>Normas da comunidade</b></summary><ul>${NORMAS.map(n => `<li>${normaHtml(n)}</li>`).join("")}</ul></details>`;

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
  // compartilhar a evolução do app (sem números de moderação: denúncias e bloqueados ficam de fora)
  const tv = t => byType[Object.keys(TYPES).indexOf(t)];
  const items = [["Perfis", users], ["Novos em 7 dias", novos], ["Operadores", tv("operador")], ["Equipes", tv("equipe")], ["Associações", tv("associacao")], ["Lojistas", tv("lojista")],
    ["Armeiros", tv("armeiro")], ["Publicações", posts], ["Eventos", events], ["Produtos no Market", products], ["Conexões", follows == null ? null : Math.round(follows / 2)]].filter(([, v]) => v != null);
  const date = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  const shb = $("#shst", el); shb.disabled = false;
  shb.onclick = () => import("../story.js").then(m => m.shareStory("stats", { items, date,
    text: `O 6mm em números (${date}):\n${items.map(([l, v]) => `• ${l}: ${v}`).join("\n")}\nVenha fazer parte: ${location.origin}${location.pathname}` }));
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
  $("#asvis", el).onclick = () => import("../app.js").then(m => m.previewVisitor());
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
  $("#locscan", el).onclick = () => fixTeamLocations($("#locfix", el)).catch(err => toast(errMsg(err)));
  el.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.done) { try { await deleteDoc(doc(db, "reports", b.dataset.done)); loadReports(); } catch (err) { toast(errMsg(err)); } }
    if (b.dataset.del && b.dataset.del !== S.user.uid) { if (await adminDeleteProfile(b.dataset.del)) b.closest("tr").remove(); }
  };
}

// Sugere estado e cidade para Equipes antigas a partir do texto livre "Cidade e estado"
function guessLocation(text, all, byUf) {
  const t = " " + norm(text) + " ";
  if (!t.trim()) return null;
  // estado: sigla (ex.: "MS") ou nome por extenso (ex.: "Mato Grosso do Sul")
  let uf = "";
  const names = Object.entries(UF_NOMES).filter(([k]) => k !== "EX").sort((a, b) => b[1].length - a[1].length);
  for (const [k, n] of names) if (t.includes(" " + norm(n) + " ")) { uf = k; break; }
  if (!uf) { const m = String(text).toUpperCase().match(/(?:^|[^A-Z])([A-Z]{2})(?:[^A-Z]|$)/g) || []; for (const x of m.reverse()) { const k = x.replace(/[^A-Z]/g, ""); if (byUf[k]) { uf = k; break; } } }
  const pool = uf ? byUf[uf] : all;
  const hits = pool.filter(c => t.includes(" " + c.key + " "));
  if (!hits.length) return null;
  const best = Math.max(...hits.map(h => h.key.length));
  const top = hits.filter(h => h.key.length === best);
  return top.length === 1 ? top[0] : null; // ambíguo (mesmo nome em vários estados): fica para ajuste manual
}

async function fixTeamLocations(box) {
  box.innerHTML = '<p class="meta">Carregando Equipes e lista de municípios do IBGE…</p>';
  const [ts, list] = await Promise.all([getDocs(query(collection(db, "users"), where("type", "in", ["equipe", "associacao", "lojista"]), limit(1000))), loadAllCities()]);
  const all = list.map(c => ({ ...c, key: norm(c.n) })), byUf = {};
  all.forEach(c => (byUf[c.uf] ||= []).push(c));
  const teams = ts.docs.map(d => ({ id: d.id, ...d.data() }));
  const ok = teams.filter(t => t.uf), todo = teams.filter(t => !t.uf);
  const sug = todo.map(t => ({ t, g: guessLocation(t.city, all, byUf) }));
  const found = sug.filter(x => x.g), miss = sug.filter(x => !x.g);
  box.innerHTML = `<p class="meta" style="margin-top:0"><b>${teams.length}</b> perfis · <b>${ok.length}</b> já no padrão · <b>${found.length}</b> com sugestão · <b>${miss.length}</b> para ajustar à mão</p>
    ${found.length ? `<table><thead><tr><th></th><th>Perfil</th><th>Digitado</th><th>Fica</th></tr></thead><tbody>${found.map(({ t, g }) => `<tr><td><input type="checkbox" data-fix="${esc(t.id)}" checked style="width:auto"></td><td>${esc(t.name)}<br><small class="meta">${esc(TYPES[t.type] || "")}</small></td><td class="meta">${esc(t.city || "")}</td><td><b>${esc(g.n)}/${esc(g.uf)}</b><br><small class="meta">${esc(regionOf(g.uf))}</small></td></tr>`).join("")}</tbody></table>
    <div class="row"><button class="pri" id="locapply">Aplicar nas marcadas</button></div>` : ""}
    ${miss.length ? `<h4>Ajustar à mão</h4><p class="meta">Sem cidade, cidade não encontrada, nome repetido em mais de um estado ou perfil do exterior. Abra a edição e escolha estado e cidade (ou <b>Fora do Brasil</b>).</p><table><tbody>${miss.map(({ t }) => `<tr><td>${esc(t.name)}<br><small class="meta">${esc(TYPES[t.type] || "")}</small></td><td class="meta">${esc(t.city || "(vazio)")}</td><td><a class="ghost" style="display:inline-grid;place-items:center;text-decoration:none" href="#editar/${esc(t.id)}">Editar</a></td></tr>`).join("")}</tbody></table>` : ""}
    ${!todo.length ? '<p>Todos esses perfis já estão no padrão. ✓</p>' : ""}`;
  const ap = box.querySelector("#locapply");
  if (ap) ap.onclick = async () => {
    const ids = [...box.querySelectorAll("[data-fix]:checked")].map(i => i.dataset.fix);
    if (!ids.length) return toast("Marque pelo menos uma equipe.");
    ap.disabled = true; ap.textContent = "Aplicando…";
    try {
      const bt = writeBatch(db);
      for (const id of ids) {
        const g = found.find(x => x.t.id === id).g;
        bt.set(doc(db, "users", id), { uf: g.uf, mun: g.n, region: regionOf(g.uf), city: `${g.n}/${g.uf}` }, { merge: true });
        forgetUser(id);
      }
      await bt.commit();
      toast(`${ids.length} perfil(is) atualizado(s).`);
      fixTeamLocations(box);
    } catch (err) { toast(errMsg(err)); ap.disabled = false; ap.textContent = "Aplicar nas marcadas"; }
  };
}
