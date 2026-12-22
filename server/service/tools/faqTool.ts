import { tool } from "langchain";
import { searchFaqs } from "../../model/faq.js";
import * as z from "zod";
import type { orgContextSchema } from "../context.js";

export const faqSearch = tool(
    async (input:{query: string}, config:{ context: z.infer<typeof orgContextSchema> })=>{
        const orgId = config.context.organization_id;
        if (!orgId) {
            return JSON.stringify({ error: "organization_id not available in faq tools" });
        }
        const matches  = await searchFaqs(orgId, input.query);
        if(matches.length === 0){
            return JSON.stringify({ message: "No matching FAQ found" });
        }
        return JSON.stringify(matches.map(m => ({ question: m.question, answer: m.answer })));

    },
    {
        name: "search_faqs",
        description: "Search the business's FAQ knowledge base — the answers the business has written for common customer questions about how things work: booking or ordering, process, timings, general how-it-works questions. Pass the customer's question as the query.",
        schema: z.object({
            query: z.string().describe("The user's question to search FAQs for")
        })
    }
)