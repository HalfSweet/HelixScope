import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PANEL_DEFINITIONS } from "@/lib/workbench-layout";
import { useWorkbenchStore } from "@/store/workbench-store";

interface PanelAddMenuProps {
  workspaceId: string;
  targetTabsetId?: string;
  compact?: boolean;
}

export function PanelAddMenu({
  workspaceId,
  targetTabsetId,
  compact = false,
}: PanelAddMenuProps) {
  const addPanel = useWorkbenchStore((state) => state.addPanel);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size={compact ? "icon-xs" : "sm"}
          variant={compact ? "ghost" : "outline"}
          className={compact ? "text-slate-500" : "bg-white/80"}
        >
          <Plus className="size-3.5" />
          {compact ? null : "Add Panel"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Insert Panel</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {Object.values(PANEL_DEFINITIONS).map((panel) => {
          const Icon = panel.icon;

          return (
            <DropdownMenuItem
              key={panel.kind}
              className="grid items-start gap-1 py-2"
              onSelect={(event) => {
                event.preventDefault();
                addPanel(workspaceId, panel.kind, targetTabsetId);
              }}
            >
              <div className="flex items-start gap-2">
                <Icon className="mt-0.5 size-4 text-slate-500" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-900">
                    {panel.label}
                  </p>
                  <p className="text-xs leading-snug text-slate-500">
                    {panel.description}
                  </p>
                </div>
              </div>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
