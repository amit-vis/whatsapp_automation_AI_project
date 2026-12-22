// sarvamAi.ts
import { SarvamAIClient } from "sarvamai";

type TextToSpeechLanguage =
    | "hi-IN" | "en-IN" | "bn-IN" | "gu-IN" | "kn-IN"
    | "ml-IN" | "mr-IN" | "od-IN" | "pa-IN" | "ta-IN" | "te-IN";

export const langMap: Record<string, TextToSpeechLanguage> = {
    hindi: "hi-IN", english: "en-IN", bengali: "bn-IN", gujarati: "gu-IN",
    kannada: "kn-IN", malayalam: "ml-IN", marathi: "mr-IN", odia: "od-IN",
    punjabi: "pa-IN", tamil: "ta-IN", telugu: "te-IN",
};

const client = new SarvamAIClient({
    apiSubscriptionKey: process.env.SARVAM_API_KEY,
});

// har language ka apna conversational persona.
// NOTE: ye IDs Sarvam voice catalog se exact confirm karo — galat ID pe runtime 400 aata hai.
// VS Code me TextToSpeechSpeaker type pe Ctrl+click karke saari valid IDs dekh sakta hai.
const speakerMap: Record<string, string> = {
    hindi:    "ishita_hi_customer",
    english:  "simran_en_customer",
    bengali:  "ishita_bn_customer",
    gujarati: "ishita_gu_customer",
    kannada:  "ishita_kn_customer",
    marathi:  "ishita_mr_customer",
    punjabi:  "ishita_pa_customer",
    tamil:    "ishita_ta_customer",
    telugu:   "ishita_te_customer",
    malayalam: "ishita_hi_customer",
    odia:      "ishita_hi_customer",
};

const DEFAULT_SPEAKER = "simran_en_customer";

export const textToSpeechAi = async (text: string, language: string): Promise<Buffer> => {
    const key = (language ?? "").toLowerCase();
    const sarvamLang = langMap[key] ?? "en-IN";
    const speaker = speakerMap[key] ?? DEFAULT_SPEAKER;

    const res = await client.textToSpeech.convert({
        text,
        language_code: sarvamLang,        // ← SDK me ye naam hai (target_language_code nahi)
        model: "bulbul:v4-flash",
        speaker: speaker as any,
        pace: 1,
        pitch: 0,
        speech_sample_rate: 24000,
    });

    const base64Audio = res.audios?.[0];
    if (!base64Audio) throw new Error("Sarvam TTS ne audio nahi diya");
    return Buffer.from(base64Audio, "base64");
};