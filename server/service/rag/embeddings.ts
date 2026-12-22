import {GoogleGenerativeAIEmbeddings} from "@langchain/google-genai";
import {TaskType} from "@google/generative-ai"

export const chunking = <T>(
  arr: T[],
  chunkSize: number = 250,
  overlapRatio: number = 0.2 // 20% automatic
): T[][] => {
  const overlap = Math.floor(chunkSize * overlapRatio);
  const step = chunkSize - overlap;

  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += step) {
    chunks.push(arr.slice(i, i + chunkSize));
    if (i + chunkSize >= arr.length) break;
  }

  return chunks;
};

const embbedingsDocs = new GoogleGenerativeAIEmbeddings({
    model: "gemini-embedding-001",
    taskType: TaskType.RETRIEVAL_DOCUMENT,
    apiKey: process.env.GEMINI_API_KEY!,
    outputDimensionality: 768
});

export const getEmbbeddings = async (text: any)=>{
    return await embbedingsDocs.embedQuery(text)
}

export const embbedingsQuery = new GoogleGenerativeAIEmbeddings({
    model: "gemini-embedding-001",
    taskType: TaskType.RETRIEVAL_QUERY,
    apiKey: process.env.GEMINI_API_KEY!,
    outputDimensionality: 768
})

export const embbedingQueryRes = async (userQuery: string)=>{
  return await embbedingsQuery.embedQuery(userQuery)
}