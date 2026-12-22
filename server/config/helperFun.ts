// HTML → clean plain text (embedding ke liye)
import mammoth from "mammoth";
import Tesseract from "tesseract.js";
import {PDFParse} from "pdf-parse";
import ffmpeg from "fluent-ffmpeg";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg"
import { Readable, PassThrough } from "stream";

ffmpeg.setFfmpegPath(ffmpegInstaller.path)

export function htmlToText(html: string): string {
  return html
    ?.replace(/<[^>]+>/g, " ")   // saare tags hata
    ?.replace(/&nbsp;/g, " ")    // common entities
    ?.replace(/&amp;/g, "&")
    ?.replace(/\s+/g, " ")       // extra spaces collapse
    ?.trim();
}

export const getFileName =  (mimeType?: string, fallbackId = "audio"):string=>{
  if(!mimeType) return `${fallbackId}.ogg`;
  const baseMime = mimeType.split(";")[0]?.trim().toLowerCase() as string;
  const mimeToExt: Record<string, string> = {
    "audio/ogg": "ogg",
    "audio/opus": "opus",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mp4": "m4a",
    "audio/aac": "aac",
    "audio/wav": "wav",
    "audio/webm": "webm",
    "audio/amr": "amr",
  };

  const ext = mimeToExt[baseMime] || baseMime.split("/")[1] || "ogg";
  return `${fallbackId}.${ext}`;
}


// const pdfParse = (await import("pdf-parse"))

const readPdf = async (buffer: Buffer): Promise<string> => {
  const parser = new PDFParse({ data: buffer });
  const result = await parser.getText();
  return result.text;
};

const readDocx = async (buffer: Buffer): Promise<string>=>
(await mammoth.extractRawText({buffer})).value

const readImage = async (buffer: Buffer): Promise<string>=>
(await Tesseract.recognize(buffer, "eng")).data.text;

const readText = (buffer: Buffer): string=> buffer.toString("utf-8")

export const extractText = async (buffer: Buffer, mimeTyep: string): Promise<string>=>{
  if(mimeTyep === "application/pdf") return readPdf(buffer);
  if(mimeTyep.includes("wordprocessingml")) return readDocx(buffer);
  if(mimeTyep.startsWith("image/"))  return readImage(buffer);
  if(mimeTyep.startsWith("text/")) return readText(buffer);
  throw new Error(`Unsupported: ${mimeTyep}`)
}

export const convertWavToOggOpus = (wavBuffer: Buffer): Promise<Buffer> => {
    return new Promise((resolve, reject) => {
        const inputStream = Readable.from(wavBuffer);
        const outputStream = new PassThrough();
        const chunks: Buffer[] = [];

        outputStream.on("data", (chunk) => chunks.push(chunk));
        outputStream.on("end", () => resolve(Buffer.concat(chunks)));
        outputStream.on("error", reject);

        ffmpeg(inputStream)
            .inputFormat("wav")
            .audioCodec("libopus")   // OPUS codec — WhatsApp ki requirement
            .audioChannels(1)        // mono — WhatsApp sirf mono ogg leta hai
            .format("ogg")
            .on("error", reject)
            .pipe(outputStream, { end: true });
    });
};

export const parseTimeToMinutes = (time: string): number => {
    if (typeof time !== "string") {
        throw new Error(`Invalid time format: ${time}`);
    }
    const parts = time.trim().split(":");
    if (parts.length < 2) {
        throw new Error(`Invalid time format: ${time}`);
    }
    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);
    if (
        !Number.isInteger(hours) || !Number.isInteger(minutes) ||
        hours < 0 || hours > 23 || minutes < 0 || minutes > 59
    ) {
        throw new Error(`Invalid time format: ${time}`);
    }
    return hours * 60 + minutes;
};

// LLM "2026-12-06T13:00:00" (no offset) ya "...+05:30" dono bhej sakta hai.
// Dono ko sahi IST Date me badlo.
export const toISTDate = (raw: string | Date): Date => {
    // Date object (DB/Prisma se) seedha accept karo
    if (raw instanceof Date) {
        if (isNaN(raw.getTime())) throw new Error("INVALID_DATETIME");
        return raw;
    }
    if (typeof raw !== "string") throw new Error("INVALID_DATETIME");
    const s = raw.trim();
    // milliseconds (.000) ab allowed
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d{1,3})?([+-]\d{2}:\d{2}|Z)?$/.test(s)) {
        throw new Error("INVALID_DATETIME");
    }
    const hasOffset = /([+-]\d{2}:\d{2}|Z)$/.test(s);
    const d = new Date(hasOffset ? s : `${s}+05:30`);
    if (isNaN(d.getTime())) throw new Error("INVALID_DATETIME");
    return d;
};

// Date object se IST ke year/month/day/hour/minute nikaalta hai
export const getISTParts = (d: Date) => {
    const fmt = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    });
    const parts = Object.fromEntries(
        fmt.formatToParts(d).map((p) => [p.type, p.value])
    );
    return {
        year: Number(parts.year),
        month: Number(parts.month),  // 1-12
        day: Number(parts.day),
        hour: Number(parts.hour) % 24, // Intl kabhi "24" deta hai midnight pe
        minute: Number(parts.minute),
    };
};

export const getISTDayOfWeek = (d: Date): number => {
    const wd = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Kolkata",
        weekday: "short",
    }).format(d);
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const day = map[wd];
    if (day === undefined) throw new Error(`Unexpected weekday: ${wd}`);
    return day;
};

const DAY_NAMES = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];

// raw scheduled_at (UTC/ISO) → "Tuesday, 8 December 2026, 10:30 AM" (IST)
export const toISTDisplay = (raw: string): string => {
    const d = toISTDate(raw);
    const { year, month, day, hour, minute } = getISTParts(d);
    const weekday = DAY_NAMES[getISTDayOfWeek(d)];
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    const ampm = hour < 12 ? "AM" : "PM";
    const mm = String(minute).padStart(2, "0");
    return `${weekday}, ${day} ${MONTH_NAMES[month - 1]} ${year}, ${h12}:${mm} ${ampm}`;
};