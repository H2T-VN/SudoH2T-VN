import { useState } from "react";
import { Badge } from "../../components/Badge/Badge";
import { Button } from "../../components/Button/Button";
import { Card } from "../../components/Card/Card";
import { PageFrame } from "../../components/PageFrame/PageFrame";
import { PageHeader } from "../../components/PageHeader/PageHeader";
import { IoCheckmarkCircleOutline, IoCloudOutline, IoNotificationsOutline } from "react-icons/io5";
import styles from "./settings.module.css";

export function SettingsPage() {
  const [notifications, setNotifications] = useState(true);
  const [refresh, setRefresh] = useState(false);
  const [density, setDensity] = useState("comfortable");
  const [saved, setSaved] = useState(false);
  return <PageFrame><div className={styles.stack}><PageHeader eyebrow="WORKSPACE SETTINGS" title="Settings" description="Adjust the demo workplace experience." /><div className={styles.notice}><IoCloudOutline aria-hidden="true" /><span><strong>Demo workspace</strong> · Options are currently only saved in this browser session.</span><Badge tone="warning">LOCAL</Badge></div><Card><div className={styles.cardHeading}><div><h2>Notifications</h2><p>Select the type of update you want to receive in the interface.</p></div><IoNotificationsOutline aria-hidden="true" /></div><SettingToggle label="Hunt operation" hint="Displays when the mock hunt is complete or stopped." checked={notifications} onChange={setNotifications} /><SettingToggle label="Auto-refresh dashboard" hint="Use the new mock data when you reopen the page." checked={refresh} onChange={setRefresh} /></Card><Card><div className={styles.cardHeading}><div><h2>Show</h2><p>Keep the typography and spacing pace to the Mirage Hunter AI design.</p></div></div><label className={styles.selectField}><span>Content density</span><select value={density} onChange={(event) => setDensity(event.target.value)}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label></Card><div className={styles.actions}><Button onClick={() => setSaved(true)} startIcon={<IoCheckmarkCircleOutline aria-hidden="true" />}>Save the settings</Button>{saved ? <span>Saved in the current session.</span> : null}</div></div></PageFrame>;
}

function SettingToggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className={styles.toggleRow}><span><strong>{label}</strong><small>{hint}</small></span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><i aria-hidden="true"><b /></i></label>; }
