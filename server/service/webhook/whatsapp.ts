import { convertWavToOggOpus, extractText, getFileName } from "../../config/helperFun.js";
import { createConversation, findOrCreateUser, getChatHistory } from "../../model/customer.js";
import { getOrgData } from "../../model/organization.js";
import { aiResponse } from "../Aisetup/Aimodel.js";
import { detectLanguage, getTranscribe } from "../Aisetup/languageAI.js";
import * as z from "zod";
import { langMap, textToSpeechAi } from "../Aisetup/sarvamAi.js";
import {
    downloadMedia,
    normalizeWhisperLang,
    sendWhatsAppAudio,
    sendWhatsAppText,
    uploadWhatsAppMedia,
} from "./whatsAPI/whatsappApi.js";
import { locker } from "../../locker/index.js";
import { createCredit, getSubcription } from "../../model/subscription.js";

export const verfyToken = async (req: any, res: any) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN;

    if (mode === "subscribe" && token === VERIFY_TOKEN) {
        console.log("webhook verified", challenge, mode);
        return res.status(200).send(challenge);
    }
    return res.sendStatus(403);
};

const whatsappValueSchema = z.object({
    metadata: z.object({
        phone_number_id: z.string(),
    }),
    contacts: z
        .array(
            z.object({
                profile: z.object({ name: z.string().optional() }).optional(),
                wa_id: z.string().optional(),
            })
        )
        .optional(),
    messages: z
        .array(
            z.object({
                from: z.string(),
                id: z.string(),
                type: z.string(),
                text: z.object({ body: z.string() }).optional(),
                audio: z.object({ mime_type: z.string(), url: z.string().optional() }).optional(),
                document: z.object({ mime_type: z.string(), url: z.string().optional() }).optional(),
                image: z.object({ mime_type: z.string(), url: z.string().optional() }).optional(),
            })
        )
        .optional(),
    statuses: z.array(z.any()).optional(),
});

// ──────────────────────────────────────────
// CREDIT COST — ek jagah se control (magic number nahi bikharenge)
// ──────────────────────────────────────────
const CREDIT_COST = {
    audio: 8,       // STT + TTS dono
    media: 2,       // document / image extraction
    text: 2,
} as const;

const safeSendText = async (
    waId: string,
    text: string,
    phoneNumberId: string,
    accessToken: string
) => {
    try {
        return await sendWhatsAppText(waId, text, phoneNumberId, accessToken);
    } catch (err) {
        console.error("sendWhatsAppText failed", err);
        return null;
    }
};

