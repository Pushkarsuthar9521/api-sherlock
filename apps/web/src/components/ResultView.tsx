import type { AnalyzeResponse } from "@api-sherlock/shared";
import { CodeBlock } from "./CodeBlock";
import { FindingList } from "./FindingList";
import styles from "./result.module.css";

export function ResultView({ result }: { result: AnalyzeResponse }) {
  const { diagnosis, diagnosisError, findings, redactions } = result;

  return (
    <div className={styles.result}>
      {redactions > 0 && (
        <p className={styles.muted}>{redactions === 1 ? "1 secret was hidden" : `${redactions} secrets were hidden`} before analysis.</p>
      )}

      {diagnosis ? (
        <>
          <section className={styles.card}>
            <h2>Root cause</h2>
            <p className={styles.lead}>{diagnosis.summary}</p>
            <h3>{diagnosis.rootCause.title}</h3>
            <span className={styles.confidence}>
              Confidence: <strong>{diagnosis.rootCause.confidence}</strong>
            </span>
            <p>{diagnosis.rootCause.explanation}</p>
          </section>

          {diagnosis.fixSteps.length > 0 && (
            <section className={styles.card}>
              <h2>How to fix</h2>
              <ol>
                {diagnosis.fixSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </section>
          )}

          {result.correctedCurl && (
            <section className={styles.card}>
              <h2>Corrected cURL</h2>
              <CodeBlock code={result.correctedCurl} label="Corrected cURL" />
            </section>
          )}
        </>
      ) : (
        diagnosisError && (
          <div role="note" className={styles.notice}>
            <strong>AI diagnosis unavailable.</strong> {diagnosisError.message}
          </div>
        )
      )}

      <section className={styles.card}>
        <h2>Findings</h2>
        <FindingList findings={findings} />
      </section>

      {result.testCases.length > 0 && (
        <section className={styles.card}>
          <h2>Test cases</h2>
          {result.testCases.map((tc, i) => (
            <div key={i} className={styles.testCase}>
              <h3>{tc.name}</h3>
              <p>{tc.description}</p>
              <p className={styles.muted}>{`Expected status: ${tc.expectedStatus}`}</p>
              <CodeBlock code={tc.curl} label={`Test case curl: ${tc.name}`} />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
