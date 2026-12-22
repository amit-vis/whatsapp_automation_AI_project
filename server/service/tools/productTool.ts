import { tool } from "langchain";
import type { orgContextSchema } from "../context.js";
import * as z from "zod";
import { getCategoryWiseProduct, listByCategory, searchProduct } from "../../model/product.js";

export const getProducts = tool(
    async (input: { query: string }, config: { context: z.infer<typeof orgContextSchema> }) => {
        const orgId = config.context.organization_id;
        if (!orgId) {
            return JSON.stringify({ error: "organization_id not available in product tools" });
        }
          console.log("here is the orgid", orgId)

        const matches = await searchProduct(orgId, input.query);
        console.log("here is the searchproduct", matches)
        if (matches.length === 0) {
            return JSON.stringify({ message: "No matching product or service found" });  // ← bug fix
        }
        const products = matches.map(m => ({
            name: m.name,
            description: m.description,
            category: m.category,
            price: m.price,
            is_available: m.is_available,
        }));
        return JSON.stringify(products);
    },
    {
        name: "search_products",
        description: "Search the business's catalog of products and services for a SPECIFIC item the customer asks about — by name, or for its price, details, or availability. Use for questions like 'do you have X', 'how much is X', 'is X available', 'tell me about X'. Pass the customer's request as the query.",
        schema: z.object({
            query: z.string().describe("The customer's question or interest to search products/services for"),
        }),
    }
);

export const getCategories = tool(
    async (_input, config) => {
        const orgId = config.context.organization_id;
        if (!orgId) return JSON.stringify({ error: "no org id" });
        const cats = await getCategoryWiseProduct(orgId);
        if (cats.length === 0) return JSON.stringify({ message: "No categories found" });
        return JSON.stringify(cats);
    },
    {
        name: "list_categories",
        description: "List the CATEGORIES of what the business offers, with a count of each — not individual items. Use for broad questions about the overall range: 'what do you offer', 'what do you have', 'what services do you provide', 'where do you operate'. After showing the categories, ask the customer which one they're interested in. Do not list every individual item.",        
        schema: z.object({ trigger: z.boolean().describe("Always true") }),
    }
);

// 2. category chosen
export const getByCategory = tool(
    async (input: { category: string }, config) => {
        const orgId = config.context.organization_id;
        if (!orgId) return JSON.stringify({ error: "no org id" });
        const items = await listByCategory(orgId, input.category);
        if (items.length === 0) return JSON.stringify({ message: "No products found in this category" });
        return JSON.stringify(items.map(m => ({
            name: m.name, description: m.description, category: m.category,
            price: m.price, is_available: m.is_available,
        })));
    },
    {
        name: "list_by_category",
        description: "List all items (products or services) within ONE category. Use after list_categories when the customer picks a category they want to see. Pass the chosen category name as 'category'.",
        schema: z.object({ category: z.string().describe("The category the customer chose") }),
    }
);