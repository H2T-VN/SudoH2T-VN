import { useCallback, useEffect, useMemo, useState } from "react";
import { IoCheckmarkCircleOutline, IoCloudOutline, IoCodeSlashOutline, IoCopyOutline, IoSettingsOutline, IoTimeOutline } from "react-icons/io5";

import { Button } from "../../../components/Button/Button";
import { ErrorState } from "../components/ErrorState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { PageHeader } from "../components/PageHeader";
import { useApi } from "../hooks/useApi";
import { useDashboardState } from "../hooks/useDashboardState";
import { getHealth, requestApi } from "../services/api";
import type { ApiResult } from "../services/types";
import styles from "./dashboardPages.module.css";

const playgroundEndpoints = [
  { path: "/health", method: "GET" },
  { path: "/api/models", method: "GET" },
  { path: "/api/datasets", method: "GET" },
  { path: "/api/hunts", method: "GET" },
];

const healthFields = [
  { key: "status", label: "Backend", icon: IoCheckmarkCircleOutline },
  { key: "onnx_runtime", label: "ONNX Runtime", icon: IoCodeSlashOutline },
  { key: "queue", label: "Job queue", icon: IoTimeOutline },
  { key: "ram", label: "RAM", icon: IoCloudOutline },
  { key: "cpu", label: "CPU", icon: IoSettingsOutline },
  { key: "version", label: "The version", icon: IoCodeSlashOutline },
] as const;

