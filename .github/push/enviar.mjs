// Robô dos avisos no celular: lê as notificações novas do 6mm e envia por Firebase Cloud Messaging.
// Roda no GitHub Actions a cada ~5 min (.github/workflows/push.yml). Usa a chave FIREBASE_SERVICE_ACCOUNT.
import { readFileSync } from "node:fs";
import admin from "firebase-admin";

admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: "mm-91728" });
const db = admin.firestore(), fcm = admin.messaging();
const APP = "https://xtorm1.github.io/6mm/";

// textos e links: lidos da própria tela de notificações, para ficarem sempre iguais aos do app
let TXT = {}, LINK = () => "#alertas";
try {
  const src = readFileSync(new URL("../../js/views/notifs.js", import.meta.url), "utf8");
  const kinds = { membro: "membro da Equipe", tl: "Team Leader", armeiro: "armeiro", associacao: "associação" };
  const plain = s => String(s || "").replace(/@\[([^\]]+)\]\([^)]*\)/g, "@$1");
  TXT = new Function("KINDS", "plainText", "return " + src.match(/const TXT = (\{[\s\S]*?\n\});/)[1])(kinds, plain);
  const lk = src.match(/const LINK = (n => \(\{[\s\S]*?\}\[n\.type\] \|\| [^;]+);/)[1];
  LINK = (n, to) => new Function("S", "return " + lk)({ user: { uid: to } })(n);
} catch (e) { console.warn("textos padrão:", e.message); }

const cursorRef = db.doc("sistema/push");
const cur = await cursorRef.get();
const agora = admin.firestore.Timestamp.now();
if (!cur.exists) { await cursorRef.set({ last: agora }); console.log("primeira vez: marcador criado"); process.exit(0); }
const last = cur.data().last;

let snap;
try { snap = await db.collectionGroup("items").where("ts", ">", last).orderBy("ts").limit(300).get(); }
catch (e) { console.log("::warning::Falta o índice de 'items' › 'ts' (grupo de coleções). " + e.message); process.exit(0); }
const novas = snap.docs.filter(d => d.ref.parent.parent?.parent?.id === "notifications");
console.log(`${novas.length} notificações novas`);
if (!snap.size) process.exit(0);

// agrupa por destinatário (quem já abriu o app e leu não recebe)
const porUser = {};
for (const d of novas) {
  const n = d.data(), to = d.ref.parent.parent.id;
  if (n.read) continue;
  (porUser[to] ||= []).push(n);
}
const donos = Object.keys(porUser);
const nomes = {}, tokens = {};
const quem = [...new Set(Object.values(porUser).flat().map(n => n.from).filter(Boolean))];
for (let i = 0; i < quem.length; i += 100) {
  const refs = quem.slice(i, i + 100).map(id => db.doc(`users/${id}`));
  (await db.getAll(...refs, { fieldMask: ["name"] })).forEach(s => { nomes[s.id] = s.get("name") || "Alguém"; });
}
for (let i = 0; i < donos.length; i += 30) {
  (await db.collection("push").where("uid", "in", donos.slice(i, i + 30)).get()).forEach(s => { (tokens[s.get("uid")] ||= []).push(s.id); });
}

const msgs = [];
for (const to of donos) {
  if (!tokens[to]) continue;
  const ns = porUser[to], n = ns[ns.length - 1];
  const frase = `${nomes[n.from] || "Alguém"} ${(TXT[n.type] || (() => "interagiu com você"))(n)}`.slice(0, 180);
  let link = "#alertas"; try { link = LINK(n, to) || "#alertas"; } catch { }
  const data = ns.length > 1
    ? { title: `6mm · ${ns.length} novidades`, body: frase, url: APP + "#alertas", tag: "6mm" }
    : { title: "6mm", body: frase, url: APP + link, tag: "6mm" };
  for (const token of tokens[to]) msgs.push({ token, data, webpush: { headers: { Urgency: "high", TTL: "86400" } } });
}

let ok = 0;
for (let i = 0; i < msgs.length; i += 500) {
  const part = msgs.slice(i, i + 500), r = await fcm.sendEach(part);
  ok += r.successCount;
  await Promise.all(r.responses.map((x, j) => {
    const c = x.error?.code || "";
    if (c.includes("registration-token-not-registered") || c.includes("invalid-registration-token") || c.includes("invalid-argument"))
      return db.doc(`push/${part[j].token}`).delete().catch(() => { });
    if (x.error) console.warn(c, x.error.message);
  }));
}
await cursorRef.set({ last: snap.docs[snap.docs.length - 1].get("ts") });
console.log(`enviados ${ok}/${msgs.length}`);
