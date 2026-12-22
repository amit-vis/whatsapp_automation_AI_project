
import * as z from "zod";
import { prisma } from "../config/db.js";
import { getISTDayOfWeek, getISTParts, parseTimeToMinutes } from "../config/helperFun.js";
import { Prisma, BookingStep } from "@prisma/client";


export const createExceptionSchedule = async (scheduleException: any) => {
    return await prisma.scheduleException.create({
        data: {
            organization_id: scheduleException?.organization_id,
            date: scheduleException.date,
            isClosed: scheduleException.isClosed,
            openTime: scheduleException.openTime,
            closeTime: scheduleException.closeTime
        }
    })
}

export const editExceptionSchedule = async (scheduleException: any) => {
    return await prisma.scheduleException.update({
        where: {
            id: scheduleException.id
        },
        data: {
            date: scheduleException?.date,
            isClosed: scheduleException?.isClosed,
            openTime: scheduleException?.openTime,
            closeTime: scheduleException?.closeTime
        }
    })
}

export const checkScheduleException = async (
    orgId: string,
    scheduledAt: Date
) => {
    const ist = getISTParts(scheduledAt);

    // IST ke din ka midnight, UTC me store (jaise tera DB me date rakha hai)
    const dateOnly = new Date(
        Date.UTC(ist.year, ist.month - 1, ist.day)
    );

    const exception = await prisma.scheduleException.findFirst({
        where: {
            organization_id: orgId,
            date: dateOnly,
        },
    });

    if (!exception) return { ok: true };

    if (exception.isClosed) {
        throw new Error("The organization is closed on this date");
    }

    if (exception.openTime && exception.closeTime) {
        const requestedMinutes = ist.hour * 60 + ist.minute;
        const openMinutes = parseTimeToMinutes(exception.openTime);
        const closeMinutes = parseTimeToMinutes(exception.closeTime);

        if (requestedMinutes < openMinutes || requestedMinutes >= closeMinutes) {
            throw new Error(
                `Appointments on this date are only available between ${exception.openTime} and ${exception.closeTime}`
            );
        }
    }

    return { ok: true };
};

export const deleteExceptionSchedule = async (id: string) => {
    return await prisma.scheduleException.delete({
        where: {
            id
        }
    })
}

export const createBusinessSchedule = async (businessSchedule: any) => {
    return await prisma.businessSchedule.create({
        data: {
            organization_id: businessSchedule.organization_id,
            dayOfWeek: businessSchedule.dayOfWeek,
            isOpen: businessSchedule.isOpen,
            openTime: businessSchedule.openTime,
            closeTime: businessSchedule.closeTime,
            lunchStart: businessSchedule.lunchStart,
            lunchEnd: businessSchedule.lunchEnd,
            slotDuration: businessSchedule.slotDuration
        }
    })
}

export const editBusinessSchedule = async (businessSchedule: any) => {
    return await prisma.businessSchedule.update({
        where: {
            id: businessSchedule.id,

        },
        data: {
            dayOfWeek: businessSchedule.dayOfWeek,
            isOpen: businessSchedule.isOpen,
            openTime: businessSchedule.openTime,
            closeTime: businessSchedule.closeTime,
            lunchStart: businessSchedule.lunchStart,
            lunchEnd: businessSchedule.lunchEnd,
            slotDuration: businessSchedule.slotDuration,

        }
    })
}

export const assertWithinBusinessSchedule = async (orgId: string, scheduledAt: Date) => {
    const reqDay =  getISTDayOfWeek(scheduledAt);          // getUTCHours ke saath consistent
    const schedules = await prisma.businessSchedule.findMany({
        where: { organization_id: orgId },
    });

    // sirf is din ki row lo — har row pe validate mat karo
    const day = schedules.find((s) => s.dayOfWeek === reqDay);
    if (!day || !day.isOpen) {
        throw new Error("The organization is closed on this date");
    }
    const ist = getISTParts(scheduledAt);
    const requestedMinutes = ist.hour * 60 + ist.minute;
    const openMinutes = parseTimeToMinutes(day.openTime);
    const closeMinutes = parseTimeToMinutes(day.closeTime);
    if (requestedMinutes < openMinutes || requestedMinutes >= closeMinutes) {
        throw new Error(
            `Appointments on this date are only available between ${day.openTime} and ${day.closeTime}`
        );
    }

    if (day.lunchStart && day.lunchEnd) {
        const lunchStart = parseTimeToMinutes(day.lunchStart);
        const lunchEnd = parseTimeToMinutes(day.lunchEnd);
        if (requestedMinutes >= lunchStart && requestedMinutes < lunchEnd) {
            throw new Error("Appointments are not available during lunch time");
        }
    }
};

