
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { Card, Interpretation } from "./types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || "" });

export const getTarotInterpretation = async (cards: Card[], deckType: string): Promise<Interpretation> => {
  const cardNames = cards.map(c => c.name).join(", ");
  const prompt = `
    En tant qu'expert en tarologie et cartomancie, interprète ce tirage de trois cartes.
    Deck utilisé: ${deckType === 'rider-waite' ? 'Tarot de Rider-Waite' : 'L\'Oracle de Belline'}.
    Cartes tirées: ${cardNames}.
    
    Fournis une interprétation structurée pour les thèmes suivants :
    1. Amour (relationnel, sentiments, futur amoureux).
    2. Travail (carrière, projets, finances professionnelles).
    3. Un résumé global du message des cartes.

    Le ton doit être mystique, bienveillant mais honnête. Réponds en français.
  `;

  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          love: { type: Type.STRING, description: "Interprétation pour le domaine de l'amour." },
          work: { type: Type.STRING, description: "Interprétation pour le domaine du travail." },
          summary: { type: Type.STRING, description: "Résumé global du tirage." }
        },
        required: ["love", "work", "summary"]
      }
    }
  });

  try {
    const text = response.text || "{}";
    return JSON.parse(text) as Interpretation;
  } catch (error) {
    console.error("Failed to parse Gemini response", error);
    throw new Error("Erreur lors de la lecture des astres...");
  }
};

export const generateSpeech = async (text: string, voiceName: 'Kore' | 'Zephyr'): Promise<string> => {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: [{ parts: [{ text: `Lis ce texte avec une intonation calme, lente et mystique : ${text}` }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) throw new Error("Impossible de générer la voix.");
  return base64Audio;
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
