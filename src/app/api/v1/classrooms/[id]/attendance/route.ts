import { readJson, readQuery, route } from "@/server/http/handler";
import { AppError } from "@/server/http/errors";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as attendance from "@/server/repositories/attendance";
import { attendanceBody, attendanceQuery } from "@/server/validation/schemas";

/** GET /api/v1/classrooms/:id/attendance?date=YYYY-MM-DD — roster with that day's records. */
export const GET = route<{ id: string }>(async ({ req, params, db }) => {
  const id = pathId(params.id);
  const { date } = readQuery(req, attendanceQuery);
  return ok(await db(async (tx) => {
    const classroom = await attendance.getClassroom(tx, id);
    if (!classroom) throw new AppError("NOT_FOUND", "Classroom not found.");
    return { classroom, date, roster: await attendance.roster(tx, id, date) };
  }));
});

/**
 * PUT /api/v1/classrooms/:id/attendance — record a day's attendance (idempotent upsert).
 * attendance.write on the classroom (RLS) and each child's enrollment (trigger) are enforced in SQL;
 * the whole batch is one transaction.
 */
export const PUT = route<{ id: string }>(async ({ req, params, db, actor }) => {
  const id = pathId(params.id);
  const body = await readJson(req, attendanceBody);
  return ok(await db(async (tx) => {
    const classroom = await attendance.getClassroom(tx, id);
    if (!classroom) throw new AppError("NOT_FOUND", "Classroom not found.");
    const saved = await attendance.upsertAttendance(tx, classroom, body.date, body.records, actor.userId);
    if (saved !== body.records.length) {
      throw new AppError("CONFLICT", "Some children already have attendance recorded in another classroom for this date.");
    }
    return { date: body.date, saved, roster: await attendance.roster(tx, id, body.date) };
  }));
});
