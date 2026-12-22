import { ChatGroq } from "@langchain/groq";
import { AIMessage, createAgent, HumanMessage, SystemMessage } from "langchain";
import { organizationDetails, orgContextSchema } from "../context.js";
import { handleToolError } from "../middleware/errorHandler.js";
import { faqSearch } from "../tools/faqTool.js";
import { legaltiesSearch } from "../tools/legaltiesTool.js";
import { getByCategory, getCategories, getProducts } from "../tools/productTool.js";
import { bookNewAppointment, bookNewAppointmentDirect, checkSlot, getallbooking, getAvailableSlots, holdPendingQuery, setBookingState, updateAppointment } from "../tools/appointmentTool.js";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { clearBookingSession, clearPendingQuery, getBookingSession, getBusinessSchedule, getPendingQuery } from "../../model/appoitment.js";
import { finalReply } from "./finderAI.js";
import { appointmentPrompts, commonPrompts, generalPrompts } from "../prompts/prompts.js";
import { processQuery } from "../prompts/helprefunction/helper.js";
import { ToolLogger } from "../logger/toolLogger.js";

const generalllm = new ChatGoogleGenerativeAI({
    model: "gemini-3.5-flash-lite",
    apiKey: process.env.GEMINI_API_KEY2!,
    maxRetries: 2,
});

const appointmentllm = new ChatGoogleGenerativeAI({
    model: "gemini-3.5-flash-lite",
    apiKey: process.env.GEMINI_API_KEY3!,
    maxRetries: 3,
    temperature: 0,
});

const generalAgent = createAgent({
    model: generalllm,
    contextSchema: orgContextSchema,
    tools: [organizationDetails, faqSearch, legaltiesSearch, getProducts, getCategories, getByCategory],
    middleware: [handleToolError],
});

const appointmentAgent = createAgent({
    model: appointmentllm,
    contextSchema: orgContextSchema,
    tools: [bookNewAppointment, updateAppointment, getallbooking, setBookingState, holdPendingQuery, checkSlot, getAvailableSlots],
    middleware: [handleToolError],
});

export const aiResponse = async (
    history: any,
    userText: any,
    orgId: string,
    businessName: string,
    businessType: string,
    email: string,
    phone_number: string,
    customer_id: string
) => {
    // ---- per-turn session id + logger (ek hi turn, ek hi sid) ----
    const sid = `${customer_id.slice(0, 6)}-${Date.now().toString(36).slice(-4)}`;
    const logger = new ToolLogger(sid);
    console.log(`\n===== [${sid}] customer=${customer_id} =====`);
    console.log(`[${sid}][user]  ${userText.text}  (lang=${userText.language ?? "-"})`);

    const messages = history.map((h: any) =>
        h.direction === "INBOUND" ? new HumanMessage(h.body) : new AIMessage(h.body)
    );

    const currentTime = new Date().toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "full",
        timeStyle: "short",
    });

    const AFFIRM = /^(yes|yep|yeah|ok|okay|okey|haan|han|ha|haa|theek|thik|sahi|confirm|confirm kar do|confirm karo|book karo|book kar do|kar do|done|ji|ji haan|haan karo|haan ji|y|👍|✅)[\s.!]*$/i;

    const session = await getBookingSession(orgId, customer_id);
    const STALE_MS = 3* 60 * 60 * 1000;
    const isStale = session && (Date.now() - new Date(session.updated_at).getTime()) > STALE_MS;
    const effectiveSession = isStale ? null : session;
    const wasActiveBooking = !!effectiveSession && effectiveSession.step !== "IDLE";

    const bookingState = !session || session.step === "IDLE"
        ? "No active booking in progress. If the user starts booking, follow the flow from step 1."
        : `step=${session.step} | datetime=${session.datetime ?? "none"} | notes=${session.notes === null ? "not asked" : session.notes === "" ? "skipped" : session.notes}`;

    console.log(`[${sid}][state-in] ${bookingState}${isStale ? " (STALE→reset)" : ""}`);

    const AMBIGUOUS_SHORT = /^(haan|han|ha|haa|ok|okay|okey|yes|yep|y|ji|nhi|nahi|no|theek|thik|sahi|done|hmm|k|👍|✅|\d{1,2}\s*(am|pm|baje|:\d{2})?)[\s.!]*$/i;

const txt = String(userText.text).trim();
const isAmbiguousShort = AMBIGUOUS_SHORT.test(txt);

