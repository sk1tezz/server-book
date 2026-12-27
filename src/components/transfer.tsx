"use client";
import { useState, useRef } from "react";
import { api, Button, Field, Heading, useUI } from "./ui";
type Preview = {
  servers: { new: number; conflicts: number };
  tags: { new: number; existing: number };
  folders: { new: number; existing: number };
  conflicts: { name: string; existingName: string }[];
};
type Summary = { added: number; updated: number; skipped: number };
export function Transfer() {
  const [file, set] = useState<File>(),
    [preview, view] = useState<Preview>(),
    [summary, report] = useState<Summary>(),
    [mode, choose] = useState("skip");
  const form = useRef<HTMLFormElement>(null);
  const { run, ask, refresh, busy } = useUI();
  function pick(f?: File) {
    view(undefined);
    report(undefined);
    set(f);
  }
  async function commit() {
    const data = new FormData(form.current!);
    data.set("file", file!);
    data.set("mode", mode);
    const result = await api<Summary>("data/import/commit", data);
    form.current?.reset();
    pick();
    report(result);
    refresh();
  }
  return (
    <>
      <Heading title="Данные" desc="Экспорт и импорт резервной копии." />
      <div className="pair">
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            void run(async () => {
              await api("data/export", Object.fromEntries(new FormData(f)));
              f.reset();
            }, "Экспорт готов");
          }}
        >
          <h2>Экспорт</h2>
          <p>
            Активные серверы, папки и теги в зашифрованном JSON. Без парольной
            фразы файл нельзя восстановить.
          </p>
          <Field
            label="Парольная фраза"
            name="passphrase"
            type="password"
            minLength={8}
            maxLength={128}
            hint="От 8 до 128 символов"
          />
          <Field
            label="Повторите фразу"
            type="password"
            name="passphraseConfirm"
          />
          <Button>Скачать JSON</Button>
        </form>
        <form
          ref={form}
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            data.set("file", file!);
            void run(async () => {
              const r = await api<Preview>("data/import/preview", data);
              view(r);
            });
          }}
        >
          <h2>Импорт</h2>
          <label
            className="dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files[0]);
            }}
          >
            {file?.name || "Перетащите JSON или выберите файл до 10 МБ"}
            <input
              type="file"
              accept="application/json"
              onChange={(e) => pick(e.target.files?.[0])}
            />
          </label>
          <Field
            label="Парольная фраза"
            name="passphrase"
            type="password"
            minLength={8}
            maxLength={128}
            onChange={() => view(undefined)}
          />
          <Button disabled={!file} className="btn">
            {busy ? "Подождите…" : "Проверить файл"}
          </Button>
          {preview && (
            <>
              <h3>Предпросмотр</h3>
              <p>
                Новых папок — {preview.folders.new}, существующих —{" "}
                {preview.folders.existing}. Новых тегов — {preview.tags.new},
                существующих — {preview.tags.existing}. Новых серверов —{" "}
                {preview.servers.new}, конфликтов — {preview.servers.conflicts}.
              </p>
              {preview.conflicts.map((v, i) => (
                <p className="secondary" key={i}>
                  {v.name} → {v.existingName}
                </p>
              ))}
              <select
                aria-label="Конфликты"
                value={mode}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="skip">Пропустить совпадения</option>
                <option value="update">Обновить совпадения</option>
              </select>
              <Button
                type="button"
                onClick={() =>
                  mode === "update"
                    ? ask(
                        "Импортировать данные?",
                        "Существующие карточки будут перезаписаны, включая пароли.",
                        commit,
                      )
                    : run(commit)
                }
              >
                Импортировать
              </Button>
            </>
          )}
          {summary && (
            <p className="alert success">
              Добавлено {summary.added}, обновлено {summary.updated}, пропущено{" "}
              {summary.skipped}
            </p>
          )}
        </form>
      </div>
    </>
  );
}
