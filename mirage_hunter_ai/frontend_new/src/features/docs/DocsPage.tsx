import { Card } from "../../components/Card/Card";
import { PageFrame } from "../../components/PageFrame/PageFrame";
import { PageHeader } from "../../components/PageHeader/PageHeader";
import { IoCodeSlashOutline, IoLayersOutline, IoRocketOutline } from "react-icons/io5";
import styles from "./docs.module.css";

const sections = [{ title: "Model registry", copy: "Register the ONNX model, save metadata and check the input/output contract before creating Hunt.", icon: <IoCodeSlashOutline aria-hidden="true" /> }, { title: "Dataset", copy: "Download the image with labels.csv to create the baseline with the label and reset the false prediction cases.", icon: <IoLayersOutline aria-hidden="true" /> }, { title: "Hunt workflow", copy: "Select strategy, transform space, query budget and seed; then verify candidate with evidence.", icon: <IoRocketOutline aria-hidden="true" /> }];

export function DocsPage() {
  return <PageFrame><div id="docs" className={styles.stack}><PageHeader eyebrow="DOCS & API" title="Docs" description="A quick guide to workflow robustness testing by Mirage Hunter AI." /><div className={styles.grid}>{sections.map((section) => <Card key={section.title}><span className={styles.icon}>{section.icon}</span><h2>{section.title}</h2><p>{section.copy}</p><a href="#docs">Read the instructions <span aria-hidden="true">→</span></a></Card>)}</div><Card className={styles.protocol}><p className={styles.eyebrow}>DEMO CONTRACT</p><h2>Not pretending to have any real inference.</h2><p>The data in the current workspace is demo data to illustrate the UI and workflow. When the backend execution is ready, the services/APIs will be connected to these same contracts.</p></Card></div></PageFrame>;
}
