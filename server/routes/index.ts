import {Router} from "express";
import WhatsaapRoutes from "./whatsapp.js";
import orgnRoutes from "./organization.js";
import faqsRotes from "./faq.js";
import legalRoutes from "./legal.js";
import productRoutes from "./products.js"

const router = Router();

router.use("/whatsapp", WhatsaapRoutes);
router.use("/orgnization", orgnRoutes);
router.use("/faq", faqsRotes);
router.use("/legal", legalRoutes);
router.use("/product", productRoutes)

export default router