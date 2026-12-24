import { Request, Response } from "express";
import { asyncMiddleware } from "../middleware/asyncMiddleware";
import { prisma } from "../utils/db";
import { AppointmentStatus, UserRole } from "../generated/prisma";
import {
  createAppointmentSchema,
  updateAppointmentSchema,
  updateAppointmentStatusSchema,
} from "../validation/appointmentValidation";

const appointmentInclude = {
  patient: {
    select: {
      id: true,
      name: true,
      roomNumber: true,
      dob: true,
    },
  },
  assignedTo: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      role: true,
    },
  },
  createdBy: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      role: true,
    },
  },
} as const;

const MAX_APPOINTMENT_MINUTES = 480;

/**
 * Mirrors the patient visibility rules in patientController:
 * admins see everyone, doctors see patients they created or are assigned to,
 * nurses and lab techs see patients assigned to them.
 */
const patientScopeWhere = (userId: string, role: UserRole): any => {
  if (role === UserRole.ADMIN) return {};
  if (role === UserRole.DOCTOR) {
    return {
      OR: [
        { createdById: userId },
        { assignedTo: { some: { id: userId } } },
      ],
    };
  }
  return { assignedTo: { some: { id: userId } } };
};

const appointmentScopeWhere = (userId: string, role: UserRole): any => {
  if (role === UserRole.ADMIN) return {};
  if (role === UserRole.DOCTOR) {
    return {
      OR: [
        { createdById: userId },
        { assignedToId: userId },
        { patient: { createdById: userId } },
        { patient: { assignedTo: { some: { id: userId } } } },
      ],
    };
  }
  return {
    OR: [
      { assignedToId: userId },
      { createdById: userId },
      { patient: { assignedTo: { some: { id: userId } } } },
    ],
  };
};

const canAccessPatient = async (
  userId: string,
  role: UserRole,
  patientId: string,
): Promise<boolean> => {
  const patient = await prisma.patient.findFirst({
    where: { id: patientId, ...patientScopeWhere(userId, role) },
    select: { id: true },
  });
  return Boolean(patient);
};

const findOverlap = async (params: {
  patientId: string;
  assignedToId?: string | null;
  scheduledAt: Date;
  durationMinutes: number;
  excludeId?: string;
}) => {
  const start = params.scheduledAt.getTime();
  const end = start + params.durationMinutes * 60 * 1000;
  const earliestPossibleStart = new Date(
    start - MAX_APPOINTMENT_MINUTES * 60 * 1000,
  );

  const orConditions: any[] = [{ patientId: params.patientId }];
  if (params.assignedToId) {
    orConditions.push({ assignedToId: params.assignedToId });
  }

  const candidates = await prisma.appointment.findMany({
    where: {
      ...(params.excludeId ? { id: { not: params.excludeId } } : {}),
      status: { not: AppointmentStatus.CANCELLED },
      scheduledAt: { gte: earliestPossibleStart, lt: new Date(end) },
      OR: orConditions,
    },
    select: {
      id: true,
      title: true,
      patientId: true,
      assignedToId: true,
      scheduledAt: true,
      durationMinutes: true,
      patient: { select: { name: true } },
    },
  });

  return (
    candidates.find((candidate) => {
      const candidateStart = new Date(candidate.scheduledAt).getTime();
      const candidateEnd =
        candidateStart + candidate.durationMinutes * 60 * 1000;
      return candidateStart < end && candidateEnd > start;
    }) ?? null
  );
};

const verifyAssignee = async (assignedToId?: string | null) => {
  if (!assignedToId) return true;
  const user = await prisma.user.findUnique({
    where: { id: assignedToId },
    select: { id: true },
  });
  return Boolean(user);
};

/**
 * Create an appointment for a patient.
 * POST /api/appointments
 */
export const createAppointment = asyncMiddleware(
  async (req: Request, res: Response) => {
    const userId = req.user?.id;
    const role = req.user?.role;
    if (!userId || !role) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const parsed = createAppointmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Validation error",
        errors: parsed.error.format(),
      });
    }

    const {
      patientId,
      title,
      reason,
      notes,
      scheduledAt,
      durationMinutes,
      status,
      location,
      assignedToId,
    } = parsed.data;

    if (!(await canAccessPatient(userId, role, patientId))) {
      return res.status(404).json({ message: "Patient not found" });
    }

    if (!(await verifyAssignee(assignedToId))) {
      return res.status(400).json({ message: "Assigned clinician not found" });
    }

    const scheduledDate = new Date(scheduledAt);
    const conflict = await findOverlap({
      patientId,
      assignedToId,
      scheduledAt: scheduledDate,
      durationMinutes,
    });

    if (conflict) {
      return res.status(409).json({
        message:
          "This patient or clinician already has an appointment overlapping that time",
        conflict: {
          id: conflict.id,
          title: conflict.title,
          patientName: conflict.patient?.name ?? null,
          scheduledAt: conflict.scheduledAt,
          durationMinutes: conflict.durationMinutes,
        },
      });
    }

    const appointment = await prisma.appointment.create({
      data: {
        patientId,
        title,
        reason: reason ?? null,
        notes: notes ?? null,
        scheduledAt: scheduledDate,
        durationMinutes,
        status,
        location: location ?? null,
        assignedToId: assignedToId ?? null,
        createdById: userId,
      },
      include: appointmentInclude,
    });

    res.status(201).json({
      message: "Appointment scheduled successfully",
      appointment,
    });
  },
);

/**
 * List appointments visible to the current user.
 * GET /api/appointments?patientId=&status=&from=&to=&assignedToId=
 */
