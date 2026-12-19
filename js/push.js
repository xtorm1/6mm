// Notificações no celular (push). O app guarda o "endereço" do aparelho em push/{token};
// um robô no GitHub (.github/workflows/push.yml) lê as notificações novas e envia a cada ~5 min.
import { app, db, doc, setDoc, deleteDoc, serverTimestamp } from "./fb.js";
import { vapidKey } from "./firebase-config.js";
import { S } from "./state.js";
import { toast, esc } from "./ui.js";

const KEY = "6mm:push";
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const pushSupported = () => !!(vapidKey && app && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
export const pushOn = () => pushSupported() && Notification.permission === "granted" && !!localStorage.getItem(KEY);

async function messaging() {
  const m = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js");
  if (!(await m.isSupported())) throw new Error("nosup");
  return { m, msg: m.getMessaging(app) };
}
async function registrar() {
  const reg = await navigator.serviceWorker.register("sw.js");
  await navigator.serviceWorker.ready;
  const { m, msg } = await messaging();
  const token = await m.getToken(msg, { vapidKey, serviceWorkerRegistration: reg });
  if (!token) throw new Error("notoken");
  await setDoc(doc(db, "push", token), { uid: S.user.uid, ua: navigator.userAgent.slice(0, 120), ts: serverTimestamp() });
  localStorage.setItem(KEY, token);
  return token;
}
export async function enablePush() {
  if (ios && !standalone) { toast("No iPhone, instale o 6mm na tela de início primeiro (Compartilhar › Adicionar à Tela de Início)."); return false; }
  if (!pushSupported()) { toast("Este navegador não aceita notificações. Tente pelo Chrome."); return false; }
  const p = await Notification.requestPermission();
  if (p !== "granted") { toast(p === "denied" ? "As notificações estão bloqueadas nas configurações do navegador." : "Tudo bem, você pode ativar depois."); return false; }
  try { await registrar(); toast("Pronto! Você vai receber os avisos no celular. 🔔"); return true; }
  catch (e) { console.warn(e); toast("Não foi possível ativar agora. Tente de novo mais tarde."); return false; }
}
export async function disablePush() {
  const t = localStorage.getItem(KEY); localStorage.removeItem(KEY);
  try { if (t) await deleteDoc(doc(db, "push", t)); const { m, msg } = await messaging(); await m.deleteToken(msg); } catch { }
  toast("Avisos no celular desligados.");
}
// renova o endereço em silêncio (ele muda de vez em quando) — 1x por dia
export function refreshPush() {
  if (!pushOn() || !S.user) return;
  const k = KEY + ":d", hoje = new Date().toDateString();
  if (localStorage.getItem(k) === hoje) return;
  localStorage.setItem(k, hoje);
  registrar().then(t => { const old = localStorage.getItem(KEY); if (old && old !== t) deleteDoc(doc(db, "push", old)).catch(() => { }); }).catch(() => { });
}
// cartão na tela de notificações
export function pushCard() {
  if (!pushSupported() || !S.user) return "";
  const on = pushOn();
  return `<div class="card pushc"><div><b>🔔 Avisos no celular</b><p class="meta" style="margin:2px 0 0">${on ? "Ligados neste aparelho. Chegam em poucos minutos." : "Receba mensagens, convites e jogos novos mesmo com o app fechado."}${ios && !standalone && !on ? " No iPhone, instale o app na tela de início antes." : ""}</p></div>
    <button class="${on ? "ghost" : "pri"}" data-push="${on ? "off" : "on"}">${on ? "Desligar" : "Ativar"}</button></div>`;
}
export function bindPushCard(root, redraw) {
  root.addEventListener("click", async e => {
    const b = e.target.closest("[data-push]"); if (!b) return;
    b.disabled = true;
    if (b.dataset.push === "on") await enablePush(); else await disablePush();
    redraw?.();
  });
}
