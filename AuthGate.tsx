import React, { useEffect, useState } from "react";
import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signInWithPopup, GoogleAuthProvider, signOut, sendPasswordResetEmail, User,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebase";

const messageErreur = (code: string) => {
  switch (code) {
    case "auth/invalid-email": return "Adresse e-mail invalide.";
    case "auth/missing-password": return "Saisissez un mot de passe.";
    case "auth/weak-password": return "Mot de passe trop court (6 caractères minimum).";
    case "auth/email-already-in-use": return "Un compte existe déjà avec cette adresse.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found": return "E-mail ou mot de passe incorrect.";
    case "auth/too-many-requests": return "Trop de tentatives. Réessayez plus tard.";
    case "auth/popup-closed-by-user": return "";
    default: return "Une erreur est survenue. Réessayez.";
  }
};

// Crée la date de début d'essai UNE fois (les règles Firestore interdisent de la modifier).
async function ensureTrialStart(user: User) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, { trialStart: serverTimestamp(), email: user.email ?? "" });
  }
}

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<{ daysLeft: number; trialActive: boolean; subscribed: boolean } | null>(null);

  useEffect(() => onAuthStateChanged(auth, async (u) => {
    if (u) { try { await ensureTrialStart(u); } catch (e) { console.error(e); } }
    setUser(u);
    setReady(true);
  }), []);

  // Statut du compte (jours d'essai restants), fourni par le serveur.
  useEffect(() => {
    setMe(null);
    if (!user) return;
    let annule = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok && !annule) setMe(await res.json());
      } catch { /* le serveur reste le garde : il refusera de toute façon */ }
    })();
    return () => { annule = true; };
  }, [user]);

  // Retour de Stripe Checkout : le serveur vérifie la session, puis on recharge le statut.
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("session_id");
    if (params.get("abonnement") !== "ok" || !sessionId) return;
    (async () => {
      try {
        const token = await user.getIdToken();
        await fetch("/api/checkout/confirm", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ sessionId }),
        });
        const res = await fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) setMe(await res.json());
      } catch { /* le serveur reste le garde */ }
      window.history.replaceState({}, "", window.location.pathname);
    })();
  }, [user]);

  const subscribe = (plan: "monthly" | "yearly") => run(async () => {
    const token = await user!.getIdToken();
    const res = await fetch("/api/checkout", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ plan }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) throw { code: "", message: data.error };
    window.location.href = data.url;
  });

  const run = async (fn: () => Promise<unknown>) => {
    setError(""); setInfo(""); setBusy(true);
    try { await fn(); } catch (e: any) { setError(e?.message && !e?.code ? e.message : messageErreur(e?.code || "")); }
    setBusy(false);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => mode === "login"
      ? signInWithEmailAndPassword(auth, email.trim(), password)
      : createUserWithEmailAndPassword(auth, email.trim(), password));
  };

  const reset = () => {
    if (!email.trim()) { setError("Saisissez d'abord votre adresse e-mail."); return; }
    run(async () => { await sendPasswordResetEmail(auth, email.trim()); setInfo("E-mail de réinitialisation envoyé."); });
  };

  if (!ready) return <div className="min-h-screen flex items-center justify-center text-amber-200 font-cinzel">…</div>;

  if (user && me && !me.trialActive && !me.subscribed) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="w-full max-w-md text-center space-y-5">
          <h1 className="text-3xl font-cinzel text-amber-200 uppercase tracking-widest">Votre essai est terminé</h1>
          <p className="text-stone-300 leading-relaxed">
            Votre mois d'essai gratuit de L'Oracle de la Destinée est écoulé. Merci de l'avoir essayé !
            Abonnez-vous pour continuer à consulter les cartes.
          </p>
          <div className="space-y-3">
            <button disabled={busy} onClick={() => subscribe("monthly")}
              className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-stone-950 font-semibold rounded-lg py-3">
              S'abonner · 4,99 € / mois
            </button>
            <button disabled={busy} onClick={() => subscribe("yearly")}
              className="w-full border border-amber-500 text-amber-200 hover:bg-amber-500/10 disabled:opacity-60 rounded-lg py-3">
              Ou 39,99 € / an
            </button>
          </div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button onClick={() => signOut(auth)} className="text-sm text-stone-400 hover:text-amber-200 underline">Se déconnecter</button>
        </div>
      </div>
    );
  }

  if (user) {
    return (
      <>
        {me && me.trialActive && !me.subscribed && (
          <div className="fixed top-0 inset-x-0 z-50 text-center text-xs text-amber-200 bg-stone-950/90 border-b border-stone-800 py-1">
            Essai gratuit : {me.daysLeft} jour{me.daysLeft > 1 ? "s" : ""} restant{me.daysLeft > 1 ? "s" : ""}
          </div>
        )}
        {children}
        <button onClick={() => signOut(auth)}
          className="fixed bottom-3 right-3 z-50 text-xs text-stone-400 hover:text-amber-200 bg-stone-900/80 border border-stone-700 rounded-full px-3 py-1">
          Se déconnecter
        </button>
      </>
    );
  }

  const input = "w-full bg-stone-900 border border-stone-700 rounded-lg px-4 py-3 text-stone-100 focus:outline-none focus:border-amber-500";
  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-cinzel text-amber-200 uppercase tracking-widest">L'Oracle de la Destinée</h1>
          <p className="text-stone-400 italic">{mode === "login" ? "Connectez-vous pour consulter les cartes" : "Créez votre compte : 1 mois d'essai gratuit, sans carte bancaire"}</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <input className={input} type="email" placeholder="Adresse e-mail" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className={input} type="password" placeholder="Mot de passe" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {info && <p className="text-amber-200 text-sm">{info}</p>}
          <button disabled={busy} className="w-full bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-stone-950 font-semibold rounded-lg py-3">
            {mode === "login" ? "Se connecter" : "Créer mon compte"}
          </button>
        </form>
        <button disabled={busy} onClick={() => run(() => signInWithPopup(auth, new GoogleAuthProvider()))}
          className="w-full border border-stone-600 hover:border-amber-500 text-stone-200 rounded-lg py-3">
          Continuer avec Google
        </button>
        <div className="flex justify-between text-sm text-stone-400">
          <button onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); setInfo(""); }} className="hover:text-amber-200">
            {mode === "login" ? "Créer un compte" : "J'ai déjà un compte"}
          </button>
          {mode === "login" && <button onClick={reset} className="hover:text-amber-200">Mot de passe oublié ?</button>}
        </div>
      </div>
    </div>
  );
}
