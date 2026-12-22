import { tool } from "langchain";
import type { orgContextSchema } from "../context.js";
import * as z from "zod";
import { searchLegalties } from "../../model/legal.js";

export const legaltiesSearch = tool(
    async (input: { query: string }, config: { context: z.infer<typeof orgContextSchema> }) => {
        const orgId = config.context.organization_id;
        if (!orgId) {
            return JSON.stringify({ error: "organization_id not available in legalties tool" });
        }
        const matches = await searchLegalties(orgId, input.query);
        if (matches.length === 0) {
            return JSON.stringify({ message: "No matching policy document found" });
        }
        const finalMatches = matches.map(m => ({ doc_type: m.doc_type, answer_text: m.answer_text }));
        return JSON.stringify(finalMatches);
    },
    {
        name: "search_legalties",
        description: "Search the business's formal policy documents — cancellation, refund, return, shipping, terms & conditions, privacy, or any similar policy the business has uploaded. Pass the customer's question as the query.",
        schema: z.object({
            query: z.string().describe("The customer's question to search policy documents for"),
        }),
    }
);