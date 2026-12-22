import { prisma } from "./db.js";
import { getISTDayOfWeek, getISTParts, parseTimeToMinutes,toISTDate } from "./helperFun.js";

export type SlotCheck =
    | { ok: true; scheduledAt: Date }
    | { ok: false; reason: string; suggestions?: string[] };

// Ek gateway — har booking/reschedule isi se guzrega.
export const validateSlot = async (
    orgId: string,
    scheduledAt: Date,
    opts: { excludeAppointmentId?: string } = {}
): Promise<SlotCheck> => {
    // 0) past time
    if (scheduledAt.getTime() < Date.now()) {
        return { ok: false, reason: "Yeh samay beet chuka hai. Kripya aane wala din/samay chunein." };
    }

    const ist = getISTParts(scheduledAt);
    const reqMin = ist.hour * 60 + ist.minute;
    const reqDay = getISTDayOfWeek(scheduledAt);

    // 1) is date ka exception (holiday / special timing) — ye weekly ko override karta hai
    const dateOnly = new Date(Date.UTC(ist.year, ist.month - 1, ist.day));
    const exception = await prisma.scheduleException.findFirst({
        where: { organization_id: orgId, date: dateOnly },
    });

    // effective window decide karo: exception > weekly
    let openMin: number, closeMin: number, slot: number;
    let lunchStartMin: number | null = null, lunchEndMin: number | null = null;

    if (exception) {
        if (exception.isClosed) {
            return { ok: false, reason: "Is din organization band hai. Kripya doosra din chunein." };
        }
        // exception ka special timing; slot ke liye weekly row se slotDuration lo
        const weekly = await prisma.businessSchedule.findFirst({
            where: { organization_id: orgId, dayOfWeek: reqDay },
        });
        if (!exception.openTime || !exception.closeTime) {
            return { ok: false, reason: "Is din ka timing set nahi hai. Kripya doosra din chunein." };
        }
        openMin = parseTimeToMinutes(exception.openTime);
        closeMin = parseTimeToMinutes(exception.closeTime);
        slot = weekly?.slotDuration ?? 30;
    } else {
        const weekly = await prisma.businessSchedule.findFirst({
            where: { organization_id: orgId, dayOfWeek: reqDay },
        });
        if (!weekly || !weekly.isOpen) {
            return { ok: false, reason: "Is din organization band hai. Kripya doosra din chunein." };
        }
        openMin = parseTimeToMinutes(weekly.openTime);
        closeMin = parseTimeToMinutes(weekly.closeTime);
        slot = weekly.slotDuration;
        if (weekly.lunchStart && weekly.lunchEnd) {
            lunchStartMin = parseTimeToMinutes(weekly.lunchStart);
            lunchEndMin = parseTimeToMinutes(weekly.lunchEnd);
        }
    }

    // 2) hours ke andar
    if (reqMin < openMin || reqMin >= closeMin) {
        return {
            ok: false,
            reason: `Appointments ${minToLabel(openMin)} se ${minToLabel(closeMin)} ke beech hote hain.`,
            suggestions: buildSuggestions(orgId, openMin, closeMin, slot, lunchStartMin, lunchEndMin),
        };
    }

    // 3) lunch break
    if (lunchStartMin !== null && lunchEndMin !== null &&
        reqMin >= lunchStartMin && reqMin < lunchEndMin) {
        return { ok: false, reason: `Lunch break (${minToLabel(lunchStartMin)}–${minToLabel(lunchEndMin)}) me slot nahi milta.` };
    }

    // 4) slot grid alignment (open time se)
    if ((reqMin - openMin) % slot !== 0) {
        return {
            ok: false,
            reason: `Appointments ${slot}-min slots me hote hain. Kripya slot boundary wala time chunein (jaise ${minToLabel(openMin)}, ${minToLabel(openMin + slot)}).`,
        };
    }

    // 5) conflict — slot pe pehle se koi active appointment
    const slotEnd = new Date(scheduledAt.getTime() + slot * 60 * 1000);
    const clash = await prisma.appointment.findFirst({
        where: {
            organization_id: orgId,
            status: { in: ["SCHEDULED", "CONFIRMED"] },
            scheduled_at: { gte: scheduledAt, lt: slotEnd },
            ...(opts.excludeAppointmentId ? { id: { not: opts.excludeAppointmentId } } : {}),
        },
    });
    if (clash) {
        return { ok: false, reason: "Yeh slot pehle se booked hai. Kripya doosra time chunein." };
    }

    return { ok: true, scheduledAt };
};

