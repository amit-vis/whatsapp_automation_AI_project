// locker/types.ts
export interface Locker {
    // ek customer ka kaam serialize karo — ye promise tabhi resolve
    // ho jab pichhla kaam us customer ka khatam ho
    runSerialized<T>(key: string, task: () => Promise<T>): Promise<T>;
}