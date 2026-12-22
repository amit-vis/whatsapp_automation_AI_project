import { ChatGroq } from "@langchain/groq";
import { createAgent, HumanMessage, SystemMessage } from "langchain";
import * as z from "zod";

const llm = new ChatGroq({
    model: "openai/gpt-oss-120b",
    apiKey: process.env.GROK_API_KEY!,
    maxRetries: 3
});

// boolean ko object me wrap karo
const checkSchema = z.object({
    isAppointmentRelated: z
        .boolean()
        .describe("True if the text is about appointment booking or scheduling, otherwise false.")
});

const agent = createAgent({
    model: llm,
    responseFormat: checkSchema,   // <-- responseSchema nahi, responseFormat
});

const systemPrompt = `You are an AI assistant that determines if the user's text is related to appointment booking or scheduling.
- If the text is about booking, rescheduling, canceling, or inquiring about appointments, isAppointmentRelated = true.
- Otherwise isAppointmentRelated = false.`;

export const finalReply = async (text: string) => {
    const res = await agent.invoke({
        messages: [
            new SystemMessage(systemPrompt),
            new HumanMessage(text)
        ]
    });
    return res.structuredResponse.isAppointmentRelated;  // <-- yahan se boolean milega
};