import { useCallback, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { IoArrowForward, IoDownloadOutline, IoScanOutline } from "react-icons/io5";

import { useApi } from "../dashboard/hooks/useApi";
import { usePolling } from "../dashboard/hooks/usePolling";
import { apiUrl, createHunt, getDatasets, getHunt, getHuntBaseline, getHuntResults, getModels } from "../dashboard/services/api";
import type { HuntFailurePreview, HuntRun } from "../dashboard/services/types";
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
      <a href="https://github.com/H2T-VN/SudoH2T-VN/tree/kiroween-submission">Source code</a>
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
  const models = useApi(getModels);
  const datasets = useApi(getDatasets);
  const model = models.data?.find((item) => item.source === "demo" && item.approved);
  const dataset = datasets.data?.find((item) => item.id === "imagenette-reviewed-subset");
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

  const loadError = models.error ?? datasets.error;
  const loading = models.loading || datasets.loading;
  return <section className={styles.card}>
    <h2>Run a hunt</h2>
    {loading ? <p role="status">Loading demo assets from the backend…</p> : null}
    {loadError ? <p role="alert">{loadError.message} <button type="button" onClick={() => { models.retry(); datasets.retry(); }}>Retry</button></p> : null}
    {!loadError && !loading && (!model || !dataset) ? <p role="alert">The reviewed demo assets are unavailable on this server.</p> : null}
    <dl className={styles.metrics}>
      <div><dt>Target model</dt><dd>{model?.name ?? "—"}</dd></div>
      <div><dt>Labelled dataset</dt><dd>{dataset ? `${dataset.name} · ${dataset.image_count} images` : "—"}</dd></div>
    </dl>
    <form onSubmit={submit}>
      <div className={styles.fields}>
        <label>Search strategy<select value={strategy} onChange={(event) => setStrategy(event.target.value)}>{strategies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label>Query budget<input type="number" min="1" max="30" step="1" required value={budget} onChange={(event) => setBudget(event.target.value)} /></label>
        <label>Random seed<input type="number" min="0" max="4294967295" step="1" required value={seed} onChange={(event) => setSeed(event.target.value)} /></label>
      </div>
      <p className={styles.note}>Each hunt searches brightness, blur, noise and JPEG compression. Clean baseline inferences are counted separately.</p>
      <button className={styles.primary} type="submit" disabled={loading || !model || !dataset || starting}>{starting ? "Starting hunt…" : "Start hunt"} <IoArrowForward aria-hidden="true" /></button>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  </section>;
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
