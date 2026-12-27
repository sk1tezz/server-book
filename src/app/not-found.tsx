import { ru } from "../messages/ru";
export default function NotFound() {
  return (
    <main className="auth">
      <div className="auth-card stack">
        <h1>404</h1>
        <p>{ru.missing}</p>
        <a className="btn primary" href="/">
          {ru.backToServers}
        </a>
      </div>
    </main>
  );
}
