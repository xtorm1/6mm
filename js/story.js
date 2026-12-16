// Arte para story (Instagram, WhatsApp Status…): imagem vertical 1080×1920 no visual camuflado do 6mm,
// entregue pelo menu de compartilhar do celular (ou baixada, quando o aparelho não compartilha arquivos)
import { toast, mediaSrc, modal } from "./ui.js";

const W = 1080, H = 1920;
const C = { ol: "#3b4321", dark: "#1f2a14", tan: "#cdb98d", cream: "#f1ecdc", acc: "#ff6b1a", ink: "#f1ecdc", mute: "#cdb98d", card: "rgba(22,27,15,.9)" };
const FONT = (w, px, cond) => `${w} ${px}px ${cond ? '"Barlow Condensed", "Arial Narrow", sans-serif' : '"Barlow", system-ui, sans-serif'}`;
const load = src => new Promise(r => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });

function camo(g) {
  g.fillStyle = C.ol; g.fillRect(0, 0, W, H);
  let s = 7; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280; // sempre o mesmo padrão
  const tones = ["#4f5a2e", "#2c3319", "#5b5236", "#465026", "#262d16"];
  for (let i = 0; i < 70; i++) { g.fillStyle = tones[i % tones.length]; g.beginPath(); g.arc(rnd() * W, rnd() * H, 60 + rnd() * 140, 0, 7); g.fill(); }
  g.fillStyle = C.acc; g.fillRect(28, 0, 10, H); g.fillRect(W - 38, 0, 10, H);
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
function cover(g, im, x, y, w, h, r = 28) {
  g.save(); rr(g, x, y, w, h, r); g.clip();
  const k = Math.max(w / im.width, h / im.height), iw = im.width * k, ih = im.height * k;
  g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); g.restore();
}
function wrap(g, text, x, y, maxW, lh, maxLines) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" "); let line = "", n = 0;
  for (let i = 0; i < words.length; i++) {
    const t = line ? line + " " + words[i] : words[i];
    if (g.measureText(t).width > maxW && line) {
      if (++n === maxLines) { while (g.measureText(line + "…").width > maxW) line = line.slice(0, -1); g.fillText(line + "…", x, y); return y + lh; }
      g.fillText(line, x, y); y += lh; line = words[i];
    } else line = t;
  }
  if (line) { g.fillText(line, x, y); y += lh; }
  return y;
}
async function logo(g) {
  const svg = document.querySelector(".lock svg.mark");
  let im = null;
  if (svg) {
    const c = svg.cloneNode(true); c.setAttribute("xmlns", "http://www.w3.org/2000/svg"); c.querySelectorAll("[class]").forEach(e => e.removeAttribute("class"));
    im = await load("data:image/svg+xml;charset=utf-8," + encodeURIComponent(c.outerHTML));
  }
  if (im) g.drawImage(im, 120, 110, 520, 520 * 35 / 168);
  g.fillStyle = C.cream; g.font = FONT(800, 150, true); g.textBaseline = "alphabetic";
  g.fillText("6MM", 670, 225);
  g.font = FONT(600, 40); g.fillStyle = C.tan; g.textAlign = "center";
  g.fillText("A Rede Social do Airsoft!", W / 2, 300); g.textAlign = "left";
}
async function avatarRow(g, u, x, y) {
  const a = await load(await mediaSrc(u?.photo));
  g.save(); g.beginPath(); g.arc(x + 55, y + 55, 55, 0, 7); g.clip();
  if (a) { const k = Math.max(110 / a.width, 110 / a.height); g.drawImage(a, x + 55 - a.width * k / 2, y + 55 - a.height * k / 2, a.width * k, a.height * k); }
  else { g.fillStyle = C.acc; g.fillRect(x, y, 110, 110); g.fillStyle = C.dark; g.font = FONT(800, 50, true); g.textAlign = "center"; g.fillText((u?.name || "?").slice(0, 2).toUpperCase(), x + 55, y + 72); g.textAlign = "left"; }
  g.restore();
  g.fillStyle = C.ink; g.font = FONT(700, 46); g.fillText(clip(g, u?.name || "", 720), x + 135, y + 50);
  g.fillStyle = C.acc; g.font = FONT(600, 36); g.fillText(u?.callsign ? `“${u.callsign}”` : u?.handle ? "@" + u.handle : "", x + 135, y + 98);
}
const clip = (g, t, w) => { t = String(t); while (t && g.measureText(t).width > w) t = t.slice(0, -1); return t; };
function footer(g, u) {
  g.fillStyle = "rgba(0,0,0,.55)"; rr(g, 90, H - 250, W - 180, 160, 30); g.fill();
  g.fillStyle = C.cream; g.textAlign = "center"; g.font = FONT(800, 54, true);
  g.fillText("VEJA NO 6MM", W / 2, H - 175);
  g.fillStyle = C.acc; g.font = FONT(600, 38);
  g.fillText(u?.handle ? `xtorm1.github.io/6mm/#@${u.handle}` : "xtorm1.github.io/6mm", W / 2, H - 120);
  g.textAlign = "left";
}

