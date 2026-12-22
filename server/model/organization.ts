import { prisma } from "../config/db.js";
import { htmlToText } from "../config/helperFun.js";
import { getEmbbeddings } from "../service/rag/embeddings.js";

export const createBusiness = async (organization: any) => {
  const aboutHtml = organization.about_us;                   // original HTML
  const aboutText = aboutHtml ? htmlToText(aboutHtml) : null; // clean text

  if (aboutText && aboutText.length > 1500) throw new Error("About us max 1500 characters");

  const org = await prisma.organization.create({
    data: {
      org_id: organization.org_id,
      org_type: organization.org_type,
      owner_name: organization.owner_name,
      email: organization.email,
      org_name: organization.org_name,
      phone_number: organization.phone_number,
      about_us: aboutHtml,         // HTML — display
      about_us_text: aboutText,    // plain — embedding source
      password: organization.password,
      wa_phone_number_id: organization?.wa_phone_number_id,
      wa_waba_id: organization?.wa_waba_id,
      wa_access_token: organization?.wa_access_token,
      wa_verify_token: organization?.wa_verify_token
    },
  });

  // embedding plain text se — single vector, seedha Organization.embedding me
  if (aboutText) {
    try {
      const embedding = await getEmbbeddings(aboutText);
      const vectorStr = `[${embedding.join(",")}]`;
      await prisma.$executeRaw`
        UPDATE "Organization" SET embedding = ${vectorStr}::vector WHERE id = ${org.id}::uuid
      `;
    } catch (err) {
      console.error("Embedding fail:", err);
    }
  }

  return org;
};

export const editBuisness = async (organization: any) => {
  // sirf tab process karo jab about_us payload mein aaya ho
  const hasAbout = organization.about_us !== undefined;
  const aboutHtml = organization.about_us;
  const aboutText = hasAbout ? (aboutHtml ? htmlToText(aboutHtml) : null) : undefined;

  if (aboutText && aboutText.length > 1500) throw new Error("About us max 1500 characters");
   const data: any = {
    org_name: organization?.org_name,
    org_type: organization?.org_type,
    owner_name: organization?.owner_name,
    email: organization?.email,
  };

  // about_us sirf tab add karo jab bheja gaya ho
  if (hasAbout) {
    data.about_us = aboutHtml;
    data.about_us_text = aboutText;
  }

 const org = await prisma.organization.update({
    where: { id: organization?.id },
    data,
  });

  // embedding sirf tab chhedo jab about_us actually bheja gaya ho
  if (hasAbout) {
    if (aboutText) {
      try {
        const embedding = await getEmbbeddings(aboutText);
         console.log("✅ embedding bani, dimension:", embedding.length);
        const vectorStr = `[${embedding.join(",")}]`;
        await prisma.$executeRaw`
          UPDATE "Organization" SET embedding = ${vectorStr}::vector WHERE id = ${org.id}::uuid
        `;
      } catch (err) {
        console.error("Embedding fail:", err);
      }
    } else {
      // user ne about_us khaali bheja (jaan-boojh ke hataya) → embedding bhi clear
      await prisma.$executeRaw`
        UPDATE "Organization" SET embedding = NULL WHERE id = ${org.id}::uuid
      `;
    }
  }
  // agar about_us bheja hi nahi (hasAbout false) → embedding ko haath mat lagao

  return org;
};

export const getOrgData = async (feild: string, value: string)=>{
  const orgdata = await prisma.organization.findFirst({
    where:{
      isBlocked: false,
      isDelete: false,
      [feild]: value,
    },
  });
  return orgdata
}

export const getOrdDataForCust = async (orgId: string)=>{
  return await prisma.organization.findFirst({
    where:{
      id: orgId
    },
    select:{
      org_name: true,
      email: true,
      owner_name: true,
      about_us_text: true,
      org_type: true,
    }
  })
}

export const blockOrgData = async (orgId: string, reason: string) => {
  const orgBlock = await prisma.organization.update({
    where: {
      id: orgId,
      isBlocked: false,
      isDelete: false,
    },
    data: {
      blockTimestamp: new Date(),   // Date() nahi
      isBlocked: true,
      deactivationReason: reason,
    },
  });
  return orgBlock;
};

export const deletOrgData = async (orgId: string, reason: string) => {
  const deletBlock = await prisma.organization.update({
    where: {
      id: orgId,
      isBlocked: false,
      isDelete: false,
    },
    data: {
      deleteTimeStamp: new Date(),  // Date() nahi
      isDelete: true,
      deleteInputText: reason,
    },
  });
  return deletBlock;
};

export const unblockedOrg = async (orgId: string)=>{
  const unblock = await prisma.organization.update({
    where:{
      id: orgId,
      isBlocked: true
    },
    data:{
      blockTimestamp: null,
      isBlocked: false,
      deactivationReason: null
    }
  });
  return unblock
}

export const undeleteOrg = async (orgId: string)=>{
  const unDelete = await prisma.organization.update({
    where:{
      id: orgId,
      isDelete: true
    },
    data:{
      deleteTimeStamp: null,
      isDelete: false,
      deleteInputText: null
    }
  });
  return unDelete
}