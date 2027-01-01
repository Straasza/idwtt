import type { GameEngine } from "../engine/engine.ts";
import { DAY_MINUTES } from "../engine/rules.ts";
import { clearLocalStorageSave, saveToLocalStorage } from "../engine/save.ts";
import { ALL_EQUIP_SLOTS } from "../engine/types.ts";
import type { StatsSnapPreviewMode } from "./panels/playerPanel.ts";

export interface DevAppHost {
  readonly engine: GameEngine;
  refresh(): void;
  setStatus(label: string): void;
  getSnapPreview(): StatsSnapPreviewMode;
  setSnapPreview(mode: StatsSnapPreviewMode): void;
}

interface DevToolAction {
  label: string;
  title?: string;
  run(host: DevAppHost): void;
}

interface DevToolGroup {
  heading: string;
  actions: DevToolAction[];
}

/**
 * Extensible registry of cheat/debug tools shown inside the collapsible DEV drawer.
 * Only bundled in `src/main.dev.ts` (`deno task build:dev` / `deno task watch`);
 * completely excluded from production `deno task build` and GitHub Pages deploys.
 */
const DEV_TOOL_GROUPS: DevToolGroup[] = [
  {
    heading: "UI & Inspection",
    actions: [
      {
        label: "Reveal All Panels",
        title: "Unhide Top-Center, Stats, Inventory, and Message Log immediately",
        run: (host) => {
          host.engine.revealPanels({ encounter: true, player: true, inventory: true, log: true });
          host.refresh();
        },
      },
      {
        label: "Unlock All Slots",
        title: "Unlock all 10 equipment slots",
        run: (host) => {
          for (const slot of ALL_EQUIP_SLOTS) {
            host.engine.unlockEquipSlot(slot);
          }
          host.refresh();
        },
      },
      {
        label: "Open State Graph",
        title: "Open dev-only dist/graph.html in a new tab (run `deno task graph` to refresh)",
        run: () => {
          globalThis.open("dist/graph.html", "_blank", "noopener");
        },
      },
    ],
  },
  {
    heading: "Resources & Time",
    actions: [
      {
        label: "+100c",
        title: "Grant 100 copper",
        run: (host) => {
          host.engine.giveWealth(100);
          host.refresh();
        },
      },
      {
        label: "Full HP/Energy",
        title: "Restore HP and Energy to maximum",
        run: (host) => {
          host.engine.heal(host.engine.player.derived.hpMax);
          host.engine.restoreEnergy(host.engine.player.derived.energyMax);
          host.refresh();
        },
      },
      {
        label: "+1 Day",
        title: "Advance calendar by 1 full day (triggers daily quest & shop restocks)",
        run: (host) => {
          host.engine.timeSystem.advance(DAY_MINUTES);
          host.refresh();
        },
      },
    ],
  },
];

/**
 * Mounts the visually distinct private DEV toolbar + collapsible Tools drawer into
 * the utility bar's center slot. Returns an update hook invoked on re-render.
 */
export function mountDevBar(slot: HTMLElement, host: DevAppHost): () => void {
  let drawerOpen = false;
  let drawerEl: HTMLElement | null = null;

  const closeDrawer = () => {
    drawerOpen = false;
    if (drawerEl) {
      drawerEl.remove();
      drawerEl = null;
    }
  };

  const renderDrawer = () => {
    if (drawerEl) {
      drawerEl.remove();
      drawerEl = null;
    }
    if (!drawerOpen) return;

    const drawer = document.createElement("div");
    drawer.className = "dev-drawer";

    const head = document.createElement("div");
    head.className = "dev-drawer-head";
    const title = document.createElement("span");
    title.textContent = "DEV / DEBUG TOOLS (private build only)";
    const closeBtn = document.createElement("button");
    closeBtn.className = "dev-btn";
    closeBtn.textContent = "x";
    closeBtn.addEventListener("click", () => {
      closeDrawer();
      render();
    });
    head.append(title, closeBtn);
    drawer.appendChild(head);

    const body = document.createElement("div");
    body.className = "dev-drawer-body";
    for (const group of DEV_TOOL_GROUPS) {
      const sec = document.createElement("div");
      sec.className = "dev-group";
      const h = document.createElement("div");
      h.className = "dev-group-title";
      h.textContent = group.heading;
      sec.appendChild(h);

      const row = document.createElement("div");
      row.className = "dev-group-row";
      for (const act of group.actions) {
        const btn = document.createElement("button");
        btn.className = "dev-btn";
        btn.textContent = act.label;
        if (act.title) btn.title = act.title;
        btn.addEventListener("click", () => {
          act.run(host);
          render();
        });
        row.appendChild(btn);
      }
      sec.appendChild(row);
      body.appendChild(sec);
    }
    drawer.appendChild(body);
    document.body.appendChild(drawer);
    drawerEl = drawer;
  };

  const render = () => {
    slot.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "dev-bar-wrap";

    const badge = document.createElement("span");
    badge.className = "dev-badge";
    badge.textContent = "DEV";
    badge.title = "Private development build (stripped from production builds)";

    const ch0Btn = document.createElement("button");
    ch0Btn.className = "dev-btn";
    ch0Btn.textContent = "Ch.0";
    ch0Btn.title = "Reset to Chapter 0 servant prologue";
    ch0Btn.addEventListener("click", () => {
      host.setSnapPreview(null);
      clearLocalStorageSave();
      host.engine.hardReset();
      if (host.engine.settings.autosave) {
        saveToLocalStorage(host.engine.exportSave());
      }
      host.setStatus("ch.0");
      host.refresh();
    });

    const ch1Btn = document.createElement("button");
    ch1Btn.className = "dev-btn";
    ch1Btn.textContent = "Ch.1";
    ch1Btn.title = "Jump to Chapter 1 combat sandbox";
    ch1Btn.addEventListener("click", () => {
      host.setSnapPreview(null);
      clearLocalStorageSave();
      host.engine.enterChapter1Sandbox();
      if (host.engine.settings.autosave) {
        saveToLocalStorage(host.engine.exportSave());
      }
      host.setStatus("ch.1");
      host.refresh();
    });

    const snapBtn = document.createElement("button");
    snapBtn.className = "dev-btn";
    const snapMode = host.getSnapPreview();
    const snapLabels: Record<string, string> = {
      auto: "snap: auto",
      base: "snap: base",
      full: "snap: full",
    };
    snapBtn.textContent = snapLabels[snapMode ?? "auto"]!;
    snapBtn.title = "Preview Stats panel height snap (base <-> full flush with Top-Center)";
    snapBtn.addEventListener("click", () => {
      const cur = host.getSnapPreview();
      const inFull =
        host.engine.getFlag("combatStatsUnlocked", false) ||
        host.engine.getFlag("expUnlocked", false) ||
        host.engine.combat.active ||
        host.engine.player.statsCounters.kills > 0;
      host.setSnapPreview(cur === null ? (inFull ? "base" : "full") : null);
      host.refresh();
    });

    const toolsBtn = document.createElement("button");
    toolsBtn.className = drawerOpen ? "dev-btn active" : "dev-btn";
    toolsBtn.textContent = drawerOpen ? "Tools v" : "Tools ^";
    toolsBtn.title = "Open collapsible cheat & debug tools drawer";
    toolsBtn.addEventListener("click", () => {
      drawerOpen = !drawerOpen;
      renderDrawer();
      render();
    });

    wrap.append(badge, ch0Btn, ch1Btn, snapBtn, toolsBtn);
    slot.appendChild(wrap);
  };

  render();
  return render;
}
