import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IoDiceOutline, IoInformationCircleOutline, IoLocateOutline } from "react-icons/io5";

import { Button } from "../../../components/Button/Button";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { PageHeader } from "../components/PageHeader";
import { useApi } from "../hooks/useApi";
import { useDashboardState } from "../hooks/useDashboardState";
import { createHunt, getDatasets, getModels } from "../services/api";
import { mockHuntDefaults, mockStrategies, mockTransforms } from "../mocks/data";
import type { ApiError, HuntConfig } from "../services/types";
import styles from "./dashboardPages.module.css";

export function HuntConfigurationPage() {
  const navigate = useNavigate();
  const models = useApi(useCallback(() => getModels(), []));
  const datasets = useApi(useCallback(() => getDatasets(), []));
  const { selectedModelId, selectedDatasetId, setSelectedModelId, setSelectedDatasetId, setRunId } = useDashboardState();
  const [strategies, setStrategies] = useState(["hybrid"]);
  const [transforms, setTransforms] = useState(["brightness", "blur"]);
  const [compareMode, setCompareMode] = useState(false);
  const [budget, setBudget] = useState(mockHuntDefaults.budget);
  const [seed, setSeed] = useState(mockHuntDefaults.seed);
  const [timeout, setTimeoutSeconds] = useState(mockHuntDefaults.timeout_s);
  const [startError, setStartError] = useState<ApiError | null>(null);
  const [starting, setStarting] = useState(false);
  const [startedNotice, setStartedNotice] = useState<string | null>(null);
  const selectedModel = models.data?.find((model) => model.id === selectedModelId);
  const selectedDataset = datasets.data?.find((dataset) => dataset.id === selectedDatasetId);

  const budgetError = budget < 1 ? "The budget must be greater than 0 inferences." : budget > mockHuntDefaults.max_budget ? `Budget exceeds the limit ${mockHuntDefaults.max_budget} inference.` : null;
  const strategyError = compareMode && strategies.length < 2 ? "Comparison mode requires at least 2 strategies." : null;
  const transformError = transforms.length < 1 ? "Choose at least one type of transformation." : null;
  const modelError = !selectedModelId || !selectedModel ? "Not selected model." : null;
  const datasetError = !selectedDatasetId || !selectedDataset ? "The current dataset is not selected." : null;
  const validationErrors = [budgetError, strategyError, transformError, modelError, datasetError].filter(Boolean) as string[];
  const canStart = !validationErrors.length && !starting && Boolean(models.data?.length) && Boolean(datasets.data?.length);
  const isMock = models.isMock || datasets.isMock;

  const toggleStrategy = (id: string) => {
    if (!compareMode) {
      setStrategies([id]);
      return;
    }
    setStrategies((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const toggleTransform = (id: string) => {
    setTransforms((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const randomizeSeed = () => setSeed(Math.floor(Math.random() * 999999));

  const handleStart = async () => {
    setStartedNotice(null);
    setStartError(null);
    if (!canStart || !selectedModelId || !selectedDatasetId) return;

    const config: HuntConfig = { model_id: selectedModelId, dataset_id: selectedDatasetId, strategies, transforms, budget, seed, timeout_s: timeout };
    setStarting(true);
    const result = await createHunt(config);
    setStarting(false);

    if (!result.ok || !result.data) {
      setStartError(result.error ?? { code: "HUNT_CREATE_EMPTY", message: "Backend doesn't give run_id to Hunt.", hint: "Check the POST response before trying again." });
      return;
    }

    setRunId(result.data.run_id);
    setStartedNotice(result.source === "mock" ? "The monitor will show the sample data, not the actual inference." : "Hunt was created on the backend.");
    navigate(`/dashboard/monitor?run_id=${encodeURIComponent(result.data.run_id)}`);
  };

  const selectedSourceNotice = useMemo(() => {
    if (!selectedModel || !selectedDataset) return null;
    return `${selectedModel.name} · ${selectedDataset.name}`;
  }, [selectedDataset, selectedModel]);

  return (
    <div className={styles.stack}>
      <PageHeader eyebrow="FAILURE SEARCH" title="Configure Hunt" description="Choose the model, dataset, strategy, and budget before creating a run." isMock={isMock} />

      {models.loading || datasets.loading ? <LoadingSkeleton label="Loading the model and the dataset..." /> : null}
      {models.error ? <ErrorState error={models.error} onRetry={models.retry} /> : null}
      {datasets.error ? <ErrorState error={datasets.error} onRetry={datasets.retry} /> : null}
      {!models.loading && !datasets.loading && !models.error && !datasets.error && (!models.data?.length || !datasets.data?.length) ? <EmptyState title="Not enough resources to make Hunt." description="You need at least one model and a dataset. Select the data in the Model and Test Data sections first." /> : null}

      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}><div><h2>Models and datasets</h2><p>{selectedSourceNotice || "These two options are saved in the Dashboard's general state."}</p></div></div>
        <div className={styles.configGrid}>
          <div className={styles.field}><label htmlFor="hunt-model">Selected model</label><select id="hunt-model" value={selectedModelId ?? ""} onChange={(event) => setSelectedModelId(event.target.value || null)}><option value="">Select the model</option>{models.data?.map((model) => <option key={model.id} value={model.id}>{model.name}</option>)}</select>{modelError ? <span className={styles.fieldError}>{modelError}</span> : null}</div>
          <div className={styles.field}><label htmlFor="hunt-dataset">Selected dataset</label><select id="hunt-dataset" value={selectedDatasetId ?? ""} onChange={(event) => setSelectedDatasetId(event.target.value || null)}><option value="">Select the dataset</option>{datasets.data?.map((dataset) => <option key={dataset.id} value={dataset.id}>{dataset.name}</option>)}</select>{datasetError ? <span className={styles.fieldError}>{datasetError}</span> : null}</div>
          <div className={styles.field}><label htmlFor="hunt-timeout">Timeout (seconds)</label><input id="hunt-timeout" type="number" min="1" value={timeout} onChange={(event) => setTimeoutSeconds(Number(event.target.value))} /></div>
        </div>
      </section>

      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}><div><h2>Strategy</h2><p>Select a strategy or turn on comparison mode to run multiple strategies under the same conditions.</p></div><label className={styles.checkboxItem}><input type="checkbox" checked={compareMode} onChange={(event) => { setCompareMode(event.target.checked); if (!event.target.checked) setStrategies([strategies[0] ?? "hybrid"]); }} />Compare</label></div>
        <div className={styles.strategyGrid}>{mockStrategies.map((strategy) => <button className={`${styles.strategyCard} ${strategies.includes(strategy.id) ? styles.strategyCardSelected : ""}`} key={strategy.id} type="button" onClick={() => toggleStrategy(strategy.id)} aria-pressed={strategies.includes(strategy.id)}><strong>{strategy.label}</strong><span>{strategy.description}</span></button>)}</div>
        {strategyError ? <span className={styles.fieldError}>{strategyError}</span> : null}
      </section>

      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}><div><h2>Type of transformation</h2><p>Select the variables that the search space is allowed to apply.</p></div></div>
        <div className={styles.checkboxGrid}>{mockTransforms.map((transform) => <label className={styles.checkboxItem} key={transform.id}><input type="checkbox" checked={transforms.includes(transform.id)} onChange={() => toggleTransform(transform.id)} /><span><strong>{transform.label}</strong><small>{transform.description}</small></span></label>)}</div>
        {transformError ? <span className={styles.fieldError}>{transformError}</span> : null}
      </section>

      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}><div><h2>Budget and seed</h2><p>Budget applies to inference; seed helps run can be reset when backend supports.</p></div><IoInformationCircleOutline size={20} aria-hidden="true" /></div>
        <div className={styles.configGrid}>
          <div className={styles.field}><label htmlFor="hunt-budget">Budget (inference)</label><div className={styles.rangeRow}><input id="hunt-budget" type="range" min="1" max={mockHuntDefaults.max_budget} value={budget} onChange={(event) => setBudget(Number(event.target.value))} /><input aria-label="Budget in numerical form" type="number" min="1" max={mockHuntDefaults.max_budget} value={budget} onChange={(event) => setBudget(Number(event.target.value))} /></div>{budgetError ? <span className={styles.fieldError}>{budgetError}</span> : null}</div>
          <div className={styles.field}><label htmlFor="hunt-seed">Random seed</label><div className={styles.rangeRow}><input id="hunt-seed" type="number" min="0" value={seed} onChange={(event) => setSeed(Number(event.target.value))} /><Button variant="secondary" size="sm" onClick={randomizeSeed} startIcon={<IoDiceOutline aria-hidden="true" />}>Random</Button></div></div>
          <div className={styles.field}><label>Estimated time</label><strong className={styles.statusValue}>Not estimated yet.</strong><span className={styles.muted}>There's not enough reliable backend latency to infer.</span></div>
        </div>
      </section>

      {startError ? <ErrorState error={startError} onRetry={handleStart} /> : null}
      {startedNotice ? <div className={styles.notice} role="status"><IoLocateOutline aria-hidden="true" />{startedNotice}</div> : null}
      <div className={styles.cardActions}><Button size="lg" disabled={!canStart} onClick={handleStart} startIcon={<IoLocateOutline aria-hidden="true" />}>{starting ? "Creating the Hunt..." : "Start AI Hunt"}</Button>{!canStart ? <span className={styles.fieldError}>Completion of the school is mandatory before Hunt is created.</span> : null}</div>
    </div>
  );
}
