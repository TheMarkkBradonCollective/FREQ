import { GoogleGenAI, GenerateContentResponse } from "@google/genai";

// Initialize the client. 
// NOTE: In a real production app, this key should be proxied through a backend.
// For this demo, we assume the environment variable is available.
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

const MODEL_NAME = 'gemini-2.5-flash';

export const generateShowScript = async (topic: string, vibe: string): Promise<string> => {
  try {
    const prompt = `
      You are an expert radio producer and scriptwriter for FREQ, a live audio platform.
      Write a short, engaging radio host intro script (approx 50-70 words).
      
      Topic: ${topic}
      Vibe/Tone: ${vibe}
      
      Keep it conversational, punchy, and ready to read on air. Do not include sound effects cues, just the spoken text.
    `;

    const response: GenerateContentResponse = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
    });

    return response.text || "Could not generate script. Try again.";
  } catch (error) {
    console.error("Gemini API Error:", error);
    return "Error connecting to AI Producer. Please check your signal.";
  }
};

export const generateShowTitle = async (genre: string, keywords: string): Promise<string[]> => {
  try {
    const prompt = `
      Generate 3 catchy, cool, and short radio show titles for a show on FREQ.
      Genre: ${genre}
      Keywords: ${keywords}
      
      Return ONLY the titles as a comma-separated list. No numbering.
    `;

    const response: GenerateContentResponse = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
    });

    const text = response.text || "";
    return text.split(',').map(t => t.trim());
  } catch (error) {
    console.error("Gemini API Error:", error);
    return ["Signal Lost", "Static Noise", "Frequency Error"];
  }
};