const processMessage = async (body: any) => {
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN as string;

    // 1. parse + validate
    const rawValue = body.entry?.[0]?.changes?.[0]?.value;
    const parsed = whatsappValueSchema.safeParse(rawValue);
    if (!parsed.success) {
        console.log("invalid payload", parsed.error);
        return;
    }
    const value = parsed.data;
    const phoneNumberId = value.metadata.phone_number_id;

    const message = value.messages?.[0];
    if (!message) return; // status update etc. — ignore

    // 2. org
    const orgData = await getOrgData("wa_phone_number_id", phoneNumberId);
    if (!orgData) {
        console.log("organization does not exist");
        return;
    }

    // 3. user
    const waId = message.from;
    const name = value.contacts?.[0]?.profile?.name;
    const user = await findOrCreateUser({
        organization_id: orgData.id,
        wa_id: waId,
        name,
    });
    if (!user) {
        console.log("user does not exist");
        return;
    }

    const isAudio = message.type === "audio";
    const isMedia = message.type === "document" || message.type === "image";

    // ── is message ka cost tay karo (charge abhi NAHI, sirf cost) ──
    const creditCost = isAudio
        ? CREDIT_COST.audio
        : isMedia
        ? CREDIT_COST.media
        : CREDIT_COST.text;

    // ── UPFRONT balance check: kam balance to process hi mat karo ──
    // (final deduction transaction ke andar dubara check hota hai — ye sirf jaldi exit ke liye)
    // const subForCheck = await getSubcription(orgData.id);
    // if (!subForCheck || subForCheck.remainingCredits < creditCost) {
    //     await safeSendText(
    //         waId,
    //         "Your credits are over. Please recharge to continue using the service.",
    //         phoneNumberId,
    //         accessToken
    //     );
    //     return;
    // }

    // 4. message ka text nikaalo (type ke hisaab se) — yahan koi credit nahi kata
    let userText: { text: string; language: string } = { text: "", language: "" };
    let mediaUrl: string | null = null;
    let mediaMimeType: string | null = null;

    try {
        if (isAudio) {
            const buffer = await downloadMedia(message.audio, accessToken);
            const fileName = getFileName(message.audio?.mime_type, message.type);
            const transcribed = await getTranscribe(buffer, fileName);
            const whisperLang = normalizeWhisperLang(transcribed.language);
            const detectedLang = whisperLang ?? (await detectLanguage(transcribed.text));
            userText = { text: transcribed.text, language: detectedLang };
            mediaUrl = message.audio?.url ?? null;
            mediaMimeType = message.audio?.mime_type ?? null;
        } else if (isMedia) {
            const media = message.type === "image" ? message.image : message.document;
            const buffer = await downloadMedia(media, accessToken);
            const extracted = await extractText(buffer, media?.mime_type ?? "");
            const detectedLang = await detectLanguage(extracted);
            userText = { text: extracted, language: detectedLang };
            mediaUrl = media?.url ?? null;
            mediaMimeType = media?.mime_type ?? null;
        } else {
            const detectedLang = await detectLanguage(message.text?.body ?? "");
            userText = { text: message.text?.body ?? "", language: detectedLang };
        }
    } catch (err) {
        console.error("media processing failed", err);
        await safeSendText(
            waId,
            "Sorry, I couldn't understand your message.",
            phoneNumberId,
            accessToken
        );
        return; // kuch process hi nahi hua → koi charge nahi (sahi)
    }

    // khaali message (sirf emoji / empty) — kuch nahi, charge bhi nahi
    if (!userText.text?.trim()) {
        console.log("empty user text, skipping");
        return;
    }

    // 5. inbound save — fail hua to bhi reply dena zaroori, isliye throw nahi
    try {
        await createConversation({
            organization_id: orgData.id,
            customer_id: user.id,
            wa_message_id: message.id,
            direction: "INBOUND",
            sender_type: "CUSTOMER",
            type: message.type?.toUpperCase(),
            body: userText.text,
            media_url: mediaUrl,
            media_mime_type: mediaMimeType,
            payload: JSON.stringify(body),
        });
    } catch (err) {
        console.error("inbound save failed (continuing)", err);
    }

    // 6. AI reply — fail hua to charge nahi hoga (niche hi deduction hai)
    let replyText: string;
    try {
        const history = await getChatHistory(user.id, orgData.id!);
        const aiReply = await aiResponse(
            history,
            userText,
            orgData.id,
            orgData.org_name ?? "",
            orgData.org_type ?? "",
            orgData.email ?? "",
            orgData.phone_number,
            user.id
        );
        if (!aiReply?.replyText?.trim()) throw new Error("empty AI reply");
        replyText = aiReply.replyText;
    } catch (err) {
        console.error("AI reply failed", err);
        await safeSendText(
            waId,
            "Sorry, there is some issue. Kindly wait for a minute.",
            phoneNumberId,
            accessToken
        );
        return; // reply nahi gaya → charge nahi (customer ka paisa safe)
    }

    // 7. reply bhejo (audio tha to audio, warna text)
    let outboundWaId: string | null = null;
    let replyType = "TEXT";
    let replyMime: string | null = null;
    let replyDelivered = false;

    if (isAudio) {
        try {
            const ttsLang = langMap[userText.language?.toLowerCase()] ?? "en-IN";
            const wavBuffer = await textToSpeechAi(replyText, ttsLang);
            const oggBuffer = await convertWavToOggOpus(wavBuffer);
            const mediaId = await uploadWhatsAppMedia(oggBuffer, "audio/ogg", phoneNumberId, accessToken);
            const sendRes = await sendWhatsAppAudio(waId, mediaId, phoneNumberId, accessToken);
            outboundWaId = sendRes?.messages?.[0]?.id ?? null;
            replyType = "AUDIO";
            replyMime = "audio/ogg";
            replyDelivered = true;
            console.log("here is Audio reply", replyText);
        } catch (err) {
            // voice pipeline fail → text fallback
            console.error("voice reply failed, falling back to text", err);
            const sendRes = await safeSendText(waId, replyText, phoneNumberId, accessToken);
            outboundWaId = sendRes?.messages?.[0]?.id ?? null;
            replyType = "TEXT";
            replyMime = null;
            replyDelivered = !!sendRes;
        }
    } else {
        console.log("here is text reply", replyText);
        const sendRes = await safeSendText(waId, replyText, phoneNumberId, accessToken);
        outboundWaId = sendRes?.messages?.[0]?.id ?? null;
        replyDelivered = !!sendRes;
    }

    // 8. CHARGE — ek hi baar, reply successfully gaya tabhi
    // if (replyDelivered) {
    //     try {
    //         await createCredit(orgData.id, {
    //             creditFlow: "OUT",
    //             creditCount: creditCost,
    //             creditType: "USAGE",
    //             remarks: isAudio
    //                 ? "AI audio (STT + TTS)"
    //                 : isMedia
    //                 ? "AI document/image"
    //                 : "AI text message",
    //         });
    //     } catch (err) {
    //         // reply ja chuka — rollback mushkil hai, bas log (free me ek reply gaya)
    //         console.error("credit charge failed AFTER reply sent", err);
    //     }
    // }

    // 9. outbound save — record ke liye
    try {
        await createConversation({
            organization_id: orgData.id,
            customer_id: user.id,
            wa_message_id: outboundWaId,
            direction: "OUTBOUND",
            sender_type: "AI",
            type: replyType,
            body: replyText,
            media_url: null,
            media_mime_type: replyMime,
            payload: JSON.stringify({ replyText }),
        });
    } catch (err) {
        console.error("outbound save failed", err);
    }
};

export const webhook = async (req: any, res: any) => {
    res.sendStatus(200);

    const v = req.body?.entry?.[0]?.changes?.[0]?.value;
    const waId = v?.messages?.[0]?.from; // customer ka number
    const phoneId = v?.metadata?.phone_number_id; // org ka WA phone id
    if (!waId || !phoneId) return;

    // const orgData = await getOrgData("wa_phone_number_id", phoneId);
    // if (!orgData) return;

    // const sub = await getSubcription(orgData.id);
    // const now = new Date();

    // const isExpired =
    //     !sub?.subscriptionStatus || (sub?.endDate != null && sub.endDate <= now);

    // if (isExpired) {
    //     const replyText =
    //         `Kindly contact the organization, the service is not available right now.\n` +
    //         `EmailId: ${orgData.email}\n` +
    //         `phoneNumber: ${orgData.phone_number}`;
    //     await safeSendText(
    //         orgData.wa_phone_number_id!, // ← WhatsApp send ke liye phone_number_id chahiye, waba_id nahi
    //         replyText,
    //         orgData.wa_phone_number_id!,
    //         orgData.wa_access_token!
    //     );
    //     return;
    // }

    const key = `${phoneId}:${waId}`;
    locker
        .runSerialized(key, () => processMessage(req.body))
        .catch((err) =>
            console.error("processMessage failed", err?.response?.data ?? err)
        );
};