"use client";

import { useState } from "react";
import { Button, Tooltip } from "antd";
import { LogoutOutlined } from "@ant-design/icons";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { message } from "@/components/common/feedback";
import { logoutAction } from "@/actions/auth.actions";

// ============================================================
// زرار «تسجيل الخروج» كبير في آخر القائمة الجانبية
// (موجود برضه في النقاط الثلاث فوق، ده لمين مش متعود عليها)
// ============================================================
export default function SiderLogout({ collapsed }) {
  const t = useTranslations("Auth");
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const logout = async () => {
    setLoading(true);
    const res = await logoutAction();
    if (!res.success) {
      setLoading(false);
      message.error(t("LogoutFailed"));
      return;
    }
    router.replace("/login");
  };

  const btn = (
    <Button
      block
      danger
      type="primary"
      size="large"
      className="sider-logout__btn"
      icon={<LogoutOutlined />}
      loading={loading}
      onClick={logout}
      aria-label={t("Logout")}
    >
      {!collapsed && t("Logout")}
    </Button>
  );

  return (
    <div className="sider-logout">
      {collapsed ? (
        <Tooltip title={t("Logout")} placement="left">
          {btn}
        </Tooltip>
      ) : (
        btn
      )}
    </div>
  );
}
