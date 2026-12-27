"use client";

import React, { useEffect } from "react";
import { Alert, Button, Space } from "antd";
import Link from "next/link";
import type { UserProfile } from "@/core/contracts/auth";
import { usePortalGates } from "@/features/shared/components/PortalGateContext";

export function PortalGatesRegistrar({ userProfile }: { userProfile: UserProfile }) {
  const { registerGateSlot } = usePortalGates();
  const user = userProfile.user;
  const cancelledOrders = user.cancelledOrders ?? 0;
  const isApproved = user.isApproved;
  const pendingContracts = (user.digitalContract ?? []).filter((c) => !c.acknowledged);

  useEffect(() => {
    if (!isApproved) {
      registerGateSlot(
        "approvalPendingGate",
        <Alert
          banner
          type="warning"
          showIcon
          message="Account Approval Pending"
          description={
            <Space wrap>
              <span>
                Your account is currently under verification review. Some marketplace actions
                remain restricted until approval. For assistance, contact +977 9766388646.
              </span>
              <Link href="/user-profile">
                <Button size="small" type="primary">
                  View Profile
                </Button>
              </Link>
            </Space>
          }
        />
      );
    } else {
      registerGateSlot("approvalPendingGate", undefined);
    }

    if (cancelledOrders >= 3) {
      registerGateSlot(
        "cancellationBanner",
        <Alert
          banner
          type="error"
          showIcon
          message={`Cancellation Warning (${cancelledOrders} cancelled orders)`}
          description="Excessive order cancellations (5 or more) result in a permanent account block. Please confirm load availability before accepting."
        />
      );
    } else {
      registerGateSlot("cancellationBanner", undefined);
    }

    if (pendingContracts.length > 0) {
      registerGateSlot(
        "digitalContractBanner",
        <Alert
          banner
          type="info"
          showIcon
          message={`${pendingContracts.length} Digital Contract(s) Pending Acknowledgment`}
          description={
            <Space wrap>
              <span>Please review and acknowledge your digital contract to proceed.</span>
              <Link href="/digital-contract">
                <Button size="small" type="primary">
                  Review Contract
                </Button>
              </Link>
            </Space>
          }
        />
      );
    } else {
      registerGateSlot("digitalContractBanner", undefined);
    }

    return () => {
      registerGateSlot("approvalPendingGate", undefined);
      registerGateSlot("cancellationBanner", undefined);
      registerGateSlot("digitalContractBanner", undefined);
    };
  }, [isApproved, cancelledOrders, pendingContracts.length, registerGateSlot]);

  return null;
}

export default PortalGatesRegistrar;
