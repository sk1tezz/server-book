"use client";
import { ru } from "../messages/ru";

export default function Failure({ reset }: { reset: () => void }) {
  return (
    <main className="auth">
      <div className="auth-card stack">
        <h1>500</h1>
        <p>{ru.pageError}</p>
        <button className="btn primary" onClick={reset}>
          {ru.retry}
        </button>
      </div>
    </main>
  );
}
