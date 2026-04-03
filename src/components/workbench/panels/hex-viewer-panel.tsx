import { useDeferredValue } from "react";
import { buildHexRows, formatTimestamp } from "@/lib/record-formatting";
import { useHelixScopeStore } from "@/store/helixscope-store";

interface HexViewerPanelProps {
  workspaceId: string;
  panelId: string;
}

export function HexViewerPanel({ workspaceId, panelId }: HexViewerPanelProps) {
  const workspace = useHelixScopeStore((state) =>
    state.workspaces.find((entry) => entry.id === workspaceId),
  );

  if (!workspace) {
    return null;
  }

  const preference = workspace.panelPreferences[panelId];
  const bytesPerRow =
    preference?.kind === "hex-viewer" ? preference.bytesPerRow : 16;
  const deferredRecords = useDeferredValue(workspace.records.slice(-80));
  const rows = buildHexRows(deferredRecords, bytesPerRow).slice(-120);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background font-mono text-[12px]">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-3 py-2">
        <div>
          <div className="text-sm font-semibold not-italic">Hex Trace</div>
          <div className="text-xs text-muted-foreground not-italic">
            Compact byte view over the shared workspace buffer.
          </div>
        </div>
        <div className="text-xs text-muted-foreground not-italic">
          {bytesPerRow} bytes / row
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {rows.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground not-italic">
            Incoming frames will appear as hex rows here.
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {rows.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-[70px_50px_70px_minmax(0,1fr)_180px] gap-3 px-3 py-2"
              >
                <div className="text-muted-foreground">
                  {formatTimestamp(row.timestamp)}
                </div>
                <div className="text-muted-foreground">{row.direction}</div>
                <div className="text-muted-foreground">
                  {row.offset.toString(16).padStart(4, "0")}
                </div>
                <div className="overflow-hidden text-ellipsis whitespace-nowrap text-slate-800">
                  {row.hex}
                </div>
                <div className="overflow-hidden text-ellipsis whitespace-nowrap text-muted-foreground">
                  {row.ascii}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
