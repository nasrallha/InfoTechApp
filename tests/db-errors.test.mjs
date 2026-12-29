import test from "node:test";
import assert from "node:assert/strict";
import { dbErrorKind, DB_ALERT } from "../lib/db-errors.js";

// عمود/جدول ناقص = قاعدة أقدم من الكود ← «تحتاج إلى تحديث» مش «مفيش اتصال»
test("schema: P2022/P2021 by code, nested cause and message", () => {
  assert.equal(dbErrorKind({ code: "P2022", message: "x" }), "schema");
  assert.equal(dbErrorKind({ code: "P2021", message: "x" }), "schema");
  assert.equal(
    dbErrorKind({ message: "x", cause: { code: "P2022" } }),
    "schema",
  );
  assert.equal(
    dbErrorKind({
      message: "The column `customerDisplay` does not exist in the current database.",
    }),
    "schema",
  );
  assert.equal(
    dbErrorKind({ message: "Unknown column 'shiftSettings' in 'field list'" }),
    "schema",
  );
  assert.equal(
    dbErrorKind({
      message: "x",
      meta: { driverAdapterError: { cause: { originalCode: "ER_BAD_FIELD_ERROR" } } },
    }),
    "schema",
  );
  assert.equal(DB_ALERT.schema, "DatabaseNeedsMigration");
});

test("unreachable / auth / notFound still classified", () => {
  assert.equal(dbErrorKind({ code: "P1001", message: "x" }), "unreachable");
  assert.equal(dbErrorKind({ message: "Can't reach database server" }), "unreachable");
  assert.equal(dbErrorKind({ code: "P1000", message: "x" }), "auth");
  assert.equal(dbErrorKind({ code: "P1003", message: "x" }), "notFound");
});

// redirect/notFound وأخطاء الصلاحيات/البرمجة: مش قاعدة بيانات، تتساب تعدي
test("redirect, notFound and unrelated errors are not swallowed", () => {
  assert.equal(
    dbErrorKind({ digest: "NEXT_REDIRECT;replace;/ar/login;307;", message: "NEXT_REDIRECT" }),
    null,
  );
  assert.equal(dbErrorKind({ digest: "NEXT_NOT_FOUND", message: "x" }), null);
  assert.equal(dbErrorKind(new Error("permission denied for this branch")), null);
  assert.equal(dbErrorKind(null), null);
  assert.equal(dbErrorKind(""), null);
});

test("schema: Prisma validation unknown field/argument (stale client or DB)", () => {
  assert.equal(
    dbErrorKind({ message: "Unknown field `shiftSettings` for select statement on model `Branch`." }),
    "schema",
  );
  assert.equal(dbErrorKind({ message: "Unknown argument `showItemStock`." }), "schema");
  assert.equal(dbErrorKind({ code: "TenantDbUnavailable", message: "x" }), "unreachable");
});
