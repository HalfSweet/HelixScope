import { useDeferredValue, useMemo } from "react";

import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  decodeRecordBytes,
  formatTimestamp,
  RECORD_DECODER_OPTIONS,
} from "@/lib/helixscope";
import { normalizeTextViewerConfig } from "@/lib/workbench-layout";
import { selectWorkspaceById, useWorkbenchStore } from "@/store/workbench-store";

import { PanelFrame } from "./panel-frame";

interface TextViewerPanelProps {
  workspaceId: string;
  panelId: string;
  config: unknown;
}

export function TextViewerPanel({
  workspaceId,
  panelId,
  config,
}: TextViewerPanelProps) {
  const workspace = useWorkbenchStore(selectWorkspaceById(workspaceId));
  const updatePanelConfig = useWorkbenchStore((state) => state.updatePanelConfig);
  const panelConfig = normalizeTextViewerConfig(config);
  const deferredRecords = useDeferredValue(workspace?.records ?? []);

  const visibleRecords = useMemo(
    () => deferredRecords.slice(-180),
    [deferredRecords],
  );

  if (!workspace) {
    return null;
  }

  return (
    <PanelFrame
      title="Text Viewer"
      subtitle="Decoded frames over the shared normalized stream."
      metric={panelConfig.decoder.toUpperCase()}
      headerActions={
        <Select
          value={panelConfig.decoder}
          onValueChange={(value) =>
            updatePanelConfig(workspaceId, panelId, { decoder: value })
          }
        >
          <SelectTrigger size="sm" className="min-w-32 bg-white/80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RECORD_DECODER_OPTIONS.map((decoder) => (
              <SelectItem key={decoder.value} value={decoder.value}>
                {decoder.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      <ScrollArea className="h-full">
        <div className="space-y-2 p-4 font-mono text-[12px] leading-relaxed">
          {visibleRecords.length > 0 ? (
            visibleRecords.map((record, index) => (
              <div
                key={`${record.timestamp}-${index}`}
                className="rounded-xl border border-black/6 bg-white/78 p-3 shadow-[0_8px_24px_rgba(15,23,42,0.03)]"
              >
                <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-500">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{record.direction}</Badge>
                    <span>{formatTimestamp(record.timestamp)}</span>
                  </div>
                  <span>{record.rawBytes.length} bytes</span>
                </div>
                <pre className="whitespace-pre-wrap break-words text-slate-800">
                  {decodeRecordBytes(
                    record.rawBytes,
                    panelConfig.decoder,
                    record.textPreview,
                  ) || "<empty payload>"}
                </pre>
              </div>
            ))
          ) : (
            <div className="rounded-xl border border-dashed border-black/8 bg-white/65 p-4 text-sm text-slate-500">
              Connect a workspace to start streaming decoded text records into this panel.
            </div>
          )}
        </div>
      </ScrollArea>
    </PanelFrame>
  );
}
