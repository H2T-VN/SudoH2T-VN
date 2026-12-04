import { useCallback, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { IoArrowForward, IoDownloadOutline, IoScanOutline } from "react-icons/io5";

import { useApi } from "../dashboard/hooks/useApi";
import { usePolling } from "../dashboard/hooks/usePolling";
import { apiUrl, createDataset, createHunt, createModel, getDatasets, getHunt, getHuntBaseline, getHuntResults, getModels } from "../dashboard/services/api";
import type { ApiResult, DatasetRecord, HuntFailurePreview, HuntRun, ModelRecord } from "../dashboard/services/types";
import styles from "./competitionDemo.module.css";

const strategies = [
  { id: "hybrid", label: "Hybrid · LinUCB + TPE" },
  { id: "random", label: "Random Search" },
  { id: "tpe", label: "TPE Only" },
  { id: "linucb", label: "LinUCB Only" },
];

const terminal = (run: HuntRun) => ["done", "failed", "cancelled", "timeout"].includes(run.status);
const percent = (value: number | null | undefined) => value == null ? "—" : `${(value * 100).toFixed(1)}%`;
const archiveUrl = (id: string) => apiUrl(`/api/hunts/${encodeURIComponent(id)}/export`);
const progressPercent = (value: number | null | undefined) => Math.round((value ?? 0) * 100);

export function CompetitionDemoPage() {
  const [params, setParams] = useSearchParams();
  const runId = params.get("run_id");
  return <main className={styles.page}>
    <header className={styles.header}>
      <Link className={styles.brand} to="/"><IoScanOutline aria-hidden="true" /> MirageHunter AI</Link>
      <a href="https://github.com/H2T-VN/SudoH2T-VN">Source code</a>
    </header>
    <section className={styles.hero}>
      <p>IMAGE CLASSIFICATION · ONNX CPU</p>
      <h1>Find failure cases before deployment.</h1>
      <p>Compare predictions on original and transformed images. Export the evidence to replay a case.</p>
    </section>
    {runId ? <HuntProgress key={runId} runId={runId} /> : <StartHunt onStart={(id) => setParams({ run_id: id })} />}
  </main>;
}

function StartHunt({ onStart }: { onStart: (runId: string) => void }) {
  const localUpload = ["localhost", "127.0.0.1"].includes(window.location.hostname) && apiUrl("/") === "/";
  const models = useApi(getModels);
  const [mode, setMode] = useState<"own" | "sample">(localUpload ? "own" : "sample");
  const [modelId, setModelId] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [datasetRevision, setDatasetRevision] = useState(0);
  const approved = (models.source === "api" ? models.data ?? [] : []).filter((item) => item.approved);
  const personalModels = approved.filter((item) => item.source === "user");
  const model = mode === "own"
    ? personalModels.find((item) => item.id === modelId)
    : approved.find((item) => item.source === "demo");

  return <section className={styles.card}>
    <div className={styles.row}>
      <h2>Run a hunt</h2>
      {!localUpload ? <a href="https://github.com/H2T-VN/SudoH2T-VN/blob/main/docs/submission/OWN_MODEL.md">Test your own model locally</a> : null}
    </div>
    {localUpload ? <div className={styles.mode} role="group" aria-label="Model source">
      <button type="button" aria-pressed={mode === "own"} onClick={() => setMode("own")}>Test your own model</button>
      <button type="button" aria-pressed={mode === "sample"} onClick={() => setMode("sample")}>Use sample model</button>
    </div> : null}
    {mode === "own" ? <div className={styles.ownModel}>
      <p className={styles.note}>Register a reviewed ONNX image classifier and a labeled dataset, or choose a model already registered in this workspace.</p>
      <div className={styles.fields}>
        <UploadBundle<ModelRecord> label="Model ZIP" nameLabel="Model name" hint="model.onnx + model_manifest.json" upload={createModel}
          rejected={(item) => item.approved ? null : item.validation ?? "Model validation failed."}
          onUploaded={(item) => { setModelId(item.id); models.retry(); }} />
        <UploadBundle<DatasetRecord> label="Dataset ZIP" nameLabel="Dataset name" hint="images/ + labels.csv" upload={createDataset}
          onUploaded={(item) => { setDatasetId(item.id); setDatasetRevision((value) => value + 1); }} />
      </div>
    </div> : null}
    {models.loading ? <p role="status">Loading models from the backend…</p> : null}
    {models.error ? <p role="alert">{models.error.message} <button type="button" onClick={models.retry}>Retry</button></p> : null}
    {mode === "own" ? <div className={styles.fields}><label>Target model
        <select value={model?.id ?? ""} disabled={models.loading || !personalModels.length}
          onChange={(event) => setModelId(event.target.value)}>
          <option value="">{personalModels.length ? "Select a registered model" : "Register an ONNX model to begin"}</option>
          {personalModels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label></div> : <p className={styles.note}>Target model · {model?.name ?? "The sample model is unavailable"}</p>}
    {model && !models.loading && !models.error
      ? <HuntForm key={`${model.id}:${datasetRevision}`} model={model} preferredDataset={mode === "own" ? datasetId : ""} onStart={onStart} />
      : null}
  </section>;
}

function UploadBundle<T extends { name: string }>({ label, nameLabel, hint, upload, rejected, onUploaded }: {
  label: string;
  nameLabel: string;
  hint: string;
  upload: (body: FormData) => Promise<ApiResult<T>>;
  rejected?: (item: T) => string | null;
  onUploaded: (item: T) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    const name = String(body.get("name") ?? "").trim();
    if (name) body.set("name", name);
    else body.delete("name");
    setBusy(true);
    setMessage("");
    setError("");
    const result = await upload(body);
    setBusy(false);
    if (!result.ok || result.source !== "api" || !result.data) {
      setError(result.error?.message ?? "The backend did not register this bundle.");
      return;
    }
    const reason = rejected?.(result.data);
    if (reason) {
      setError(reason);
      return;
    }
    form.reset();
    onUploaded(result.data);
    setMessage(`Registered ${result.data.name}`);
  }

  return <form className={styles.uploadForm} onSubmit={submit}>
    <label>{nameLabel} <span className={styles.note}>(optional)</span><input name="name" maxLength={100} disabled={busy} /></label>
    <label>{label}<input name="file" type="file" accept=".zip,application/zip" disabled={busy} required /></label>
    <small className={styles.note}>{hint}</small>
    <button type="submit" disabled={busy}>{busy ? "Validating…" : `Register ${label.toLowerCase()}`}</button>
    {message ? <small role="status">{message}</small> : null}
    {error ? <small role="alert">{error}</small> : null}
  </form>;
}

function HuntForm({ model, preferredDataset, onStart }: {
  model: ModelRecord;
  preferredDataset: string;
  onStart: (runId: string) => void;
}) {
  const fetchDatasets = useCallback(() => getDatasets(model.id), [model.id]);
  const datasets = useApi(fetchDatasets);
  const [datasetId, setDatasetId] = useState(preferredDataset);
  const compatible = datasets.source === "api" ? datasets.data ?? [] : [];
  const dataset = compatible.find((item) => item.id === datasetId) ?? compatible[0];
  const [strategy, setStrategy] = useState("hybrid");
  const [budget, setBudget] = useState("30");
  const [seed, setSeed] = useState("2026");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (starting || !model || !dataset) return;
    setStarting(true);
    setError(null);
    const result = await createHunt({
      model_id: model.id,
      dataset_id: dataset.id,
      strategies: [strategy],
      transforms: [],
      budget: Number(budget),
      seed: Number(seed),
      timeout_s: 120,
    });
    setStarting(false);
    if (result.ok && result.source === "api" && result.data?.run_id) onStart(result.data.run_id);
    else setError(result.error?.message ?? "The backend did not return a run ID.");
  }

  return <form className={styles.huntForm} onSubmit={submit}>
      <div className={styles.fields}><label>Labelled dataset
        <select value={dataset?.id ?? ""} disabled={datasets.loading || !dataset} onChange={(event) => setDatasetId(event.target.value)}>
          {!dataset ? <option value="">{datasets.loading ? "Loading compatible datasets…" : "No compatible dataset"}</option> : null}
          {compatible.map((item) => <option key={item.id} value={item.id}>{item.name}{item.image_count == null ? "" : ` · ${item.image_count} images`}</option>)}
        </select>
      </label></div>
      {datasets.error ? <p role="alert">{datasets.error.message} <button type="button" onClick={datasets.retry}>Retry</button></p> : null}
      <div className={styles.fields}>
        <label>Search strategy<select value={strategy} onChange={(event) => setStrategy(event.target.value)}>{strategies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label>Query budget<input type="number" min="1" max="30" step="1" required value={budget} onChange={(event) => setBudget(event.target.value)} /></label>
        <label>Random seed<input type="number" min="0" max="4294967295" step="1" required value={seed} onChange={(event) => setSeed(event.target.value)} /></label>
      </div>
      <p className={styles.note}>Each hunt searches brightness, blur, noise and JPEG compression. Clean baseline inferences are counted separately.</p>
      <button className={styles.primary} type="submit" disabled={datasets.loading || !!datasets.error || !dataset || starting}>{starting ? "Starting hunt…" : "Start hunt"} <IoArrowForward aria-hidden="true" /></button>
      {error ? <p role="alert">{error}</p> : null}
    </form>;
}

function HuntProgress({ runId }: { runId: string }) {
  const fetchRun = useCallback(() => getHunt(runId), [runId]);
  const monitor = usePolling({ enabled: true, intervalMs: 1500, fetcher: fetchRun, isDone: terminal });
  const run = monitor.data;
  const lastEvent = run?.logs.at(-1);
  return <>
    <section className={styles.card}>
      <div className={styles.row}><h2>Hunt progress</h2><Link to="/">New hunt</Link></div>
      {monitor.error ? <p role="alert">{monitor.error.message} <button type="button" onClick={monitor.retry}>Retry</button></p> : null}
      {run ? <>
        <div className={styles.row} aria-live="polite"><strong>{run.status === "done" ? "Completed" : run.status}</strong><span>{run.inference_used ?? 0} / {run.inference_budget ?? 0} transformation queries</span></div>
        <progress aria-label="Transformation query progress" value={progressPercent(run.progress)} max="100" />
        <p role="status">{lastEvent?.message ?? "Waiting for the worker…"}</p>
        {run.error_message ? <p role="alert">{run.error_message}</p> : null}
      </> : monitor.loading ? <p role="status">Loading hunt status…</p> : null}
    </section>
    {run?.status === "done" ? <HuntResults runId={runId} /> : null}
  </>;
}

function HuntResults({ runId }: { runId: string }) {
  const fetchResults = useCallback(() => getHuntResults(runId), [runId]);
  const fetchBaseline = useCallback(() => getHuntBaseline(runId), [runId]);
  const results = useApi(fetchResults);
  const baseline = useApi(fetchBaseline);
  const scores = baseline.data;
  const items = results.data;
  return <section className={styles.card}>
    <div className={styles.row}>
      <h2>Hunt results</h2>
      {items ? <a className={styles.download} href={archiveUrl(runId)}><IoDownloadOutline aria-hidden="true" /> Download report and replay tests</a> : null}
    </div>
    {results.loading || baseline.loading ? <p role="status">Loading measured results…</p> : null}
    {baseline.error ? <p role="alert">{baseline.error.message} <button type="button" onClick={baseline.retry}>Retry baseline</button></p> : null}
    {results.error ? <p role="alert">{results.error.message} <button type="button" onClick={results.retry}>Retry results</button></p> : null}
    <dl className={styles.metrics}>
      <div><dt>Clean accuracy</dt><dd>{percent(scores?.accuracy)}</dd></div>
      <div><dt>Clean images</dt><dd>{scores?.count ?? "—"}</dd></div>
      <div><dt>Baseline incorrect</dt><dd>{scores?.baseline_incorrect ?? "—"}</dd></div>
      <div><dt>Candidates</dt><dd>{items?.statuses.candidate ?? "—"}</dd></div>
      <div><dt>Confirmed failures</dt><dd>{items?.statuses.confirmed_failure ?? "—"}</dd></div>
    </dl>
    {items?.failures.length === 0 ? <p>No candidate or confirmed failure was found within this query budget.</p> : null}
    {items?.failures.map((failure) => <FailureEvidence key={failure.id} failure={failure} />)}
  </section>;
}

function FailureEvidence({ failure }: { failure: HuntFailurePreview }) {
  return <article className={styles.evidence}>
    <div className={styles.row}><h3>{failure.label}</h3><span className={styles.badge}>{failure.state === "confirmed_failure" ? "Confirmed failure" : "Candidate · needs review"}</span></div>
    <p>Ground truth {failure.ground_truth ?? "unavailable"} · {failure.transform} severity {failure.severity?.toFixed(3) ?? "—"}</p>
    <div className={styles.images}>
      <figure>{failure.asset_url_original ? <img src={apiUrl(failure.asset_url_original)} alt="Original evidence" /> : null}<figcaption>Original prediction · {failure.original_pred ?? "—"}</figcaption></figure>
      <figure>{failure.asset_url_transformed ? <img src={apiUrl(failure.asset_url_transformed)} alt="Transformed evidence" /> : null}<figcaption>Transformed prediction · {failure.transformed_pred ?? "—"}</figcaption></figure>
    </div>
  </article>;
}
