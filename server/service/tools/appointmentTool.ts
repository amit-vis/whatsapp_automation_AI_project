import { tool } from "langchain";
import { bookAppointmentAtomic, canBookGeneral, editAppointment, getAppointemtbyCustId, getBookingSession, savePendingQuery, upsertBookingSession } from "../../model/appoitment.js";
import { editAppointmentSchema } from "../../config/zodFunction.js";
import * as z from "zod";
import { toISTDate, toISTDisplay } from "../../config/helperFun.js";
import { validateSlot, getDaySlots } from "../../config/scheduleValidation.js";
import { Prisma } from "@prisma/client";

function cleanNulls<T extends Record<string, any>>(input: T): T {
    const out: any = {};
    for (const [k, v] of Object.entries(input ?? {})) {
        out[k] = v === null ? undefined : v;
    }
    return out;
}

export const bookNewAppointment = tool(
    async (input: any, config: any) => {
        const orgId = config.context.organization_id;
        const customer_id = config.context.customer_id;
        input = cleanNulls(input);
        if (!orgId || !customer_id) return JSON.stringify({ error: "org/customer missing" });

        // date+time session se lo — check_slot ne "YYYY-MM-DDТHH:MM" save kiya hota hai
        const session = await getBookingSession(orgId, customer_id);
        const saved = session?.datetime ?? "";

        let scheduledAt: Date;
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(saved)) {
            try { scheduledAt = toISTDate(`${saved}:00`); }
            catch { return JSON.stringify({ error: "Date/time samajh nahi aaya. Kripya dobara batayein." }); }
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(saved) && /^\d{2}:\d{2}$/.test(String(input.time ?? "").trim())) {
            try { scheduledAt = toISTDate(`${saved}T${String(input.time).trim()}:00`); }
            catch { return JSON.stringify({ error: "Date/time samajh nahi aaya. Kripya dobara batayein." }); }
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(saved)) {
            // date hai par time kho gaya — slot dobara mat dikhao, bas time maango
            return JSON.stringify({
                error: "Picked time missing. Please re-run check_slot with the time the user chose, then book.",
                needTime: true,
            });
        } else {
            return JSON.stringify({ error: "No valid date/time selected yet. Please pick a slot first." });
        }

        // final validate (recap ke baad bhi slot free hai?)
        const check = await validateSlot(orgId, scheduledAt);
        if (!check.ok) return JSON.stringify({ error: check.reason, userFacing: true, suggestions: check.suggestions ?? [] });

        // already active appointment?
        const existing = await canBookGeneral(orgId, customer_id);
        if (existing) return JSON.stringify({ error: "You already have a pending appointment" });

        try {
            const appt = await bookAppointmentAtomic({
                organization_id: orgId,
                customer_id,
                product_id: null,
                scheduled_at: scheduledAt,
                status: input.status ?? "SCHEDULED",
                notes: input.notes,
            });
            return JSON.stringify({ message: "Your appointment was booked successfully!", appointmentId: appt.id });
        } catch (e) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
                return JSON.stringify({
                    error: "Ye slot abhi-abhi kisi aur ne le liya. Kripya doosra time chunein.",
                    userFacing: true,
                    slotTaken: true,
                });
            }
            return JSON.stringify({ error: (e as Error).message });
        }
    },
    {
        name: "book_new_appointment",
        description:
            "Book the GENERAL appointment. The date and time come from the saved booking state (the slot the user picked and that check_slot validated) — do NOT pass a date. Optionally pass `time` (HH:MM) as a fallback. Call after check_slot passed and the user confirmed.",
        schema: z.object({
            time: z.string().optional().describe("Fallback only: the time the user picked, HH:MM 24-hour. Normally the time is already saved."),
            notes: z.string().optional(),
            status: z.enum(["SCHEDULED"]).optional(),
        }),
    }
);

export const updateAppointment = tool(
    async (input: any, config: any) => {
        const orgId = config.context.organization_id;
        const customer_id = config.context.customer_id;
        input = cleanNulls(input);
        if (!orgId || !customer_id) return JSON.stringify({ error: "org/customer missing" });
        if (!input.id) return JSON.stringify({ error: "appointment id missing — pehle get_appointment se chuno." });

        let scheduledAt: Date | undefined;
        if (input.scheduled_at) {
            try { scheduledAt = toISTDate(input.scheduled_at); }
            catch { return JSON.stringify({ error: "Date/time samajh nahi aaya. Kripya dobara batayein." }); }

            const check = await validateSlot(orgId, scheduledAt, { excludeAppointmentId: input.id });
            if (!check.ok) return JSON.stringify({ error: check.reason, userFacing: true, suggestions: check.suggestions ?? [] });
        }

        try {
            await editAppointment({
                organization_id: orgId,
                customer_id: customer_id,
                id: input.id,
                scheduled_at: scheduledAt, status: input.status, notes: input.notes,
            });
            return JSON.stringify({ message: "Your appointment was updated successfully!" });
        } catch (e) { return JSON.stringify({ error: (e as Error).message }); }
    },
    {
        name: "update_appointment",
        description: "Update an existing appointment's time, status, or notes. Use when the user wants to reschedule, cancel, confirm, or modify a booking they already have. Requires the appointment id.",
        schema: editAppointmentSchema,
    }
);

