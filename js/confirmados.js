// "Quem vai": lista completa de confirmados de um evento, separada por equipe, com resumo por classe.
// Organizador: copiar lista (WhatsApp), baixar planilha e, depois do jogo, ver presença/falta da chamada.
import { db, getDocs, collection, query, where, limit } from "./fb.js";
import { S } from "./state.js";
import { esc, toast, modal, getUsers, userLink } from "./ui.js";

const CLASSES = ["Assault", "DMR", "Sniper", "Suport"];

export async function openConfirmados(ev, rs, organizador = false) {
  modal(`Confirmados · ${ev.name}`, `<div id="cfx"><p class="meta">Carregando…</p></div>`, async b => {
    const box = b.querySelector("#cfx");
    try {
      const ids = [...rs], us = await getUsers([...ids, S.user?.uid].filter(Boolean));
      // equipe de cada confirmado (membro aceito); TL aparece pela chancela de TL
      const team = {};
      for (let i = 0; i < ids.length; i += 30) {
        const s = await getDocs(query(collection(db, "chancelas"), where("from", "in", ids.slice(i, i + 30)), where("status", "==", "accepted"), limit(300))).catch(() => null);
        s?.docs.forEach(d => { const c = d.data(); if (["membro", "tl"].includes(c.kind) && !team[c.from]) team[c.from] = c.to; });
      }
      const myTeam = S.user ? (await getDocs(query(collection(db, "chancelas"), where("from", "==", S.user.uid), where("kind", "==", "membro"), where("status", "==", "accepted"), limit(1))).catch(() => null))?.docs[0]?.data().to : null;
      const teams = await getUsers([...new Set(Object.values(team))]);
      // pagamentos (evento com inscrição) — só o organizador vê e confirma
      const pg = organizador && ev.pix?.chave ? await import("./pix.js").then(m => m.paymentsOf(ev.id)) : null;
      // presença (chamada) — só o organizador vê, depois do jogo
      let pres = {};
      const passou = (ev.start?.toMillis?.() || 0) < Date.now();
      if (organizador && passou) {
        const s = await getDocs(query(collection(db, "presencas"), where("ev", "==", ev.id), limit(300))).catch(() => null);
        s?.docs.forEach(d => { pres[d.data().uid] = d.data().ok; });
      }
      // grupos por equipe: a minha primeiro, depois as maiores; legionários e sem equipe no fim
      const grp = {};
      ids.filter(i => us[i]).forEach(i => { const k = team[i] || (us[i].legionario ? "_leg" : "_sem"); (grp[k] ||= []).push(i); });
      const nome = k => k === "_leg" ? "Legionários" : k === "_sem" ? "Sem equipe no app" : teams[k]?.name || "Equipe";
      const ordem = Object.keys(grp).sort((a, b) => (b === myTeam) - (a === myTeam) || (a.startsWith("_") - b.startsWith("_")) || grp[b].length - grp[a].length || nome(a).localeCompare(nome(b), "pt-BR"));
      const alfa = l => l.sort((x, y) => (!!us[y].tlDe - !!us[x].tlDe) || String(us[x].name).localeCompare(String(us[y].name), "pt-BR"));
      // resumo por classe (um operador com várias classes conta em cada uma)
      const cls = Object.fromEntries(CLASSES.map(c => [c, 0]));
      ids.forEach(i => (us[i]?.classes || []).forEach(c => { if (c in cls) cls[c]++; }));
      const resumo = CLASSES.filter(c => cls[c]).map(c => `<b>${cls[c]}</b> ${c}`).join(" · ");
      box.innerHTML = `<p style="margin:0 0 4px"><b>${ids.length}</b> ${passou ? (ids.length === 1 ? "confirmou" : "confirmaram") : (ids.length === 1 ? "vai" : "vão")}</p>
        ${resumo ? `<p class="meta" style="margin:0 0 10px">${resumo}</p>` : ""}
        ${pg ? `<p class="pgsum">💰 <b>${ids.filter(i => pg[i] === "confirmado").length}</b> pagos · <b>${ids.filter(i => pg[i] === "informado").length}</b> avisaram que pagaram · <b>${ids.filter(i => !pg[i]).length}</b> pendentes <small>(toque para confirmar)</small></p>` : ""}
        ${organizador ? `<div class="row" style="justify-content:flex-start;margin:0 0 10px"><button class="ghost" id="cfcp">📋 Copiar lista</button><button class="ghost" id="cfcsv">⬇ Baixar planilha</button></div>` : ""}
        ${ordem.map(k => `<h4 class="nivel">${esc(nome(k))}${k === myTeam ? " 🤝" : ""} (${grp[k].length})</h4><div class="people">${alfa(grp[k]).map(i => `<div>${userLink({ id: i, ...us[i] })}${i in pres ? (pres[i] ? '<span class="chip pres">✓ foi</span>' : '<span class="chip falt">✕ faltou</span>') : ""}${pg ? `<button class="pgbtn ${pg[i] || "pend"}" data-pg="${esc(i)}">${pg[i] === "confirmado" ? "💰 pago" : pg[i] === "informado" ? "⏳ avisou · confirmar" : "○ pendente"}</button>` : ""}</div>`).join("")}</div>`).join("") || '<p class="meta">Ninguém confirmou ainda.</p>'}`;
      // texto para o WhatsApp e planilha (CSV) para credenciamento
      const linhas = ordem.flatMap(k => alfa(grp[k]).map(i => ({ n: us[i].name, h: us[i].handle ? "@" + us[i].handle : "", t: nome(k), c: (us[i].classes || []).join("/"), cid: us[i].city || "", pg: pg ? ({ confirmado: "Pago", informado: "Avisou que pagou" }[pg[i]] || "Pendente") : "" })));
      // organizador: toca no status para confirmar (ou desfazer) o pagamento
      box.addEventListener("click", async e => {
        const bt = e.target.closest("[data-pg]"); if (!bt || !pg) return;
        const u = bt.dataset.pg, pago = pg[u] !== "confirmado";
        bt.disabled = true;
        try { const m = await import("./pix.js"); await m.setPaid(ev, u, pago); pg[u] = pago ? "confirmado" : undefined; if (!pago) delete pg[u];
          bt.className = "pgbtn " + (pg[u] || "pend"); bt.textContent = pg[u] === "confirmado" ? "💰 pago" : "○ pendente"; toast(pago ? "Pagamento confirmado." : "Pagamento desmarcado."); }
        catch (err) { toast("Não foi possível alterar o pagamento."); }
        bt.disabled = false;
      });
      box.querySelector("#cfcp")?.addEventListener("click", () => {
        const txt = `*${ev.name}* · ${ids.length} confirmados\n` + ordem.map(k => `\n*${nome(k)}* (${grp[k].length})\n` + alfa(grp[k]).map((i, n) => `${n + 1}. ${us[i].name}${us[i].classes?.length ? ` (${us[i].classes.join("/")})` : ""}`).join("\n")).join("\n");
        navigator.clipboard?.writeText(txt).then(() => toast("Lista copiada! Cole no WhatsApp."), () => toast("Não foi possível copiar."));
      });
      box.querySelector("#cfcsv")?.addEventListener("click", () => {
        const q = v => `"${String(v).replace(/"/g, '""')}"`;
        const csv = "\ufeff" + ["Nome;@;Equipe;Classes;Cidade;Pagamento;Presença", ...linhas.map((l, n) => [l.n, l.h, l.t, l.c, l.cid, l.pg, ""].map(q).join(";"))].join("\n");
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        a.download = `confirmados-${ev.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-").slice(0, 40) || "evento"}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      });
    } catch { box.innerHTML = '<p class="meta">Não foi possível carregar a lista.</p>'; }
  });
}
