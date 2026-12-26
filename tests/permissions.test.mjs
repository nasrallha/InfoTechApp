// اختبارات الصلاحيات (lib/permissions.js)
// can() هي بوابة الصلاحيات: موديول مقفول، باقة الشركة، صلاحيات المالك،
// مدير النظام، وصلاحيات الدور + الاستثناءات.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  can,
  userPermissions,
  permissionOverrides,
  isOwnerPermission,
  ALL_PERMISSIONS,
} from "../lib/permissions.js";

test("بدون مستخدم: لا صلاحية", () => {
  assert.equal(can(null, "products.view"), false);
  assert.equal(can(undefined, "products.view"), false);
});

test("صلاحية موجودة في قائمة المستخدم", () => {
  const user = { permissions: ["products.view", "sales.pos"] };
  assert.equal(can(user, "products.view"), true);
  assert.equal(can(user, "products.delete"), false);
  assert.equal(can({ permissions: [] }, "products.view"), false);
  assert.equal(can({}, "products.view"), false);
});

test("عزل الفروع: allBranches.view صلاحية مستقلة", () => {
  assert.equal(can({ permissions: ["products.view"] }, "allBranches.view"), false);
  assert.equal(can({ permissions: ["allBranches.view"] }, "allBranches.view"), true);
});

test("مدير النظام والمالك: كل الصلاحيات العادية", () => {
  assert.equal(can({ isSuper: true }, "products.delete"), true);
  assert.equal(can({ isOwner: true }, "products.delete"), true);
});

test("موديول مقفول (moduleBlocked) يقفل على الكل حتى المالك", () => {
  const blocked = ["sales.pos"];
  assert.equal(can({ isOwner: true, moduleBlocked: blocked }, "sales.pos"), false);
  assert.equal(can({ isSuper: true, moduleBlocked: blocked }, "sales.pos"), false);
  assert.equal(can({ permissions: ["sales.pos"], moduleBlocked: blocked }, "sales.pos"), false);
  // صلاحيات تانية مش مقفولة بتفضل شغالة
  assert.equal(can({ isSuper: true, moduleBlocked: blocked }, "products.view"), true);
});

test("مقفولة حسب باقة الشركة (planBlocked): على الكل غير مالك البرنامج", () => {
  const blocked = ["products.import"];
  assert.equal(can({ isSuper: true, planBlocked: blocked }, "products.import"), false);
  assert.equal(can({ permissions: ["products.import"], planBlocked: blocked }, "products.import"), false);
  assert.equal(can({ isOwner: true, planBlocked: blocked }, "products.import"), true);
});

test("صلاحيات المالك في ownerMode: للمالك بس حتى لو مدير نظام", () => {
  assert.equal(isOwnerPermission("dataReset.run"), true);
  assert.equal(can({ isSuper: true, ownerMode: true }, "dataReset.run"), false);
  assert.equal(can({ isOwner: true, ownerMode: true }, "dataReset.run"), true);
  assert.equal(
    can({ permissions: ["dataReset.run"], ownerMode: true }, "dataReset.run"),
    false,
  );
  // من غير ownerMode تبقى صلاحية عادية من قائمة المستخدم
  assert.equal(
    can({ permissions: ["dataReset.run"], ownerMode: false }, "dataReset.run"),
    true,
  );
});

test("userPermissions: الدور + المضافة - المحذوفة", () => {
  assert.deepEqual(
    userPermissions(["products.view", "sales.pos"], ["products.create"], ["sales.pos"]).sort(),
    ["products.create", "products.view"],
  );
  // قيم غير صالحة تُتجاهل
  assert.deepEqual(userPermissions(null, "x", [42]), []);
  assert.deepEqual(userPermissions(["a"], null, null), ["a"]);
});

test("permissionOverrides: الاستثناءات مقارنة بالدور وفي حدود القابلة للتعديل", () => {
  const { granted, revoked } = permissionOverrides(
    ["products.view", "sales.pos"],
    ["products.view", "products.create"],
    ["products.view", "products.create", "sales.pos"],
  );
  assert.deepEqual(granted, ["products.create"]);
  assert.deepEqual(revoked, ["sales.pos"]);
});

test("قائمة الصلاحيات: لا تكرار وكلها بصيغة مجموعة.عملية", () => {
  assert.equal(new Set(ALL_PERMISSIONS).size, ALL_PERMISSIONS.length);
  for (const p of ALL_PERMISSIONS) assert.match(p, /^[^.]+\.[^.]+$/);
});
