import {Router} from "express";
import { createOrgController, updateController } from "../controller/organizationController.js";

const router = Router();

router.post("/create", createOrgController);
router.patch("/update", updateController)

export default router;