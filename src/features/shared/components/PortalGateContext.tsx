"use client";

import React, { createContext, useCallback, useContext, useState } from "react";

export interface PortalGateSlots {
  cancellationBanner?: React.ReactNode;
  digitalContractBanner?: React.ReactNode;
  blockedAccountGate?: React.ReactNode;
  approvalPendingGate?: React.ReactNode;
  digitalContractModal?: React.ReactNode;
  hideSidebar?: boolean;
}

interface PortalGateContextValue {
  slots: PortalGateSlots;
  registerGateSlot: <K extends keyof PortalGateSlots>(
    key: K,
    value: PortalGateSlots[K]
  ) => void;
  clearGateSlots: () => void;
}

const PortalGateContext = createContext<PortalGateContextValue>({
  slots: {},
  registerGateSlot: () => undefined,
  clearGateSlots: () => undefined,
});

export function PortalGateProvider({ children }: { children: React.ReactNode }) {
  const [slots, setSlots] = useState<PortalGateSlots>({});

  const registerGateSlot = useCallback(
    <K extends keyof PortalGateSlots>(key: K, value: PortalGateSlots[K]) => {
      setSlots((prev) => {
        if (prev[key] === value) return prev;
        return { ...prev, [key]: value };
      });
    },
    []
  );

  const clearGateSlots = useCallback(() => {
    setSlots({});
  }, []);

  return (
    <PortalGateContext.Provider value={{ slots, registerGateSlot, clearGateSlots }}>
      {children}
    </PortalGateContext.Provider>
  );
}

export function usePortalGates() {
  return useContext(PortalGateContext);
}
