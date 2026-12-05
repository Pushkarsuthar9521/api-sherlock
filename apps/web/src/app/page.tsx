"use client";

import { useState } from "react";
import type { AnalyzeResponse } from "@api-sherlock/shared";
import { InputPanel } from "../components/InputPanel";
import { ResultView } from "../components/ResultView";
import { analyzeInput } from "../lib/api";
import styles from "./page.module.css";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "result"; result: AnalyzeResponse };

export default function Page() {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function run(input: string) {
    setState({ kind: "loading" });
    try {
      setState({ kind: "result", result: await analyzeInput(input) });
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : "Something went wrong." });
    }
  }

  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <h1>API Sherlock</h1>
        <p>Paste a failed cURL command and/or the API response. Get the likely cause, a corrected cURL and test cases.</p>
      </header>
      <InputPanel onSubmit={run} loading={state.kind === "loading"} />
      {state.kind === "loading" && (
        <p className={styles.status} role="status">
          Analyzing…
        </p>
      )}
      {state.kind === "error" && (
        <p className={styles.error} role="alert">
          {state.message}
        </p>
      )}
      {state.kind === "result" && (
        <section className={styles.results}>
          <ResultView result={state.result} />
        </section>
      )}
    </main>
  );
}
