import { Router } from "express";
import * as controller from "./controller.js";

const router: Router = Router();

router.get("/", controller.getDashboard);
router.get("/upcoming-events", controller.getUpcomingEvents);

export default router;
