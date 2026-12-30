"use client";

import dynamic from "next/dynamic";
import React from "react";
import { Skeleton } from "antd";
import type { MapCanvasInnerProps } from "./MapCanvasInner";

export { MAP_LAYERS } from "./MapCanvasInner";
export type {
  MapCanvasInnerProps,
  MapMarkerItem,
  ResolvedRouteInfo,
} from "./MapCanvasInner";
export { haversineMeters } from "@/features/shared/utils/geoMath";

const DynamicMapCanvas = dynamic(() => import("./MapCanvasInner"), {
  ssr: false,
  loading: () => <Skeleton.Node active style={{ width: "100%", height: 360 }} />,
});

export function MapCanvas(props: MapCanvasInnerProps) {
  return <DynamicMapCanvas {...props} />;
}

export default MapCanvas;