// strict lang lagao jab language detect hui AND message ambiguous-short nahi hai
const useStrictLang = !!userText.language && !isAmbiguousShort;
    const humanContent = useStrictLang
        ? `[STRICT: Reply ONLY in ${userText.language}. Ignore the language of all previous messages.]\n\n${userText.text}`
        : userText.text;

    const schedules = await getBusinessSchedule(orgId);
    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const scheduleText = schedules.length
        ? schedules
            .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
            .map(s => s.isOpen
                ? `${dayNames[s.dayOfWeek]}: ${s.openTime}–${s.closeTime}${s.lunchStart && s.lunchEnd ? ` (lunch ${s.lunchStart}–${s.lunchEnd})` : ""}`
                : `${dayNames[s.dayOfWeek]}: closed`)
            .join("\n")
        : "Business hours not configured — rely on check_slot.";

    const appointmentPrompt = [commonPrompts(businessName, businessType, currentTime, bookingState, email, phone_number, scheduleText), appointmentPrompts(businessName)].join("\n\n");
    const generalPrompt = [commonPrompts(businessName, businessType, currentTime, bookingState, email, phone_number, scheduleText), generalPrompts(businessName)].join("\n\n");

    // ---- FAST-PATH: recap ke baad clear "yes" → seedha book ----
    if (
        session &&
        !isStale &&
        session.step === "AWAITING_CONFIRM" &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(session.datetime ?? "") &&
        AFFIRM.test(String(userText.text).trim())
    ) {
        console.log(`[${sid}][route] FAST-PATH book (datetime=${session.datetime})`);
        const bookRes = await bookNewAppointmentDirect(orgId, customer_id);
        console.log(`[${sid}][book] ok=${bookRes.ok}${bookRes.ok ? "" : " error=" + bookRes.error}`);

        const replyText = bookRes.ok
            ? await processQuery(appointmentAgent, appointmentPrompt, messages,
                `[SYSTEM: Appointment is now BOOKED successfully for the saved slot. Tell the user warmly in their language that it is confirmed. Do NOT call any tool.]`,
                orgId, customer_id, [logger])
            : await processQuery(appointmentAgent, appointmentPrompt, messages,
                `[SYSTEM: Booking failed: ${bookRes.error}. Tell the user warmly in their language and what to do next. Do NOT claim it is booked.]`,
                orgId, customer_id, [logger]);

        const extraReplies: string[] = [];
        const after = await getBookingSession(orgId, customer_id);
        if (!after || after.step === "IDLE") {
            const pending = await getPendingQuery(orgId, customer_id);
            for (const q of pending) {
                extraReplies.push(await processQuery(generalAgent, generalPrompt, messages, q, orgId, customer_id, [logger]));
            }
            if (pending.length) await clearPendingQuery(orgId, customer_id);
        }

        console.log(`[${sid}][reply] ${replyText}`);
        if (extraReplies.length) console.log(`[${sid}][extra] ${extraReplies.join(" || ")}`);
        console.log(`===== [${sid}] end =====\n`);
        return { replyText, extraReplies };
    }
    const BOOKING_HINT = /\b(tomorrow|today|kal|aaj|parso|baje|am|pm|\d{1,2}:\d{2}|book|appointment|slot|reschedule|cancel|date)\b/i;

    // ---- routing ----
   let isAppointmentRelated: boolean;
if (wasActiveBooking) {
    isAppointmentRelated = true;
} else if (BOOKING_HINT.test(String(userText.text))) {
    isAppointmentRelated = true;   // date/time/booking lafz hai → appointment
} else {
    try { isAppointmentRelated = await finalReply(userText.text); }
    catch { isAppointmentRelated = false; }
}
    console.log(`[${sid}][route] appointment=${isAppointmentRelated} wasActive=${wasActiveBooking} strictLang=${!!useStrictLang}`);

    const replyText = isAppointmentRelated
        ? await processQuery(appointmentAgent, appointmentPrompt, messages, humanContent, orgId, customer_id, [logger])
        : await processQuery(generalAgent, generalPrompt, messages, humanContent, orgId, customer_id, [logger]);

    // ---- AFTER: booking abhi-abhi complete hui? ----
    const extraReplies: string[] = [];
    if (wasActiveBooking) {
        const after = await getBookingSession(orgId, customer_id);
        const bookingJustCompleted = !after || after.step === "IDLE";
        if (bookingJustCompleted) {
            const pending = await getPendingQuery(orgId, customer_id);
            for (const q of pending) {
                const ans = await processQuery(generalAgent, generalPrompt, messages, q, orgId, customer_id, [logger]);
                if (ans?.trim()) extraReplies.push(ans);   // khaali/null skip
            }
            if (pending.length) await clearPendingQuery(orgId, customer_id);
        }
    }

    console.log(`[${sid}][reply] ${replyText}`);
    if (extraReplies.length) console.log(`[${sid}][extra] ${extraReplies.join(" || ")}`);
    console.log(`===== [${sid}] end =====\n`);
    return { replyText, extraReplies };
};