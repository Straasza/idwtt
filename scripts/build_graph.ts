/**
 * Auto-generates the dev-only interactive State Graph Visualizer (`dist/graph.html`)
 * directly from `createGameContent()` so the graph never drifts from the live game.
 *
 * Served locally via `deno task serve` at `/dist/graph.html`; excluded from
 * public GitHub Pages by `.github/workflows/deploy-pages.yml`.
 */

import { createGameContent } from "../src/content/index.ts";
import { buildStateGraph, type StateGraph } from "../src/engine/graph.ts";
import { type VerificationIssue, verifyContentPack } from "../src/engine/verifier.ts";

interface GraphPayload {
  gameTitle: string;
  generatedAt: string;
  startSceneId: string;
  graph: StateGraph;
  issues: VerificationIssue[];
}

function escapeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");
}

function renderHtml(payload: GraphPayload): string {
  const jsonBlob = escapeJsonForScript(payload);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${payload.gameTitle} — State Graph Visualizer (Dev)</title>
<style>
  @font-face {
    font-family: "Kosugi";
    src: url("../assets/fonts/Kosugi-Regular.ttf") format("truetype");
    font-display: swap;
  }

  :root {
    --bg-slate: #4d5d66;
    --bar-teal: #233e4c;
    --parchment: #f5ebd7;
    --parchment-dim: #e8dcc6;
    --parchment-dark: #d7c8b0;
    --walnut: #663524;
    --ink: #1e2a30;
    --ink-muted: #5a5248;
    --jade: #3d757a;
    --jade-light: #6d9c9b;
    --cinnabar: #8c2a37;
    --crimson: #b53a36;
    --gold: #f5e493;
    --ochre: #c89a3b;
  }

  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--bg-slate);
    color: var(--ink);
    font-family: "Kosugi", "MS Gothic", ui-monospace, monospace;
    font-size: 13px;
  }

  .app {
    display: grid;
    grid-template-rows: auto auto 1fr;
    height: 100dvh;
    width: 100vw;
  }

  .topbar {
    background: var(--bar-teal);
    color: var(--parchment);
    border-bottom: 2px solid var(--walnut);
    padding: 8px 12px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 14px;
  }

  .title-block {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-right: 6px;
  }
  .title-block h1 {
    margin: 0;
    font-size: 15px;
    font-weight: normal;
    color: var(--gold);
    letter-spacing: 0.02em;
  }
  .title-block a {
    color: var(--parchment);
    text-decoration: underline;
    font-size: 12px;
  }

  .status-pill {
    padding: 3px 8px;
    border: 1px solid var(--jade-light);
    background: #1a303b;
    color: var(--parchment);
    font-size: 12px;
  }
  .status-pill.has-error {
    background: var(--cinnabar);
    border-color: var(--gold);
    color: var(--gold);
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-left: auto;
  }

  .chk-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
    user-select: none;
    font-size: 12px;
  }

  .flat-btn, .search-input {
    font-family: inherit;
    font-size: 12px;
    border: 1px solid var(--walnut);
    background: var(--parchment);
    color: var(--ink);
    padding: 3px 8px;
    cursor: pointer;
  }
  .flat-btn:hover { background: var(--gold); }
  .search-input {
    cursor: text;
    width: 155px;
  }

  .legend-bar {
    background: var(--parchment-dark);
    border-bottom: 2px solid var(--walnut);
    padding: 5px 12px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    font-size: 11px;
  }
  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .swatch {
    width: 12px;
    height: 12px;
    border: 1.5px solid var(--walnut);
    display: inline-block;
  }
  .swatch-line {
    width: 22px;
    height: 0;
    border-top: 2px solid var(--walnut);
    display: inline-block;
  }
  .swatch-line.dashed {
    border-top-style: dashed;
    border-top-color: #4d5d66;
  }

  .workspace {
    display: grid;
    grid-template-columns: 1fr 310px;
    min-height: 0;
    height: 100%;
  }

  .canvas-wrap {
    position: relative;
    overflow: hidden;
    background-color: var(--parchment);
    background-image:
      linear-gradient(to right, rgba(102, 53, 36, 0.08) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(102, 53, 36, 0.08) 1px, transparent 1px);
    background-size: 28px 28px;
    cursor: grab;
  }
  .canvas-wrap.dragging { cursor: grabbing; }

  svg#graph-svg {
    width: 100%;
    height: 100%;
    display: block;
    user-select: none;
  }

  .edge-path {
    fill: none;
    stroke-width: 1.75;
    transition: opacity 0.12s;
  }
  .edge-label-bg {
    fill: var(--parchment);
    stroke: var(--parchment-dark);
    stroke-width: 1;
  }
  .edge-label {
    font-size: 10px;
    fill: var(--ink-muted);
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
  }

  .node-group {
    cursor: pointer;
    transition: opacity 0.12s;
  }
  .node-group.dimmed, .edge-group.dimmed {
    opacity: 0.2;
  }
  .node-rect {
    stroke-width: 2;
  }
  .node-group.selected .node-rect {
    stroke: var(--gold) !important;
    stroke-width: 3.5;
  }
  .node-group.upstream .node-rect {
    stroke: var(--ochre) !important;
    stroke-width: 3;
  }
  .node-group.downstream .node-rect {
    stroke: var(--crimson) !important;
    stroke-width: 3;
  }

  .node-title {
    font-size: 12px;
    pointer-events: none;
  }
  .node-sub {
    font-size: 10px;
    opacity: 0.85;
    pointer-events: none;
  }
  .node-badge {
    font-size: 9px;
    pointer-events: none;
  }

  .inspector {
    background: var(--parchment-dim);
    border-left: 2px solid var(--walnut);
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
    padding: 10px 12px;
    gap: 10px;
  }

  .insp-section {
    background: var(--parchment);
    border: 1.5px solid var(--walnut);
    padding: 8px 9px;
  }
  .insp-header {
    background: var(--bar-teal);
    color: var(--gold);
    margin: -8px -9px 8px -9px;
    padding: 4px 8px;
    font-size: 12px;
    border-bottom: 1.5px solid var(--walnut);
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .insp-list {
    margin: 0;
    padding-left: 16px;
    line-height: 1.45;
  }
  .insp-list li {
    margin-bottom: 3px;
    word-break: break-word;
  }
  .insp-link-btn {
    display: block;
    width: 100%;
    text-align: left;
    font-family: inherit;
    font-size: 11px;
    background: var(--parchment-dim);
    border: 1px solid var(--walnut);
    color: var(--ink);
    padding: 3px 6px;
    margin-bottom: 4px;
    cursor: pointer;
  }
  .insp-link-btn:hover {
    background: var(--gold);
  }
  .issue-row {
    padding: 4px 6px;
    margin-bottom: 4px;
    border: 1px solid var(--walnut);
    font-size: 11px;
  }
  .issue-row.error { background: #f8d8d6; border-color: var(--crimson); }
  .issue-row.warning { background: #f9efc8; border-color: var(--ochre); }
  .hint-note {
    color: var(--ink-muted);
    font-size: 11px;
    line-height: 1.4;
  }
</style>
</head>
<body>
<div class="app">
  <div class="topbar">
    <div class="title-block">
      <h1>${payload.gameTitle} · State Graph</h1>
      <a href="../index.html">Back to Game</a>
    </div>
    <div id="status-pill" class="status-pill"></div>
    <div class="controls">
      <label class="chk-label"><input type="checkbox" id="chk-cosmetic" checked /> Cosmetic dialogue</label>
      <label class="chk-label"><input type="checkbox" id="chk-live" checked /> Live reqs &amp; hooks (dashed)</label>
      <label class="chk-label"><input type="checkbox" id="chk-travel" checked /> Travel links</label>
      <label class="chk-label"><input type="checkbox" id="chk-sandbox" /> Ch.1 Sandbox</label>
      <button class="flat-btn" id="btn-dir">Dir: L &rarr; R</button>
      <input class="search-input" id="search-box" type="text" placeholder="Find node..." />
      <button class="flat-btn" id="btn-fit">Fit View</button>
      <button class="flat-btn" id="btn-clear">Clear Sel</button>
    </div>
  </div>

  <div class="legend-bar">
    <span class="legend-item"><span class="swatch" style="background:#233e4c;border-color:#c89a3b"></span>Scene</span>
    <span class="legend-item"><span class="swatch" style="background:#3d757a"></span>Finite Task</span>
    <span class="legend-item"><span class="swatch" style="background:#d9e4d8;border-color:#3d757a"></span>Loop Task</span>
    <span class="legend-item"><span class="swatch" style="background:#f5ebd7;border-color:#3d757a"></span>Dialogue</span>
    <span class="legend-item"><span class="swatch" style="background:#f5e493;border-color:#663524"></span>Quest</span>
    <span class="legend-item"><span class="swatch" style="background:#8c2a37;border-color:#f5e493"></span>Trial</span>
    <span class="legend-item"><span class="swatch" style="background:#a83b3b"></span>Combat Area</span>
    <span class="legend-item"><span class="swatch" style="background:#d7c8b0"></span>Item / Cond</span>
    <span class="legend-item"><span class="swatch-line"></span>Monotonic DAG</span>
    <span class="legend-item"><span class="swatch-line dashed"></span>Live / Travel / Hook</span>
  </div>

  <div class="workspace">
    <div class="canvas-wrap" id="canvas-wrap">
      <svg id="graph-svg" xmlns="http://www.w3.org/2000/svg"></svg>
    </div>
    <aside class="inspector" id="inspector"></aside>
  </div>
</div>

<script>
const PAYLOAD = ${jsonBlob};

const NODE_STYLE = {
  scene:       { fill: "#233e4c", stroke: "#c89a3b", text: "#f5ebd7", sub: "#f5e493", tag: "SCENE" },
  task_finite: { fill: "#3d757a", stroke: "#233e4c", text: "#f5ebd7", sub: "#dceae8", tag: "FINITE" },
  task_loop:   { fill: "#dfeae2", stroke: "#3d757a", text: "#1e2a30", sub: "#3d5a58", tag: "LOOP" },
  dialogue:    { fill: "#f5ebd7", stroke: "#3d757a", text: "#1e2a30", sub: "#3d757a", tag: "DIALOGUE" },
  quest:       { fill: "#f5e493", stroke: "#663524", text: "#1e2a30", sub: "#663524", tag: "QUEST" },
  trial:       { fill: "#8c2a37", stroke: "#f5e493", text: "#f5ebd7", sub: "#f5e493", tag: "TRIAL" },
  area:        { fill: "#a83b3b", stroke: "#663524", text: "#f5ebd7", sub: "#f5e493", tag: "COMBAT" },
  item:        { fill: "#d7c8b0", stroke: "#663524", text: "#1e2a30", sub: "#663524", tag: "ITEM" },
  condition:   { fill: "#4d5d66", stroke: "#233e4c", text: "#f5ebd7", sub: "#d7c8b0", tag: "COND" },
};

const state = {
  showCosmetic: true,
  showLive: true,
  showTravel: true,
  showSandbox: false,
  horizontal: true,
  selectedId: null,
  search: "",
  panX: 30,
  panY: 30,
  scale: 1,
  layoutBounds: { width: 800, height: 600 },
};

const svg = document.getElementById("graph-svg");
const wrap = document.getElementById("canvas-wrap");
const inspector = document.getElementById("inspector");
const statusPill = document.getElementById("status-pill");

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function truncate(str, maxLen) {
  return str.length > maxLen ? str.slice(0, maxLen - 1) + "…" : str;
}

function getFilteredGraph() {
  const allNodes = PAYLOAD.graph.nodes;
  const allEdges = PAYLOAD.graph.edges;

  const visibleNodes = allNodes.filter((n) => {
    if (!state.showSandbox && n.group === "sandbox") return false;
    if (!state.showCosmetic && n.kind === "dialogue" && n.cosmetic) return false;
    if (!state.showLive && (n.kind === "item" || n.kind === "condition")) return false;
    return true;
  });
  const nodeIds = new Set(visibleNodes.map((n) => n.id));

  const visibleEdges = allEdges.filter((e) => {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) return false;
    if (!state.showLive && (e.kind === "live_req" || e.kind === "hook")) return false;
    if (!state.showTravel && e.kind === "travel") return false;
    return true;
  });

  // Hide item/condition nodes that have zero edges in current filter view
  const connected = new Set();
  for (const e of visibleEdges) {
    connected.add(e.from);
    connected.add(e.to);
  }
  const prunedNodes = visibleNodes.filter((n) => {
    if (n.kind === "item" || n.kind === "condition") return connected.has(n.id);
    return true;
  });
  const prunedIds = new Set(prunedNodes.map((n) => n.id));
  const prunedEdges = visibleEdges.filter((e) => prunedIds.has(e.from) && prunedIds.has(e.to));

  return { nodes: prunedNodes, edges: prunedEdges };
}

function computeLayout(nodes, edges) {
  const NODE_W = 204;
  const NODE_H = 56;
  const COL_GAP = 132;
  const ROW_GAP = 28;

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  // Forward edges used for topological layering (ignore return travel & live_req cycles)
  const layoutEdges = edges.filter((e) => {
    if (e.kind === "travel" || e.kind === "live_req") return false;
    return true;
  });

  const inDeg = new Map(nodes.map((n) => [n.id, 0]));
  const outAdj = new Map(nodes.map((n) => [n.id, []]));
  const inAdj = new Map(nodes.map((n) => [n.id, []]));

  for (const e of layoutEdges) {
    if (e.from === e.to) continue;
    outAdj.get(e.from).push(e.to);
    inAdj.get(e.to).push(e.from);
    inDeg.set(e.to, inDeg.get(e.to) + 1);
  }

  // Kahn topological sort with cycle-safe fallback
  const layer = new Map();
  const queue = [];
  for (const n of nodes) {
    if (inDeg.get(n.id) === 0) {
      queue.push(n.id);
      layer.set(n.id, 0);
    }
  }
  const visited = new Set();
  while (queue.length > 0) {
    const u = queue.shift();
    visited.add(u);
    const uLayer = layer.get(u) ?? 0;
    for (const v of outAdj.get(u)) {
      const nextL = Math.max(layer.get(v) ?? 0, uLayer + 1);
      layer.set(v, nextL);
      inDeg.set(v, inDeg.get(v) - 1);
      if (inDeg.get(v) === 0) queue.push(v);
    }
  }
  // Fallback for any cycle members
  for (const n of nodes) {
    if (!visited.has(n.id)) {
      const parentLayers = inAdj.get(n.id).map((p) => layer.get(p)).filter((x) => x !== undefined);
      layer.set(n.id, parentLayers.length > 0 ? Math.max(...parentLayers) + 1 : 0);
    }
  }

  // Group into layers
  const maxLayer = Math.max(0, ...[...layer.values()]);
  const columns = Array.from({ length: maxLayer + 1 }, () => []);
  for (const n of nodes) {
    columns[layer.get(n.id) ?? 0].push(n);
  }

  // Order within each layer: scenes first, main before sandbox, then parent barycenter
  const posIndex = new Map();
  const kindOrder = {
    scene: 0,
    task_finite: 1,
    task_loop: 2,
    quest: 3,
    trial: 4,
    area: 5,
    item: 6,
    dialogue: 7,
    condition: 8,
  };

  for (let c = 0; c < columns.length; c++) {
    columns[c].sort((a, b) => {
      if (a.group !== b.group) return a.group === "main" ? -1 : 1;
      const pA = inAdj.get(a.id).map((p) => posIndex.get(p)).filter((v) => v !== undefined);
      const pB = inAdj.get(b.id).map((p) => posIndex.get(p)).filter((v) => v !== undefined);
      const avgA = pA.length ? pA.reduce((s, x) => s + x, 0) / pA.length : 999;
      const avgB = pB.length ? pB.reduce((s, x) => s + x, 0) / pB.length : 999;
      if (Math.abs(avgA - avgB) > 0.01) return avgA - avgB;
      return (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9) || a.id.localeCompare(b.id);
    });
    columns[c].forEach((n, idx) => posIndex.set(n.id, idx));
  }

  const positions = new Map();
  let maxX = 400;
  let maxY = 300;
  const PAD = 36;

  for (let c = 0; c < columns.length; c++) {
    const col = columns[c];
    for (let r = 0; r < col.length; r++) {
      const n = col[r];
      const x = state.horizontal
        ? PAD + c * (NODE_W + COL_GAP)
        : PAD + r * (NODE_W + ROW_GAP);
      const y = state.horizontal
        ? PAD + r * (NODE_H + ROW_GAP)
        : PAD + c * (NODE_H + COL_GAP * 0.85);
      positions.set(n.id, { x, y, w: NODE_W, h: NODE_H });
      maxX = Math.max(maxX, x + NODE_W + PAD);
      maxY = Math.max(maxY, y + NODE_H + PAD);
    }
  }

  return { positions, width: maxX, height: maxY };
}

function collectReachable(startId, edges, dir) {
  const seen = new Set();
  const q = [startId];
  while (q.length > 0) {
    const cur = q.shift();
    for (const e of edges) {
      const next = dir === "up" ? (e.to === cur ? e.from : null) : (e.from === cur ? e.to : null);
      if (next && !seen.has(next) && next !== startId) {
        seen.add(next);
        q.push(next);
      }
    }
  }
  return seen;
}

function applyTransform() {
  const vp = svg.querySelector("#viewport");
  if (vp) {
    vp.setAttribute("transform", "translate(" + state.panX + "," + state.panY + ") scale(" + state.scale + ")");
  }
}

function fitToView() {
  const rect = wrap.getBoundingClientRect();
  const bw = state.layoutBounds.width;
  const bh = state.layoutBounds.height;
  const s = Math.min(1.15, Math.max(0.25, Math.min((rect.width - 24) / bw, (rect.height - 24) / bh)));
  state.scale = s;
  state.panX = Math.max(12, (rect.width - bw * s) / 2);
  state.panY = Math.max(12, (rect.height - bh * s) / 2);
  applyTransform();
}

function renderStatus() {
  const errs = PAYLOAD.issues.filter((i) => i.severity === "error").length;
  const warns = PAYLOAD.issues.filter((i) => i.severity === "warning").length;
  const cyc = PAYLOAD.graph.cycles.length;
  statusPill.className = "status-pill" + (errs > 0 || cyc > 0 ? " has-error" : "");
  statusPill.textContent =
    errs + " errors · " + warns + " warnings · " + cyc + " cycles · " +
    PAYLOAD.graph.nodes.length + " nodes · " + PAYLOAD.graph.edges.length + " edges";
}

function renderInspector(nodes, edges) {
  inspector.innerHTML = "";

  if (PAYLOAD.issues.length > 0) {
    const sec = document.createElement("div");
    sec.className = "insp-section";
    sec.innerHTML = '<div class="insp-header"><span>Verifier Issues</span><span>' + PAYLOAD.issues.length + '</span></div>';
    for (const iss of PAYLOAD.issues) {
      const row = document.createElement("div");
      row.className = "issue-row " + iss.severity;
      row.textContent = "[" + iss.severity.toUpperCase() + "] " + iss.path + ": " + iss.message;
      sec.appendChild(row);
    }
    inspector.appendChild(sec);
  }

  const node = nodes.find((n) => n.id === state.selectedId);
  if (!node) {
    const sec = document.createElement("div");
    sec.className = "insp-section";
    sec.innerHTML =
      '<div class="insp-header"><span>Node Inspector</span><span>None</span></div>' +
      '<div class="hint-note">' +
      'Click any node to inspect its requirements, outcomes, and highlight its full upstream prerequisites (gold) and downstream unlocks (crimson).<br><br>' +
      'Scroll wheel to zoom; drag background to pan.<br><br>' +
      'Generated: ' + PAYLOAD.generatedAt +
      '</div>';
    inspector.appendChild(sec);
    return;
  }

  const st = NODE_STYLE[node.kind] || NODE_STYLE.condition;
  const detailSec = document.createElement("div");
  detailSec.className = "insp-section";
  const hdr = document.createElement("div");
  hdr.className = "insp-header";
  hdr.innerHTML = "<span>" + escapeHtml(node.label) + "</span><span>" + st.tag + "</span>";
  detailSec.appendChild(hdr);

  const ul = document.createElement("ul");
  ul.className = "insp-list";
  const metaItems = [
    "Graph ID: " + node.id,
    "Group: " + node.group + (node.cosmetic ? " · cosmetic" : ""),
    ...(node.unreachable ? ["WARNING: Unreachable from " + PAYLOAD.startSceneId] : []),
    ...(node.inCycle ? ["ERROR: Member of a progression DAG cycle!"] : []),
    ...node.details,
  ];
  for (const line of metaItems) {
    const li = document.createElement("li");
    li.textContent = line;
    ul.appendChild(li);
  }
  detailSec.appendChild(ul);
  inspector.appendChild(detailSec);

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const incoming = edges.filter((e) => e.to === node.id);
  const outgoing = edges.filter((e) => e.from === node.id);

  const renderEdgeSection = (title, list, dir) => {
    const sec = document.createElement("div");
    sec.className = "insp-section";
    sec.innerHTML = '<div class="insp-header"><span>' + title + '</span><span>' + list.length + '</span></div>';
    if (list.length === 0) {
      const note = document.createElement("div");
      note.className = "hint-note";
      note.textContent = "None";
      sec.appendChild(note);
    } else {
      for (const e of list) {
        const otherId = dir === "in" ? e.from : e.to;
        const other = nodeById.get(otherId);
        const btn = document.createElement("button");
        btn.className = "insp-link-btn";
        btn.textContent =
          (dir === "in" ? "← " : "→ ") +
          (other ? other.label : otherId) +
          " [" + e.kind + (e.label ? ": " + e.label : "") + "]";
        btn.addEventListener("click", () => {
          state.selectedId = otherId;
          renderGraph(false);
        });
        sec.appendChild(btn);
      }
    }
    inspector.appendChild(sec);
  };

  renderEdgeSection("Prerequisites / Incoming", incoming, "in");
  renderEdgeSection("Unlocks / Outgoing", outgoing, "out");
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function renderGraph(autoFit = false) {
  const { nodes, edges } = getFilteredGraph();
  if (state.selectedId && !nodes.some((n) => n.id === state.selectedId)) {
    state.selectedId = null;
  }

  const layout = computeLayout(nodes, edges);
  state.layoutBounds = { width: layout.width, height: layout.height };

  const upstream = state.selectedId ? collectReachable(state.selectedId, edges, "up") : new Set();
  const downstream = state.selectedId ? collectReachable(state.selectedId, edges, "down") : new Set();
  const activeSet = state.selectedId ? new Set([state.selectedId, ...upstream, ...downstream]) : null;
  const searchLower = state.search.trim().toLowerCase();

  svg.innerHTML = "";
  const defs = svgEl("defs");
  const makeMarker = (id, color) => {
    const m = svgEl("marker", {
      id,
      viewBox: "0 0 10 10",
      refX: "8.5",
      refY: "5",
      markerWidth: "6",
      markerHeight: "6",
      orient: "auto-start-reverse",
    });
    m.appendChild(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: color }));
    return m;
  };
  defs.append(
    makeMarker("arrow-solid", "#663524"),
    makeMarker("arrow-dashed", "#4d5d66"),
    makeMarker("arrow-error", "#c9382b"),
  );
  svg.appendChild(defs);

  const vp = svgEl("g", { id: "viewport" });
  const edgeLayer = svgEl("g");
  const nodeLayer = svgEl("g");
  const edgeLabelLayer = svgEl("g");
  vp.append(edgeLayer, nodeLayer, edgeLabelLayer);
  svg.appendChild(vp);

  // Draw edges
  for (const e of edges) {
    const a = layout.positions.get(e.from);
    const b = layout.positions.get(e.to);
    if (!a || !b) continue;

    let x1, y1, x2, y2, pathD, lx, ly;
    if (state.horizontal) {
      const forward = b.x >= a.x;
      if (forward) {
        x1 = a.x + a.w;
        y1 = a.y + a.h / 2;
        x2 = b.x;
        y2 = b.y + b.h / 2;
        const dx = Math.max(32, (x2 - x1) * 0.48);
        pathD = "M " + x1 + " " + y1 + " C " + (x1 + dx) + " " + y1 + ", " + (x2 - dx) + " " + y2 + ", " + x2 + " " + y2;
        lx = (x1 + x2) / 2;
        ly = (y1 + y2) / 2;
      } else {
        // Back / return edge curves gracefully underneath
        x1 = a.x + a.w * 0.5;
        y1 = a.y + a.h;
        x2 = b.x + b.w * 0.5;
        y2 = b.y + b.h;
        const arc = Math.max(48, Math.abs(x1 - x2) * 0.14);
        const cy = Math.max(y1, y2) + arc;
        pathD = "M " + x1 + " " + y1 + " C " + x1 + " " + cy + ", " + x2 + " " + cy + ", " + x2 + " " + y2;
        lx = (x1 + x2) / 2;
        ly = cy - 10;
      }
    } else {
      const forward = b.y >= a.y;
      if (forward) {
        x1 = a.x + a.w / 2;
        y1 = a.y + a.h;
        x2 = b.x + b.w / 2;
        y2 = b.y;
        const dy = Math.max(26, (y2 - y1) * 0.48);
        pathD = "M " + x1 + " " + y1 + " C " + x1 + " " + (y1 + dy) + ", " + x2 + " " + (y2 - dy) + ", " + x2 + " " + y2;
        lx = (x1 + x2) / 2;
        ly = (y1 + y2) / 2;
      } else {
        x1 = a.x + a.w;
        y1 = a.y + a.h / 2;
        x2 = b.x + b.w;
        y2 = b.y + b.h / 2;
        const cx = Math.max(x1, x2) + 52;
        pathD = "M " + x1 + " " + y1 + " C " + cx + " " + y1 + ", " + cx + " " + y2 + ", " + x2 + " " + y2;
        lx = cx - 8;
        ly = (y1 + y2) / 2;
      }
    }

    const g = svgEl("g", { class: "edge-group" });
    if (activeSet && !(activeSet.has(e.from) && activeSet.has(e.to))) {
      g.classList.add("dimmed");
    }

    const stroke = e.broken ? "#c9382b" : e.dashed ? "#4d5d66" : "#663524";
    const marker = e.broken ? "url(#arrow-error)" : e.dashed ? "url(#arrow-dashed)" : "url(#arrow-solid)";
    const pathAttrs = {
      d: pathD,
      class: "edge-path",
      stroke,
      "marker-end": marker,
    };
    if (e.dashed) pathAttrs["stroke-dasharray"] = "5,4";
    g.appendChild(svgEl("path", pathAttrs));

    if (e.label) {
      const txt = truncate(e.label, 22);
      const pillW = Math.max(36, txt.length * 5.8 + 10);
      const lg = svgEl("g", { class: "edge-group", style: "pointer-events:none" });
      if (activeSet && !(activeSet.has(e.from) && activeSet.has(e.to))) {
        lg.classList.add("dimmed");
      }
      lg.appendChild(svgEl("rect", {
        x: lx - pillW / 2,
        y: ly - 8,
        width: pillW,
        height: 16,
        class: "edge-label-bg",
      }));
      const t = svgEl("text", { x: lx, y: ly, class: "edge-label" });
      t.textContent = txt;
      lg.appendChild(t);
      edgeLabelLayer.appendChild(lg);
    }

    edgeLayer.appendChild(g);
  }

  // Draw nodes
  for (const n of nodes) {
    const pos = layout.positions.get(n.id);
    if (!pos) continue;
    const st = NODE_STYLE[n.kind] || NODE_STYLE.condition;
    const g = svgEl("g", { class: "node-group", transform: "translate(" + pos.x + "," + pos.y + ")" });

    const matchesSearch =
      !searchLower ||
      n.label.toLowerCase().includes(searchLower) ||
      n.rawId.toLowerCase().includes(searchLower) ||
      (n.subtitle && n.subtitle.toLowerCase().includes(searchLower));

    if (state.selectedId === n.id) g.classList.add("selected");
    else if (upstream.has(n.id)) g.classList.add("upstream");
    else if (downstream.has(n.id)) g.classList.add("downstream");
    else if (activeSet) g.classList.add("dimmed");
    if (!matchesSearch) g.classList.add("dimmed");

    const rectAttrs = {
      x: 0,
      y: 0,
      width: pos.w,
      height: pos.h,
      fill: st.fill,
      stroke: n.inCycle || n.unreachable ? "#c9382b" : st.stroke,
      class: "node-rect",
    };
    if (n.cosmetic) rectAttrs["stroke-dasharray"] = "5,3";
    g.appendChild(svgEl("rect", rectAttrs));

    // Top-right type tag
    const tagTxt = n.inCycle ? "CYCLE!" : n.unreachable ? "ORPHAN" : n.cosmetic ? "COSMETIC" : st.tag;
    const tagEl = svgEl("text", {
      x: pos.w - 6,
      y: 13,
      "text-anchor": "end",
      fill: n.inCycle || n.unreachable ? "#c9382b" : st.sub,
      class: "node-badge",
    });
    tagEl.textContent = tagTxt;
    g.appendChild(tagEl);

    const titleEl = svgEl("text", {
      x: 8,
      y: 26,
      fill: st.text,
      class: "node-title",
    });
    titleEl.textContent = truncate(n.label, 24);
    g.appendChild(titleEl);

    const subEl = svgEl("text", {
      x: 8,
      y: 44,
      fill: st.sub,
      class: "node-sub",
    });
    subEl.textContent = truncate(n.subtitle || n.rawId, 30);
    g.appendChild(subEl);

    g.addEventListener("click", (ev) => {
      ev.stopPropagation();
      state.selectedId = state.selectedId === n.id ? null : n.id;
      renderGraph(false);
    });

    nodeLayer.appendChild(g);
  }

  if (autoFit) fitToView();
  else applyTransform();
  renderInspector(nodes, edges);
}

// Pan & Zoom interactions
let dragging = false;
let dragStartX = 0;
let dragStartY = 0;
let panStartX = 0;
let panStartY = 0;

wrap.addEventListener("mousedown", (e) => {
  if (e.target.closest(".node-group")) return;
  dragging = true;
  wrap.classList.add("dragging");
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  panStartX = state.panX;
  panStartY = state.panY;
});

globalThis.addEventListener("mousemove", (e) => {
  if (!dragging) return;
  state.panX = panStartX + (e.clientX - dragStartX);
  state.panY = panStartY + (e.clientY - dragStartY);
  applyTransform();
});

globalThis.addEventListener("mouseup", () => {
  dragging = false;
  wrap.classList.remove("dragging");
});

wrap.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = wrap.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  const nextScale = Math.min(2.5, Math.max(0.2, state.scale * factor));
  const ratio = nextScale / state.scale;
  state.panX = mx - (mx - state.panX) * ratio;
  state.panY = my - (my - state.panY) * ratio;
  state.scale = nextScale;
  applyTransform();
}, { passive: false });

