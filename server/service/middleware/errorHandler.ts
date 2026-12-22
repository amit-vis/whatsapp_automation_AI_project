import { createMiddleware, ToolMessage } from "langchain";

export const handleToolError = createMiddleware({
    name: "HandleToolErrors",
    wrapToolCall: async (request, handler) => {
        try {
            return await handler(request);
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            console.error(`Tool "${request.toolCall.name}" failed:`, error);

            return new ToolMessage({
                content: `Tool "${request.toolCall.name}" failed: ${errorMessage}. Do not retry this tool. Tell the user the information is currently unavailable.`,
                tool_call_id: request.toolCall.id!,
            });
        }
    },
});