// monta a arte; tipo: "post" | "evento" | "perfil"
export async function makeStory(kind, d) {
  try { await document.fonts?.ready; } catch { }
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  let g = cv.getContext("2d");
  camo(g); await logo(g);
  const base = g, layer = document.createElement("canvas"); layer.width = W; layer.height = H;
  g = layer.getContext("2d"); // conteúdo numa camada separada; o cartão escuro é desenhado depois, do tamanho certo
  const x = 90, w = W - 180;
  let y = 380;
  const top = y;
  const inner = x + 40, iw = w - 80;
  y = top + 40;
  if (kind === "post") {
    await avatarRow(g, d.user, inner, y); y += 150;
    const photo = await load(await mediaSrc(d.media?.[0]));
    if (photo) { cover(g, photo, inner, y, iw, 700); y += 740; }
    g.fillStyle = C.ink; g.font = FONT(500, photo ? 40 : 56);
    y = wrap(g, d.text, inner, y + 30, iw, photo ? 54 : 74, photo ? 4 : 12) - 20;
  } else if (kind === "evento") {
    g.fillStyle = C.acc; g.font = FONT(800, 44, true); g.fillText(d.label || (d.going ? "EU VOU!" : "EVENTO DE AIRSOFT"), inner, y + 40); y += 70;
    const photo = await load(await mediaSrc(d.cover));
    if (photo) { cover(g, photo, inner, y, iw, 500); y += 530; }
    g.fillStyle = C.ink; g.font = FONT(800, 76, true);
    y = wrap(g, d.name.toUpperCase(), inner, y + 60, iw, 80, 2);
    g.font = FONT(600, 40); g.fillStyle = C.mute;
    for (const l of d.lines) y = wrap(g, l, inner, y + 10, iw, 52, 2);
    if (d.count) { g.fillStyle = C.acc; g.font = FONT(700, 42); g.fillText(`${d.count} confirmado${d.count === 1 ? "" : "s"}`, inner, y + 40); y += 60; }
    if (d.user && y + 200 < H - 340) { g.fillStyle = C.mute; g.font = FONT(500, 32); g.fillText(d.ownerLabel || "Organização", inner, y + 50); await avatarRow(g, d.user, inner, y + 70); y += 190; }
  } else if (kind === "convite") {
    // convite personalizado: quem convida + o que tem no 6mm
    const u = d.user || {}, a = await load(await mediaSrc(u.photo)), cx = W / 2, cy = y + 125;
    g.save(); g.beginPath(); g.arc(cx, cy, 110, 0, 7); g.clip();
    if (a) { const k = Math.max(220 / a.width, 220 / a.height); g.drawImage(a, cx - a.width * k / 2, cy - a.height * k / 2, a.width * k, a.height * k); }
    else { g.fillStyle = C.ol; g.fillRect(cx - 110, cy - 110, 220, 220); g.fillStyle = C.cream; g.font = FONT(800, 110, true); g.textAlign = "center"; g.fillText(String(u.name || "6").trim()[0].toUpperCase(), cx, cy + 40); g.textAlign = "left"; }
    g.restore(); g.lineWidth = 10; g.strokeStyle = C.acc; g.beginPath(); g.arc(cx, cy, 115, 0, 7); g.stroke();
    y = cy + 190; g.textAlign = "center";
    g.fillStyle = C.ink; g.font = FONT(800, 72, true); g.fillText(clip(g, String(u.callsign || u.name || "").toUpperCase(), iw), cx, y);
    g.fillStyle = C.acc; g.font = FONT(800, 56, true); g.fillText("TE CONVIDA PARA O 6MM!", cx, y + 74);
    g.fillStyle = C.mute; g.font = FONT(600, 36); g.fillText("A rede social de quem joga Airsoft", cx, y + 130);
    g.textAlign = "left"; y += 190;
    const feats = [["Eventos e operações", "confirme presença e veja o briefing"], ["Ranking de assiduidade", "patentes e medalhas para quem joga mais"], ["Sua equipe no app", "membros, Team Leader e brasões"], ["Campos de jogo", "fotos, regras e próximos jogos"], ["Market", "lojas, armeiros e usados"]];
    for (const [t, sub] of feats) {
      g.fillStyle = C.acc; rr(g, inner + 10, y - 30, 22, 22, 5); g.fill();
      g.fillStyle = C.ink; g.font = FONT(700, 42); g.fillText(t, inner + 56, y - 6);
      g.fillStyle = C.mute; g.font = FONT(500, 31); g.fillText(sub, inner + 56, y + 36);
      y += 96;
    }
    g.fillStyle = C.acc; rr(g, inner, y, iw, 96, 48); g.fill();
    g.fillStyle = "#fff"; g.font = FONT(800, 46, true); g.textAlign = "center"; g.fillText("ENTRE GRÁTIS PELO LINK", cx, y + 64); g.textAlign = "left";
    y += 110;
  } else if (kind === "stats") {
    // números do app (painel do Administrador)
    g.fillStyle = C.acc; g.font = FONT(800, 52, true); g.fillText("O 6MM EM NÚMEROS", inner, y + 46);
    g.fillStyle = C.mute; g.font = FONT(600, 36); g.fillText(d.date || "", inner, y + 100); y += 150;
    const cols = 2, gap = 18, tw = (iw - gap) / cols, th = 146;
    d.items.forEach(([l, v], i) => {
      const cx = inner + (i % cols) * (tw + gap), cy = y + Math.floor(i / cols) * (th + gap);
      const big = i === 0;
      g.fillStyle = big ? "rgba(255,107,26,.92)" : "rgba(241,236,220,.08)"; rr(g, cx, cy, tw, th, 22); g.fill();
      g.fillStyle = big ? "#fff" : C.cream; g.font = FONT(800, 80, true); g.fillText(String(v ?? "–"), cx + 28, cy + 88);
      g.fillStyle = big ? "#fff" : C.mute; g.font = FONT(600, 32); g.fillText(l, cx + 28, cy + 126);
    });
    y += Math.ceil(d.items.length / cols) * (th + gap) - gap + 10;
  } else {
    // ficha do operador
    const a = await load(await mediaSrc(d.user.photo));
    const cx = W / 2, cy = y + 215;
    g.save(); g.beginPath(); g.arc(cx, cy, 170, 0, 7); g.clip();
    if (a) { const k = Math.max(340 / a.width, 340 / a.height); g.drawImage(a, cx - a.width * k / 2, cy - a.height * k / 2, a.width * k, a.height * k); } else { g.fillStyle = C.ol; g.fillRect(cx - 170, cy - 170, 340, 340); }
    g.restore(); g.lineWidth = 12; g.strokeStyle = C.acc; g.beginPath(); g.arc(cx, cy, 176, 0, 7); g.stroke();
    y = cy + 260; g.textAlign = "center";
    g.fillStyle = C.ink; g.font = FONT(800, 84, true); g.fillText(clip(g, d.user.name.toUpperCase(), iw), cx, y);
    if (d.user.callsign) { y += 70; g.fillStyle = C.acc; g.font = `italic ${FONT(700, 56, true)}`; g.fillText(`“${d.user.callsign}”`, cx, y); }
    g.font = FONT(600, 40); g.fillStyle = C.mute;
    for (const l of d.lines) { y += 64; g.fillText(clip(g, l, iw), cx, y); }
    if (d.patches?.length) {
      y += 60; g.font = FONT(700, 36, true);
      let rowX = [], cur = [], cw = 0;
      for (const p of d.patches) { const pw = g.measureText(p.toUpperCase()).width + 50; if (cw + pw > iw && cur.length) { rowX.push([cur, cw]); cur = []; cw = 0; } cur.push([p, pw]); cw += pw + 14; }
      if (cur.length) rowX.push([cur, cw]);
      for (const [row, rw] of rowX.slice(0, 3)) {
        let px = cx - (rw - 14) / 2;
        for (const [p, pw] of row) { g.fillStyle = C.ol; rr(g, px, y - 40, pw, 58, 10); g.fill(); g.setLineDash([8, 6]); g.strokeStyle = "rgba(239,230,200,.6)"; g.lineWidth = 3; rr(g, px + 6, y - 34, pw - 12, 46, 6); g.stroke(); g.setLineDash([]); g.fillStyle = "#efe6c8"; g.fillText(p.toUpperCase(), px + pw / 2, y); px += pw + 14; }
        y += 76;
      }
    }
    if (d.stats) { g.fillStyle = C.ink; g.font = FONT(700, 40); y = wrap(g, d.stats, cx, y + 40, iw, 52, 2) - 30; }
    g.textAlign = "left";
  }
  // cartão escuro (verde-oliva translúcido) só até onde vai o conteúdo, centralizado no espaço livre
  const bottom = Math.min(H - 340, Math.max(y, g.__end || 0) + 50), ch = bottom - top;
  const off = Math.max(0, Math.floor((H - 340 - top - ch) / 2));
  base.fillStyle = C.card; rr(base, x, top + off, w, ch, 36); base.fill();
  base.strokeStyle = "rgba(255,107,26,.55)"; base.lineWidth = 4; rr(base, x, top + off, w, ch, 36); base.stroke();
  base.drawImage(layer, 0, off);
  footer(base, d.user);
  return new Promise(r => cv.toBlob(r, "image/jpeg", 0.9));
}

