import * as z from "zod";

export const appointmentSchema = z.object({
    organization_id: z.string().uuid()
        .describe("UUID of the organization/business where the appointment is being booked"),

    customer_id: z.string().uuid()
        .describe("UUID of the customer booking the appointment"),

    product_id: z.string().uuid()
        .describe("UUID of the product or service the appointment is for"),

    scheduled_at: z.string()
        .describe("Date and time, ISO 8601. Offset optional — if omitted, +05:30 (IST) is assumed. e.g. 2026-11-27T14:30:00+05:30 or 2026-11-27T14:30:00"),

    status: z.enum(["SCHEDULED", "CONFIRMED", "CANCELLED", "COMPLETED"])
        .default("SCHEDULED")
        .describe("Current status of the appointment. Defaults to SCHEDULED for new bookings"),

    notes: z.string().optional()
        .describe('User notes. Empty string "" = user was asked and chose to skip. Never send null.'),
});

export const editAppointmentSchema = z.object({
    id: z.string().uuid()
        .describe("UUID of the appointment to update"),

    scheduled_at: z.string().optional()
        .describe("New date/time, ISO 8601. Offset optional (+05:30 assumed if omitted). Only when rescheduling. Omit otherwise — do NOT send null."),

    status: z.enum(["CANCELLED"]).optional()
        .describe("Set only when the user wants to cancel. No other status allowed. Omit otherwise — do NOT send null."),

    notes: z.string().optional()
        .describe('User notes. Empty string "" = user was asked and chose to skip. Never send null.'),
});

export const bookAppointmentSchema = z.object({
    product_id: z.string().uuid().optional()
        .describe("UUID of the product/service. Omit entirely for a general appointment — do NOT send null."),

    scheduled_at: z.string()
        .describe("Date and time, ISO 8601. Offset optional — if omitted, +05:30 (IST) is assumed. e.g. 2026-11-27T14:30:00+05:30. Convert the user's casual time using the current time."),

    notes: z.string().optional()
        .describe('User notes. Empty string "" = user was asked and chose to skip. Never send null.'),
});