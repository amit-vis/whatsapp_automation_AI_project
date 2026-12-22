import {Router} from "express";
import { createFaqController, updateFaqController } from "../controller/faqController.js";

const router = Router();

router.post("/create", createFaqController);
router.patch("/update", updateFaqController)

export default router;