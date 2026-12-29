"use client";
import { IconX } from "@tabler/icons-react";
import { format } from "date-fns";
import { useState, useTransition } from "react";
import { useDebouncedCallback } from "use-debounce";
import { searchAuditLogs } from "@/app/actions/audit";
import { AdminSearch, AdminToolbar } from "@/components/ui/AdminPageLayout";
import { Button, EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

interface AuditLog {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: any;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  user: {
    id: string;
    name: string;
    email: string;
  };
}
const RESOURCE_LABELS: Record<string, string> = {
  event: "album",
  series: "folder",
};
function resourceLabel(type: string) {
  return RESOURCE_LABELS[type] ?? type;
}
function actionTone(action: string) {
  return action === "delete" || action === "ban" ? "text-danger" : "text-ink";
}
function JsonViewer({ data }: { data: any }) {
  if (!data) return <span className="text-ink-3">null</span>;
  const jsonString = JSON.stringify(data, null, 2);
  const parts = [];
  let lastIndex = 0;
  const regex =
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;
  let match: RegExpExecArray | null = regex.exec(jsonString);
  while (match !== null) {
    const index = match.index;
    if (index > lastIndex) {
      parts.push(jsonString.slice(lastIndex, index));
    }
    const token = match[0];
    let cls = "text-ink-2";
    if (/^"/.test(token)) {
      if (/:$/.test(token)) {
        cls = "text-ink-3";
      } else {
        cls = "text-ink";
      }
    } else if (/true|false/.test(token)) {
      cls = "text-ink";
    } else if (/null/.test(token)) {
      cls = "text-ink-3";
    }
    parts.push(
      <span key={index} className={cls}>
        {token}
      </span>,
    );
    lastIndex = regex.lastIndex;
    match = regex.exec(jsonString);
  }
  if (lastIndex < jsonString.length) {
    parts.push(jsonString.slice(lastIndex));
  }
  return (
    <pre className="text-xs font-mono whitespace-pre-wrap text-ink-2">
      {parts}
    </pre>
  );
}
export function AuditClient({
  initialLogs,
  totalCount: initialTotalCount,
}: {
  initialLogs: AuditLog[];
  totalCount: number;
}) {
  const [logs, setLogs] = useState(initialLogs);
  const [totalCount, setTotalCount] = useState(initialTotalCount);
  const [isPending, startTransition] = useTransition();
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const handleSearch = useDebouncedCallback((term: string) => {
    setSearchTerm(term);
    startTransition(async () => {
      const result = await searchAuditLogs(term, 0, 50);
      if (result.success && result.logs) {
        setLogs(result.logs);
        if (typeof result.totalCount === "number") {
          setTotalCount(result.totalCount);
        }
      }
    });
  }, 300);
  const handleLoadMore = async () => {
    setIsLoadingMore(true);
    const result = await searchAuditLogs(searchTerm, logs.length, 50);
    if (result.success && result.logs) {
      setLogs((prev) => [...prev, ...result.logs]);
      if (typeof result.totalCount === "number") {
        setTotalCount(result.totalCount);
      }
    }
    setIsLoadingMore(false);
  };
  return (
    <div>
      <AdminToolbar>
        <AdminSearch
          placeholder="Search logs by action, resource, IP..."
          onChange={(e) => handleSearch(e.target.value)}
        >
          {isPending && (
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
              <LoadingSpinner size="sm" />
            </div>
          )}
        </AdminSearch>
      </AdminToolbar>

      {logs.length === 0 ? (
        <div className="rounded-panel bg-surface">
          <EmptyState
            title="No logs found"
            description="Nothing matches your search."
          />
        </div>
      ) : (
        <div className="rounded-panel bg-surface text-sm">
          <div className="sticky top-11 z-10 flex items-center gap-3 rounded-t-panel border-b border-line bg-canvas px-4 py-2 text-[13px] text-ink-2">
            <span className="w-36">Time</span>
            <span className="w-40 sm:w-52">User</span>
            <span className="w-24">Action</span>
            <span className="min-w-0 flex-1">Resource</span>
          </div>
          <div className="divide-y divide-line">
            {logs.map((log) => (
              <button
                key={log.id}
                type="button"
                onClick={() => setSelectedLog(log)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface"
              >
                <span className="w-36 shrink-0 font-mono text-[13px] text-ink-2">
                  {format(new Date(log.createdAt), "yyyy-MM-dd HH:mm:ss")}
                </span>
                <span className="w-40 shrink-0 truncate text-ink-2 sm:w-52">
                  {log.user.name}
                </span>
                <span
                  className={`w-24 shrink-0 truncate ${actionTone(log.action)}`}
                >
                  {log.action}
                  {log.details?.viaApiKey ? (
                    <span
                      className="ml-1 text-[13px] text-ink-2"
                      title={`Via API key: ${log.details.apiKeyName || "Unnamed"}`}
                    >
                      API
                    </span>
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink-2">
                  {resourceLabel(log.resourceType)}
                  {log.resourceId ? (
                    <span className="ml-1.5 font-mono text-[13px] text-ink-2">
                      {log.resourceId.substring(0, 8)}
                    </span>
                  ) : null}
                </span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-line px-4 py-3">
            <p className="text-[13px] text-ink-2">
              Showing {logs.length} of {totalCount}
            </p>
            {logs.length < totalCount ? (
              <Button
                size="sm"
                onClick={handleLoadMore}
                disabled={isLoadingMore}
              >
                {isLoadingMore ? (
                  <LoadingSpinner size="sm" label="Loading…" />
                ) : (
                  "Show more"
                )}
              </Button>
            ) : null}
          </div>
        </div>
      )}

      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center scrim bg-black/75 p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden sheet rounded-[28px] bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h3 className="lettering text-2xl leading-tight text-ink">
                Audit log entry
                <span
                  className={`ml-2 text-sm font-normal ${actionTone(selectedLog.action)}`}
                >
                  {selectedLog.action}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label="Close"
                className="inline-flex size-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
              >
                <IconX size={18} stroke={1.75} />
              </button>
            </div>
            <div className="space-y-5 overflow-y-auto p-5">
              {selectedLog.details?.viaApiKey && (
                <DetailBlock title="API key">
                  <p className="text-sm text-ink">
                    {selectedLog.details.apiKeyName || "Unnamed key"}
                  </p>
                  <p className="font-mono text-[13px] text-ink-2">
                    ID: {selectedLog.details.apiKeyId}
                  </p>
                </DetailBlock>
              )}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <DetailBlock title="User">
                  <p className="text-sm text-ink">{selectedLog.user.name}</p>
                  <p className="text-xs text-ink-2">{selectedLog.user.email}</p>
                  <p className="mt-1 font-mono text-[13px] text-ink-2">
                    ID: {selectedLog.user.id}
                  </p>
                </DetailBlock>
                <DetailBlock title="Metadata">
                  <p className="text-xs text-ink-2">
                    <span className="text-ink-3">Time:</span>{" "}
                    {format(
                      new Date(selectedLog.createdAt),
                      "yyyy-MM-dd HH:mm:ss",
                    )}
                  </p>
                  <p className="text-xs text-ink-2">
                    <span className="text-ink-3">IP:</span>{" "}
                    {selectedLog.ipAddress || "Unknown"}
                  </p>
                  <p className="break-words text-xs text-ink-2">
                    <span className="text-ink-3">User agent:</span>{" "}
                    {selectedLog.userAgent || "Unknown"}
                  </p>
                </DetailBlock>
              </div>
              <DetailBlock title="Resource">
                <p className="text-sm text-ink">
                  {resourceLabel(selectedLog.resourceType)}
                  {selectedLog.resourceId ? (
                    <span className="ml-2 font-mono text-[13px] text-ink-2">
                      {selectedLog.resourceId}
                    </span>
                  ) : null}
                </p>
              </DetailBlock>
              <DetailBlock title="Details">
                <div className="overflow-x-auto">
                  <JsonViewer data={selectedLog.details} />
                </div>
              </DetailBlock>
            </div>
            <div className="flex justify-end border-t border-line px-5 py-3">
              <Button onClick={() => setSelectedLog(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailBlock({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h4 className="mb-1.5 text-[13px] text-ink-2">{title}</h4>
      <div className="rounded-ctl border-2 border-transparent bg-raised p-3">
        {children}
      </div>
    </div>
  );
}
