import type { Request, Response } from "express";
import { postFaqs, updateFaq } from "../model/faq.js";

export const createFaqController = async (req:Request,res: Response)=>{
    try {
        const faqList = req.body.faqList;
        const faqId = await postFaqs(faqList);
        return res.status(200).json({
            message: "faq created successfully!",
            status: false,
            data: faqId
        })
     
    } catch (error) {
        return res.status(500).json({
            message: "something went wrong during create faqs",
            error
        })
    }
}

export const updateFaqController = async (req: Request, res: Response)=>{
    try {
        const {id, question, answer} = req.body;
        if(!id){
            return res.status(400).json({
                message: "id is required to update faq",
                success: false
            })
        }

        const faqId = await updateFaq(id, {
            question,
            answer
        });
        return res.status(200).json({
            message: "faq updated successfully!",
            success: true,
            data: faqId
        })
    } catch (error) {
        console.error(error)
        return res.status(500).json({
            message: "Something went wrong during updating the faq",
            error
        })
    }
}