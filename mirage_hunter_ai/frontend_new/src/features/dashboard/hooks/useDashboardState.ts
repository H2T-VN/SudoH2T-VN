import { useContext } from "react";

import { DashboardStateContext } from "./dashboardStateContext";

export function useDashboardState() {
  const value = useContext(DashboardStateContext);
  if (!value) throw new Error("useDashboardState must be used in the DashboardStateProvider.");
  return value;
}
