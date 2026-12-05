"use server";

// تأجير السيارات (وحدة carRental)
import { runAction } from "@/lib/action";
import {
  carListSchema,
  carMaintenanceSchema,
  receiveCarSchema,
  rentalListSchema,
} from "@/validations/car-rental.schema";
import {
  listCars,
  listRentals,
  receiveCar,
  setCarMaintenance,
} from "@/services/car-rental.service";

export const listCarsAction = async (input) =>
  runAction(carListSchema, input, (d) => listCars(d), {
    permission: "carRental.view",
  });

export const listRentalsAction = async (input) =>
  runAction(rentalListSchema, input, (d) => listRentals(d), {
    permission: "carRental.view",
  });

// تم الاستلام: العقد يتقفل والسيارة ترجع متاحة
export const receiveCarAction = async (input) =>
  runAction(receiveCarSchema, input, (d, user) => receiveCar(d, user), {
    permission: "carRental.receive",
  });

// الصيانة: متاحة ↔ صيانة
export const carMaintenanceAction = async (input) =>
  runAction(carMaintenanceSchema, input, (d) => setCarMaintenance(d), {
    permission: "carRental.manage",
  });
