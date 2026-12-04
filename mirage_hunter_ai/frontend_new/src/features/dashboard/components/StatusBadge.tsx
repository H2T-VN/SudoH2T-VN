import { IoAlertCircleOutline, IoCheckmarkCircleOutline, IoHelpCircleOutline, IoRemoveCircleOutline, IoShieldCheckmarkOutline } from "react-icons/io5";

import type { ResultState } from "../../../shared/types";
import { Tooltip } from "./Tooltip";
import styles from "./dashboardComponents.module.css";

const statusMeta: Record<ResultState, { label: string; description: string; icon: typeof IoAlertCircleOutline }> = {
  confirmed_failure: { label: "Verified failure", description: "There's enough evidence to confirm the case.", icon: IoAlertCircleOutline },
  candidate: { label: "Candidate · awaiting review", description: "Case needs to be handled before a conclusion is reached.", icon: IoHelpCircleOutline },
  baseline_incorrect: { label: "Incorrect on the original image", description: "The model was wrong before the transformation was applied; it doesn't count as a fault of the transformation.", icon: IoRemoveCircleOutline },
  not_failed: { label: "Pass", description: "The model retained its prediction for this trial.", icon: IoCheckmarkCircleOutline },
  invalid: { label: "Invalid trial", description: "Not qualified to use this case as evidence.", icon: IoShieldCheckmarkOutline },
};

export function StatusBadge({ status }: { status: ResultState }) {
  const meta = statusMeta[status];
  const Icon = meta.icon;

  return (
    <Tooltip label={`${meta.description} A decrease in reliability does not mean a wrong model.`}>
      <span className={`${styles.statusBadge} ${styles[`status-${status}`]}`}>
        <span className={styles.statusIcon} aria-hidden="true"><Icon size={15} /></span>
        <span>{meta.label}</span>
      </span>
    </Tooltip>
  );
}
