// Server Component: قائمة إشعارات الموردين (دائن / مدين)
import { Suspense } from "react";
import { NotesListContent } from "@/lib/note-pages";
import TableSkeleton from "@/components/common/TableSkeleton";
import DbPageGuard from "@/components/common/DbPageGuard";

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <DbPageGuard
        content={NotesListContent}
        contentProps={{ side: "purchase", searchParams: searchParams }}
      />
    </Suspense>
  );
}
