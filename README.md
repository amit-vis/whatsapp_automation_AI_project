# Saathi — WhatsApp AI Assistant (Multi-Tenant SaaS)

[![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![LangChain](https://img.shields.io/badge/LangChain-1C3C3C?logo=langchain&logoColor=white)](https://www.langchain.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![WhatsApp](https://img.shields.io/badge/WhatsApp_Cloud_API-25D366?logo=whatsapp&logoColor=white)](https://developers.facebook.com/docs/whatsapp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

**Saathi** is a **multi-tenant SaaS** that lets any business run an AI assistant on its own WhatsApp number. The agent answers customer questions about products, services, FAQs and policies, and **books appointments end-to-end** — over both **text and voice**, in **11+ Indian languages** — while keeping every business's data fully isolated.

> Built on an **agentic LangChain architecture**: a routing LLM dispatches each message to the right specialised agent, which uses custom **Tools** and a **RAG** pipeline to answer only from that business's own data.

---

## 🎯 What It Does

- A business connects its WhatsApp (Meta Cloud API) and uploads its catalog, FAQs, policies and working hours.
- Its customers simply chat on WhatsApp — in text, voice notes, or even images/documents.
- The AI understands the message, detects the language, and replies naturally — answering queries or walking the customer through an appointment booking — grounded strictly in that business's data.

---

## 🏗️ Architecture

```mermaid
flowchart TD
    A[Customer on WhatsApp] -->|text / voice / image| B[Meta Webhook]
    B --> C{Message type}
    C -->|audio| D[Whisper STT - Groq]
    C -->|image/doc| E[Text extraction - OCR]
    C -->|text| F[Language detection]
    D --> F
    E --> F
    F --> G[Router LLM - intent classifier]
    G -->|appointment| H[Appointment Agent]
    G -->|general| I[General / Support Agent]
    H --> J[Booking Tools - slots, book, update, hold]
    I --> K[RAG Tools - FAQ, policy, product search]
    J --> L[(PostgreSQL + pgvector / Prisma)]
    K --> L
    H --> M[Reply]
    I --> M
    M -->|voice in?| N[Sarvam TTS]
    M --> O[WhatsApp reply - text / audio]
    N --> O
```

**Flow:** message → (STT / OCR) → language detection → **router LLM** classifies intent → the right **LangChain agent** runs with its tools → tools hit Postgres (RAG search or booking) → reply, converted back to voice if the user sent voice.

---

## ✨ Key Features

### 🤖 Agentic AI (LangChain)
- **Dual-agent design** — a **General/Support Agent** (business info, products, FAQs, policies) and an **Appointment Agent** (booking, rescheduling, cancelling), each with its own scoped tool set.
- **LLM router** — a lightweight classifier (structured Zod output) decides, per message, which agent handles it; with a regex fast-path and active-session awareness so a booking in progress stays with the booking agent.
- **13+ custom Tools** — each a typed LangChain `tool` with a Zod schema, pulling the tenant + customer from injected context.
- **Error-handling middleware** — a LangChain `createMiddleware` wraps every tool call, catches failures, and returns a controlled message to the model (no infinite retries, no crashes).

### 📚 RAG (Retrieval-Augmented Generation)
- **Gemini embeddings** (`gemini-embedding-001`, 768-dim) with separate document/query task types.
- **Configurable chunking** (chunk size + overlap ratio) for indexing business documents.
- **pgvector** similarity search over each business's **FAQs, policy documents, and product catalog**, so answers are grounded — the model never invents prices, policies or availability.

### 🗓️ Stateful Appointment Booking
- Session-based **state machine** (`IDLE → AWAITING_DATETIME → AWAITING_CONFIRM`) persisted per customer.
- **Slot validation** against business hours, lunch breaks, slot size and already-booked times.
- **Atomic booking** with a unique-slot constraint and race-condition handling (two customers can't grab the same slot).
- **One-active-appointment rule**, stale-session auto-reset, and a **pending-query hold** mechanism that parks off-topic questions and answers them automatically after the booking completes.

### 🌐 Multilingual & Voice
- **11+ Indian languages** (Hindi, English, Tamil, Malayalam, Bengali, Gujarati, Kannada, Marathi, Punjabi, Telugu, Odia) with transliteration detection.
- **Voice in → voice out:** Whisper (`whisper-large-v3`) for speech-to-text, Sarvam AI for text-to-speech with per-language voice personas.
- **Image / document handling** (Tesseract OCR) with safe, privacy-aware rules (never interprets prescriptions, IDs, or personal data).

### 🏢 Multi-Tenancy & Safety
- Every tool, query and reply is scoped by `organization_id` — complete data isolation between businesses.
- Hardened **prompt engineering**: anti-hallucination rules, strict tool-only answers, prompt-injection resistance, and consistent persona/tone control.
- Per-conversation **serialized processing** (a lock per customer) so a user's rapid messages never race.

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime / Language | Node.js, TypeScript |
| Architecture | MVC (routes → controllers → models + service layer) |
| AI framework | LangChain (agents, tools, middleware) |
| LLMs | Google Gemini (agents), Groq (router + language detection) |
| RAG | Gemini embeddings + PostgreSQL / pgvector similarity search |
| Speech | Groq Whisper (STT), Sarvam AI (TTS) |
| OCR | Tesseract (image/document text extraction) |
| Database | PostgreSQL + Prisma ORM |
| Messaging | Meta WhatsApp Cloud API (Graph API) |
| Validation | Zod |

---

## 📁 Project Structure

```
whatsapp_automation_AI_project/
├── server/                         # Backend (Node.js + TypeScript, MVC)
│   ├── config/                     # db, helpers, rate limiter, token, schedule & zod validation
│   │   ├── db.ts
│   │   ├── helperFun.ts
│   │   ├── limitter.ts
│   │   ├── middleware.ts
│   │   ├── scheduleValidation.ts
│   │   ├── token.ts
│   │   └── zodFunction.ts
│   ├── routes/                     # Express routes (incl. WhatsApp webhook)
│   │   ├── index.ts
│   │   ├── whatsapp.ts
│   │   ├── faq.ts  ├── legal.ts  ├── organization.ts  └── products.ts
│   ├── controller/                 # Route controllers
│   │   ├── faqController.ts
│   │   ├── legalController.ts
│   │   ├── organizationController.ts
│   │   └── productController.ts
│   ├── model/                      # Data access (Prisma queries)
│   │   ├── appoitment.ts  ├── customer.ts  ├── faq.ts  ├── legal.ts
│   │   ├── organization.ts  ├── product.ts  ├── refreshToken.ts  └── subscription.ts
│   ├── service/                    # Core AI + WhatsApp logic
│   │   ├── Aisetup/                #   agents, routing, STT, TTS, embeddings
│   │   │   ├── Aimodel.ts          #     agents + per-turn routing & flow
│   │   │   ├── finderAI.ts         #     intent classifier (router LLM)
│   │   │   ├── languageAI.ts       #     STT + language detection
│   │   │   ├── sarvamAi.ts         #     text-to-speech
│   │   │   └── embeddings.ts       #     chunking + embeddings (RAG)
│   │   ├── tools/                  #   LangChain tools
│   │   │   ├── appointmentTool.ts  ├── faqTool.ts
│   │   │   ├── legaltiesTool.ts    └── productTool.ts
│   │   ├── middleware/             #   tool-error middleware
│   │   │   └── errorHandler.ts
│   │   ├── prompts/                #   system prompts + helpers
│   │   ├── logger/                 #   tool-call logging
│   │   └── webhook/                #   WhatsApp webhook + Graph API
│   │       ├── whatsapp.ts
│   │       └── whatsAPI/
│   ├── locker/                     # Per-conversation serialized processing
│   │   ├── index.ts  ├── memoryLocker.ts  └── types.ts
│   ├── prisma/
│   │   └── schema.prisma
│   ├── eng.traineddata             # Tesseract OCR data
│   ├── server.ts                   # App entry
│   ├── prisma7.config.ts
│   ├── package.json
│   └── tsconfig.json
└── whatsappclient/                 # Frontend (in development)
```

---

## 🚀 Getting Started

### Prerequisites
- Node.js >= 18
- PostgreSQL (with the `pgvector` extension)
- A Meta WhatsApp Cloud API app (phone number ID + access token)
- API keys: Google Gemini, Groq, Sarvam AI

### Installation

```bash
git clone https://github.com/amit-vis/whatsapp_automation_AI_project.git
cd whatsapp_automation_AI_project/server

npm install

# Set up the database
npx prisma migrate dev
npx prisma generate

npm run dev
```

### Environment variables

```env
# Server
PORT=8002
DATABASE_URL=postgresql://user:pass@localhost:5432/dbname

# WhatsApp (Meta Cloud API)
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_VERIFY_TOKEN=            # move the hardcoded verify token here

# LLMs
GEMINI_API_KEY=
GEMINI_API_KEY2=
GEMINI_API_KEY3=
GROK_API_KEY=

# Speech
SARVAM_API_KEY=
```

> ⚠️ **Security:** the WhatsApp verify token is currently hardcoded in the webhook handler — move it to an env var. Make sure no API keys or `.env` are in the code or git history (rotate any that were ever committed).

---

## 🧠 How the AI Decides

1. **Classify** — the router LLM (or a fast regex/active-session check) decides: appointment or general?
2. **Route** — the message goes to the matching agent with only its relevant tools.
3. **Retrieve** — for info questions, RAG tools fetch grounded data (FAQ/policy/product); for booking, tools validate and persist slots.
4. **Guard** — middleware catches tool errors; prompts block hallucination and keep answers scoped to the business.
5. **Respond** — reply is sent as text, or synthesised to voice if the customer sent a voice note.

---

## 📌 Status

The **AI backend** (agents, tools, RAG, booking flow, WhatsApp + voice pipeline, multi-tenancy) is complete. User authentication, the admin frontend and self-serve business onboarding are **in progress**.

---

## 👤 Author

**Amit Vishwakarma** — Full Stack Software Engineer
[LinkedIn](https://linkedin.com/in/amit-vishwakarma-208583137) · [GitHub](https://github.com/amit-vis)

---

## 📄 License

MIT License — see [LICENSE](./LICENSE).