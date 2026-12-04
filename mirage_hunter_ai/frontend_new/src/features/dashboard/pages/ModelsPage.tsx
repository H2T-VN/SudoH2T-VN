import { useCallback, useMemo, useState } from "react";
import { IoCheckmarkCircleOutline, IoCloudUploadOutline, IoCubeOutline } from "react-icons/io5";

import { Badge } from "../../../components/Badge/Badge";
import { Button } from "../../../components/Button/Button";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { PageHeader } from "../components/PageHeader";
import { Tabs } from "../components/Tabs";
import { useApi } from "../hooks/useApi";
import { useDashboardState } from "../hooks/useDashboardState";
import { getModels } from "../services/api";
import type { ModelRecord } from "../services/types";
import styles from "./dashboardPages.module.css";

type ModelTab = "demo" | "mine";

export function ModelsPage() {
  const models = useApi(useCallback(() => getModels(), []));
  const { selectedModelId, setSelectedModelId, publicModelUploadAllowed } = useDashboardState();
  const [tab, setTab] = useState<ModelTab>("demo");
  const [wizardNotice, setWizardNotice] = useState<string | null>(null);
  const items = useMemo(() => (models.data ?? []).filter((model) => model.source === tab), [models.data, tab]);
  const selectedModel = models.data?.find((model) => model.id === selectedModelId);

  const handleUpload = () => {
    setWizardNotice("The model upload wizard is planned for Phase 3. This form has not sent a bundle to the backend.");
  };

  const selectModel = (model: ModelRecord) => {
    setSelectedModelId(model.id);
    setWizardNotice(null);
  };

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="TEST SETUP"
        title="Models"
        description="Select the model that is being used for the Hunt screens and track the progress."
        isMock={models.isMock}
        action={<Button disabled={!publicModelUploadAllowed} title={publicModelUploadAllowed ? "Open the download wizard in Phase 3." : "Turn the flag on system mode to unlock."} onClick={handleUpload} startIcon={<IoCloudUploadOutline aria-hidden="true" />}>Upload model</Button>}
      />

      {selectedModel ? <div className={styles.notice} role="status"><IoCheckmarkCircleOutline aria-hidden="true" /><span>Selected model: <strong>{selectedModel.name}</strong>This option is saved to the client.</span></div> : null}
      {wizardNotice ? <div className={styles.lockedNote} role="status">{wizardNotice}</div> : null}

      <section className={styles.sectionCard}>
        <Tabs items={[{ id: "demo", label: "Demo" }, { id: "mine", label: "My models" }]} active={tab} onChange={setTab} />
        <div className={styles.scrollList}>
          {models.loading ? <LoadingSkeleton label="Loading models…" /> : null}
          {models.error ? <ErrorState error={models.error} onRetry={models.retry} /> : null}
          {!models.loading && !models.error && !items.length ? <EmptyState title={tab === "demo" ? "There's no demo yet." : "No uploaded models"} description={tab === "demo" ? "Backend hasn't paid for the demo list yet." : "Model upload will be available once the upload workflow is enabled."} action={<Button disabled={!publicModelUploadAllowed} onClick={handleUpload}>Upload model</Button>} /> : null}
          {!models.loading && !models.error && items.length ? (
            <div className={styles.modelGrid}>
              {items.map((model) => (
                <button className={`${styles.modelCard} ${selectedModelId === model.id ? styles.modelCardSelected : ""}`} key={model.id} type="button" onClick={() => selectModel(model)} aria-pressed={selectedModelId === model.id}>
                  <div className={styles.modelCardHeader}>
                    <span className={styles.modelMark} aria-hidden="true"><IoCubeOutline size={19} /></span>
                    <Badge tone={model.approved ? "success" : "neutral"} dot>{model.approved ? "Approved" : "Demo"}</Badge>
                  </div>
                  <div><h2>{model.name}</h2><p>{model.description}</p></div>
                  <div className={styles.metaGrid}>
                    <div><span>Architecture</span><strong>{model.architecture || "Unavailable"}</strong></div>
                    <div><span>Task</span><strong>{model.task || "Unavailable"}</strong></div>
                    <div><span>Classes</span><strong>{model.class_count ?? "Unavailable"}</strong></div>
                    <div><span>Size</span><strong>{model.size_mb === null ? "Unavailable" : `${model.size_mb} MB`}</strong></div>
                  </div>
                  {selectedModelId === model.id ? <span className={styles.selectedMarker}>Selected in dashboard</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
