import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { requireUser } from "./access";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;

// La clé Gemini reste ICI, sur le serveur. Elle n'est jamais envoyée au navigateur.
const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY || "";
if (!apiKey) console.warn("⚠️  GEMINI_API_KEY manquante : les appels à Gemini échoueront.");
const ai = new GoogleGenAI({ apiKey });

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "20kb" }));

// --- Limite simple par adresse IP (protège ton quota Gemini en attendant les comptes) ---
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 30;
const hits = new Map<string, number[]>();
function rateLimit(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ip = req.ip || "inconnu";
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    return res.status(429).json({ error: "Trop de demandes, réessayez dans quelques minutes." });
  }
  recent.push(now);
  hits.set(ip, recent);
  next();
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) {
    const recent = list.filter((t) => now - t < WINDOW_MS);
    if (recent.length) hits.set(ip, recent);
    else hits.delete(ip);
  }
}, WINDOW_MS).unref();

app.get("/api/health", (_req, res) => res.json({ ok: true }));

// Statut du compte (jours d'essai restants) : exige d'être connecté, mais ne bloque jamais.
app.get("/api/me", requireUser({ enforceAccess: false }), (req, res) => {
  const { trial, subscribed } = req.user!;
  res.json({ trialEndsAt: trial.trialEndsAt, daysLeft: trial.daysLeft, trialActive: trial.active, subscribed });
});

app.post("/api/interpretation", requireUser({ enforceAccess: true }), rateLimit, async (req, res) => {
  const { cardNames, deckType } = req.body || {};
  const validNames =
    Array.isArray(cardNames) &&
    cardNames.length === 3 &&
    cardNames.every((n) => typeof n === "string" && n.length > 0 && n.length <= 80);
  if (!validNames || (deckType !== "rider-waite" && deckType !== "belline")) {
    return res.status(400).json({ error: "Requête invalide." });
  }

  const prompt = `
    En tant qu'expert en tarologie et cartomancie, interprète ce tirage de trois cartes.
    Deck utilisé: ${deckType === "rider-waite" ? "Tarot de Rider-Waite" : "L'Oracle de Belline"}.
    Cartes tirées: ${cardNames.join(", ")}.

    Fournis une interprétation structurée pour les thèmes suivants :
    1. Amour (relationnel, sentiments, futur amoureux).
    2. Travail (carrière, projets, finances professionnelles).
    3. Un résumé global du message des cartes.

    Le ton doit être mystique, bienveillant mais honnête. Réponds en français.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            love: { type: Type.STRING, description: "Interprétation pour le domaine de l'amour." },
            work: { type: Type.STRING, description: "Interprétation pour le domaine du travail." },
            summary: { type: Type.STRING, description: "Résumé global du tirage." },
          },
          required: ["love", "work", "summary"],
        },
      },
    });
    res.json(JSON.parse(response.text || "{}"));
  } catch (err) {
    console.error("Erreur interprétation Gemini :", err);
    res.status(502).json({ error: "Erreur lors de la lecture des astres..." });
  }
});

app.post("/api/voix", requireUser({ enforceAccess: true }), rateLimit, async (req, res) => {
  const { text, voiceName } = req.body || {};
  if (typeof text !== "string" || !text.trim() || text.length > 4000 || (voiceName !== "Kore" && voiceName !== "Zephyr")) {
    return res.status(400).json({ error: "Requête invalide." });
  }
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `Lis ce texte avec une intonation calme, lente et mystique : ${text}` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
      },
    });
    const audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!audio) throw new Error("Pas d'audio");
    res.json({ audio });
  } catch (err) {
    console.error("Erreur voix Gemini :", err);
    res.status(502).json({ error: "Impossible de générer la voix." });
  }
});

// En production, le serveur sert aussi le site construit par Vite.
const dist = path.join(__dirname, "dist");
app.use(express.static(dist));
app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));

app.listen(PORT, "0.0.0.0", () => console.log(`Serveur Oracle sur le port ${PORT}`));
