// Server Component: ورديات الفرع (الافتراضي) أو أدراج الكاشير ?view=drawers
// (?status=open&page=2&day=2026-10-30&no=2)
import { Suspense } from "react";
import { connection } from "next/server";
import { can } from "@/lib/permissions";
import { getPageAccess } from "@/lib/auth";
import { parseId, parsePage } from "@/lib/purchase-pages";
import { isDay } from "@/lib/dates";
import { listBranchShifts, listShifts, shiftControlData } from "@/services/shift.service";
import { ShiftsList } from "@/components/sales/ShiftsView";
import { BranchShiftsList } from "@/components/sales/BranchShiftsView";
import NoAccess from "@/components/common/NoAccess";
import ShiftControlPanel from "@/components/sales/ShiftControlPanel";
import TableSkeleton from "@/components/common/TableSkeleton";

async function Content({ searchParams }) {
  const { user } = await getPageAccess();
  if (
    !user ||
    (!can(user, "shifts.view") && !can(user, "sales.pos") && !can(user, "sales.create"))
  ) {
    return <NoAccess />;
  }
  await connection();
  const { status, page, day, no, view, branch } = await searchParams;
  const st = ["open", "closed"].includes(status) ? status : undefined;
  // البحث: يوم العمل + ترتيب الوردية فيه (?day=2026-10-30&no=2)
  const d = isDay(day) ? day : undefined;
  const dayNo = d ? parseId(no) : undefined;
  const branchId = parseId(branch) ?? user.branch.id;
  const control = await shiftControlData(user, branchId);
  const filters = {
    user,
    status: st,
    day: d,
    dayNo,
    branchId: control.branchId,
    page: parsePage(page),
  };
  if (view !== "drawers") {
    return (
      <>
        <ShiftControlPanel control={control} view="branch" />
        <BranchShiftsList
          data={await listBranchShifts(filters)}
          status={st}
          day={d}
          dayNo={dayNo}
          branchId={control.branchId}
          canPos={can(user, "sales.pos")}
        />
      </>
    );
  }
  const data = await listShifts(filters);
  return (
    <>
      <ShiftControlPanel control={control} view="drawers" />
      <ShiftsList
        data={data}
        status={st}
        day={d}
        dayNo={dayNo}
        branchId={control.branchId}
        canPos={can(user, "sales.pos")}
      />
    </>
  );
}

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
