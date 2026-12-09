import { useQuery } from "@tanstack/react-query";
import { Check, Copy, KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { API_URL } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { apiTokensQuery } from "@/lib/queries";
import { toast } from "@/lib/toast";
import type { ApiToken, CreatedApiToken } from "@/lib/types";
import { useCreateApiToken, useRevokeApiToken } from "@/lib/workspace-mutations";

/**
 * Personal API tokens for MCP clients (C14). A token acts as its owner in every
 * workspace; it works only on the API's /mcp endpoint, which sits next to /api.
 */
const mcpUrl = () => {
  const url = new URL(API_URL, window.location.origin);
  url.pathname = url.pathname.replace(/\/api\/?$/, "") + "/mcp";
  return url.toString();
};

const EXPIRY = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
  { value: "never", label: "Never" },
] as const;
type Expiry = (typeof EXPIRY)[number]["value"];

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function ApiTokensSection({ className }: { className: string }) {
  const tokens = useQuery(apiTokensQuery);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<ApiToken | null>(null);
  const revoke = useRevokeApiToken();
  // Expiry and "last used" are judged against when the page opened.
  const [now] = useState(() => Date.now());

  return (
    <section className={className}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex flex-1 flex-col gap-1">
          <h2 className="m-0 text-md font-semibold">Your tokens</h2>
          <p className="m-0 max-w-[560px] text-sm leading-normal text-muted">
            Connect AI assistants such as Claude Code or Cursor to BestTask over MCP. A token acts as you, with your
            access in every workspace: anything it does shows as done by you.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>New token</Button>
      </div>

      {tokens.isPending ? (
        <LoadingRegion label="tokens" className="flex flex-col gap-2">
          {[0, 1].map((i) => (
            <div key={i} className="flex items-center gap-3 rounded-lg border border-line p-3">
              <Skeleton className="size-8 rounded-lg" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3.5 w-36" />
                <Skeleton className="h-2.5 w-56 max-w-full" />
              </div>
              <Skeleton className="h-8 w-16" />
            </div>
          ))}
        </LoadingRegion>
      ) : tokens.isError ? (
        <p role="alert" className="m-0 text-sm text-danger">
          Couldn’t load your tokens.
        </p>
      ) : tokens.data.length === 0 ? (
        <p className="m-0 text-sm text-muted">No tokens yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y divide-line-soft rounded-lg border border-line p-0">
          {tokens.data.map((token) => (
            <TokenRow key={token.id} token={token} now={now} onRevoke={() => setRevoking(token)} />
          ))}
        </ul>
      )}

      {creating ? <CreateTokenDialog onClose={() => setCreating(false)} /> : null}
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title="Revoke this token?"
        body={
          <>
            Anything using <strong>{revoking?.name}</strong> stops working at once. This can’t be undone.
          </>
        }
        confirmLabel="Revoke token"
        onConfirm={() => {
          if (revoking)
            revoke.mutate(revoking.id, { onSuccess: () => toast(`Revoked “${revoking.name}”`) });
          setRevoking(null);
        }}
      />
    </section>
  );
}

function TokenRow({ token, now, onRevoke }: { token: ApiToken; now: number; onRevoke: () => void }) {
  const expired = token.expiresAt !== null && Date.parse(token.expiresAt) <= now;
  return (
    <li className="flex flex-wrap items-center gap-3 px-3.5 py-3">
      <KeyRound aria-hidden className="size-4 shrink-0 text-muted" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-baseline gap-2">
          <span className="truncate text-sm font-semibold">{token.name}</span>
          <code className="font-mono text-xs text-muted">{token.prefix}…</code>
        </span>
        <span className="text-xs text-muted">
          Created {shortDate(token.createdAt)} ·{" "}
          {token.lastUsedAt ? `Last used ${relativeTime(token.lastUsedAt, now)}` : "Never used"} ·{" "}
          {token.expiresAt === null ? (
            "Never expires"
          ) : expired ? (
            <span className="font-medium text-danger">Expired {shortDate(token.expiresAt)}</span>
          ) : (
            `Expires ${shortDate(token.expiresAt)}`
          )}
        </span>
      </div>
      <Button size="sm" onClick={onRevoke} className="border-[#FCA5A5] text-danger hover:bg-danger-soft">
        Revoke
      </Button>
    </li>
  );
}

function CreateTokenDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateApiToken();
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState<Expiry>("90");
  const [created, setCreated] = useState<CreatedApiToken | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    create.mutate(
      {
        name: name.trim(),
        expiresInDays: expiry === "never" ? null : (Number(expiry) as 30 | 90 | 365),
      },
      { onSuccess: setCreated },
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={created ? "Copy your new token" : "New API token"}
      width="max-w-[560px]"
    >
      {created ? (
        <TokenCreated token={created.token} onDone={onClose} />
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3.5">
          <Field label="Name" hint="Where you’ll use it, such as “Claude Code on my laptop”." error={create.error?.message}>
            <Input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-ink">Expires after</span>
            <Select value={expiry} onValueChange={setExpiry} options={[...EXPIRY]} className="max-w-[220px]" />
          </label>
          <DialogFooter>
            <Button size="lg" onClick={onClose}>
              Cancel
            </Button>
            <Button size="lg" variant="primary" type="submit" disabled={!name.trim() || create.isPending}>
              Create token
            </Button>
          </DialogFooter>
        </form>
      )}
    </Dialog>
  );
}

function TokenCreated({ token, onDone }: { token: string; onDone: () => void }) {
  const url = mcpUrl();
  const claudeCode = `claude mcp add --transport http besttask ${url} --header "Authorization: Bearer ${token}"`;
  const json = JSON.stringify(
    { mcpServers: { besttask: { type: "http", url, headers: { Authorization: `Bearer ${token}` } } } },
    null,
    2,
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-sm leading-normal text-warn-ink">
        Copy it now: you won’t be able to see this token again. Treat it like a password.
      </p>
      <Snippet label="Token" value={token} />
      <Snippet label="Claude Code" value={claudeCode} />
      <Snippet label="Other MCP clients (JSON config)" value={json} multiline />
      <DialogFooter>
        <Button size="lg" variant="primary" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </div>
  );
}

function Snippet({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn’t copy to the clipboard");
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-ink">{label}</span>
      <div className="flex items-start gap-2 rounded-md border border-line bg-lane p-2.5">
        <code
          className={
            "min-w-0 flex-1 font-mono text-xs leading-relaxed text-ink " +
            (multiline ? "whitespace-pre" : "break-all")
          }
          style={multiline ? { overflowX: "auto" } : undefined}
        >
          {value}
        </code>
        <Button size="icon-xs" variant="ghost" onClick={() => void copy()} aria-label={`Copy ${label}`}>
          {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
        </Button>
      </div>
    </div>
  );
}
