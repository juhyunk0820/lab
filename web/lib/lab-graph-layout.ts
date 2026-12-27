import { relationsOf, type LabGraph, type NodeType } from "./lab-graph.ts";

export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 640;
export type MapNode = { id: string; type: NodeType; name: string; text: string; href?: string; x: number; y: number; r: number; relations: { label: string; items: { id: string; name: string }[] }[] };
export type GraphMap = { nodes: MapNode[]; edges: { from: string; to: string }[] };

/** Which names can be written without covering each other. Nodes come in order of importance; `always` ones are never left out. */
export function roomForNames(nodes: { id: string; name: string; x: number; y: number; r: number; always: boolean }[]): Set<string> {
  const placed: { x: number; y: number; half: number }[] = [];
  const fits = new Set<string>();
  for (const { id, name, x, y, r, always } of nodes) {
    const half = [...shortName(name)].reduce((sum, letter) => sum + (letter.charCodeAt(0) < 0x1100 ? 8 : 14), 0) / 2;
    const line = y + r + 18;
    if (!always && placed.some(other => Math.abs(other.x - x) < other.half + half + 4 && Math.abs(other.y - line) < 18)) continue;
    placed.push({ x, y: line, half });
    fits.add(id);
  }
  return fits;
}
export const shortName = (name: string) => name.length > 16 ? `${name.slice(0, 15)}…` : name;

/** Connected nodes pull together, all nodes push apart. No randomness: the same content always gives the same picture. */
export function layoutGraph(graph: LabGraph): GraphMap {
  const nodes = [...graph.nodes.values()].filter(node => node.type !== "passage");
  const edges = graph.edges.filter(edge => edge.type !== "partOf");
  const index = new Map(nodes.map((node, i) => [node.id, i]));
  const degree = nodes.map(node => graph.links.get(node.id)!.filter(edge => edge.type !== "partOf").length);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const points = nodes.map((_, i) => ({ x: Math.cos(i * golden) * 30 * Math.sqrt(i + 1), y: Math.sin(i * golden) * 30 * Math.sqrt(i + 1) }));
  for (let round = 0, heat = 40; round < 350; round++, heat *= 0.988) {
    const move = points.map(point => ({ x: -point.x * 0.045, y: -point.y * 0.075 }));
    for (let a = 0; a < points.length; a++) for (let b = a + 1; b < points.length; b++) {
      const dx = points[a].x - points[b].x, dy = points[a].y - points[b].y;
      // Projects always show their names, so they need more room between them.
      const push = (nodes[a].type === "project" && nodes[b].type === "project" ? 26000 : 5200) / Math.max(60, dx * dx + dy * dy);
      move[a].x += dx * push; move[a].y += dy * push; move[b].x -= dx * push; move[b].y -= dy * push;
    }
    for (const edge of edges) {
      const a = index.get(edge.from)!, b = index.get(edge.to)!;
      const dx = points[b].x - points[a].x, dy = points[b].y - points[a].y;
      const pull = 0.09 * (Math.hypot(dx, dy) - 70) / Math.max(1, Math.hypot(dx, dy));
      move[a].x += dx * pull; move[a].y += dy * pull; move[b].x -= dx * pull; move[b].y -= dy * pull;
    }
    points.forEach((point, i) => {
      const size = Math.hypot(move[i].x, move[i].y) || 1;
      point.x += move[i].x / size * Math.min(size, heat); point.y += move[i].y / size * Math.min(size, heat);
    });
  }
  const span = (key: "x" | "y") => { const values = points.map(point => point[key]); return { low: Math.min(...values), size: Math.max(1, Math.max(...values) - Math.min(...values)) }; };
  const [horizontal, vertical] = [span("x"), span("y")];
  return {
    nodes: nodes.map((node, i) => ({ id: node.id, type: node.type, name: node.name, text: node.text, href: node.href, relations: relationsOf(graph, node.id),
      x: Math.round(70 + (points[i].x - horizontal.low) / horizontal.size * (MAP_WIDTH - 140)), y: Math.round(40 + (points[i].y - vertical.low) / vertical.size * (MAP_HEIGHT - 90)),
      r: node.type === "project" ? 15 : Math.min(13, 6 + degree[i]) })),
    edges: edges.map(({ from, to }) => ({ from, to })),
  };
}
