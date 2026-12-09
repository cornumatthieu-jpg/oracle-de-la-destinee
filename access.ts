import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Request, Response, NextFunction } from "express";
import Stripe from "stripe";

export const PROJECT_ID = "oracle-de-la-destinee";
// Réglage de TEST uniquement : sur Render, la variable TRIAL_DAYS_TEST (ex. 0) raccourcit l'essai.
// À supprimer de Render après les tests : sans elle, l'essai dure toujours 30 jours.
const testDays = process.env.TRIAL_DAYS_TEST;
export const TRIAL_DAYS =
  testDays !== undefined && testDays.trim() !== "" && Number.isFinite(Number(testDays)) && Number(testDays) >= 0
    ? Number(testDays)
    : 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

/** Pur et testable : l'essai est-il encore valide ? */
export function trialStatus(trialStartMs: number, now = Date.now()) {
  const endsAt = trialStartMs + TRIAL_DAYS * DAY_MS;
  return { trialEndsAt: endsAt, active: now < endsAt, daysLeft: Math.max(0, Math.ceil((endsAt - now) / DAY_MS)) };
}

// --- Abonnement : Stripe est la source de vérité (clé secrète uniquement côté serveur) ---
export const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const subCache = new Map<string, { value: boolean; at: number }>();
const SUB_TTL_MS = 60 * 1000;

/** Marque un compte comme abonné tout de suite (retour de Stripe Checkout), sans attendre l'index de recherche. */
export function markSubscribed(uid: string) { subCache.set(uid, { value: true, at: Date.now() }); }

export async function isSubscribed(uid: string): Promise<boolean> {
  if (!stripe) return false;
  const hit = subCache.get(uid);
  if (hit && Date.now() - hit.at < SUB_TTL_MS) return hit.value;
  try {
    const found = await stripe.subscriptions.search({ query: `metadata['uid']:'${uid}'`, limit: 10 });
    const value = found.data.some((sub) => sub.status === "active" || sub.status === "trialing");
    subCache.set(uid, { value, at: Date.now() });
    return value;
  } catch (e) {
    console.error("Erreur Stripe (abonnement) :", (e as Error).message);
    return hit?.value ?? false;
  }
}

// La date d'essai ne change jamais (règles Firestore) : on peut la garder en mémoire.
const trialCache = new Map<string, number>();

async function readTrialStart(uid: string, idToken: string): Promise<number | null> {
  const cached = trialCache.get(uid);
  if (cached) return cached;
  // Lecture avec le jeton du visiteur : les règles Firestore n'autorisent que son propre dossier.
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(uid)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new Error(`Firestore ${res.status}`);
  const data: any = await res.json();
  const ts = data?.fields?.trialStart?.timestampValue;
  if (!ts) return null;
  const ms = Date.parse(ts);
  trialCache.set(uid, ms);
  return ms;
}

declare module "express-serve-static-core" {
  interface Request { user?: { uid: string; email?: string; trial: ReturnType<typeof trialStatus>; subscribed: boolean } }
}

/** Vérifie le jeton Firebase, lit la date d'essai, et (si exigé) bloque quand l'essai est fini. */
export function requireUser(opts: { enforceAccess: boolean }) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return res.status(401).json({ error: "Connexion requise.", code: "auth_required" });
    try {
      const { payload } = await jwtVerify(token, JWKS, {
        issuer: `https://securetoken.google.com/${PROJECT_ID}`,
        audience: PROJECT_ID,
      });
      const uid = String(payload.sub || "");
      if (!uid) throw new Error("sub manquant");
      const trialStart = await readTrialStart(uid, token);
      if (!trialStart) return res.status(403).json({ error: "Compte incomplet, reconnectez-vous.", code: "no_trial" });
      const trial = trialStatus(trialStart);
      const subscribed = await isSubscribed(uid);
      req.user = { uid, email: payload.email as string | undefined, trial, subscribed };
      if (opts.enforceAccess && !trial.active && !subscribed) {
        return res.status(402).json({ error: "Votre essai gratuit est terminé.", code: "trial_expired" });
      }
      next();
    } catch (e) {
      console.warn("Jeton refusé :", (e as Error).message);
      res.status(401).json({ error: "Session invalide, reconnectez-vous.", code: "auth_invalid" });
    }
  };
}
