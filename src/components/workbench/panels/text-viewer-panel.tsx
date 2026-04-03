import { useDeferredValue } from "react";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { formatTimestamp, getRecordDisplayText } from "@/lib/record-formatting";
import { useHelixScopeStore } from "@/store/helixscope-store";
import type { TextDecoderMode } from "@/types/helixscope";

interface TextViewerPanelProps {
  workspaceId: string;
  panelId: string;
}

export function TextViewerPanel({
  workspaceId,
  panelId,
}: TextViewerPanelProps) {
  const workspace = useHelixScopeStore((state) =>
    state.workspaces.find((entry) => entry.id === workspaceId),
  );
  const setTextViewerDecoder = useHelixScopeStore(
    (state) => state.setTextViewerDecoder,
  );

  if (!workspace) {
    return null;
  }

  const preference = workspace.panelPreferences[panelId];
  const decoder =
    preference?.kind === "text-viewer" ? preference.decoder : "utf-8";
  const deferredRecords = useDeferredValue(workspace.records.slice(-180));

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-3 py-2">
        <div>
          <div className="text-sm font-semibold">Decoded Stream</div>
          <div className="text-xs text-muted-foreground">
            Normalized record text using the selected decoder.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{deferredRecords.length} lines</Badge>
          <Select
            value={decoder}
            className="w-32"
            onChange={(event) => {
              setTextViewerDecoder(
                workspace.id,
                panelId,
                event.currentTarget.value as TextDecoderMode,
              );
            }}
          >
            <option value="utf-8">utf-8</option>
            <option value="ascii">ascii</option>
            <option value="latin1">latin1</option>
          </Select>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto font-mono text-[12px] leading-5">
        {deferredRecords.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            Connect a workspace to populate decoded text.
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {deferredRecords.map((record) => (
              <div
                key={`${record.timestamp}-${record.rawBytes.length}-${record.direction}`}
                className="grid grid-cols-[72px_56px_minmax(0,1fr)] gap-3 px-3 py-2"
              >
                <div className="text-muted-foreground">
                  {formatTimestamp(record.timestamp)}
                </div>
                <div className="text-muted-foreground">{record.direction}</div>
                <div className="whitespace-pre-wrap break-words text-slate-800">
                  {getRecordDisplayText(record, decoder)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
