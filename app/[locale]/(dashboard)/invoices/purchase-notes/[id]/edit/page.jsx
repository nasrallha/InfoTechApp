// Server Component: تعديل إشعار (قبل توقيعه للهيئة) بصلاحية "تعديل"
import { Suspense } from "react";
import { NoteEditContent } from "@/lib/note-pages";
import TableSkeleton from "@/components/common/TableSkeleton";
import DbPageGuard from "@/components/common/DbPageGuard";

export default function Page({ params }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <DbPageGuard
        content={NoteEditContent}
        contentProps={{ side: "purchase", params: params }}
      />
    </Suspense>
  );
}