wrap.addEventListener("click", (e) => {
  if (!e.target.closest(".node-group") && state.selectedId) {
    state.selectedId = null;
    renderGraph(false);
  }
});

// Wire controls
document.getElementById("chk-cosmetic").addEventListener("change", (e) => {
  state.showCosmetic = e.target.checked;
  renderGraph(true);
});
document.getElementById("chk-live").addEventListener("change", (e) => {
  state.showLive = e.target.checked;
  renderGraph(true);
});
document.getElementById("chk-travel").addEventListener("change", (e) => {
  state.showTravel = e.target.checked;
  renderGraph(true);
});
document.getElementById("chk-sandbox").addEventListener("change", (e) => {
  state.showSandbox = e.target.checked;
  renderGraph(true);
});
document.getElementById("btn-dir").addEventListener("click", (e) => {
  state.horizontal = !state.horizontal;
  e.target.textContent = state.horizontal ? "Dir: L → R" : "Dir: T ↓ B";
  renderGraph(true);
});
document.getElementById("search-box").addEventListener("input", (e) => {
  state.search = e.target.value;
  renderGraph(false);
});
document.getElementById("btn-fit").addEventListener("click", () => fitToView());
document.getElementById("btn-clear").addEventListener("click", () => {
  state.selectedId = null;
  state.search = "";
  document.getElementById("search-box").value = "";
  renderGraph(false);
});

renderStatus();
renderGraph(true);
</script>
</body>
</html>`;
}

if (import.meta.main) {
  const pack = createGameContent();
  const graph = buildStateGraph(pack);
  const issues = verifyContentPack(pack);

  const payload: GraphPayload = {
    gameTitle: pack.gameTitle,
    generatedAt: new Date().toISOString(),
    startSceneId: pack.rules.startSceneId,
    graph,
    issues,
  };

  await Deno.mkdir("dist", { recursive: true });
  await Deno.writeTextFile("dist/graph.html", renderHtml(payload));

  const errCount = issues.filter((i) => i.severity === "error").length;
  const warnCount = issues.filter((i) => i.severity === "warning").length;
  console.log(
    `Generated dist/graph.html (${graph.nodes.length} nodes, ${graph.edges.length} edges, ${graph.cycles.length} cycles, ${errCount} errors, ${warnCount} warnings)`,
  );
}
