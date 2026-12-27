"use client";
export default function Failure({ reset }: { reset: () => void }) {
  return (
    <main className="auth">
      <div className="auth-card stack">
        <h1>500</h1>
        <p>Не удалось загрузить страницу.</p>
        <button className="btn primary" onClick={reset}>
          Повторить
        </button>
      </div>
    </main>
  );
}
