import { tool } from "langchain";
import { getOrdDataForCust } from "../model/organization.js";
import * as z from "zod";

export const orgContextSchema = z.object({
    organization_id: z.string(),
    customer_id: z.string()
});

export const organizationDetails = tool(
    async (_input, config: { context: z.infer<typeof orgContextSchema> }) => {
        const orgId = config.context?.organization_id;
        console.log("🔧 TOOL CALLED — fetching org details for:", orgId);
        if (!orgId) {
            return JSON.stringify({ error: "organization_id not available in context" });
        }
        const orgDetails = await getOrdDataForCust(orgId);
        console.log("🔧 TOOL CALLED — fetching org details for:", orgDetails);
        if (!orgDetails) {
            return JSON.stringify({ error: "No organization found for this id" });
        }
        return JSON.stringify(orgDetails);
    },
    {
        name: "get_organization_details",
        description: "Fetch the business's own profile: its name, what it does, contact email, owner, and about/description. Call this for questions about the business itself — who they are, what they do overall, how to contact them. Call at most once per conversation; the result stays valid for the whole chat.",        schema: z.object({
        trigger: z.boolean().describe("Always set this to true to trigger the function.")
        })
    }
);