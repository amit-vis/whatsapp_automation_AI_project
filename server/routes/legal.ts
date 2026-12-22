import { Router } from "express";
import { createLegalController, updateLegalController } from "../controller/legalController.js";

const router = Router();

router.post("/create", createLegalController);
router.patch("/update", updateLegalController)

export default router;