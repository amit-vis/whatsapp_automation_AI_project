import type { Request, Response } from "express";
import { createLegal, editLegal, getLegal } from "../model/legal.js";
import { getOrgData } from "../model/organization.js";

export const createLegalController = async (req: Request, res: Response)=>{
    try {
        const {organization_id, doc_type, answer, answer_text} = req.body;
        if(!organization_id || !doc_type || !answer){
            return res.status(400).json({
                message: "organization Id, doc type, answer are required to create legalties!",
                success: false
            })
        }

        const checExisting = await getLegal(organization_id, doc_type);
        if(checExisting){
            return res.status(401).json({
                message: `${doc_type} is already exist for your organization`,
                success: false
            })
        }

        const legalId = await createLegal({
            organization_id,
            doc_type,
            answer,
            answer_text
        });
        return res.status(200).json({
            message: "legalties has been created successfully!",
            success: true,
            data: legalId
        })
    } catch (error) {
        console.error(error)
        return res.status(500).json({
            message: "Something went wrong",
            error
        })
    }
}

export const updateLegalController = async (req: Request, res: Response)=>{
    try {
        const {id, answer, doc_type, organization_id} = req.body;
    if(!id && !organization_id){
        return res.status(400).json({
            message: "id and organization both are required to update legalties",
            suaccess: false
        })
    }

    const legelId = await editLegal(id, {
        organization_id,
        answer,
        doc_type
    });

    return res.status(200).json({
        message: "legal updated successfully!",
        success: true,
        data: legelId
    })
        
    } catch (error) {
        return res.status(500).json({
            message: "something went wrong during updating the legal",
            error
        })
    }
    
}