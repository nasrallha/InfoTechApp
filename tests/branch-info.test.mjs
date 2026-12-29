import test from "node:test";
import assert from "node:assert/strict";
import { documentInfo } from "../lib/branch-info.js";

test("registration shows any seller id value as-is", () => {
  for (const scheme of ["CRN", "700", "NAT", "OTH", undefined]) {
    assert.equal(
      documentInfo({ sellerIdScheme: scheme, sellerIdNumber: " 7001234567 " }, null).registrationNo,
      "7001234567"
    );
  }
});

test("registration precedence branch > company > seller id", () => {
  const company = { registrationNo: " company ", sellerIdNumber: "700" };
  assert.equal(documentInfo(company, { registrationNo: " branch " }).registrationNo, "branch");
  assert.equal(documentInfo(company, { registrationNo: "  " }).registrationNo, "company");
  assert.equal(documentInfo({ sellerIdNumber: "  " }, null).registrationNo, null);
});
