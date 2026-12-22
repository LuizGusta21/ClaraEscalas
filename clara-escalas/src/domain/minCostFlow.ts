/**
 * Min-cost max-flow by successive shortest paths (Bellman–Ford, one unit per
 * path) for the tiny graphs of the coverage advice and of the rest
 * distribution: a few dozen people × 7 days.
 *
 * Each edge has a pair of costs compared in order: `cost` first, `tie` only
 * between paths of equal cost. Both are exact integers, so a tie-break never
 * outweighs the main cost however many units flow. With every `tie` at 0 the
 * search is the plain scalar one (CLARA ≤ 2.13), path for path.
 */
export interface FlowEdge {
  to: number;
  rev: number;
  cap: number;
  cost: number;
  tie: number;
}

export class MinCostFlow {
  readonly graph: FlowEdge[][];
  constructor(size: number) {
    this.graph = Array.from({ length: size }, () => []);
  }
  add(from: number, to: number, cap: number, cost: number, tie = 0): FlowEdge {
    const forward: FlowEdge = { to, rev: this.graph[to].length, cap, cost, tie };
    this.graph[from].push(forward);
    this.graph[to].push({
      to: from,
      rev: this.graph[from].length - 1,
      cap: 0,
      cost: -cost,
      tie: -tie,
    });
    return forward;
  }
  /** Sends as many units as possible from `source` to `sink`; returns how many. */
  run(source: number, sink: number): number {
    const size = this.graph.length;
    let flow = 0;
    for (;;) {
      const dist = Array<number>(size).fill(Infinity);
      const distTie = Array<number>(size).fill(0);
      const prevNode = Array<number>(size).fill(-1);
      const prevEdge = Array<number>(size).fill(-1);
      dist[source] = 0;
      for (let round = 0; round < size; round++) {
        let changed = false;
        for (let node = 0; node < size; node++) {
          if (dist[node] === Infinity) continue;
          const edges = this.graph[node];
          for (let index = 0; index < edges.length; index++) {
            const edge = edges[index];
            if (edge.cap <= 0) continue;
            const cost = dist[node] + edge.cost;
            const tie = distTie[node] + edge.tie;
            if (
              cost < dist[edge.to] ||
              (cost === dist[edge.to] && tie < distTie[edge.to])
            ) {
              dist[edge.to] = cost;
              distTie[edge.to] = tie;
              prevNode[edge.to] = node;
              prevEdge[edge.to] = index;
              changed = true;
            }
          }
        }
        if (!changed) break;
      }
      if (dist[sink] === Infinity) return flow;
      for (let node = sink; node !== source; node = prevNode[node]) {
        const edge = this.graph[prevNode[node]][prevEdge[node]];
        edge.cap -= 1;
        this.graph[node][edge.rev].cap += 1;
      }
      flow += 1;
    }
  }
}
