import { prisma } from "../config/db.js";
import { embbedingQueryRes, getEmbbeddings } from "../service/rag/embeddings.js";

export const postFaqs = async (faqList: any[]) => {
    return Promise.all(faqList.map(async (faqDocs) => {
        const faq = await prisma.faq.create({
            data: {
                organization_id: faqDocs.organization_id,
                question: faqDocs.question,
                answer: faqDocs.answer,
            },
        });

        if (faqDocs.question && faqDocs.answer) {
            const [questEmbb, answerEmbb] = await Promise.all([
                getEmbbeddings(faqDocs.question),
                getEmbbeddings(faqDocs.answer),
            ]);
            await prisma.$executeRaw`
                UPDATE "Faq"
                SET question_embedding = ${`[${questEmbb.join(",")}]`}::vector,
                    answer_embedding   = ${`[${answerEmbb.join(",")}]`}::vector
                WHERE id = ${faq.id}
            `;
        }
        return faq;
    }));
};

export const updateFaq = async (id: string, faqDocs: any) => {
    const [questVec, ansVec] = await Promise.all([
        faqDocs.question ? getEmbbeddings(faqDocs.question).then(e => `[${e.join(",")}]`) : null,
        faqDocs.answer   ? getEmbbeddings(faqDocs.answer).then(e => `[${e.join(",")}]`)   : null,
    ]);

    return prisma.$transaction(async (tx) => {
        const updated = await tx.faq.update({
            where: { id },
            data: { question: faqDocs.question, answer: faqDocs.answer },
        });
        if (questVec) await tx.$executeRaw`UPDATE "Faq" SET question_embedding = ${questVec}::vector WHERE id = ${id}::uuid`;
        if (ansVec)   await tx.$executeRaw`UPDATE "Faq" SET answer_embedding = ${ansVec}::vector WHERE id = ${id}::uuid`;
        return updated;
    });
};

export const searchFaqs = async (orgId: string, userQuestion: string)=>{
    const queryEmbbedings = await embbedingQueryRes(userQuestion);
    const vectorStr = `[${queryEmbbedings.join(",")}]`;
    const results: any[] = await prisma.$queryRaw`
    SELECT id, question, answer,
    question_embedding <=> ${vectorStr}::vector AS distance
    FROM "Faq"
    WHERE organization_id = ${orgId}
          AND question_embedding IS NOT NULL
        ORDER BY distance ASC
        LIMIT 3
    `
   console.log("here is faq results", results.map(item=>item.distance))
    return results;
}

export const getAllFaq = async (orgId: string, query: any)=>{
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Number(query.limit) || 10);
    const skip = (page -1) * limit
    const data = await prisma.faq.findMany({
        where:{
            organization_id: orgId
        },
        skip,
        take: limit
    });
    return data
}

export const deleteFaq = async (id: string)=>{
    const deleteRows = await prisma.faq.delete({
        where:{
            id
        }
    });
    return deleteRows
}

