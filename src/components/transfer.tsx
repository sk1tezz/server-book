"use client";
import { ru } from "../messages/ru";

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
      <Heading title={ru.data} desc={ru.dataHelp} />
      <div className="pair">
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            void run(async () => {
              await api("data/export", Object.fromEntries(new FormData(f)));
              f.reset();
            }, ru.exported);
          }}
        >
          <h2>{ru.exportTitle}</h2>
          <p>{ru.exportHelp}</p>
          <Field
            label={ru.passphrase}
            name="passphrase"
            type="password"
            minLength={8}
            maxLength={128}
            hint={ru.phraseLength}
          />
          <Field
            label={ru.repeatPhrase}
            type="password"
            name="passphraseConfirm"
          />
          <Button>{ru.downloadJSON}</Button>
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
          <h2>{ru.importTitle}</h2>
          <label
            className="dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files[0]);
            }}
          >
            {file?.name || ru.dropFile}
            <input
              type="file"
              className="sr-only"
              accept="application/json"
              onChange={(e) => pick(e.target.files?.[0])}
            />
          </label>
          <Field
            label={ru.passphrase}
            name="passphrase"
            type="password"
            minLength={8}
            maxLength={128}
            onChange={() => view(undefined)}
          />
          <Button disabled={!file} className="btn">
            {busy ? ru.wait : ru.previewFile}
          </Button>
          {preview && (
            <>
              <h3>{ru.preview}</h3>
              <p>
                {ru.newFolders}
                {preview.folders.new}
                {ru.oldFolders} {preview.folders.existing}
                {ru.newTags} {preview.tags.new}
                {ru.oldTags}
                {preview.tags.existing}
                {ru.newServers} {preview.servers.new}
                {ru.conflictCount} {preview.servers.conflicts}.
              </p>
              {preview.conflicts.map((v, i) => (
                <p className="secondary" key={i}>
                  {v.name} → {v.existingName}
                </p>
              ))}
              <select
                aria-label={ru.conflicts}
                value={mode}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="skip">{ru.skip}</option>
                <option value="update">{ru.update}</option>
              </select>
              <Button
                type="button"
                onClick={() =>
                  mode === "update"
                    ? ask(ru.importQuestion, ru.overwrite, commit)
                    : run(commit)
                }
              >
                {ru.importButton}
              </Button>
            </>
          )}
          {summary && (
            <p className="alert success">
              {ru.added}
              {summary.added}
              {ru.updated} {summary.updated}
              {ru.skipped} {summary.skipped}
            </p>
          )}
        </form>
      </div>
    </>
  );
}
