import { Router } from "express";
import approvalAssignmentsRouter from "./approval-assignments/routes.js";
import * as controller from "./controller.js";
import dashboardRouter from "./dashboard/routes.js";
import invitationRouter from "./invitation/routes.js";

const router: Router = Router();

router.get("/", controller.userDetails);
router.patch("/", controller.updateProfile);

router.get("/organizations/event-creatable", controller.getEventCreatableOrganizations);

router.get("/calendar", controller.getCalendar);

router.use("/approval-assignments", approvalAssignmentsRouter);

router.use("/dashboard", dashboardRouter);

router.use("/invitations", invitationRouter);

export default router;
