import {Router} from "express";
import { verfyToken, webhook } from "../service/webhook/whatsapp.js";

const router = Router();

router.post("/verfyToken", webhook);
router.get("/verfyToken", verfyToken)

export default router;