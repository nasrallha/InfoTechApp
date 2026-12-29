// Server Component: إشعار جديد (إشعارات الموردين)
// ?type=credit|debit&purchase=ID ← تفتح ومعها الفاتورة الأصلية
import { Suspense } from "react";
import { NoteNewContent } from "@/lib/note-pages";
import TableSkeleton from "@/components/common/TableSkeleton";
import DbPageGuard from "@/components/common/DbPageGuard";

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <DbPageGuard
        content={NoteNewContent}
        contentProps={{ side: "purchase", searchParams: searchParams }}
      />
    </Suspense>
  );
}
