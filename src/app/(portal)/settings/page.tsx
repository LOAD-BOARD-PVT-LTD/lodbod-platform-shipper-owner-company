import React, { Suspense } from "react";
import { Skeleton } from "antd";
import SettingsHubView from "@/features/settings/SettingsHubView";

export default function SettingsPage() {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 10 }} />}>
      <SettingsHubView />
    </Suspense>
  );
}
