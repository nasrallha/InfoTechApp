import test from "node:test";
import assert from "node:assert/strict";
import {
  customerDisplayWrites,
  formatDisplayTotal,
  isSerialPickerCancel,
  normalizeCustomerDisplay,
  portsToForget,
} from "../lib/customer-display.js";

const text = (writes) =>
  writes.map((w) => [...w].map((b) => String.fromCharCode(b)).join(""));

test("normalize: defaults and protocol follows type", () => {
  assert.deepEqual(normalizeCustomerDisplay(null), {
    enabled: false,
    type: "led8",
    protocol: "led8",
    baud: 2400,
  });
  assert.deepEqual(
    normalizeCustomerDisplay({ enabled: true, type: "vfd", protocol: "led8" }),
    { enabled: true, type: "vfd", protocol: "epson", baud: 9600 },
  );
  assert.equal(
    normalizeCustomerDisplay({ type: "lcd", baud: 123 }).type,
    "led8",
  );
});

test("total format: two decimals, never negative", () => {
  assert.equal(formatDisplayTotal(123.456), "123.46");
  assert.equal(formatDisplayTotal(0), "0.00");
  assert.equal(formatDisplayTotal(-5), "0.00");
  assert.equal(formatDisplayTotal("x"), "0.00");
});

test("LED8: clear, digits, total indicator as separate writes", () => {
  const writes = customerDisplayWrites({ type: "led8" }, 123.45);
  assert.deepEqual(text(writes), ["\x0c", "123.45", "\x1bs2"]);
  assert.deepEqual(
    text(customerDisplayWrites({ type: "led8", protocol: "led8-plain" }, 0)),
    ["0.00\r"],
  );
});

test("VFD presets show TOTAL and the amount only", () => {
  const epson = text(customerDisplayWrites({ type: "vfd" }, 50));
  assert.equal(epson[0], "\x1b@\x0cTOTAL               ");
  assert.equal(epson[1], "\x1f$\x01\x02               50.00");
  const cd = text(
    customerDisplayWrites({ type: "vfd", protocol: "cd5220" }, 50),
  );
  assert.equal(cd[0], "\x1b@\x1bQATOTAL               \r");
  assert.equal(cd[1], "\x1bQB               50.00\r");
  const plain = text(
    customerDisplayWrites({ type: "vfd", protocol: "plain" }, 50),
  );
  assert.equal(plain[0], "\x1b@TOTAL                              50.00");
});

test("port reselection: forget previously granted ports, keep chosen", () => {
  const com5 = { id: "COM5" };
  const com1 = { id: "COM1" };
  const com2 = { id: "COM2" };
  // اختار COM1 بعد ما كان COM5 ممنوح: القديم يتنسي والمختار يفضل
  assert.deepEqual(portsToForget([com5, com1], com1), [com5]);
  assert.deepEqual(portsToForget([com1, com2, com5], com2), [com1, com5]);
  assert.deepEqual(portsToForget([com1], com1), []);
  assert.deepEqual(portsToForget([], com1), []);
  assert.deepEqual(portsToForget(null, com1), []);
});

test("picker cancel is not a connection error", () => {
  assert.equal(isSerialPickerCancel({ name: "NotFoundError" }), true);
  assert.equal(
    isSerialPickerCancel(new Error("No port selected by the user.")),
    true,
  );
  assert.equal(isSerialPickerCancel(new Error("Failed to open serial port")), false);
  assert.equal(isSerialPickerCancel(null), false);
});
