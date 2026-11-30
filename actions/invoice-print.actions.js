"use server";

// حفظ إعدادات طباعة الفواتير (صلاحية "printing.update")

import { runAction } from "@/lib/action";
import { invoicePrintSchema } from "@/validations/invoice-print.schema";
import {
  getInvoicePrintSettings,
  resetDeviceInvoiceSettings,
  saveDeviceInvoiceSettings,
  saveInvoicePrintSettings,
  saveLetterImage,
  setDeviceBarcodeLabel,
  saveDevicePrinter,
  DRAWER_MODES,
} from "@/services/invoice-print.service";
import { imageField } from "@/validations/common.schema";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCompany } from "@/services/company.service";
import { peekNextDoc } from "@/services/sequence.service";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { getSale } from "@/services/sale.service";
import { getQuotation } from "@/services/quotation.service";
import { getPurchase } from "@/services/purchase.service";
import { getNote } from "@/services/note.service";

export async function saveInvoicePrintAction(input) {
  return runAction(
    invoicePrintSchema,
    input,
    (data) => saveInvoicePrintSettings(data),
    {
      permission: "printing.update",
      refresh: true,
    },
  );
}

// إعدادات الطباعة للجهاز ده بس (نفس حقول إعدادات الشركة)
export async function saveDevicePrintAction(input) {
  return runAction(invoicePrintSchema, input, (data) => saveDeviceInvoiceSettings(data), {
    permission: "printing.update",
    refresh: true,
  });
}

// الجهاز ده يرجع للإعدادات الافتراضية
export async function resetDevicePrintAction() {
  return runAction(z.any(), null, () => resetDeviceInvoiceSettings(), {
    permission: "printing.update",
    refresh: true,
  });
}

// قالب ملصق الباركود للجهاز ده (بيتحفظ لما يختار قالب في شاشة طباعة الباركود)
export async function setDeviceBarcodeLabelAction(labelId) {
  return runAction(
    z.number().int().positive().nullable(),
    labelId,
    (id) => setDeviceBarcodeLabel(id),
    { permission: "barcodes.print" },
  );
}

// طابعة الإيصالات وفتح الدرج على الجهاز ده
export async function saveDevicePrinterAction(input) {
  return runAction(
    z.object({
      // null = تلقائي (طابعة الفرع) | -1 = المتصفح | رقم = طابعة معيّنة
      receiptPrinterId: z.number().int().min(-1).nullable(),
      a4PrinterId: z.number().int().min(-1).nullable().default(null),
      drawerMode: z.enum(DRAWER_MODES),
    }),
    input,
    (d, user) => saveDevicePrinter(d, user),
    { permission: "printing.update", refresh: true },
  );
}

// صورة الورقة الجاهزة (FormData: image) - من غير ملف = حذف
export async function saveLetterImageAction(formData) {
  const file = formData.get("image");
  return runAction(
    z.object({ image: imageField }),
    { image: file instanceof File && file.size > 0 ? file : null },
    (d) => saveLetterImage(d.image),
    { permission: "printing.update", refresh: true },
  );
}

// ------------------------------------------------------------
// بيانات معاينة الفاتورة قبل الحفظ (أي مستخدم داخل البرنامج)
// إعدادات الطباعة + بيانات الشركة + فرع المستخدم + اسمه + الرقم المتوقع
// type: sale | saleReturn | quotation | purchase | purchaseReturn
// ------------------------------------------------------------

const previewTypeSchema = z.enum([
  "sale",
  "saleReturn",
  "quotation",
  "purchase",
  "purchaseReturn",
]);

export async function getPreviewContextAction(type) {
  return runAction(previewTypeSchema, type, async (t, user) => {
    const [settings, company, branch, next] = await Promise.all([
      getInvoicePrintSettings(),
      getCompany(),
      prisma.branch.findUnique({
        where: { id: user.branch.id },
        select: {
          id: true,
          arName: true,
          enName: true,
          phone: true,
          registrationNo: true,
          logo: true, // شعار الفرع (فاضي = شعار الشركة)
          city: true,
          district: true,
          street: true,
          buildingNo: true,
          additionalNo: true,
          postalCode: true,
        },
      }),
      // الرقم المتوقع في فرع المستخدم + رمز الفرع (DM-SI-5)
      peekNextDoc(t, user.branch.id),
    ]);
    return {
      settings,
      company,
      branch,
      number: next.number,
      docCode: next.code,
      user: { arFullname: user.arFullname, enFullname: user.enFullname },
    };
  });
}

// ------------------------------------------------------------
// المستند بعد الحفظ (للطباعة في نفس شاشة الإضافة من غير ما ننتقل)
// kind: sale | return | quotation | purchase | purchaseReturn
//       | saleNote | purchaseNote
// بيرجّع المستند + بيانات الشركة + إعدادات الطباعة
// ------------------------------------------------------------
const SAVED_VIEW_PERM = {
  sale: "sales.view",
  return: "salesReturns.view",
  quotation: "quotations.view",
  purchase: "purchases.view",
  purchaseReturn: "purchaseReturns.view",
  saleNote: "salesNotes.view",
  purchaseNote: "purchaseNotes.view",
};

const savedDocSchema = z.object({
  kind: z.enum(Object.keys(SAVED_VIEW_PERM)),
  id: z.number().int().positive(),
});

export async function getSavedDocForPrintAction(input) {
  return runAction(savedDocSchema, input, async ({ kind, id }, user) => {
    // الصلاحية: عرض نوع المستند، أو إضافته (اللي لسه حافظه)
    const createPerm = SAVED_VIEW_PERM[kind].replace(".view", ".create");
    if (!can(user, SAVED_VIEW_PERM[kind]) && !can(user, createPerm))
      throw new AppError("Forbidden");
    const load = {
      sale: () => getSale(id, "sale", user),
      return: () => getSale(id, "return", user),
      quotation: () => getQuotation(id, user),
      purchase: () => getPurchase(id, "purchase", user),
      purchaseReturn: () => getPurchase(id, "return", user),
      saleNote: () => getNote("sale", id, user),
      purchaseNote: () => getNote("purchase", id, user),
    }[kind];
    const [doc, company, settings] = await Promise.all([
      load(),
      getCompany(),
      getInvoicePrintSettings(),
    ]);
    if (!doc) throw new AppError("SaleNotFound");
    return { doc, company, settings };
  });
}
