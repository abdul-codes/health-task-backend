import { z } from "zod";
import { AppointmentStatus } from "../generated/prisma";

const appointmentDate = z
  .string()
  .refine((value) => !Number.isNaN(new Date(value).getTime()), {
    message: "Invalid date format - must be an ISO 8601 date string",
  });

const futureOrNow = (value: string) =>
  new Date(value).getTime() > Date.now() - 5 * 60 * 1000;

export const createAppointmentSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters")
    .max(120, "Title cannot exceed 120 characters"),
  reason: z.string().trim().max(500, "Reason cannot exceed 500 characters").optional().nullable(),
  notes: z.string().trim().max(2000, "Notes cannot exceed 2000 characters").optional().nullable(),
  scheduledAt: appointmentDate.refine(
    futureOrNow,
    "Appointment time must be in the future",
  ),
  durationMinutes: z.coerce
    .number()
    .int("Duration must be a whole number of minutes")
    .min(5, "Duration must be at least 5 minutes")
    .max(480, "Duration cannot exceed 8 hours")
    .optional()
    .default(30),
  status: z.nativeEnum(AppointmentStatus).optional().default(AppointmentStatus.SCHEDULED),
  location: z.string().trim().max(200, "Location cannot exceed 200 characters").optional().nullable(),
  assignedToId: z.string().min(1, "Invalid clinician ID").optional().nullable(),
});

export const updateAppointmentSchema = z
  .object({
    patientId: z.string().min(1, "Patient is required").optional(),
    title: z
      .string()
      .trim()
      .min(3, "Title must be at least 3 characters")
      .max(120, "Title cannot exceed 120 characters")
      .optional(),
    reason: z.string().trim().max(500, "Reason cannot exceed 500 characters").optional().nullable(),
    notes: z.string().trim().max(2000, "Notes cannot exceed 2000 characters").optional().nullable(),
    scheduledAt: appointmentDate.refine(
      futureOrNow,
      "Appointment time must be in the future",
    ).optional(),
    durationMinutes: z.coerce
      .number()
      .int("Duration must be a whole number of minutes")
      .min(5, "Duration must be at least 5 minutes")
      .max(480, "Duration cannot exceed 8 hours")
      .optional(),
    status: z.nativeEnum(AppointmentStatus).optional(),
    location: z.string().trim().max(200, "Location cannot exceed 200 characters").optional().nullable(),
    assignedToId: z.string().min(1, "Invalid clinician ID").optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const updateAppointmentStatusSchema = z.object({
  status: z.nativeEnum(AppointmentStatus),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;
