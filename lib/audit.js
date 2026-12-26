import "server-only";
import { prisma } from "@/lib/prisma";

// سجل تدقيق: لا يوقف العملية لو فشل التسجيل (العملية الأصلية أهم)
export async function logAudit(user, action, entity, entityId, details = null) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        branchId: user.branch?.id ?? null,
        action,
        entity,
        entityId: entityId ?? null,
        details: details ?? undefined,
      },
    });
  } catch {}
}