// minutes → "09:30"
const minToLabel = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// optional: valid slot boundaries ki list (free wale), LLM ko suggest karne ke liye
// filhaal simple — chaaho to free-check bhi add kar sakte ho
const buildSuggestions = (
    _orgId: string, openMin: number, closeMin: number, slot: number,
    lunchStart: number | null, lunchEnd: number | null
): string[] => {
    const out: string[] = [];
    for (let m = openMin; m < closeMin && out.length < 4; m += slot) {
        if (lunchStart !== null && lunchEnd !== null && m >= lunchStart && m < lunchEnd) continue;
        out.push(minToLabel(m));
    }
    return out;
};

// ... existing code ...

export type DaySlots =
    | { ok: true; date: string; openTime: string; closeTime: string;
        lunch: { start: string; end: string } | null; slotDuration: number; slots: string[] }
    | { ok: false; reason: string };

const isoDatePart = (ist: { year: number; month: number; day: number }) =>
    `${ist.year}-${String(ist.month).padStart(2, "0")}-${String(ist.day).padStart(2, "0")}`;

// Ek din ke saare bookable slots — validateSlot ke saath same rules
export const getDaySlots = async (orgId: string, dateInput: Date): Promise<DaySlots> => {
    const ist = getISTParts(dateInput);
    const reqDay = getISTDayOfWeek(dateInput);
    const datePart = isoDatePart(ist);

    // exception > weekly
    const dateOnly = new Date(Date.UTC(ist.year, ist.month - 1, ist.day));
    const exception = await prisma.scheduleException.findFirst({
        where: { organization_id: orgId, date: dateOnly },
    });

    let openMin: number, closeMin: number, slot: number;
    let lunchStartMin: number | null = null, lunchEndMin: number | null = null;

    if (exception) {
        if (exception.isClosed)
            return { ok: false, reason: "Is din organization band hai. Kripya doosra din chunein." };
        const weekly = await prisma.businessSchedule.findFirst({
            where: { organization_id: orgId, dayOfWeek: reqDay },
        });
        if (!exception.openTime || !exception.closeTime)
            return { ok: false, reason: "Is din ka timing set nahi hai. Kripya doosra din chunein." };
        openMin = parseTimeToMinutes(exception.openTime);
        closeMin = parseTimeToMinutes(exception.closeTime);
        slot = weekly?.slotDuration ?? 30;
        // exception day pe lunch apply nahi — validateSlot bhi aise hi karta hai
    } else {
        const weekly = await prisma.businessSchedule.findFirst({
            where: { organization_id: orgId, dayOfWeek: reqDay },
        });
        if (!weekly || !weekly.isOpen)
            return { ok: false, reason: "Is din organization band hai. Kripya doosra din chunein." };
        openMin = parseTimeToMinutes(weekly.openTime);
        closeMin = parseTimeToMinutes(weekly.closeTime);
        slot = weekly.slotDuration;
        if (weekly.lunchStart && weekly.lunchEnd) {
            lunchStartMin = parseTimeToMinutes(weekly.lunchStart);
            lunchEndMin = parseTimeToMinutes(weekly.lunchEnd);
        }
    }

    // us din ki booked appointments ek hi query me (per-slot query se bacho)
    const dayStart = toISTDate(`${datePart}T00:00:00`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const booked = await prisma.appointment.findMany({
        where: {
            organization_id: orgId,
            status: { in: ["SCHEDULED", "CONFIRMED"] },
            scheduled_at: { gte: dayStart, lt: dayEnd },
        },
        select: { scheduled_at: true },
    });
    const bookedMin = new Set(
        booked.map((b) => { const p = getISTParts(b.scheduled_at); return p.hour * 60 + p.minute; })
    );

    const now = Date.now();
    const slots: string[] = [];
    for (let m = openMin; m < closeMin; m += slot) {
        if (lunchStartMin !== null && lunchEndMin !== null && m >= lunchStartMin && m < lunchEndMin) continue; // lunch
        if (bookedMin.has(m)) continue;                                                                       // already booked
        if (toISTDate(`${datePart}T${minToLabel(m)}:00`).getTime() < now) continue;                           // past (aaj ke liye)
        slots.push(minToLabel(m));
    }

    if (!slots.length)
        return { ok: false, reason: "Is din koi slot available nahi hai. Kripya doosra din chunein." };

    return {
        ok: true,
        date: datePart,
        openTime: minToLabel(openMin),
        closeTime: minToLabel(closeMin),
        lunch: lunchStartMin !== null && lunchEndMin !== null
            ? { start: minToLabel(lunchStartMin), end: minToLabel(lunchEndMin) } : null,
        slotDuration: slot,
        slots,
    };
};