import FormData from "form-data";
import axios from "axios";

export const downloadMedia = async (mediaObject:any, accessToken:string)=>{
  let downloadUrl = mediaObject.url;
  if(!downloadUrl){
    const newRes = await fetch(
      `https://graph.facebook.com/v21.0/${mediaObject.id}`,
      {headers:{ Authorization: `Bearer ${accessToken}`}}
    );
    const data = await newRes.json();
    downloadUrl = data.url
  }
  const res = await fetch(downloadUrl,{
    headers: {Authorization: `Bearer ${accessToken}`}
  });
   const buffer = Buffer.from(await res.arrayBuffer());
   return buffer
}

const API_VERSION = "v26.0";

export const uploadWhatsAppMedia = async (
    buffer: Buffer,
    mimeType: string,
    phoneNumberId: string,
    accessToken: string
): Promise<string> => {
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("file", buffer, {
        filename: "reply.ogg",
        contentType: mimeType,   // "audio/ogg"
    });

    const res = await axios.post(
        `https://graph.facebook.com/${API_VERSION}/${phoneNumberId}/media`,
        form,
        {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                ...form.getHeaders(),   // multipart boundary set karta hai
            },
        }
    );

    return res.data.id;   // media_id
};

export const sendWhatsAppAudio = async (
    to: string,
    mediaId: string,
    phoneNumberId: string,
    accessToken: string
) => {
    const res = await axios.post(
        `https://graph.facebook.com/${API_VERSION}/${phoneNumberId}/messages`,
        {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to,
            type: "audio",
            audio: {
                id: mediaId,
                voice: true,   // voice note ke taur pe dikhega (mic icon)
            },
        },
        {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
            },
        }
    );

    return res.data;   // { messages: [{ id }], ... } — isme outbound wa_message_id hai
};

export const sendWhatsAppText = async (
    to: string,
    text: string,
    phoneNumberId: string,
    accessToken: string
) => {
    const res = await axios.post(
        `https://graph.facebook.com/${API_VERSION}/${phoneNumberId}/messages`,
        {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to,
            type: "text",
            text: {
                body: text,
            },
        },
        {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
            },
        }
    );

    return res.data;   // { messages: [{ id }], ... } — outbound wa_message_id yahan
};

const WHISPER_LANG_MAP: Record<string, string> = {
    english: "english", en: "english",
    hindi: "hindi", hi: "hindi",
    tamil: "tamil", ta: "tamil",
    malayalam: "malayalam", ml: "malayalam",
    bengali: "bengali", bn: "bengali",
    gujarati: "gujarati", gu: "gujarati",
    kannada: "kannada", kn: "kannada",
    marathi: "marathi", mr: "marathi",
    punjabi: "punjabi", pa: "punjabi",
    telugu: "telugu", te: "telugu",
    odia: "odia", or: "odia",
};

export const normalizeWhisperLang = (raw: string | null): string | null => {
    if (!raw) return null;
    return WHISPER_LANG_MAP[raw.trim().toLowerCase()] ?? null;
};