export const getAppointments = asyncMiddleware(
  async (req: Request, res: Response) => {
    const { id: userId, role } = req.user!;
    const { patientId, status, from, to, assignedToId } = req.query;

    const where: any = appointmentScopeWhere(userId, role);

    if (typeof patientId === "string" && patientId.length > 0) {
      where.patientId = patientId;
    }
    if (
      typeof status === "string" &&
      Object.values(AppointmentStatus).includes(status as AppointmentStatus)
    ) {
      where.status = status as AppointmentStatus;
    }
    if (typeof assignedToId === "string" && assignedToId.length > 0) {
      where.assignedToId = assignedToId;
    }

    const fromDate = typeof from === "string" ? new Date(from) : null;
    const toDate = typeof to === "string" ? new Date(to) : null;
    if (fromDate && Number.isNaN(fromDate.getTime())) {
      return res.status(400).json({ message: "Invalid from date" });
    }
    if (toDate && Number.isNaN(toDate.getTime())) {
      return res.status(400).json({ message: "Invalid to date" });
    }
    if (fromDate || toDate) {
      where.scheduledAt = {
        ...(fromDate ? { gte: fromDate } : {}),
        ...(toDate ? { lte: toDate } : {}),
      };
    }

    const appointments = await prisma.appointment.findMany({
      where,
      include: appointmentInclude,
      orderBy: { scheduledAt: "asc" },
    });

    res.json(appointments);
  },
);

/**
 * Get one appointment.
 * GET /api/appointments/:id
 */
export const getAppointmentById = asyncMiddleware(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { id: userId, role } = req.user!;

    const appointment = await prisma.appointment.findFirst({
      where: { id, ...appointmentScopeWhere(userId, role) },
      include: appointmentInclude,
    });

    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    res.json(appointment);
  },
);

/**
 * Reschedule or edit an appointment.
 * PUT /api/appointments/:id
 */
export const updateAppointment = asyncMiddleware(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { id: userId, role } = req.user!;

    const parsed = updateAppointmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Validation error",
        errors: parsed.error.format(),
      });
    }

    const existing = await prisma.appointment.findFirst({
      where: { id, ...appointmentScopeWhere(userId, role) },
    });
    if (!existing) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const data = parsed.data;
    const nextPatientId = data.patientId ?? existing.patientId;
    const nextAssignedToId =
      data.assignedToId !== undefined ? data.assignedToId : existing.assignedToId;
    const nextScheduledAt = data.scheduledAt
      ? new Date(data.scheduledAt)
      : existing.scheduledAt;
    const nextDuration = data.durationMinutes ?? existing.durationMinutes;

    if (data.patientId && data.patientId !== existing.patientId) {
      if (!(await canAccessPatient(userId, role, data.patientId))) {
        return res.status(404).json({ message: "Patient not found" });
      }
    }
    if (data.assignedToId !== undefined && !(await verifyAssignee(data.assignedToId))) {
      return res.status(400).json({ message: "Assigned clinician not found" });
    }

    const schedulingChanged =
      nextPatientId !== existing.patientId ||
      nextAssignedToId !== existing.assignedToId ||
      nextScheduledAt.getTime() !== existing.scheduledAt.getTime() ||
      nextDuration !== existing.durationMinutes;

    if (schedulingChanged) {
      const conflict = await findOverlap({
        patientId: nextPatientId,
        assignedToId: nextAssignedToId,
        scheduledAt: nextScheduledAt,
        durationMinutes: nextDuration,
        excludeId: existing.id,
      });
      if (conflict) {
        return res.status(409).json({
          message:
            "This patient or clinician already has an appointment overlapping that time",
          conflict: {
            id: conflict.id,
            title: conflict.title,
            patientName: conflict.patient?.name ?? null,
            scheduledAt: conflict.scheduledAt,
            durationMinutes: conflict.durationMinutes,
          },
        });
      }
    }

    const appointment = await prisma.appointment.update({
      where: { id },
      data: {
        ...(data.patientId !== undefined ? { patientId: data.patientId } : {}),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.reason !== undefined ? { reason: data.reason } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.scheduledAt !== undefined
          ? { scheduledAt: nextScheduledAt }
          : {}),
        ...(data.durationMinutes !== undefined
          ? { durationMinutes: data.durationMinutes }
          : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.location !== undefined ? { location: data.location } : {}),
        ...(data.assignedToId !== undefined
          ? { assignedToId: data.assignedToId }
          : {}),
      },
      include: appointmentInclude,
    });

    res.json({
      message: "Appointment updated successfully",
      appointment,
    });
  },
);

/**
 * Change an appointment's status (complete, cancel, no-show).
 * PATCH /api/appointments/:id/status
 */
export const updateAppointmentStatus = asyncMiddleware(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { id: userId, role } = req.user!;

    const parsed = updateAppointmentStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Validation error",
        errors: parsed.error.format(),
      });
    }

    const existing = await prisma.appointment.findFirst({
      where: { id, ...appointmentScopeWhere(userId, role) },
    });
    if (!existing) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const appointment = await prisma.appointment.update({
      where: { id },
      data: { status: parsed.data.status },
      include: appointmentInclude,
    });

    res.json({
      message: "Appointment status updated",
      appointment,
    });
  },
);

/**
 * Delete an appointment.
 * DELETE /api/appointments/:id
 */
export const deleteAppointment = asyncMiddleware(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { id: userId, role } = req.user!;

    const existing = await prisma.appointment.findFirst({
      where: { id, ...appointmentScopeWhere(userId, role) },
    });
    if (!existing) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    await prisma.appointment.delete({ where: { id } });
    res.json({ message: "Appointment deleted successfully" });
  },
);