// Gera a imagem e mostra uma prévia. O botão "Compartilhar" usa um toque novo da pessoa:
// o celular só abre o menu de compartilhar logo depois de um toque (a imagem leva 1–2 s para ficar pronta).
export async function shareStory(kind, d) {
  toast("Preparando a imagem…", 1800);
  let blob;
  try { blob = await makeStory(kind, d); } catch { return toast("Não foi possível gerar a imagem."); }
  if (!blob) return toast("Não foi possível gerar a imagem.");
  const file = new File([blob], `6mm-story-${Date.now()}.jpg`, { type: "image/jpeg" });
  const url = URL.createObjectURL(blob);
  const canFile = !!navigator.canShare?.({ files: [file] });
  modal("Story pronto", `<div class="stprev"><img src="${url}" alt="Prévia do story"></div>
    <div class="row" style="justify-content:stretch">${canFile ? '<button class="pri" data-st="share" style="flex:1">📲 Compartilhar</button>' : ""}
    <button class="ghost" data-st="dl" style="flex:1;background:var(--line);color:var(--ink);text-shadow:none">⬇ Baixar imagem</button></div>
    <p class="meta" style="margin:8px 0 0">${canFile ? "Escolha <b>Instagram › Story</b> (ou WhatsApp › Status)." : "Depois abra o Instagram, crie um story e escolha a imagem na galeria."}</p>`,
    b => b.onclick = async e => {
      const x = e.target.closest("[data-st]")?.dataset.st; if (!x) return;
      if (x === "share") { try { await navigator.share({ files: [file], title: "6mm", ...(d.text ? { text: d.text } : {}) }); } catch (err) { if (err?.name !== "AbortError") toast("Não deu para abrir o compartilhamento. Use Baixar imagem."); } }
      else { const a = document.createElement("a"); a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove(); toast("Imagem salva! Escolha-a na galeria ao criar o story.", 4000); }
    }, () => setTimeout(() => URL.revokeObjectURL(url), 1000));
}
