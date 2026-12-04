import { useCallback, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { IoAlertCircleOutline, IoCloudUploadOutline, IoLayersOutline } from "react-icons/io5";

import { Badge } from "../../../components/Badge/Badge";
import { Button } from "../../../components/Button/Button";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { PageHeader } from "../components/PageHeader";
import { useApi } from "../hooks/useApi";
import { useDashboardState } from "../hooks/useDashboardState";
import { mockValidationRules } from "../mocks/data";
import { createDataset, getDatasets } from "../services/api";
import type { DatasetRecord } from "../services/types";
import styles from "./dashboardPages.module.css";

function getFilesFromEvent(event: DragEvent<HTMLLabelElement>): File[] {
  event.preventDefault();
  return Array.from(event.dataTransfer.files);
}

export function DatasetsPage() {
  const datasets = useApi(useCallback(() => getDatasets(), []));
  const { selectedDatasetId, setSelectedDatasetId } = useDashboardState();
  const fileInput = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadIssues, setUploadIssues] = useState<string[]>([]);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const selectedDataset = datasets.data?.find((dataset) => dataset.id === selectedDatasetId);
  const imageFiles = useMemo(() => files.filter((file) => file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp)$/i.test(file.name)), [files]);
  const csvFile = files.find((file) => file.name.toLowerCase().endsWith(".csv"));

  const updateFiles = (nextFiles: File[]) => {
    setFiles(nextFiles);
    setUploadError(null);
    setUploadIssues([]);
    setUploadNotice(null);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => updateFiles(Array.from(event.target.files ?? []));
  const handleDrop = (event: DragEvent<HTMLLabelElement>) => updateFiles(getFilesFromEvent(event));

  const handleUpload = async () => {
    if (!csvFile || !imageFiles.length) {
      setUploadError("Lack of files to download the dataset: need a labels.csv and at least one photo in the same bundle.");
      return;
    }

    const validationIssues = await validateBundle(csvFile, imageFiles, files.filter((file) => file !== csvFile && !imageFiles.includes(file)));
    if (validationIssues.length) {
      setUploadIssues(validationIssues);
      setUploadError("The bundle is invalid, so check the lines below and try again.");
      return;
    }

    const formData = new FormData();
    formData.append("labels", csvFile);
    imageFiles.forEach((file) => formData.append("images", file));
    setUploading(true);
    setUploadError(null);
    const result = await createDataset(formData);
    setUploading(false);

    if (!result.ok) {
      setUploadError(`${result.error?.message ?? "The backend does not receive the dataset."} ${result.error?.hint ?? ""}`.trim());
      return;
    }

    if (result.data) setSelectedDatasetId(result.data.id);
    setUploadNotice(result.source === "mock" ? "Bundles are only simulated in the client; no datasets are saved to the backend." : "Backend has received the bundle dataset.");
  };

  return (
    <div className={styles.stack}>
      <PageHeader eyebrow="TEST SETUP" title="Test data" description="Select a demo dataset or prepare labels.csv and photos for a replicable trial." isMock={datasets.isMock} />

      <div className={styles.notice} role="alert"><IoAlertCircleOutline aria-hidden="true" /><span><strong>No train data is used to report test results.</strong> The dataset must be separated from the data used to train the model.</span></div>

      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}><div><h2>Upload dataset</h2><p>Drag the labels.csv and photo folder down to the bottom.</p></div><IoCloudUploadOutline size={21} aria-hidden="true" /></div>
        <label className={styles.dropzone} htmlFor="dataset-files" onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
          <input id="dataset-files" ref={fileInput} type="file" accept=".csv,image/*" multiple onChange={handleFileChange} />
          <strong>{files.length ? `${files.length} file selected` : "Select or drag and drop files here."}</strong>
          <span>It needs at least one labels.csv and one photo.</span>
        </label>
        {files.length ? <p className={styles.muted}>CSV: {csvFile?.name ?? "Unavailable"} · Image: {imageFiles.length}</p> : null}
        {uploadError ? <div className={styles.inlineError} role="alert">{uploadError}</div> : null}
        {uploadIssues.length ? <ul className={styles.validationList}>{uploadIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : null}
        {uploadNotice ? <div className={styles.notice} role="status">{uploadNotice}</div> : null}
        <div className={styles.cardActions}><Button onClick={handleUpload} disabled={uploading}>{uploading ? "Loading up..." : "Upload dataset"}</Button><Button variant="secondary" onClick={() => fileInput.current?.click()}>Select the file</Button></div>
      </section>

      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}><div><h2>Available dataset</h2><p>Select a dataset to use in Hunt configuration.</p></div></div>
        {datasets.loading ? <LoadingSkeleton label="Loading datasets…" /> : null}
        {datasets.error ? <ErrorState error={datasets.error} onRetry={datasets.retry} /> : null}
        {!datasets.loading && !datasets.error && !datasets.data?.length ? <EmptyState title="No data set yet" description="The backend has not returned any datasets. You can prepare a bundle for upload." action={<Button onClick={() => fileInput.current?.click()}>Select the dataset</Button>} /> : null}
        {!datasets.loading && !datasets.error && datasets.data?.length ? (
          <div className={styles.datasetGrid}>
            {datasets.data.map((dataset) => (
              <button className={`${styles.datasetCard} ${selectedDatasetId === dataset.id ? styles.datasetCardSelected : ""}`} key={dataset.id} type="button" onClick={() => setSelectedDatasetId(dataset.id)} aria-pressed={selectedDatasetId === dataset.id}>
                <div className={styles.datasetCardHeader}><span className={styles.modelMark} aria-hidden="true"><IoLayersOutline size={19} /></span><Badge tone={dataset.source === "demo" ? "purple" : "success"}>{dataset.source === "demo" ? "Demo" : "Loaded"}</Badge></div>
                <div><h2>{dataset.name}</h2><p>{dataset.format} · {dataset.updated_at || "There's no time yet."}</p></div>
                <div className={styles.metaGrid}><div><span>Images</span><strong>{dataset.image_count ?? "Not measured"}</strong></div><div><span>Classes</span><strong>{dataset.class_count ?? "Not measured"}</strong></div><div><span>The mark</span><strong>{dataset.classes.length || "Unavailable"}</strong></div><div><span>Status</span><strong>{dataset.validation_issues.length ? "Review needed" : "Ready"}</strong></div></div>
                <div className={styles.previewGrid}>{dataset.preview_images.slice(0, 3).map((src, index) => <img key={`${src}-${index}`} src={src} alt={`Preview image ${index + 1} of ${dataset.name}`} loading="lazy" />)}</div>
                {dataset.validation_issues.length ? <ul className={styles.validationList}>{dataset.validation_issues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : null}
                {selectedDatasetId === dataset.id ? <span className={styles.selectedMarker}>Selected for the hunt</span> : null}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {selectedDataset ? <section className={styles.sectionCard} aria-labelledby="distribution-title"><div className={styles.sectionHeader}><div><h2 id="distribution-title">Distribution of classes</h2><p>The chart describes the number of images by label of the dataset being selected.</p></div></div><DistributionChart dataset={selectedDataset} /></section> : null}
    </div>
  );
}

async function validateBundle(csvFile: File, imageFiles: File[], unsupportedFiles: File[]): Promise<string[]> {
  const issues: string[] = unsupportedFiles.map((file) => `Damaged or unsupported: ${file.name}Only accept images in JPG, PNG or WebP format.`);
  const imageNames = new Set(imageFiles.map((file) => file.name.toLowerCase()));
  issues.push(...imageFiles.filter((file) => file.size === 0).map((file) => `Unreadable image: ${file.name} is 0 bytes.`));

  const text = await csvFile.text();
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return [...issues, "CSV line 1: labels.csv needs to have a header and at least one data line."];

  const header = parseCsvLine(lines[0]).map((cell) => cell.toLowerCase());
  const imageIndex = header.findIndex((cell) => cell.includes("image") || cell.includes("file") || cell.includes("path"));
  const labelIndex = header.findIndex((cell) => cell.includes("label") || cell.includes("class"));
  if (imageIndex < 0) issues.push("CSV line 1: missing the image/file/path column to match the image.");
  if (labelIndex < 0) issues.push("CSV line 1: lacks the label/class column to match the label map.");
  if (imageIndex < 0 || labelIndex < 0) return issues;

  const counts = new Map<string, number>();
  lines.slice(1).forEach((line, index) => {
    const rowNumber = index + 2;
    const cells = parseCsvLine(line);
    const imageName = cells[imageIndex]?.trim() ?? "";
    const label = cells[labelIndex]?.trim() ?? "";
    if (!imageName) issues.push(`CSV line ${rowNumber}: missing image filename.`);
    else if (![...imageNames].some((name) => name === imageName.toLowerCase() || name.endsWith(`/${imageName.toLowerCase()}`))) issues.push(`CSV line ${rowNumber}: missing image "${imageName}" trong bundle.`);
    if (!label) issues.push(`CSV line ${rowNumber}: label not in the label map.`);
    else counts.set(label, (counts.get(label) ?? 0) + 1);
  });

  const countValues = [...counts.values()];
  if (countValues.length > 1) {
    const min = Math.min(...countValues);
    const max = Math.max(...countValues);
    if (min > 0 && max / min > mockValidationRules.maxClassRatio) issues.push(`Class: The largest class has the largest proportion ${mockValidationRules.maxClassRatio} times the smallest class. Check sampling before running the hunt.`);
  }

  return issues;
}

function parseCsvLine(line: string): string[] {
  return line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
}

function DistributionChart({ dataset }: { dataset: DatasetRecord }) {
  const max = Math.max(...dataset.distribution.map((item) => item.count), 0);
  const chartWidth = 720;
  const rowHeight = 28;
  const chartHeight = Math.max(120, dataset.distribution.length * rowHeight + 24);

  if (!dataset.distribution.length || max === 0) {
    return <p className={styles.muted}>Class distribution is not measured.</p>;
  }

  return (
    <div>
      <svg className={styles.chartSvg} viewBox={`0 0 ${chartWidth} ${chartHeight}`} role="img" aria-labelledby="distribution-chart-title distribution-chart-desc">
        <title id="distribution-chart-title">Distribution of class {dataset.name}</title>
        <desc id="distribution-chart-desc">Each bar represents the number of images by label; the table below provides the same text-form data.</desc>
        {dataset.distribution.map((item, index) => { const y = 18 + index * rowHeight; const width = 420 * item.count / max; return <g key={item.label}><text x="0" y={y + 12} fill="var(--color-muted)" fontSize="12">{item.label}</text><rect x="180" y={y} width="420" height="14" rx="7" fill="var(--color-surface-muted)" /><rect x="180" y={y} width={width} height="14" rx="7" fill="var(--color-accent)" /><text x="616" y={y + 12} fill="var(--color-ink)" fontSize="12">{item.count}</text></g>; })}
      </svg>
      <div className={styles.dataTableWrap}><table className={styles.dataTable}><caption className={styles.srOnly}>Class distribution chart</caption><thead><tr><th>The mark</th><th>Images</th></tr></thead><tbody>{dataset.distribution.map((item) => <tr key={item.label}><td>{item.label}</td><td><strong>{item.count}</strong></td></tr>)}</tbody></table></div>
    </div>
  );
}
