import type {Request, Response} from "express";
import bcrypt from "bcryptjs"
import { createBusiness, editBuisness, getOrgData } from "../model/organization.js";

export const createOrgController = async (req:Request, res:Response)=>{
    try {
        const {
            org_type, 
            owner_name, 
            email,
            org_name,
            phone_number,
            about_us,
            about_us_text,
            c_password,
            password,
            wa_phone_number_id,
            wa_waba_id,
            wa_access_token,
            wa_verify_token} = req.body;
            if(!phone_number || !org_name || !password || !org_type || !c_password){
                return res.status(400).json({
                    message: "phone number, org_name, password, c_password and org_type are required",
                    success: false
                })
            }
            if(password !== c_password){
                return res.status(401).json({
                    message: "password and confirm password does not matched",
                    success: false
                })
            }

            const checkexisting = await getOrgData("phone_number", phone_number);
            if(checkexisting){
                return res.status(402).json({
                    message: "already exist kindly logged in",
                    success: false
                })
            }

            const encryptPassword = await bcrypt.hash(password, 10);
            const org_id = "org_"+crypto.randomUUID();
            

            const createOrg = await createBusiness({
                org_id: org_id,
                org_type,
                owner_name,
                email,
                org_name,
                phone_number,
                about_us,
                about_us_text,
                password: encryptPassword,
                wa_phone_number_id,
                wa_waba_id,
                wa_access_token,
                wa_verify_token
            })
            return res.status(200).json({
                message: "Your organization data created successfull!",
                success: true,
                data: createOrg
            })
    } catch (error) {
        console.error(error)
        return res.status(500).json({
            message: "something went wrong during create organization!",
            error
        })
    }
}

export const updateController = async (req: Request, res: Response)=>{
    try {
        const {org_Id, org_name, org_type, owner_name, email, about_us, about_us_text} = req.body;
        if(!org_Id){
            return res.status(400).json({
                message: "organization id required",
                success: false
            })
        }
        const editId = await editBuisness({
            id: org_Id,
            org_name,
            org_type,
            owner_name,
            email,
            about_us,
            about_us_text
        });
        return res.status(200).json({
            message: "business update successfully!",
            success: true,
            data: editId
        })
    } catch (error) {
        return res.status(500).json({
            message: "something went wrong during updating business!",
            error
        })
    }
}