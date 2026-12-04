import type { IconType } from "react-icons";
import {
  IoAlertCircleOutline,
  IoCheckmarkCircleOutline,
  IoCloudDownloadOutline,
  IoCubeOutline,
  IoLayersOutline,
  IoLocateOutline,
  IoStatsChartOutline,
  IoTimeOutline,
} from "react-icons/io5";

export type DashboardPageId =
  | "overview"
  | "models"
  | "datasets"
  | "baseline"
  | "hunt"
  | "monitor"
  | "failures"
  | "reports"
  | "history"
  | "ablation"
  | "regression"
  | "status"
  | "experiments";

export interface DashboardMenuItem {
  id: DashboardPageId;
  label: string;
  icon: IconType;
  live?: boolean;
}

export interface DashboardMenuGroup {
  label?: string;
  items: DashboardMenuItem[];
}

export const dashboardMenuGroups: DashboardMenuGroup[] = [
  {
    items: [{ id: "overview", label: "Overview", icon: IoStatsChartOutline }],
  },
  {
    label: "Prepare a test",
    items: [
      { id: "models", label: "Models", icon: IoCubeOutline },
      { id: "datasets", label: "Test data", icon: IoLayersOutline },
      { id: "baseline", label: "Clean evaluation", icon: IoStatsChartOutline },
    ],
  },
  {
    label: "Find failures",
    items: [
      { id: "hunt", label: "Configure Hunt", icon: IoLocateOutline },
      { id: "monitor", label: "Monitoring the progress", icon: IoTimeOutline, live: true },
    ],
  },
  {
    label: "Results",
    items: [
      { id: "failures", label: "Failure Explorer", icon: IoAlertCircleOutline },
      { id: "reports", label: "Report & export files", icon: IoCloudDownloadOutline },
    ],
  },
  {
    label: "System",
    items: [
      { id: "status", label: "System status", icon: IoCheckmarkCircleOutline },
    ],
  },
];

export const dashboardPageTitles: Record<DashboardPageId, string> = Object.fromEntries(
  dashboardMenuGroups.flatMap((group) => group.items.map((item) => [item.id, item.label])),
) as Record<DashboardPageId, string>;

export function isDashboardPageId(value: string | undefined): value is DashboardPageId {
  return Boolean(value && value in dashboardPageTitles);
}

export function getDashboardPath(id: DashboardPageId): string {
  return id === "overview" ? "/dashboard" : `/dashboard/${id}`;
}
