"use client";
import { createContext, useCallback, useContext } from "react";
import { can } from "@/lib/permissions";

// المستخدم الحالي متاح لكل مكونات الواجهة بدون تمريره من مكون لمكون
// ملاحظة: هذا لإخفاء الأزرار والقوائم فقط (شكل)، الحماية الحقيقية في السيرفر
const AuthContext = createContext(null);

export function AuthProvider({ user, children }) {
  return <AuthContext value={user}>{children}</AuthContext>;
}

// المستخدم الحالي: { arFullname, enFullname, isSuper, permissions, role, branch, ... }
export function useCurrentUser() {
  return useContext(AuthContext);
}

// دالة فحص الصلاحية داخل المكونات:
//   const can = useCan();
//   {can("units.create") && <Button ... />}
// دالة ثابتة (نفس المرجع طول ما المستخدم ما اتغيرش): آمنة في dependencies
export function useCan() {
  const user = useContext(AuthContext);
  return useCallback((permission) => can(user, permission), [user]);
}

// وحدة النشاط مفعّلة للشركة؟ (شكل فقط، والسيرفر بيتحقق بنفسه)
//   const serialsOn = useModule("serials");
export function useModule(key) {
  const user = useContext(AuthContext);
  return Boolean(user?.modules?.includes(key));
}

// أنشطة من غير باركود (المطعم / المغسلة / تأجير العقارات / الخياط / المقاولات):
// طباعة الباركود وباركود الميزان وباركود الوحدات مش ظاهرين
export function useNoBarcode() {
  const user = useContext(AuthContext);
  const m = user?.modules ?? [];
  return ["laundry", "restaurant", "realEstate", "tailoring", "contracting", "carRental"].some((k) => m.includes(k));
}

// أنشطة من غير كاشير (تأجير العقارات / الخياط / المقاولات / تأجير السيارات): زرار شاشة الكاشير مش ظاهر
export function useNoPos() {
  const user = useContext(AuthContext);
  const m = user?.modules ?? [];
  return ["realEstate", "tailoring", "contracting", "carRental"].some((k) => m.includes(k));
}

// إعدادات الوحدات للواجهة (مثلاً { serialRequired })
export function useModuleSettings() {
  const user = useContext(AuthContext);
  return user?.moduleSettings ?? {};
}
