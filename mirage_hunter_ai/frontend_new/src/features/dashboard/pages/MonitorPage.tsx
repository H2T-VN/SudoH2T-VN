import { useCallback, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { IoAlertCircleOutline, IoArrowForward, IoLocateOutline } from "react-icons/io5";

import { Badge, type BadgeTone } from "../../../components/Badge/Badge";
import { Button } from "../../../components/Button/Button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { PageHeader } from "../components/PageHeader";
import { StatusBadge } from "../components/StatusBadge";
import { TerminalLog } from "../components/TerminalLog";
import { useDashboardState } from "../hooks/useDashboardState";
import { usePolling } from "../hooks/usePolling";
import { cancelHunt, getHunt } from "../services/api";
import type { HuntRun, HuntStatus } from "../services/types";
import type { ResultState } from "../../../shared/types";
import styles from "./dashboardPages.module.css";

const statusMeta: Record<HuntStatus, { label: string; tone: BadgeTone }> = {
  queued: { label: "Queued", tone: "warning" },
  running: { label: "Running", tone: "info" },
  done: { label: "Completed", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  timeout: { label: "Timed out", tone: "warning" },
};

function isResultState(value: string | undefined): value is ResultState {
  return value === "confirmed_failure" || value === "candidate" || value === "baseline_incorrect" || value === "not_failed" || value === "invalid";
}

export function MonitorPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { runId: storedRunId } = useDashboardState();
  const runId = searchParams.get("run_id") || storedRunId;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const fetchRun = useCallback(() => getHunt(runId ?? ""), [runId]);
  const isDone = useCallback((run: HuntRun) => ["done", "failed", "cancelled", "timeout"].includes(run.status), []);
  const monitor = usePolling({ enabled: Boolean(runId), intervalMs: 1_500, fetcher: fetchRun, isDone });
  const run = monitor.data;

  const handleCancel = async () => {
    if (!runId) return;
    setCancelError(null);
    const result = await cancelHunt(runId);
    if (!result.ok) {
      setCancelError(`${result.error?.message ?? "Could not cancel the run."} ${result.error?.hint ?? ""}`.trim());
      setConfirmCancel(false);
      return;
    }
    setConfirmCancel(false);
    monitor.retry();
  };

  if (!runId) {
    return <div className={styles.stack}><PageHeader eyebrow="FAILURE SEARCH" title="Monitoring the progress" description="Track a hunt by its run ID." isMock={false} /><EmptyState title="No run to monitor" description="Create a Hunt first, then this screen will receive run_id in the query for the status polling." action={<Button onClick={() => navigate("/dashboard/hunt")} startIcon={<IoLocateOutline aria-hidden="true" />}>Open the Hunt configuration</Button>} /></div>;
  }

  return (
    <div className={styles.stack}>
      <PageHeader eyebrow="FAILURE SEARCH" title="Monitoring the progress" description={`Run ${runId} · polls every 1.5 seconds while this tab is visible.`} isMock={monitor.isMock} action={run && !isDone(run) ? <Button variant="secondary" onClick={() => setConfirmCancel(true)}>Cancel</Button> : null} />

      {monitor.loading && !run ? <LoadingSkeleton label="Loading hunt status…" /> : null}
      {monitor.error && !run ? <ErrorState error={monitor.error} onRetry={monitor.retry} /> : null}
      {monitor.error && run ? <div className={styles.connectionBanner} role="alert"><span><IoAlertCircleOutline aria-hidden="true" /> Connection lost. Retrying… The most recent data remains available.</span><Button variant="secondary" size="sm" onClick={monitor.retry}>Retry</Button></div> : null}
      {cancelError ? <div className={styles.inlineError} role="alert">{cancelError}</div> : null}

      {run ? (
        <>
          <section className={styles.sectionCard} aria-live="polite">
            <div className={styles.sectionHeader}><div><h2>Run status</h2><p>{run.model_id || "Model not yet."} · {run.dataset_id || "The dataset is not available."}</p></div><Badge tone={statusMeta[run.status].tone} dot>{statusMeta[run.status].label}</Badge></div>
            <div className={styles.progressWrap}><div className={styles.progressHeader}><span>Inference progress</span><strong>{run.progress === null ? "Not measured" : `${run.progress}%`}</strong></div><div className={styles.progressTrack}><i style={{ width: `${run.progress ?? 0}%` }} /></div><span className={styles.muted}>{run.inference_used === null || run.inference_budget === null ? "Inference count unavailable" : `${run.inference_used} / ${run.inference_budget} inference`} · {run.elapsed_s === null ? "Runtime unavailable" : `${formatElapsed(run.elapsed_s)} completed`}</span></div>
          </section>

          <div className={styles.monitorGrid}>
            <section className={styles.sectionCard}><div className={styles.sectionHeader}><div><h2>Failures found per run</h2><p>Only display when the backend returns the timeline.</p></div><IoAlertCircleOutline aria-hidden="true" /></div>{run.failures_over_inference.length ? <RunCurve values={run.failures_over_inference} /> : <p className={styles.muted}>There's no data on the curve.</p>}</section>
            <TerminalLog entries={run.logs} />
          </div>

          <div className={styles.monitorGrid}>
            <section className={styles.sectionCard}><div className={styles.sectionHeader}><div><h2>The transformation priorities of LinUCB</h2><p>Don't degrade priority when the backend doesn't pay for the data.</p></div></div>{run.transform_priority.length ? <div className={styles.dataTableWrap}><table className={styles.dataTable}><thead><tr><th>Transformation</th><th>Priority</th></tr></thead><tbody>{run.transform_priority.map((item) => <tr key={item.transform}><td>{item.transform}</td><td>{item.priority ?? "Not measured"}</td></tr>)}</tbody></table></div> : <p className={styles.muted}>There is no LinUCB data yet.</p>}</section>
            <section className={styles.sectionCard}><div className={styles.sectionHeader}><div><h2>TPE narrows the severity range</h2><p>Only now when the backend returns the search steps.</p></div></div>{run.tpe_narrowing.length ? <RunCurve values={run.tpe_narrowing.map((item) => item.strength ?? 0)} /> : <p className={styles.muted}>There's no TPE data yet.</p>}</section>
          </div>

          <section className={styles.sectionCard}><div className={styles.sectionHeader}><div><h2>Newly discovered error</h2><p>Thumbnail and status are just backend data returned.</p></div><Link className={styles.homeLink} to={`/dashboard/failures?run_id=${encodeURIComponent(runId)}`}>Open the Failure Explorer <IoArrowForward aria-hidden="true" /></Link></div>{run.new_failures.length ? <div className={styles.feed}>{run.new_failures.map((failure) => <div className={styles.feedItem} key={failure.id}>{failure.thumbnail ? <img src={failure.thumbnail} alt="" /> : null}<div><strong>{failure.label}</strong><span>{failure.transform} · {isResultState(failure.state) ? <StatusBadge status={failure.state} /> : "The status is not yet available."}</span></div></div>)}</div> : <p className={styles.muted}>No new bugs from the backend.</p>}</section>
        </>
      ) : null}

      {confirmCancel ? <ConfirmDialog title="Cancel the Hunt?" description="Run will move to cancelled if the endpoint end-end support cancels." confirmLabel="Confirm cancellation" onCancel={() => setConfirmCancel(false)} onConfirm={handleCancel} /> : null}
    </div>
  );
}

function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes} One minute. ${String(remainder).padStart(2, "0")} seconds`;
}

function RunCurve({ values }: { values: number[] }) {
  const width = 640;
  const height = 190;
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => `${(index / Math.max(values.length - 1, 1)) * width},${height - 24 - (value / max) * (height - 48)}`).join(" ");

  return <svg className={styles.chartSvg} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Curve of progress from the backend data"><line x1="0" y1={height - 24} x2={width} y2={height - 24} stroke="var(--color-border-strong)" /><polyline points={points} fill="none" stroke="var(--color-crimson)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