export const deleteBusinessSchedule = async (id: any) => {
    return await prisma.businessSchedule.delete({
        where: {
            id
        }
    })
}
export const bookAppointmentAtomic = async (appointmentData: any) => {
    return await prisma.$transaction(async (tx) => {
        const existing = await tx.appointment.findFirst({
            where: {
                organization_id: appointmentData.organization_id,
                customer_id: appointmentData.customer_id,
                status: { in: ["SCHEDULED", "CONFIRMED"] },
            },
        });
        if (existing) throw new Error("ALREADY_HAS_ACTIVE_APPOINTMENT");
        
        const appointment = await tx.appointment.create({
            data: {
                organization_id: appointmentData.organization_id,
                customer_id: appointmentData.customer_id,
                product_id: appointmentData.product_id,
                scheduled_at: appointmentData.scheduled_at,
                status: appointmentData.status,
                notes: appointmentData.notes,
            },
        });

        // same tx pe session clear — ya dono ho ya koi nahi
        await tx.bookingSession.updateMany({
            where: {
                organization_id: appointmentData.organization_id,
                customer_id: appointmentData.customer_id,
            },
            data: { step: "IDLE", type: null, datetime: null, product_id: null, notes: null },
        });

        return appointment;
    });
};

export const editAppointment = async (appointmentData: any) => {
    const data: any = {};
    if (appointmentData.scheduled_at !== undefined) data.scheduled_at = appointmentData.scheduled_at;
    if (appointmentData.status !== undefined) data.status = appointmentData.status;
    if (appointmentData.notes !== undefined) data.notes = appointmentData.notes;

    const res = await prisma.appointment.updateMany({
        where: {
            id: appointmentData.id,
            organization_id: appointmentData.organization_id,   // ← ab ye GUARANTEED where me hai
            customer_id: appointmentData.customer_id,            // ← customer scope bhi (neeche dekh)
            status: { not: { in: ["CANCELLED", "COMPLETED"] } },
        },
        data,
    });

    if (res.count === 0) {
        throw new Error("Appointment not found or not editable for this customer.");
    }
    return res;
};

export const canBook = async (organizationId: any, customerId: any, productId: any) => {
    return await prisma.appointment.findFirst({
        where: {
            organization_id: organizationId,
            customer_id: customerId,
            product_id: productId,
            status: { in: ["SCHEDULED", "CONFIRMED"] }
        }
    })
}

export const canBookGeneral = async (organizationId: any, customerId: any) => {
    return await prisma.appointment.findFirst({
        where: {
            organization_id: organizationId,
            customer_id: customerId,
            status: { in: ["SCHEDULED", "CONFIRMED"] }
        }
    })
}

export const getAppointment = async (organizationId: string) => {
    return await prisma.appointment.findMany({
        where: {
            organization_id: organizationId
        }
    })
}

export const getAppointemtbyCustId = async (organizationId: string, customerId: string) => {
    return await prisma.appointment.findMany({
        where: { organization_id: organizationId, 
            customer_id: customerId,
            status: { in: ["SCHEDULED", "CONFIRMED"] }
        },
        orderBy: { scheduled_at: "asc" },   // ← add
    });
};

export const getBookingSession = async (orgId: string, customerId: string) => {
    return await prisma.bookingSession.findUnique({
        where: {
            organization_id_customer_id: {
                organization_id: orgId,
                customer_id: customerId,
            },
        },
    });
};

export const upsertBookingSession = async (
    orgId: string,
    customerId: string,
    data: Prisma.BookingSessionUpdateInput
) => {
    return await prisma.bookingSession.upsert({
        where: {
            organization_id_customer_id: {
                organization_id: orgId,
                customer_id: customerId,
            },
        },
        update: data,
        create: {
            organization_id: orgId,
            customer_id: customerId,
            step: (data.step as BookingStep) ?? "IDLE",
            type: (data.type as string | null) ?? null,
            datetime: (data.datetime as string | null) ?? null,
            product_id: (data.product_id as string | null) ?? null,
            notes: (data.notes as string | null) ?? null,
        },
    });
};

export const savePendingQuery = async (orgId: string, customerId: string, query: string) => {
    return await prisma.bookingSession.update({
        where: {
            organization_id_customer_id: { organization_id: orgId, customer_id: customerId },
        },
        data: { is_pending_query: { push: query } },   // overwrite nahi, add
    });
};

export const clearBookingSession = async (orgId: string, customerId: string) => {
    return await prisma.bookingSession.updateMany({
        where: { organization_id: orgId, customer_id: customerId },
        data: { step: "IDLE", type: null, datetime: null, product_id: null, notes: null },
        // is_pending_query yahan se HATA diya
    });
};

export const getPendingQuery = async (orgId: string, customerId: string) => {
    const session = await prisma.bookingSession.findUnique({
        where: {
            organization_id_customer_id: {
                organization_id: orgId,
                customer_id: customerId,
            },
        },
        select: { is_pending_query: true },
    });
    return session?.is_pending_query ?? [];   // hamesha array, khaali ya bhari
};

export const clearPendingQuery = async (orgId: string, customerId: string) => {
    return await prisma.bookingSession.updateMany({
        where: { organization_id: orgId, customer_id: customerId },
        data: { is_pending_query: [] },   // [] — null nahi, kyunki field non-nullable array hai
    });
};

export const getBusinessSchedule = async (orgId: string)=>{
    return await prisma.businessSchedule.findMany({
        where:{
            organization_id: orgId
        }
    })
}