import { HumanMessage, SystemMessage } from "langchain";
import {ToolLogger} from "../../logger/toolLogger.js"

type Agent = { invoke: (input: any, config: any) => Promise<{ messages: any[] }> };

// Gemini/LangChain content string ya parts-array dono ho sakta hai — safe text nikaalo
const extractText = (content: any): string => {
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
        return content
            .map((p) =>
                typeof p === "string"
                    ? p
                    : typeof p?.text === "string"
                    ? p.text
                    : "" // non-text part (tool_use, image, etc.) ko chhod do
            )
            .join("")
            .trim();
    }
    if (content && typeof content.text === "string") return content.text;
    return ""; // kuch na mila → khaali, kabhi "[object Object]" nahi
};

export const processQuery = async (
    agent: Agent,
    systemPrompt: string,
    history: any[],
    queryText: string,
    orgId: string,
    customer_id: string,
    callbacks: any[] = []          // <-- add
): Promise<string> => {
    const res = await agent.invoke(
        { messages: [new SystemMessage(systemPrompt), ...history, new HumanMessage(queryText)] },
        { context: { organization_id: orgId, customer_id }, callbacks }   // <-- yahan use
    );
    const lastMessage = res.messages[res.messages.length - 1];
    const text = extractText(lastMessage?.content);
    return text || "Maaf kijiye, abhi jawab taiyaar nahi ho paaya. Kripya dobara bhejein.";
};