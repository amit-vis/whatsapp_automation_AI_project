import Groq, { toFile } from "groq-sdk";
import * as z from "zod";

const groq = new Groq({ apiKey: process.env.GROK_API_KEY });

const transcribeSchema = z.object({
    text: z.string(),
    language: z.string().optional()
})

export const getTranscribe = async (
    buffer: Buffer,
    filename: string
): Promise<{ text: string, language: string | null }> => {
    const res = await groq.audio.transcriptions.create({
        file: await toFile(buffer, filename),
        model: "whisper-large-v3",
        response_format: "verbose_json",
        prompt: "Appointment booking for Wanderlust Travels. Common phrases: book an appointment, cancel, reschedule, tomorrow, today, 9 December. Times: 9 am, 9:30 am, 10 am, 11 am, 12 pm, 1 pm, 2 pm, 3 pm, 4 pm, 5 pm, 9 baje, 10 baje. Hinglish and English.",
    })

    const parsed = transcribeSchema.parse(res)

    return {
        text: parsed.text, 
        language: parsed.language ?? null
    }
}

export const detectLanguage = async (text: string): Promise<string> => {
    const res = await groq.chat.completions.create({
        model: "openai/gpt-oss-120b",
        temperature: 0,
        messages: [
            {
                role: "system",
                content: `You are a language detector. Detect the language of the user's text.

STRICT RULES:
- Respond with EXACTLY ONE code from this list and nothing else:
  hindi, english, tamil, malayalam, bengali, gujarati, kannada, marathi, punjabi, telugu, odia
- Output ONLY the single word. No explanation, no punctuation.
- If text is transliterated (Indian language in English letters, e.g. "sukhamano" = malayalam, "kaise ho" = hindi), detect the ACTUAL language, not english.
- If genuinely unsure, respond with: english`
            },
            { role: "user", content: text }
        ]
    });

    const detected = res.choices[0]?.message?.content?.trim().toLowerCase() ?? "english";
    const allowed = ["hindi","english","tamil","malayalam","bengali","gujarati","kannada","marathi","punjabi","telugu","odia"];
    return allowed.includes(detected) ? detected : "english";
};

