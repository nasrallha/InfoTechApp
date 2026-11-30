import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const nextConfig: NextConfig = {
  cacheComponents: true,

  experimental: {
    serverActions: {
      // الحد الافتراضي لحجم الطلب 1MB، ونحن نسمح بصور حتى 2MB
      bodySizeLimit: "10mb", // صور طباعة الـ A4 عن طريق وسيط الطباعة
    },
  },
};
const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
