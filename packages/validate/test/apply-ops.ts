/**
 * 검사 문장 동등 시험의 표본 조작. 표본(fixtures/cases.json)의 조작을 로드맵 JSON과 페이지 색인에 적용합니다.
 * 같은 조작을 f1d89ff의 검사 스크립트에 적용해 받은 결과가 fixtures/expected.json입니다.
 */
export type Op =
  | { op: 'node.set'; id: string; field: string; value: unknown }
  | { op: 'node.add'; node: Record<string, unknown> }
  | { op: 'node.remove'; id: string }
  | { op: 'edge.set'; id: string; field: string; value: unknown }
  | { op: 'edge.add'; edge: Record<string, unknown> }
  | { op: 'edge.remove'; id: string }
  | { op: 'page.set'; id: string; field: string; value: unknown };

export interface Case {
  name: string;
  ops: Op[];
}

type Item = Record<string, unknown>;
type Roadmap = { nodes: Item[]; edges: Item[] } & Item;

function setField(item: Item, field: string, value: unknown) {
  if (value === null) delete item[field];
  else item[field] = value;
}

/** 조작을 적용한 사본을 돌려줍니다. 원본은 바꾸지 않습니다. */
export function applyOps<P extends Record<string, { props: Record<string, unknown> }>>(
  roadmap: unknown,
  pages: P,
  ops: readonly Op[],
): { roadmap: Roadmap; pages: P } {
  const r = structuredClone(roadmap) as Roadmap;
  const p = structuredClone(pages);
  for (const op of ops) {
    switch (op.op) {
      case 'node.set': {
        const n = r.nodes.find((x) => x.id === op.id);
        if (!n) throw new Error(`표본의 노드 ${op.id}가 없습니다`);
        setField(n, op.field, op.value);
        break;
      }
      case 'node.add':
        r.nodes.push(structuredClone(op.node));
        break;
      case 'node.remove':
        r.nodes = r.nodes.filter((x) => x.id !== op.id);
        break;
      case 'edge.set': {
        const e = r.edges.find((x) => x.id === op.id);
        if (!e) throw new Error(`표본의 엣지 ${op.id}가 없습니다`);
        setField(e, op.field, op.value);
        break;
      }
      case 'edge.add':
        r.edges.push(structuredClone(op.edge));
        break;
      case 'edge.remove':
        r.edges = r.edges.filter((x) => x.id !== op.id);
        break;
      case 'page.set': {
        const page = p[op.id];
        if (!page) throw new Error(`표본의 페이지 ${op.id}가 없습니다`);
        setField(page.props, op.field, op.value);
        break;
      }
    }
  }
  return { roadmap: r, pages: p };
}
