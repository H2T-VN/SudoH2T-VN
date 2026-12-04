import { useEffect, useRef, useState } from "react";

import type { HuntLogEntry } from "../services/types";
import styles from "./dashboardComponents.module.css";

export function TerminalLog({ entries }: { entries: HuntLogEntry[] }) {
  const [autoScroll, setAutoScroll] = useState(true);
  const bodyRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (autoScroll && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [autoScroll, entries]);

  return (
    <section className={styles.terminal} aria-label="Progress log">
      <div className={styles.terminalHeader}>
        <span>Terminal log</span>
        <button type="button" onClick={() => setAutoScroll((current) => !current)}>{autoScroll ? "Pause auto-scroll" : "Enable auto-scroll"}</button>
      </div>
      <pre className={styles.terminalBody} ref={bodyRef} aria-live="polite">
        {entries.length ? entries.map((entry) => `[${entry.timestamp}] ${entry.message}`).join("\n") : "No logs from the backend."}
      </pre>
    </section>
  );
}
