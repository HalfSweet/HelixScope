import { useDeferredValue, useMemo } from "react";

import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  bytesToAscii,
  bytesToHexString,
  formatTimestamp,
} from "@/lib/helixscope";
import { selectWorkspaceById, useWorkbenchStore } from "@/store/workbench-store";

import { PanelFrame } from "./panel-frame";

interface HexViewerPanelProps {
  workspaceId: string;
}

export function HexViewerPanel({ workspaceId }: HexViewerPanelProps) {
  const workspace = useWorkbenchStore(selectWorkspaceById(workspaceId));
  const deferredRecords = useDeferredValue(workspace?.records ?? []);

  const visibleRecords = useMemo(
    () => deferredRecords.slice(-120),
    [deferredRecords],
  );

  if (!workspace) {
    return null;
  }

  return (
    <PanelFrame
      title="Hex Viewer"
      subtitle="Byte-level inspection of recent normalized records."
      metric={`${visibleRecords.length} rows`}
    >
      <ScrollArea className="h-full">
        <div className="space-y-2 p-4 font-mono text-[11px] leading-relaxed">
          {visibleRecords.length > 0 ? (
            visibleRecords.map((record, index) => (
              <div
                key={`${record.timestamp}-${index}`}
                className="rounded-xl border border-black/6 bg-white/78 p-3"
              >
                <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-500">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{record.direction}</Badge>
                    <span>{formatTimestamp(record.timestamp)}</span>
                  </div>
                  <span>{record.rawBytes.length.toString().padStart(3, "0")}</span>
                </div>
                <div className="grid gap-1 lg:grid-cols-[minmax(0,1fr)_180px]">
                  <pre className="whitespace-pre-wrap break-words text-slate-800">
                    {bytesToHexString(record.rawBytes) || "00"}
                  </pre>
                  <pre className="truncate text-slate-500">
                    {bytesToAscii(record.rawBytes) || "."}
                  </pre>
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-xl border border-dashed border-black/8 bg-white/65 p-4 text-sm text-slate-500">
              Recent record bytes will render here once the workspace receives data.
            </div>
          )}
        </div>
      </ScrollArea>
    </PanelFrame>
  );
}
