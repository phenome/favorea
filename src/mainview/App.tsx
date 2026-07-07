import { useEffect, useState, type FormEvent } from "react";
import type { AppStatus, NameEntry } from "../shared/rpc";
import { Alert, AlertDescription } from "./components/ui/alert"
import { Badge } from "./components/ui/badge"
import { Button } from "./components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "./components/ui/field"
import { Input } from "./components/ui/input"
import { Label } from "./components/ui/label"
import { Separator } from "./components/ui/separator"
import { cn } from "./lib/utils"
import { request } from "./rpc-client";

type Notice = { text: string; error: boolean } | null;

export function App() {
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [newName, setNewName] = useState("");
  const [editName, setEditName] = useState("");
  const [writerKey, setWriterKey] = useState("");
  const [joinKey, setJoinKey] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request("getStatus", {})
      .then(setStatus)
      .catch((error) => setNotice({ text: error instanceof Error ? error.message : String(error), error: true }));
  }, []);

  async function loadStatus() {
    const next = await request("getStatus", {});
    setStatus(next);
    if (selectedId && !next.names.some((entry) => entry.id === selectedId)) {
      setSelectedId("");
      setEditName("");
    }
  }

  function showMessage(text: string) {
    setNotice({ text, error: false });
  }

  function showError(error: unknown) {
    setNotice({ text: error instanceof Error ? error.message : String(error), error: true });
  }

  function selectName(entry: NameEntry) {
    setSelectedId(entry.id);
    setEditName(entry.name);
  }

  async function submit(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  function handleAddName(event: FormEvent) {
    event.preventDefault();
    submit(async () => {
      const entry = await request("addName", { name: newName });
      setNewName("");
      showMessage(`Added ${entry.name}`);
      await loadStatus();
    });
  }

  function handleRename(event: FormEvent) {
    event.preventDefault();
    submit(async () => {
      if (!selectedId) throw new Error("Select a name first");
      const entry = await request("renameName", { id: selectedId, name: editName });
      showMessage(entry ? `Renamed to ${entry.name}` : "Name not found");
      await loadStatus();
    });
  }

  function handleDelete() {
    submit(async () => {
      if (!selectedId) throw new Error("Select a name first");
      const entry = await request("deleteName", { id: selectedId });
      setSelectedId("");
      setEditName("");
      showMessage(entry ? `Deleted ${entry.name}` : "Name not found");
      await loadStatus();
    });
  }

  function handleAddWriter(event: FormEvent) {
    event.preventDefault();
    submit(async () => {
      const next = await request("addWriter", { key: writerKey });
      setWriterKey("");
      setStatus(next);
      showMessage("Writer added");
    });
  }

  function handleJoinBase(event: FormEvent) {
    event.preventDefault();
    submit(async () => {
      if (!joinKey.trim()) {
        showMessage("Base key is required");
        return;
      }
      const next = await request("joinBase", { baseKey: joinKey });
      setStatus(next);
      setSelectedId("");
      setEditName("");
      setJoinKey("");
      showMessage("Joined shared base");
    });
  }

  function handleRefresh() {
    submit(async () => {
      await loadStatus();
      showMessage("Refreshed");
    });
  }

  function copy(value: string, message: string) {
    submit(async () => {
      if (!navigator.clipboard) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(value);
      showMessage(message);
    });
  }

  return (
    <main className="min-h-screen bg-background p-6 text-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">favorea</h1>
            <p className="text-sm text-muted-foreground">
              Second computer: paste this base key into Join shared base. First computer: add the second computer&apos;s writer key to grant writes.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={handleRefresh} disabled={busy}>
            Refresh
          </Button>
        </header>

        {notice ? (
          <Alert variant={notice.error ? "destructive" : "default"} aria-live="polite">
            <AlertDescription>{notice.text}</AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-2">
                  <CardTitle>Shared state</CardTitle>
                  <CardDescription>Base key joins peers; writer key grants writes after another writer adds it.</CardDescription>
                </div>
                <Badge variant={status?.writable ? "default" : "secondary"}>{status?.writable ? "Writable" : "Read-only"}</Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <dl className="grid gap-3 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
                <dt className="text-muted-foreground">DB</dt>
                <dd className="break-all font-mono text-xs">{status?.dbPath ?? "Loading..."}</dd>
                <dt className="text-muted-foreground">Corestore</dt>
                <dd className="break-all font-mono text-xs">{status?.corestorePath ?? "Loading..."}</dd>
                <dt className="text-muted-foreground">Topic</dt>
                <dd className="break-all font-mono text-xs">{status?.topic ?? "Loading..."}</dd>
                <dt className="text-muted-foreground">Peers</dt>
                <dd>{status?.peers ?? "Loading..."}</dd>
                <dt className="text-muted-foreground">Writable</dt>
                <dd>{status?.writable ? "Yes" : "No"}</dd>
                <dt className="text-muted-foreground">Base key</dt>
                <dd className="break-all font-mono text-xs">{status?.baseKey ?? "Loading..."}</dd>
                <dt className="text-muted-foreground">Writer key</dt>
                <dd className="break-all font-mono text-xs">{status?.writerKey ?? "Loading..."}</dd>
              </dl>

              <div className="grid gap-3 sm:grid-cols-2">
                <Button type="button" variant="secondary" onClick={() => copy(status?.baseKey ?? "", "Base key copied")} disabled={busy || !status}>
                  Copy base key
                </Button>
                <Button type="button" variant="secondary" onClick={() => copy(status?.writerKey ?? "", "Writer key copied")} disabled={busy || !status}>
                  Copy writer key
                </Button>
              </div>

              <Separator />

              <form className="flex flex-col gap-3" onSubmit={handleAddWriter}>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="writer-key">Writer key to add</FieldLabel>
                    <Input id="writer-key" value={writerKey} onChange={(event) => setWriterKey(event.target.value)} placeholder="64 hex chars" autoComplete="off" />
                    <FieldDescription>Add another computer&apos;s writer key from that computer.</FieldDescription>
                  </Field>
                </FieldGroup>
                <Button type="submit" disabled={busy}>Add writer</Button>
              </form>

              <form className="flex flex-col gap-3" onSubmit={handleJoinBase}>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="join-base-key">Join shared base</FieldLabel>
                    <Input id="join-base-key" value={joinKey} onChange={(event) => setJoinKey(event.target.value)} placeholder="Paste base key" autoComplete="off" />
                    <FieldDescription>Joining restarts the local shared worker against this base.</FieldDescription>
                  </Field>
                </FieldGroup>
                <Button type="submit" disabled={busy}>Join shared base</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Names</CardTitle>
              <CardDescription>Add, select, rename, or delete shared names.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <form className="flex flex-col gap-3 sm:flex-row" onSubmit={handleAddName}>
                <div className="flex flex-1 flex-col gap-2">
                  <Label htmlFor="new-name">New name</Label>
                  <Input id="new-name" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Name" autoComplete="off" />
                </div>
                <Button className="sm:self-end" type="submit" disabled={busy}>Add</Button>
              </form>

              <div className="flex flex-col gap-2" aria-label="Names">
                {status?.names.length ? (
                  status.names.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={cn(
                        "rounded-md border px-3 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground",
                        selectedId === entry.id && "bg-accent text-accent-foreground"
                      )}
                      onClick={() => selectName(entry)}
                    >
                      <span className="font-medium">{entry.name}</span>
                      <span className="block break-all font-mono text-xs text-muted-foreground">{entry.id}</span>
                    </button>
                  ))
                ) : (
                  <p className="rounded-md border px-3 py-6 text-center text-sm text-muted-foreground">No names yet.</p>
                )}
              </div>

              <form className="flex flex-col gap-3" onSubmit={handleRename}>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="edit-name">Selected name</FieldLabel>
                    <Input id="edit-name" value={editName} onChange={(event) => setEditName(event.target.value)} placeholder="Select a name" autoComplete="off" />
                  </Field>
                </FieldGroup>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Button type="submit" disabled={busy || !selectedId}>Rename selected</Button>
                  <Button type="button" variant="destructive" onClick={handleDelete} disabled={busy || !selectedId}>Delete selected</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
