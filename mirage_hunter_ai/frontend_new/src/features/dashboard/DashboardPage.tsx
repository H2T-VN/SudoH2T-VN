import { useNavigate } from "react-router-dom";
import { Badge, type BadgeTone } from "../../components/Badge/Badge";
import { Button } from "../../components/Button/Button";
import { Card } from "../../components/Card/Card";
import { ChartCard, Sparkline } from "../../components/Charts/Charts";
import { PageFrame } from "../../components/PageFrame/PageFrame";
import { PageHeader } from "../../components/PageHeader/PageHeader";
import { getDataset, getModel, mockDatasets, mockFailures, mockHunts, mockModels } from "../../shared/mockData";
import type { HuntStatus } from "../../shared/types";
import { IoAlertCircleOutline, IoArrowForward, IoCubeOutline, IoLayersOutline, IoLocateOutline, IoSparklesOutline, IoTrendingUpOutline } from "react-icons/io5";
import styles from "./dashboard.module.css";

const statusLabel: Record<HuntStatus, string> = { queued: "Queued", running: "Running", completed: "Completed", failed: "Failed", cancelled: "Cancelled" };
const statusTone = (status: HuntStatus): BadgeTone => status === "completed" ? "success" : status === "running" ? "info" : status === "failed" ? "danger" : "warning";

function MetricCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return <Card className={styles.metric}><div className={styles.metricHead}><span className={styles.metricIcon}>{icon}</span><span>{label}</span></div><strong className={styles.metricValue}>{value}</strong><div className={styles.metricFoot}><IoTrendingUpOutline aria-hidden="true" />Sample data</div></Card>;
}

export function DashboardPage() {
  const navigate = useNavigate();
  const chartValues = mockHunts.map((hunt) => hunt.confirmedFailures);

  return <PageFrame><div className={styles.stack}>
    <PageHeader eyebrow="WORKSPACE" title="Dashboard" description="Monitor resources and Hunt sessions in the workspace." action={<Button endIcon={<IoArrowForward aria-hidden="true" />} onClick={() => navigate("/dashboard/hunt")}>Create hunt</Button>} />
    <div className={styles.demoStrip}><IoSparklesOutline aria-hidden="true" /><span><strong>Sample data</strong> · The figures illustrate only the interface structure.</span><Badge tone="warning">SIMULATION</Badge></div>
    <div className={styles.metricsGrid}>
      <MetricCard label="Models" value={String(mockModels.length).padStart(2, "0")} icon={<IoCubeOutline aria-hidden="true" />} />
      <MetricCard label="Datasets" value={String(mockDatasets.length).padStart(2, "0")} icon={<IoLayersOutline aria-hidden="true" />} />
      <MetricCard label="Hunt sessions" value={String(mockHunts.length).padStart(2, "0")} icon={<IoLocateOutline aria-hidden="true" />} />
      <MetricCard label="Confirmed failures" value={String(mockFailures.filter((failure) => failure.state === "confirmed_failure").length).padStart(2, "0")} icon={<IoAlertCircleOutline aria-hidden="true" />} />
    </div>
    <ChartCard title="Failure count by Hunt" subtitle="Confirmed failures · sample data" action={<Badge tone="warning">SIMULATION</Badge>}><div className={styles.chart}><div className={styles.legend}><span><i className={styles.legendTeal} />Confirmed failures</span><span>Sample session</span></div><Sparkline values={chartValues} height={190} /><div className={styles.axis}>{mockHunts.map((hunt) => <span key={hunt.id}>{hunt.id}</span>)}</div></div></ChartCard>
    <Card className={styles.tableCard}><div className={styles.cardHeading}><div><h2>Recent hunts</h2><p>New sessions in the workspace.</p></div></div><div className={styles.tableWrap}><table><thead><tr><th>Session</th><th>Model / Dataset</th><th>Strategy</th><th>Progress</th><th>Status</th><th /></tr></thead><tbody>{mockHunts.map((hunt) => <tr key={hunt.id}><td><button className={styles.tableLink} onClick={() => navigate(`/dashboard/monitor?run_id=${encodeURIComponent(hunt.id)}`)}><strong>{hunt.name}</strong><small>{hunt.id} · {hunt.createdAt}</small></button></td><td>{getModel(hunt.modelId).name}<small>{getDataset(hunt.datasetId).name}</small></td><td>{hunt.strategy}</td><td><div className={styles.progressCell}><span><i style={{ width: `${hunt.progress}%` }} /></span><small>{hunt.progress}%</small></div></td><td><Badge tone={statusTone(hunt.status)} dot>{statusLabel[hunt.status]}</Badge></td><td><button className={styles.iconButton} onClick={() => navigate(`/dashboard/monitor?run_id=${encodeURIComponent(hunt.id)}`)} aria-label="Open hunt"><IoArrowForward aria-hidden="true" /></button></td></tr>)}</tbody></table></div></Card>
  </div></PageFrame>;
}
