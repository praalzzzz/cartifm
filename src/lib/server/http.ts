import { NextResponse } from "next/server";
import { HttpError } from "./auth";
import { syncDbIn, syncDbOut, withDbLock } from "./db";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export async function handler(fn: () => Promise<Response>): Promise<Response> {
  // One request at a time per instance keeps the database snapshot consistent.
  return withDbLock(async () => {
    try {
      await syncDbIn();
      return await fn();
    } catch (error) {
      if (error instanceof HttpError) return fail(error.status, error.message);
      console.error("[api]", error);
      return fail(500, "Something went wrong on the server.");
    } finally {
      await syncDbOut();
    }
  });
}

export async function body<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new HttpError(400, "Request body must be JSON.");
  }
}

export function str(value: unknown, max = 500): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function clientKey(request: Request): string {
  const header = request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip") ?? "local";
  return header.split(",")[0].trim();
}
