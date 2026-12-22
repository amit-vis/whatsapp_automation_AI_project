import { BaseCallbackHandler } from "@langchain/core/callbacks/base";

const trunc = (s: string, n = 800) => (s.length > n ? s.slice(0, n) + "…" : s);

export class ToolLogger extends BaseCallbackHandler {
    name = "ToolLogger";
    private sid: string;
    private pending = new Map<string, { name: string; input: string }>();

    constructor(sid: string) {
        super();
        this.sid = sid;
    }

    handleToolStart(tool: any, input: string, runId: string, _p?: string, _t?: string[], _m?: any, name?: string) {
        this.pending.set(runId, { name: name ?? tool?.name ?? "tool", input });
    }

    handleToolEnd(output: any, runId: string) {
        const p = this.pending.get(runId);
        this.pending.delete(runId);
        console.log(`[${this.sid}][tool] ${p?.name ?? "tool"} IN=${p?.input} OUT=${trunc(JSON.stringify(output))}`);
    }

    handleToolError(err: any, runId: string) {
        const p = this.pending.get(runId);
        this.pending.delete(runId);
        console.log(`[${this.sid}][tool] ${p?.name ?? "tool"} IN=${p?.input} ERROR=${err?.message ?? err}`);
    }
}