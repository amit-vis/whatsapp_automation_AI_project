import type { Request, Response } from "express";
import { createProduct, editProduct, getSingleProduct } from "../model/product.js";

export const createProductController = async (req: Request, res: Response)=>{
    try {
        const {organization_id, name, description, description_html, category, price,is_available} = req.body;
        if(!organization_id){
            return res.status(400).json({
                message: "organization Id required for creating the product",
                success: false
            })
        }

        const productId = await createProduct({
            organization_id,
            name,
            description,
            description_html,
            category,
            price,
            is_available
        });
        return res.status(200).json({
            message: "product created successfull",
            success: true,
            data: productId
        })
    } catch (error) {
        return res.status(500).json({
            message: "somrthing went wrong during created product",
            error
        })
    }
}

export const editProductController = async (req: Request, res: Response)=>{
    try {
        const {id, name, description, description_html, category, price,is_available} = req.body;
        if(!id){
            return res.status(400).json({
                message: "organization Id required for creating the product",
                success: false
            })
        }

        const productId = await editProduct({
            id,
            name,
            description,
            description_html,
            category,
            price,
            is_available
        });
        return res.status(200).json({
            message: "product updated successfull",
            success: true,
            data: productId
        })
    } catch (error) {
        return res.status(500).json({
            message: "somrthing went wrong during updating product",
            error
        })
    }
}