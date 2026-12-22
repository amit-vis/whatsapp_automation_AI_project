import { prisma } from "../config/db.js";
import { htmlToText } from "../config/helperFun.js";
import { chunking, embbedingQueryRes, getEmbbeddings } from "../service/rag/embeddings.js";

export const createLegal = async (legalData: any) => {
    const answerHTML = legalData.answer;
    const answerText = answerHTML ? htmlToText(answerHTML) : null;
    const legalRows = await prisma.$transaction(async (tx) => {
        const legalnewRow = await tx.legalties.create({
            data: {
                organization_id: legalData.organization_id,
                doc_type: legalData.doc_type,
                answer: answerHTML,
                answer_text: answerText
            }
        });
        if (answerText) {
            try {
                const words = answerText.split(/\s+/)
                const chunks = chunking(words, 250, 0.2);
                for (let chunk of chunks) {
                    const embbedings = await getEmbbeddings(chunk.join(" "));
                    const vectorStr = `[${embbedings.join(",")}]`
                    await tx.$executeRaw`
  INSERT INTO "LegaltiesChunk" (legal_id, answer_embedding)
  VALUES (${legalnewRow.id}, ${vectorStr}::vector)
`
                }
            } catch (error) {
                console.error(error)
            }
        }
    });
    return legalRows
}

export const editLegal = async (id: string, legalDoc: any) => {
    const hasAnswer = legalDoc.answer !== undefined;   // answer bheja gaya ya nahi
    const answerHTML = legalDoc.answer;
    const answerText = hasAnswer ? (answerHTML ? htmlToText(answerHTML) : null) : undefined;

    return prisma.$transaction(async (tx) => {
        // data object — sirf defined fields
        const data: any = {
            doc_type: legalDoc?.doc_type,   // undefined → Prisma ignore, value → update
        };
        if (hasAnswer) {
            data.answer = answerHTML;
            data.answer_text = answerText;
        }

        const updatedRow = await tx.legalties.update({
            where: { 
                id,
                organization_id: legalDoc.organization_id   // security — doc isi org ka ho
            },
            data,
        });

        // chunks sirf tab chhedo jab answer actually bheja gaya ho
        if (hasAnswer) {
            // purane chunks hamesha delete (answer badla ya hataya, dono case)
            await tx.$executeRaw`
                DELETE FROM "LegaltiesChunk" WHERE legal_id = ${id}::uuid
            `;

            // naya answer hai toh naye chunks banao
            if (answerText) {
                const words = answerText.split(/\s+/);
                const chunks = chunking(words, 250, 0.2);
                for (const chunk of chunks) {
                    const embbedings = await getEmbbeddings(chunk.join(" "));
                    const vectorStr = `[${embbedings.join(",")}]`;
                    await tx.$executeRaw`
                        INSERT INTO "LegaltiesChunk" (legal_id, answer_embedding)
                        VALUES (${updatedRow.id}::uuid, ${vectorStr}::vector)
                    `;
                }
            }
            // answer khaali bheja (hataya) → chunks delete ho gaye, naye nahi banenge
        }
        // answer bheja hi nahi → chunks ko haath mat lagao, purana sab bacha rahega

        return updatedRow;
    });
};

export const getLegal = async (orgId: string, docType: string)=>{
    const legalRows = await prisma.legalties.findFirst({
        where:{
            organization_id:orgId,
            doc_type: docType
        }
    });
    return legalRows;

}

export const searchLegalties = async (orgId: string, userQuery: string) => {
    const queryEmbeddings = await embbedingQueryRes(userQuery);
    const vectorStr = `[${queryEmbeddings.join(",")}]`;

    const results: any[] = await prisma.$queryRaw`
    SELECT 
        l.id          AS legal_id,
        l.doc_type, 
        l.answer_text,                              -- sirf plain text
        lc.answer_embedding <=> ${vectorStr}::vector AS distance
    FROM "LegaltiesChunk" lc
    JOIN "Legalties" l ON l.id = lc.legal_id
    WHERE l.organization_id = ${orgId}::uuid
      AND lc.answer_embedding IS NOT NULL
    ORDER BY distance ASC
    LIMIT 3
`;

    // sirf achhe matches rakho
       console.log("here is faq results", results.map(item=>item.distance))
return results
};

export const deleteLegal = async (id:string)=>{
    const data = await prisma.legalties.delete({
        where:{
            id
        }
    });
    return data
}