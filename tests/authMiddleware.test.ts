import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";

const { mockFindUnique } = vi.hoisted(() => ({ mockFindUnique: vi.fn() }));

vi.mock("../src/utils/db", () => ({
  prisma: { user: { findUnique: mockFindUnique } },
}));

import {
  authenticateUser,
  authorizeAdmin,
  authorizeRoles,
} from "../src/middleware/authMiddleware";

const ACCESS_SECRET = process.env.ACCESS_TOKEN_SECRET as string;

const createRes = () => {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
};

const run = async (middleware: any, req: any) => {
  const res = createRes();
  const next = vi.fn();
  await middleware(req, res, next);
  return { res, next };
};

let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

describe("authenticateUser", () => {
  it("rejects a request without an Authorization header", async () => {
    const { res, next } = await run(authenticateUser, { header: () => undefined });

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: "No token, authorization denied" });
    expect(next).not.toHaveBeenCalled();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("rejects a token signed with the wrong secret", async () => {
    const forged = jwt.sign({ id: "user-1", role: "ADMIN" }, "wrong-secret");
    const { res, next } = await run(authenticateUser, {
      header: () => `Bearer ${forged}`,
    });

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: "Invalid or expired access token" });
    expect(next).not.toHaveBeenCalled();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("rejects a valid token whose user no longer exists", async () => {
    mockFindUnique.mockResolvedValue(null);
    const token = jwt.sign({ id: "deleted-user", role: "DOCTOR" }, ACCESS_SECRET);
    const { res, next } = await run(authenticateUser, {
      header: () => `Bearer ${token}`,
    });

    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: "deleted-user" },
      select: { id: true, email: true, role: true },
    });
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: "User not found" });
    expect(next).not.toHaveBeenCalled();
  });

  it("attaches the database user to req.user and calls next", async () => {
    const user = { id: "user-1", email: "doc@hospital.test", role: "DOCTOR" };
    mockFindUnique.mockResolvedValue(user);
    const token = jwt.sign({ id: "user-1", role: "ADMIN" }, ACCESS_SECRET);
    const req: any = { header: () => `Bearer ${token}` };

    const { res, next } = await run(authenticateUser, req);

    expect(req.user).toEqual(user);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("returns 500 when the user lookup throws", async () => {
    mockFindUnique.mockRejectedValue(new Error("db down"));
    const token = jwt.sign({ id: "user-1", role: "ADMIN" }, ACCESS_SECRET);

    const { res, next } = await run(authenticateUser, {
      header: () => `Bearer ${token}`,
    });

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ message: "Server error during authentication" });
    expect(next).not.toHaveBeenCalled();
  });
});

describe("authorizeAdmin", () => {
  it("allows an ADMIN", async () => {
    const { next } = await run(authorizeAdmin, { user: { role: "ADMIN" } });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it.each(["DOCTOR", "NURSE", "LABTECH"])("blocks a %s with 403", async (role) => {
    const { res, next } = await run(authorizeAdmin, { user: { role } });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ message: "Access denied. Admins only." });
    expect(next).not.toHaveBeenCalled();
  });

  it("blocks an unauthenticated request with 403", async () => {
    const { res, next } = await run(authorizeAdmin, {});
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });
});

describe("authorizeRoles", () => {
  it("allows a role in the allow-list", async () => {
    const guard = authorizeRoles("ADMIN" as any, "DOCTOR" as any);
    const { next } = await run(guard, { user: { role: "DOCTOR" } });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("blocks a role not in the allow-list", async () => {
    const guard = authorizeRoles("ADMIN" as any, "DOCTOR" as any);
    const { res, next } = await run(guard, { user: { role: "NURSE" } });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ message: "Access denied" });
    expect(next).not.toHaveBeenCalled();
  });

  it("blocks a request with no user", async () => {
    const guard = authorizeRoles("ADMIN" as any);
    const { res, next } = await run(guard, {});
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });
});
