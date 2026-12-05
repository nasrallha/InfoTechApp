// تأجير السيارات (وحدة carRental): حالة السيارات والاستلام وسجل التأجير
import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { listCars } from "@/services/car-rental.service";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";
import CarRentalView from "@/components/car-rental/CarRentalView";

async function Content() {
  const { allowed } = await getPageAccess("carRental.view");
  if (!allowed) return <NoAccess />;
  await connection();
  const cars = await listCars();
  return <CarRentalView initialCars={JSON.parse(JSON.stringify(cars))} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Content />
    </Suspense>
  );
}
