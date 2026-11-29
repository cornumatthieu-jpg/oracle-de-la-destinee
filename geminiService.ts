import { Card, Interpretation } from "./types";
import { auth } from "./firebase";

// Le navigateur ne parle plus à Gemini directement : il passe par notre serveur,
// qui garde la clé secrète.
async function post<T>(url: string, body: unknown): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Erreur lors de la lecture des astres...");
  return data as T;
}

export const getTarotInterpretation = async (cards: Card[], deckType: string): Promise<Interpretation> => {
  return post<Interpretation>("/api/interpretation", {
    cardNames: cards.map((c) => c.name),
    deckType,
  });
};

export const generateSpeech = async (text: string, voiceName: 'Kore' | 'Zephyr'): Promise<string> => {
  const { audio } = await post<{ audio: string }>("/api/voix", { text, voiceName });
  return audio;
};

export function decodeBase64(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = 24000,
  numChannels: number = 1,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}
