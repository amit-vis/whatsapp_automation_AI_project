import { prisma } from "../config/db.js"
import { htmlToText } from "../config/helperFun.js";
import { embbedingQueryRes, getEmbbeddings } from "../service/rag/embeddings.js";

export const createProduct = async (productDetails: any) => {
    const descriptionHtml = productDetails?.description_html;
    const descriptionText = descriptionHtml ? htmlToText(descriptionHtml) : null
    const productRows = await prisma.product.create({
        data: {
            organization_id: productDetails.organization_id,
            name: productDetails.name,
            description: descriptionText,
            description_html: descriptionHtml,
            category: productDetails.category,
            price: productDetails?.price,
            is_available: productDetails?.is_available,


        }
    });
    if (descriptionText) {
        try {
            const descripyEmbbed = await getEmbbeddings(descriptionText);
            await prisma.$executeRaw`
            UPDATE "Product"
            SET embedding = ${`[${descripyEmbbed.join(",")}]`}::vector
            WHERE id = ${productRows.id}
            `
        } catch (error: any) {
            throw error
        }
    }
    return productRows
}

export const editProduct = async (productDetails: any) => {
    const descriptionHtml = productDetails?.description;
    const descriptionText = descriptionHtml ? htmlToText(descriptionHtml) : null;
    const editProductRows = await prisma.$transaction(async (tx) => {
        await tx.product.update({
            where: {
                id: productDetails.id
            },
            data: {
                name: productDetails?.name,
                description: descriptionText,
                description_html: descriptionHtml,
                category: productDetails?.category,
                price: productDetails?.price,
                is_available: productDetails?.is_available,

            }
        });

        if (descriptionText) {
            const embedding = await getEmbbeddings(descriptionText);
            await tx.$executeRaw`
        UPDATE "Product" SET embedding = ${`[${embedding.join(",")}]`}::vector
        WHERE id = ${productDetails.id}
    `;
        } else {
            // description hat gaya → purana embedding bhi hata do
            await tx.$executeRaw`
        UPDATE "Product" SET embedding = NULL WHERE id = ${productDetails.id}
    `;
        }

    });
    return editProductRows;
}

export const getCategoryWiseProduct = async (orgId: string)=>{
    const rows = await prisma.product.groupBy({
        by:["category"],
        where:{
            organization_id: orgId,
            is_available: true,
            category: {not: null},
        },
        _count:{category: true},
        orderBy:{_count:{category:"desc"}}
    });
    return rows.map(r => ({
        category: r.category,
        count: r._count.category,
    }));
}

export const listByCategory = async (orgId:string, category:string)=>{
    const rows = await prisma.product.findMany({
        where:{
            organization_id: orgId,
            is_available: true,
            category:{equals: category, mode:"insensitive"},
        },
        select: {
            id: true, name: true, description: true,
            category: true, price: true, is_available: true,
        },
        orderBy: { name: "asc" },
        take: 20,
    });
    return rows
}

export const searchProduct = async (orgId:string, userQuery:string)=>{
    const queryembbeddings = await embbedingQueryRes(userQuery);
    const vectorstring = `[${queryembbeddings.join(",")}]`;
 const results: any[] = await prisma.$queryRaw`
    SELECT
        id, name, description, category, price, is_available,
        (embedding <=> ${vectorstring}::vector) AS distance   -- ✅ AS yahan sahi
    FROM "Product"
    WHERE organization_id = ${orgId}::uuid
      AND embedding IS NOT NULL
    AND (embedding <=> ${vectorstring}::vector) < 0.7
    ORDER BY embedding <=> ${vectorstring}::vector            -- ❌ yahan AS nahi
    LIMIT 5
`;
return results
}



export const getAllProduct = async (orgId: string, query:any)=>{
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Number(query.limit) || 10);
    const skip = (page -1) * limit;
    const data = await prisma.product.findMany({
        where:{
            organization_id:orgId,
            OR:[
                {name: {contains: query.search.trim(), mode: "insensitive"}},
                {description: {contains: query.description.trim(), mode:"insensitive"}},
                {category: {contains: query.category.trim(), mode:"insensitive"}},
                {price:{contains: query.price.trim(), mode: "insensitive"}}
            ]
        },
        skip,
        take:limit
    });
    return data
}

export const getSingleProduct = async (id:string)=>{
    const data = await prisma.product.findUnique({
        where:{
            id
        }
    });
    return data
}

export const deleteProduct = async (id:string)=>{
    const productRows = await prisma.product.delete({
        where:{
            id
        }
    });
    return productRows;
}

