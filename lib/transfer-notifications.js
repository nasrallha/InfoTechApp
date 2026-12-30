// تحويل مخزني وارد يستحق إشعارًا في الجرس:
// - لسه «مرسل» (sent) وماتستلمش ولا اتلغى
// - مستودع الوجهة ضمن مستودعات المستخدم الظاهرة (فرعه، أو الكل للمدير)
// - اللي عمل التحويل نفسه ما يوصلهوش إشعار بتحويله
export function isIncomingTransfer(transfer, { warehouseIds, userId } = {}) {
  if (!transfer || transfer.status !== "sent") return false;
  if (!Array.isArray(warehouseIds) || !warehouseIds.includes(transfer.toWarehouseId))
    return false;
  if (userId != null && transfer.createdById === userId) return false;
  return true;
}

// شكل عنصر الإشعار الموحد اللي بيقراه الجرس
export function transferNotification(transfer) {
  const from = transfer.fromWarehouse ?? {};
  const to = transfer.toWarehouse ?? {};
  return {
    key: `transfer-${transfer.id}`,
    kind: "transferIn",
    level: "today",
    days: 0,
    at: transfer.date ?? transfer.createdAt,
    title: {
      arName: `${from.arName ?? ""} ← ${to.arName ?? ""}`,
      enName: `${from.enName ?? ""} → ${to.enName ?? ""}`,
    },
    customer: transfer.createdBy
      ? { arName: transfer.createdBy.name ?? "", enName: transfer.createdBy.name ?? "" }
      : null,
    phone: null,
    ref: { kind: "transfer", number: transfer.number, docCode: transfer.docCode },
    href: `/inventory/transfers/${transfer.id}`,
  };
}
