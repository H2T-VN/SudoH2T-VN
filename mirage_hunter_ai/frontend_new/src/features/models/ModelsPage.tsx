import { useState, type FormEvent } from "react";
import { Badge, type BadgeTone } from "../../components/Badge/Badge";
import { Button } from "../../components/Button/Button";
import { Card } from "../../components/Card/Card";
import { PageFrame } from "../../components/PageFrame/PageFrame";
import { PageHeader } from "../../components/PageHeader/PageHeader";
import { mockModels } from "../../shared/mockData";
import type { ModelRecord } from "../../shared/types";
import { IoCheckmarkCircleOutline, IoClose, IoCloudUploadOutline, IoFilterOutline, IoOpenOutline } from "react-icons/io5";
import styles from "./models.module.css";

const statusMeta: Record<ModelRecord["status"], { label: string; tone: BadgeTone }> = { ready: { label: "Ready", tone: "success" }, warning: { label: "Review needed", tone: "warning" }, draft: { label: "Draft", tone: "neutral" } };

export function ModelsPage() {
  const [selectedId, setSelectedId] = useState(mockModels[0].id);
  const [showForm, setShowForm] = useState(false);
  const [fileName, setFileName] = useState("");
  const [modelName, setModelName] = useState("");
  const [message, setMessage] = useState("");
  const selected = mockModels.find((model) => model.id === selectedId) ?? mockModels[0];

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!fileName || !modelName.trim()) {
      setMessage("Choose an ONNX file and enter a model name.");
      return;
    }
    setMessage("Saved the demo draft. This screen has not uploaded or validated an ONNX file.");
  };

  return <PageFrame><div className={styles.stack}>
    <PageHeader eyebrow="MODEL REGISTRY" title="Models" description="Modeling, metadata and label mapping." action={<Button onClick={() => { setShowForm((current) => !current); setMessage(""); }} startIcon={<IoCloudUploadOutline aria-hidden="true" />}>{showForm ? "Close" : "Add model"}</Button>} />
    <div className={styles.demoStrip}><span><strong>Demo</strong> · Upload ONNX and validation will connect to the next backend.</span><Badge tone="warning">DEMO ONLY</Badge></div>
    <div className={styles.layout}>
      <section className={styles.modelList}><div className={styles.sectionHeading}><div><h2>Registered models</h2><p>{mockModels.length} models trong workspace</p></div><button className={styles.filterButton}><IoFilterOutline aria-hidden="true" />Filter</button></div>{mockModels.map((model) => <button className={`${styles.modelItem} ${selected.id === model.id ? styles.selected : ""}`} key={model.id} onClick={() => setSelectedId(model.id)}><span className={`${styles.modelLogo} ${styles[`model-${model.name[0].toLowerCase()}`]}`}>{model.name[0]}</span><span className={styles.modelCopy}><strong>{model.name}</strong><small>{model.framework} · {model.version}</small></span><Badge tone={statusMeta[model.status].tone} dot>{statusMeta[model.status].label}</Badge><IoOpenOutline aria-hidden="true" /></button>)}</section>
      <Card><div className={styles.detailTop}><div className={styles.titleLine}><span className={`${styles.modelLogo} ${styles[`model-${selected.name[0].toLowerCase()}`]}`}>{selected.name[0]}</span><div><h2>{selected.name}</h2><p>{selected.description}</p></div></div><Badge tone={statusMeta[selected.status].tone} dot>{statusMeta[selected.status].label}</Badge></div><div className={styles.stats}><div><span>Version</span><strong>{selected.version}</strong></div><div><span>Framework</span><strong>{selected.framework}</strong></div><div><span>Latency <small>(demo)</small></span><strong>{selected.latency}</strong></div></div><DetailSection title="INPUT CONTRACT"><div className={styles.detailGrid}><div><span>Input shape</span><code>{selected.inputShape}</code></div><div><span>Dtype</span><code>{selected.dtype}</code></div><div className={styles.wide}><span>Preprocessing</span><code>{selected.preprocessing}</code></div></div></DetailSection><DetailSection title="OUTPUT CONTRACT"><div className={styles.detailGrid}><div className={styles.wide}><span>Class mapping</span><div className={styles.tags}>{selected.classes.map((item) => <span key={item}>{item}</span>)}</div></div><div className={styles.wide}><span>Output schema</span><code>{selected.outputSchema}</code></div></div></DetailSection><div className={styles.detailFooter}><span><IoCheckmarkCircleOutline aria-hidden="true" />Metadata snapshot available</span><button className={styles.textButton}>View raw JSON <IoOpenOutline aria-hidden="true" /></button></div></Card>
    </div>
    {showForm ? <Card><div className={styles.formHeading}><div><p className={styles.eyebrow}>REGISTER MODEL</p><h2>Add an ONNX model</h2><p>This prototype saves a local draft only.</p></div><button className={styles.iconButton} onClick={() => setShowForm(false)} aria-label="Close"><IoClose aria-hidden="true" /></button></div><form className={styles.formGrid} onSubmit={handleSubmit}><label><span>Model name *</span><input value={modelName} onChange={(event) => setModelName(event.target.value)} placeholder="For example, the small-sized ViT" /></label><label><span>ONNX file *</span><input type="file" accept=".onnx" onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")} /><small>{fileName || "Not selected"}</small></label><label><span>Input shape *</span><input placeholder="[1, 3, 224, 224]" /></label><label><span>Dtype *</span><select defaultValue="float32"><option>float32</option><option>float16</option><option>uint8</option></select></label><label><span>Preprocessing</span><input placeholder="Resize · Normalize · RGB" /></label><label><span>Class mapping (JSON)</span><input placeholder='["cat", "dog"]' /></label><div className={styles.formActions}><Button type="submit" startIcon={<IoCheckmarkCircleOutline aria-hidden="true" />}>Save the model draft</Button>{message ? <p className={message.startsWith("Saved") ? styles.success : styles.error}>{message}</p> : null}</div></form></Card> : null}
  </div></PageFrame>;
}

function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className={styles.detailSection}><p className={styles.eyebrow}>{title}</p>{children}</div>;
}