export const getallbooking = tool(
    async (_: any, config: any) => {
        const orgId = config.context.organization_id;
        const customerId = config.context.customer_id;

        if (!orgId || !customerId) {
            return JSON.stringify({ error: "organization_id or customer_id not available in get appointment tool" });
        }

        try {
            const allappointment = await getAppointemtbyCustId(orgId, customerId);
            console.log("allappointment", allappointment);
            if (!allappointment || allappointment.length === 0) {
                return JSON.stringify({ appointments: [], message: "No appointments found for this customer." });
            }
            const safeDisplay = (raw: any): string | null => {
    try { return toISTDisplay(raw); } catch { return null; }
};
             const enriched = allappointment.map((a: any) => ({
                ...a,
                    scheduled_display: a.scheduled_at ? safeDisplay(a.scheduled_at) : null,

            }));
            console.log("enriched", enriched);
            return JSON.stringify(enriched);
        } catch (error) {
            return JSON.stringify({ error: (error as Error).message });
        }
    },
    {
        name: "get_appointment",
        description: "Fetch all appointments booked by the current customer for this organization. Use when the user asks to see, list, or check their bookings or appointments.",
        schema: z.object({}),
    }
);

export const setBookingState = tool(
    async (input: any, config: any) => {
        const orgId = config.context.organization_id;
        const customer_id = config.context.customer_id;
        input = cleanNulls(input);
        if (!orgId || !customer_id) {
            return JSON.stringify({ error: "organization_id or customer_id not available" });
        }

        try {
            const current = await getBookingSession(orgId, customer_id);
            const currentDt = current?.datetime ?? null;

            const hasTime = (s: string | null) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s ?? "");
            const dateOnly = (s: string | null) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "");

            // datetime decide: agar saved me already date+time hai aur naya sirf date hai,
            // to purana time-wala preserve karo. undefined aaya to mita mat.
            let nextDt: string | null;
            if (input.datetime === undefined) {
                nextDt = currentDt;                                  // kuch na aaya → jaisa tha
            } else if (dateOnly(input.datetime) && hasTime(currentDt)) {
                nextDt = currentDt;                                  // date-only se time mat mitao
            } else {
                nextDt = input.datetime;                             // naya date/date+time
            }

            // agar user ne NAYI date di (alag din), to purana time invalid — reset
            if (
                input.datetime &&
                dateOnly(input.datetime) &&
                hasTime(currentDt) &&
                (currentDt as string).slice(0, 10) !== input.datetime
            ) {
                nextDt = input.datetime;                             // naya din → time chhodo
            }

            await upsertBookingSession(orgId, customer_id, {
                step: input.step,
                type: null,
                datetime: nextDt,
                product_id: null,
                notes: input.notes ?? current?.notes ?? null,
            });
            return JSON.stringify({ ok: true });
        } catch (error) {
            return JSON.stringify({ error: (error as Error).message });
        }
    },
    {
        name: "set_booking_state",
        description:
            "Save GENERAL booking progress after a step. Pass the step; pass `datetime` only when setting/clearing the DATE (YYYY-MM-DD). Never pass a time here — the picked time is saved by check_slot and will be preserved automatically.",
        schema: z.object({
            step: z.enum(["IDLE", "AWAITING_DATETIME", "AWAITING_NOTES", "AWAITING_CONFIRM"]),
            datetime: z.string().optional().describe("DATE only, YYYY-MM-DD. Omit to leave the saved date/time untouched."),
            notes: z.string().optional(),
        }),
    }
);

export const holdPendingQuery = tool(
    async (input: { query: string }, config: any) => {
        const orgId = config.context.organization_id;
        const customer_id = config.context.customer_id;

        if (!orgId || !customer_id) {
            return JSON.stringify({ error: "organization_id or customer_id not available in hold pending query tool" });
        }

        try {
            await savePendingQuery(orgId, customer_id, input.query);
            return JSON.stringify({ ok: true, held: true });
        } catch (error) {
            return JSON.stringify({ error: (error as Error).message });
        }
    },
    {
        name: "hold_pending_query",
        description:
            "Save a question the user asked in the MIDDLE of a booking that is NOT about the current booking (a price, a policy, the business address or contact, or a different product) — things you have no tool for. Call this to remember the question so it can be answered AFTER the booking is complete. After calling this, do NOT answer the question yourself; just tell the user you'll answer it once the booking is done, and continue the current booking step.",
        schema: z.object({
            query: z.string().describe("The user's off-topic question, saved verbatim to answer after booking."),
        }),
    }
);

