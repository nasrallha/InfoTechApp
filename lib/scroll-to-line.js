// حساب موضع سكرول حاوية الأصناف عشان سطر معين يبان جواها
// (من غير ما الصفحة نفسها تتحرك). بيرجع null لو السطر باين أصلاً.
// topOffset: ارتفاع رأس الجدول الثابت اللي بيغطي أول الحاوية.
export function lineScrollTop({
  scrollTop,
  containerHeight,
  rowTop,
  rowHeight,
  topOffset = 0,
  padding = 4,
}) {
  const viewTop = scrollTop + topOffset;
  const viewBottom = scrollTop + containerHeight;
  if (rowTop < viewTop) return Math.max(0, rowTop - topOffset - padding);
  if (rowTop + rowHeight > viewBottom)
    return Math.max(0, rowTop + rowHeight - containerHeight + padding);
  return null;
}
