import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockFindFirst, mockFindMany } = vi.hoisted(() => ({
  mockFindFirst: vi.fn(),
  mockFindMany: vi.fn(),
}));

vi.mock("../src/utils/db", () => ({
  prisma: { patient: { findFirst: mockFindFirst, findMany: mockFindMany } },
}));

import {
  hasPatientAccess,
  checkPatientAccess,
  getAccessiblePatientIds,
} from "../src/utils/patientAccess";
import { AppError } from "../src/utils/AppError";

let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

describe("hasPatientAccess", () => {
  it("grants admins access without querying the database", async () => {
    await expect(hasPatientAccess("admin-1", "patient-1", "ADMIN")).resolves.toBe(true);
    expect(mockFindFirst).not.toHaveBeenCalled();
  });

  it("allows doctors access to patients they created or are assigned to", async () => {
    mockFindFirst.mockResolvedValue({ id: "patient-1" });

    await expect(hasPatientAccess("doc-1", "patient-1", "DOCTOR")).resolves.toBe(true);
    expect(mockFindFirst).toHaveBeenCalledWith({
      where: {
        id: "patient-1",
        OR: [
          { createdById: "doc-1" },
          { assignedTo: { some: { id: "doc-1" } } },
        ],
      },
    });
  });

  it.each(["NURSE", "LABTECH"])(
    "restricts %s to patients they are assigned to",
    async (role) => {
      mockFindFirst.mockResolvedValue(null);

      await expect(hasPatientAccess("staff-1", "patient-1", role)).resolves.toBe(false);
      expect(mockFindFirst).toHaveBeenCalledWith({
        where: {
          id: "patient-1",
          OR: [{ assignedTo: { some: { id: "staff-1" } } }],
        },
      });
    }
  );

  it("denies access when the lookup throws", async () => {
    mockFindFirst.mockRejectedValue(new Error("db down"));

    await expect(hasPatientAccess("nurse-1", "patient-1", "NURSE")).resolves.toBe(false);
    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});

describe("checkPatientAccess", () => {
  it("passes silently when the user has access", async () => {
    await expect(
      checkPatientAccess("admin-1", "patient-1", "ADMIN", "patientController")
    ).resolves.toBeUndefined();
  });

  it("throws a 403 AppError carrying the controller context", async () => {
    mockFindFirst.mockResolvedValue(null);

    const error = await checkPatientAccess(
      "nurse-1",
      "patient-1",
      "NURSE",
      "patientController"
    ).catch((err) => err);

    expect(error).toBeInstanceOf(AppError);
    expect(error.statusCode).toBe(403);
    expect(error.controller).toBe("patientController");
    expect(error.message).toContain("Access denied");
  });
});

describe("getAccessiblePatientIds", () => {
  it("returns every patient id for admins", async () => {
    mockFindMany.mockResolvedValue([{ id: "p1" }, { id: "p2" }]);

    await expect(getAccessiblePatientIds("admin-1", "ADMIN")).resolves.toEqual([
      "p1",
      "p2",
    ]);
    expect(mockFindMany).toHaveBeenCalledWith({
      where: {},
      select: { id: true },
    });
  });

  it("scopes doctors to created or assigned patients", async () => {
    mockFindMany.mockResolvedValue([{ id: "p1" }]);

    await getAccessiblePatientIds("doc-1", "DOCTOR");

    expect(mockFindMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { createdById: "doc-1" },
          { assignedTo: { some: { id: "doc-1" } } },
        ],
      },
      select: { id: true },
    });
  });

  it("scopes nurses and labtechs to assigned patients", async () => {
    mockFindMany.mockResolvedValue([{ id: "p2" }]);

    await getAccessiblePatientIds("nurse-1", "NURSE");

    expect(mockFindMany).toHaveBeenCalledWith({
      where: { assignedTo: { some: { id: "nurse-1" } } },
      select: { id: true },
    });
  });

  it("returns an empty list when the query throws", async () => {
    mockFindMany.mockRejectedValue(new Error("db down"));

    await expect(getAccessiblePatientIds("nurse-1", "NURSE")).resolves.toEqual([]);
    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});