export function SystemStatusPage() {
  const health = useApi(useCallback(() => getHealth(), []));
  const { publicModelUploadAllowed, setPublicModelUploadAllowed } = useDashboardState();
  const [coldStart, setColdStart] = useState(false);
  const [endpoint, setEndpoint] = useState(playgroundEndpoints[0].path);
  const [method, setMethod] = useState(playgroundEndpoints[0].method);
  const [body, setBody] = useState("{}");
  const [playgroundResult, setPlaygroundResult] = useState<ApiResult<unknown> | null>(null);
  const [playgroundError, setPlaygroundError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!health.loading) return undefined;
    const timer = window.setTimeout(() => setColdStart(true), 4_000);
    return () => window.clearTimeout(timer);
  }, [health.loading]);

  const runPlayground = async () => {
    setPlaygroundError(null);
    let parsedBody: unknown;
    try {
      parsedBody = method === "GET" ? undefined : JSON.parse(body);
    } catch {
      setPlaygroundError("Invalid JSON body. Fix the syntax before submitting.");
      return;
    }

    setPlaygroundResult(await requestApi(endpoint, method, parsedBody));
  };

  const responseText = useMemo(() => {
    if (!playgroundResult) return "Select the endpoint and click Send request.";
    return JSON.stringify(playgroundResult.ok ? playgroundResult.data : playgroundResult.error, null, 2);
  }, [playgroundResult]);

  const copyResponse = async () => {
    await navigator.clipboard?.writeText(responseText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  const isMock = health.isMock || playgroundResult?.source === "mock";

  return (
    <div className={styles.stack}>
      <PageHeader eyebrow="SYSTEM" title="System status" description="Check the FastAPI connection and submit a controlled test request." isMock={isMock} />

      {health.loading ? <LoadingSkeleton label={coldStart ? "Waking up the server..." : "Loading the backend state..."} /> : null}
      {coldStart && health.loading ? <div className={styles.notice} role="status"><IoTimeOutline aria-hidden="true" />I'm waking up the server... cold start has not exceeded 8 seconds of waiting time.</div> : null}
      {health.error ? <ErrorState error={health.error} onRetry={health.retry} /> : null}
      {!health.loading && !health.error && !health.data ? <div className={styles.sectionCard}>There's no health data yet.</div> : null}

      {health.data ? (
        <section className={styles.healthGrid} aria-label="Detailed status of the system">
          {healthFields.map(({ key, label, icon: Icon }) => (
            <article className={styles.sectionCard} key={key}>
              <div className={styles.sectionHeader}>
                <span className={styles.fieldLabel}>{label}</span>
                <Icon size={18} aria-hidden="true" />
              </div>
              <strong className={styles.statusValue}>{health.data?.[key] || "Unavailable"}</strong>
              <span className={styles.statusSubvalue}>{health.data?.service || "Unavailable"}</span>
            </article>
          ))}
        </section>
      ) : null}

      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div><h2>Smoke Test</h2><p>Run inference 1 sample image to see logits, probabilities and processing time.</p></div>
          <Button variant="secondary" disabled title="Contract doesn't have an endpoint smoke test yet."><IoCodeSlashOutline aria-hidden="true" />Run the Smoke Test.</Button>
        </div>
        <div className={styles.lockedNote}>The button is locked because FastAPI has not yet announced the endpoint smoke test.</div>
      </section>

      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div><h2>API playground</h2><p>Send the request to the endpoints in the contract and see the raw response.</p></div>
          <IoCodeSlashOutline size={20} aria-hidden="true" />
        </div>
        <div className={styles.playgroundGrid}>
          <div className={styles.formGrid}>
            <div className={styles.field}><label htmlFor="playground-endpoint">Endpoint</label><select id="playground-endpoint" value={endpoint} onChange={(event) => { setEndpoint(event.target.value); setMethod(playgroundEndpoints.find((item) => item.path === event.target.value)?.method ?? "GET"); }}><option value="/health">GET /health</option><option value="/api/models">GET /api/models</option><option value="/api/datasets">GET /api/datasets</option><option value="/api/hunts">GET /api/hunts</option></select></div>
            <div className={styles.field}><label htmlFor="playground-method">Method</label><select id="playground-method" value={method} onChange={(event) => setMethod(event.target.value)}><option>GET</option><option>POST</option></select></div>
            <div className={styles.field}><label htmlFor="playground-body">JSON body</label><textarea id="playground-body" value={body} onChange={(event) => setBody(event.target.value)} disabled={method === "GET"} /></div>
            {playgroundError ? <div className={styles.inlineError} role="alert">{playgroundError}</div> : null}
            <div className={styles.playgroundActions}><Button onClick={runPlayground} startIcon={<IoCodeSlashOutline aria-hidden="true" />}>Send request</Button></div>
          </div>
          <div className={styles.playgroundResponse} aria-live="polite">
            {playgroundResult ? <div className={styles.responseMeta}><span>The status code: {playgroundResult.meta?.status ?? "Unavailable"}</span><span>The time: {playgroundResult.meta?.durationMs ?? "Unavailable"} ms</span><span>The source: {playgroundResult.source === "mock" ? "Sample data" : "Backend"}</span></div> : null}
            <pre className={styles.codeBlock}>{responseText}</pre>
            <div className={styles.inlineActions}><Button variant="secondary" size="sm" onClick={copyResponse} startIcon={<IoCopyOutline aria-hidden="true" />}>{copied ? "Copied" : "Copy the code"}</Button></div>
          </div>
        </div>
      </section>

      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}><div><h2>Feature flag</h2><p>This setting is only stored on the client side until the backend has the corresponding contract.</p></div></div>
        <div className={styles.flagRow}>
          <div><strong>Allow public model uploads</strong><span>Default shutdown to avoid receiving unknown source bundles.</span></div>
          <button className={`${styles.switch} ${publicModelUploadAllowed ? styles.switchOn : ""}`} type="button" role="switch" aria-checked={publicModelUploadAllowed} aria-label="Allow public model uploads" onClick={() => setPublicModelUploadAllowed(!publicModelUploadAllowed)} />
        </div>
        <div className={styles.notice}><IoCloudOutline aria-hidden="true" />The flag is currently only saved in the browser; the backend does not provide an endpoint or policy to confirm this flag.</div>
      </section>
    </div>
  );
}
