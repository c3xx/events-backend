import { Router } from "express";
import approvalAssignmentsRouter from "./approval-assignments/routes.js";
import * as controller from "./controller.js";
import invitationRouter from "./invitation/routes.js";
import notificationsRouter from "./notifications/routes.js";

const router: Router = Router();

router.get("/", controller.userDetails);
router.patch("/", controller.updateProfile);

router.get("/organizations/event-creatable", controller.getEventCreatableOrganizations);

router.get("/calendar", controller.getCalendar);

router.use("/approval-assignments", approvalAssignmentsRouter);

router.use("/invitations", invitationRouter);

router.use("/notifications", notificationsRouter);

export default router;
