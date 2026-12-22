// locker/index.ts
import type { Locker } from "./types.js";
import { MemoryLocker } from "./memoryLocker.js";
// import { RedisLocker } from "./redisLocker.js";  // baad mein

export const locker: Locker = process.env.REDIS_URL
    ? /* new RedisLocker(process.env.REDIS_URL) */ new MemoryLocker() // abhi memory
    : new MemoryLocker();