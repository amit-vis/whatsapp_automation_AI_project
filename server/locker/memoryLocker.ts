// locker/memoryLocker.ts
import type { Locker } from "./types.js";

export class MemoryLocker implements Locker {
    private chains = new Map<string, Promise<unknown>>();

    async runSerialized<T>(key: string, task: () => Promise<T>): Promise<T> {
        const prev = this.chains.get(key) ?? Promise.resolve();
        const next = prev.catch(() => {}).then(task);
        this.chains.set(key, next);
        next.finally(() => {
            if (this.chains.get(key) === next) this.chains.delete(key);
        });
        return next;
    }
}