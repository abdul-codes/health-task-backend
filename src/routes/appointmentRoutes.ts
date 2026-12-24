import express from "express";
import { authenticateUser, authorizeRoles } from "../middleware/authMiddleware";
import {
  createAppointment,
  getAppointments,
  getAppointmentById,
  updateAppointment,
  updateAppointmentStatus,
  deleteAppointment,
} from "../controller/appointmentController";
import { UserRole } from "../generated/prisma";

const router = express.Router();

// All appointment routes require authentication
router.use(authenticateUser);

router.get("/", getAppointments);
router.get("/:id", getAppointmentById);

// Clinical staff can create and manage appointments
router.post(
  "/",
  authorizeRoles(UserRole.ADMIN, UserRole.DOCTOR, UserRole.NURSE),
  createAppointment,
);
router.put(
  "/:id",
  authorizeRoles(UserRole.ADMIN, UserRole.DOCTOR, UserRole.NURSE),
  updateAppointment,
);
router.patch(
  "/:id/status",
  authorizeRoles(UserRole.ADMIN, UserRole.DOCTOR, UserRole.NURSE),
  updateAppointmentStatus,
);
router.delete(
  "/:id",
  authorizeRoles(UserRole.ADMIN, UserRole.DOCTOR),
  deleteAppointment,
);

export default router;
