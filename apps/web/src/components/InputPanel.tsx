"use client";

import { useState } from "react";
import { examples } from "../lib/examples";
import styles from "../app/page.module.css";

type Props = { onSubmit: (input: string) => void; loading: boolean };

export function InputPanel({ onSubmit, loading }: Props) {
  const [text, setText] = useState("");
  const blank = text.trim() === "";

  return (
    <form
      className={styles.panel}
      onSubmit={(e) => {
        e.preventDefault();
        if (!blank && !loading) onSubmit(text);
      }}
    >
      <div className={styles.toolbar}>
        <label>
          Load an example
          <select
            value=""
            onChange={(e) => {
              const ex = examples.find((x) => x.label === e.target.value);
              if (ex) setText(ex.input);
            }}
          >
            <option value="">Choose…</option>
            {examples.map((ex) => (
              <option key={ex.label} value={ex.label}>
                {ex.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <textarea
        className={styles.textarea}
        aria-label="Paste a cURL command and/or the API response"
        placeholder={"curl -X POST https://api.example.com/v1/users -d '{...}'\n\nHTTP/1.1 400 Bad Request\n...paste the response here"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
      />
      <div className={styles.actions}>
        <button className={styles.button} type="submit" disabled={blank || loading}>
          {loading ? "Analyzing…" : "Analyze"}
        </button>
        <span className={styles.hint}>Secrets are hidden before anything is sent to Grok.</span>
      </div>
    </form>
  );
}
