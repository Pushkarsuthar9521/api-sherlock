import type { Finding } from "@api-sherlock/shared";
import styles from "./result.module.css";

const LABEL = { error: "Error", warning: "Warning", info: "Info" } as const;

export function FindingList({ findings }: { findings: Finding[] }) {
  if (findings.length === 0) return <p className={styles.muted}>No static problems detected.</p>;
  return (
    <ul className={styles.findings}>
      {findings.map((f, i) => (
        <li key={`${f.id}-${i}`} className={styles.finding}>
          <span className={`${styles.badge} ${styles[f.severity]}`}>{LABEL[f.severity]}</span>
          <div>
            <strong>{f.title}</strong>
            <p>{f.detail}</p>
            {f.evidence !== null && <code className={styles.evidence}>{f.evidence}</code>}
          </div>
        </li>
      ))}
    </ul>
  );
}