export const checkSlot = tool(
    async (input: any, config: any) => {
        const orgId = config.context.organization_id;
        const customer_id = config.context.customer_id;
        if (!orgId || !customer_id) return JSON.stringify({ ok: false, error: "org/customer not available" });

        const session = await getBookingSession(orgId, customer_id);
        const savedDate = session?.datetime;
        if (!savedDate || !/^\d{4}-\d{2}-\d{2}$/.test(savedDate)) {
            return JSON.stringify({ ok: false, error: "No date selected yet. Ask the user for a date first." });
        }
        const time = String(input.time ?? "").trim();
        if (!/^\d{2}:\d{2}$/.test(time)) {
            return JSON.stringify({ ok: false, error: "Invalid time. Ask the user to pick one of the shown slots." });
        }

        let scheduledAt: Date;
        try { scheduledAt = toISTDate(`${savedDate}T${time}:00`); }
        catch { return JSON.stringify({ ok: false, error: "Date/time samajh nahi aaya. Kripya samay dobara batayein." }); }

        const res = await validateSlot(orgId, scheduledAt);
        if (!res.ok) {
            return JSON.stringify({ ok: false, error: res.reason, suggestions: res.suggestions ?? [] });
        }

        // ok hua → chosen time + step KHUD save karo (model ke set_booking_state pe mat chhodo)
        await upsertBookingSession(orgId, customer_id, {
            step: "AWAITING_CONFIRM",
            datetime: `${savedDate}T${time}`,   // ab date+time dono saved — book pe reuse hoga
        });

        return JSON.stringify({ ok: true, date: savedDate, time });
    },
    {
        name: "check_slot",
        description:
            "Validate the picked time BEFORE recap/confirm and before book_new_appointment. The DATE comes from saved state automatically — pass ONLY the `time` (HH:MM) the user picked. Returns ok:true if bookable, else ok:false with a reason.",
        schema: z.object({
            time: z.string().describe("The time the user picked, HH:MM 24-hour (e.g. 09:00, 14:30)."),
        }),
    }
);

export const getAvailableSlots = tool(
    async (input: any, config: any) => {
        const orgId = config.context.organization_id;
        const customer_id = config.context.customer_id;
        if (!orgId || !customer_id) return JSON.stringify({ ok: false, error: "org/customer not available" });

        // PEHLE check: already active appointment hai kya?
        const existing = await canBookGeneral(orgId, customer_id);
        if (existing) {
            return JSON.stringify({
                ok: false,
                alreadyBooked: true,
                error: "You already have an active appointment. You can reschedule or cancel it instead.",
            });
        }

        const raw = String(input.date).includes("T") ? input.date : `${input.date}T00:00:00`;
        let day: Date;
        try { day = toISTDate(raw); }
        catch { return JSON.stringify({ ok: false, error: "Could not understand the date..." }); }

        const result = await getDaySlots(orgId, day);
        if ((result as any).ok) {
            await upsertBookingSession(orgId, customer_id, {
                step: "AWAITING_DATETIME",
                datetime: (result as any).date,
            });
        }
        return JSON.stringify(result);
    },
    {
        name: "get_available_slots",
        description:
            "When the user gives only a DATE (without a specific time), fetch that day's bookable time slots — accounting for open/close hours, lunch break, slot size, and already-booked times. Call this as soon as the user provides a date, then show the returned `slots` list to the user so they can pick a time. If ok:false, tell the user the `reason`. After the user picks a time, validate it with check_slot and then book.",
        schema: z.object({
            date: z
                .string()
                .describe("The date the user chose, ISO 8601 (YYYY-MM-DD). Resolve relative dates like 'tomorrow' into an absolute date using the current-time context."),
        }),
    }
);

export const bookNewAppointmentDirect = async (orgId: string, customer_id: string) => {
    const session = await getBookingSession(orgId, customer_id);
    const saved = session?.datetime ?? "";
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(saved)) {
        return { ok: false, error: "No valid date/time in state." };
    }

    let scheduledAt: Date;
    try { scheduledAt = toISTDate(`${saved}:00`); }
    catch { return { ok: false, error: "Date/time parse failed." }; }

    const check = await validateSlot(orgId, scheduledAt);
    if (!check.ok) return { ok: false, error: check.reason };

    const existing = await canBookGeneral(orgId, customer_id);
    if (existing) return { ok: false, error: "You already have a pending appointment" };

    try {
        const appt = await bookAppointmentAtomic({
            organization_id: orgId,
            customer_id,
            product_id: null,
            scheduled_at: scheduledAt,
            status: "SCHEDULED",
            notes: session?.notes ?? undefined,
        });
        return { ok: true, appointmentId: appt.id };
    } catch (e) {
        // slot constraint (uniq_active_slot) race me do customer same slot pe book karein
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
            return { ok: false, error: "Ye slot abhi-abhi kisi aur ne le liya. Kripya doosra time chunein." };
        }
        return { ok: false, error: (e as Error).message };
    }
};