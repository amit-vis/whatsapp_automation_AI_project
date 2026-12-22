import { Router } from "express";
import { createProductController, editProductController } from "../controller/productController.js";

const router = Router();

router.post("/create", createProductController);
router.patch("/update", editProductController)

export default router;