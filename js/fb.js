// Conexão com o Firebase (SDK carregado direto do CDN do Google, sem instalação)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  GoogleAuthProvider, FacebookAuthProvider, signInWithPopup, signInWithRedirect,
  signOut, sendPasswordResetEmail, sendEmailVerification
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where,
  orderBy, limit, getDocs, onSnapshot, serverTimestamp, writeBatch, getCountFromServer,
  deleteField, Timestamp, increment, startAfter, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, appCheckKey } from "./firebase-config.js";

export const configured = !String(firebaseConfig.apiKey).includes("COLE_AQUI");
export const app = configured ? initializeApp(firebaseConfig) : null;
// App Check (reCAPTCHA v3): só o 6mm publicado consegue usar o banco. Liga quando houver a chave em firebase-config.js.
if (app && appCheckKey) {
  import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check.js")
    .then(m => m.initializeAppCheck(app, { provider: new m.ReCaptchaV3Provider(appCheckKey), isTokenAutoRefreshEnabled: true }))
    .catch(() => { });
}
export const auth = configured ? getAuth(app) : null;
// e-mails automáticos do Firebase (nova senha, confirmação de e-mail) em português
if (auth) auth.languageCode = "pt-BR";
export const db = configured ? getFirestore(app) : null;

export {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  GoogleAuthProvider, FacebookAuthProvider, signInWithPopup, signInWithRedirect, signOut,
  sendPasswordResetEmail, sendEmailVerification,
  doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, orderBy, limit,
  getDocs, onSnapshot, serverTimestamp, writeBatch, getCountFromServer, deleteField, Timestamp, increment, startAfter, arrayUnion, arrayRemove
};
