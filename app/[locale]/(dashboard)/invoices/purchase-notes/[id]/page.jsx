// Server Component: عرض إشعار (إشعارات الموردين) - ?print=1 ← يُطبع فور الفتح
import { Suspense } from "react";
import { NoteViewContent } from "@/lib/note-pages";
import TableSkeleton from "@/components/common/TableSkeleton";
import DbPageGuard from "@/components/common/DbPageGuard";

export default function Page({ params, searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <DbPageGuard
        content={NoteViewContent}
        contentProps={{ side: "purchase", params: params, searchParams: searchParams }}
      />
    </Suspense>
  );
}
