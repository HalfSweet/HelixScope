import "flexlayout-react/style/light.css";

import { useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";

import { WorkspaceRail } from "@/components/workspace-rail";
import { WorkspaceView } from "@/components/workspace-view";
import { useWorkbenchStore } from "@/store/use-workbench-store";

function App() {
  const initialize = useWorkbenchStore((state) => state.initialize);
  const workspaces = useWorkbenchStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkbenchStore((state) => state.activeWorkspaceId);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const activeWorkspace = useMemo(
    () => workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null,
    [activeWorkspaceId, workspaces]
  );

  return (
    <div className="min-h-screen bg-[#eef2f6] p-4 text-foreground">
      <div className="mx-auto flex h-[calc(100vh-2rem)] max-w-[1920px] gap-4">
        <WorkspaceRail />
        <main className="flex min-h-0 min-w-0 flex-1">
          {activeWorkspace ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeWorkspace.id}
                className="flex min-h-0 min-w-0 flex-1"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
              >
                <WorkspaceView workspace={activeWorkspace} />
              </motion.div>
            </AnimatePresence>
          ) : (
            <div className="flex h-full flex-1 items-center justify-center rounded-[22px] border border-[#d8e0e8] bg-white text-sm text-[#66758a]">
              Initializing workbench...
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
