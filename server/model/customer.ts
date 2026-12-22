import { prisma } from "../config/db.js"

export const findOrCreateUser = async (customerDetails: any) => {
    const existing = await prisma.customer.findFirst({
        where: {

            organization_id: customerDetails?.organization_id,
            wa_id: customerDetails?.wa_id
        }
    })
    if (existing) {
        return existing

    }
    return await prisma.customer.create({
        data: {
            organization_id: customerDetails.organization_id,
            wa_id: customerDetails.wa_id,
            name: customerDetails.name
        }
    })

}

export const createConversation = async (d: any) => {
  // pehle dekho conversation hai kya (transaction ke bahar, halka read)
  let conversation = await prisma.conversation.findFirst({
    where: { customer_id: d.customer_id, organization_id: d.organization_id },
    select: { id: true },
  });

  if (conversation) {
    // conversation hai → sirf message add karo, koi transaction nahi
    return prisma.message.create({
      data: { conversation_id: conversation.id,
        wa_message_id: d.wa_message_id,
        direction: d.direction,
        sender_type: d.sender_type,
        type: d.type,
        body: d.body,
        media_url: d.media_url,
        media_mime_type: d.media_mime_type,
        payload: d.payload, },
    });
  }

  // conversation nahi → dono saath banao (yahan transaction sahi)
  return prisma.$transaction(async (tx) => {
    const conv = await tx.conversation.create({
      data: { organization_id: d.organization_id, customer_id: d.customer_id },
      select: { id: true },
    });
    await tx.message.create({ data: { conversation_id: conv.id,
        wa_message_id: d.wa_message_id,
        direction: d.direction,
        sender_type: d.sender_type,
        type: d.type,
        body: d.body,
        media_url: d.media_url,
        media_mime_type: d.media_mime_type,
        payload: d.payload, } });
  }, { maxWait: 10000, timeout: 20000 });
};

export const getChatHistory = async (customer_id: string, orgId: string)=>{
    const getConversation = await prisma.conversation.findFirst({
        where:{
            organization_id: orgId,
            customer_id
        }
    });

    const getMessage = await prisma.message.findMany({
        where:{
            conversation_id: getConversation?.id || ""
        },
        select:{
            sender_type: true,
            body: true
        },
        orderBy:{created_at: "asc"},
        take: 20
    });
     return getMessage
}
