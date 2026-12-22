import { prisma } from "../config/db.js"

export const insertRefreshToken = async (refreshData:any)=>{
    return await prisma.refreshToken.create({
        data:{
            tokenHash: refreshData.tokenHash,
            familyId: refreshData.familyId,
            
        }
    })
}