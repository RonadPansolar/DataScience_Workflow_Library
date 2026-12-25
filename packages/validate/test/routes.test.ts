/**
 * 엣지 손잡이와 경로(로드맵 편집기 정책안 5.2)
 *
 * - 앞 단계 상자로 되돌아가는 판단 갈래는 상자들을 가로지르지 않게 위로 돌아 단계 상자 위쪽 손잡이로 들어갑니다(route: 'over').
 * - 지금 로드맵(f1d89ff)에는 그런 갈래가 없어 화면 데이터가 바뀌지 않습니다(parity.test.ts).
 * - 단계 상자는 네 면 모두 들어오고 나가는 손잡이를 가지므로, 손잡이를 적은 선의 손잡이 이름이 늘 있는 이름입니다.
 * 실행: pnpm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRoadmapView, type RoadmapPage } from '../src/index.ts';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(FIX, name), 'utf8'));
const pages: Record<string, RoadmapPage> = read('pages.json');

type Edge = { id: string; type: string; from: string; to: string; label?: string; fromSide?: string; toSide?: string };

/** 평가 단계에 "배포해도 되는가?"를 더하고 예 → 배포, 아니오 → 비즈니스 이해(관리자 22.4 확인과 같은 모양) */
function withDeployDecision(no: Partial<Edge> = {}) {
  const roadmap = read('crisp-dm.json');
  roadmap.nodes.push({ id: 'dec-deploy-ok', type: 'decision', parent: 'phase-ev', title: '배포해도 되는가?', description: '판단 기준' });
  roadmap.edges.push(
    { id: 's-ev-dec', type: 'sequence', from: 'ev-determine-next-steps', to: 'dec-deploy-ok' },
    { id: 'b-deploy-ok-yes', type: 'branch', from: 'dec-deploy-ok', to: 'phase-de', label: '예' },
    { id: 'b-deploy-ok-no', type: 'branch', from: 'dec-deploy-ok', to: 'phase-bu', label: '아니오', ...no },
  );
  const result = buildRoadmapView(roadmap, pages);
  assert.equal(result.findings.filter((f) => f.level === 'error').length, 0, JSON.stringify(result.findings));
  return result.view!;
}

// 단계 상자(PhaseNode)와 작업·판단·최종 산출물(SideHandles)이 가진 손잡이(packages/roadmap-ui/src/nodes.tsx)
const SIDES = ['top', 'right', 'bottom', 'left'];
function handleExists(type: string, handle: string, kind: 'source' | 'target', topIn: number): boolean {
  if (type !== 'phase') return SIDES.some((side) => handle === `${side}-${kind === 'source' ? 'out' : 'in'}`);
  if (kind === 'source') return SIDES.some((side) => handle === `${side}-out`);
  if (SIDES.some((side) => handle === `${side}-in`)) return true;
  const slot = /^top-in-(\d+)$/.exec(handle);
  return slot !== null && Number(slot[1]) < topIn;
}

test('앞 단계로 되돌아가는 판단 갈래는 위로 돌아 단계 상자 위쪽 손잡이로 들어갑니다', () => {
  const view = withDeployDecision();
  const no = view.edges.find((e) => e.id === 'b-deploy-ok-no')!;
  assert.equal(no.route, 'over');
  assert.equal(no.sourceHandle, 'left-out');
  // 비즈니스 이해에는 되돌아가기 점선 3개(du·ev·de)가 먼저 손잡이를 쓰고, 위로 도는 갈래는 그 오른쪽
  assert.equal(no.targetHandle, 'top-in-3');
  const bu = view.nodes.find((n) => n.id === 'phase-bu');
  assert.equal(bu?.type === 'phase' ? bu.feedbackInHandles : -1, 4);
  // 앞으로 가는 갈래("예" → 배포)와 같은 단계 안으로 도는 갈래는 그대로
  const yes = view.edges.find((e) => e.id === 'b-deploy-ok-yes')!;
  assert.equal(yes.route, undefined);
  assert.equal(yes.sourceHandle, 'right-out');
  assert.equal(view.edges.find((e) => e.id === 'b-data-no')?.route, undefined);
});

test('손잡이를 적은 갈래는 적은 대로 그리고, 위로 돌리지 않습니다', () => {
  const view = withDeployDecision({ fromSide: 'bottom', toSide: 'top' });
  const no = view.edges.find((e) => e.id === 'b-deploy-ok-no')!;
  assert.equal(no.route, undefined);
  assert.equal(no.sourceHandle, 'bottom-out');
  assert.equal(no.targetHandle, 'top-in');
});

test('어느 손잡이를 적어도 노드에 있는 손잡이로 이어집니다(선이 사라지지 않음)', () => {
  for (const from of SIDES) {
    for (const to of SIDES) {
      const view = withDeployDecision({ fromSide: from, toSide: to });
      const byId = new Map(view.nodes.map((n) => [n.id, n]));
      for (const e of view.edges) {
        const s = byId.get(e.source)!;
        const t = byId.get(e.target)!;
        const topIn = t.type === 'phase' ? t.feedbackInHandles : 0;
        assert.ok(handleExists(s.type, e.sourceHandle, 'source', 0), `${e.id}: ${s.type}에 ${e.sourceHandle} 없음`);
        assert.ok(handleExists(t.type, e.targetHandle, 'target', topIn), `${e.id}: ${t.type}에 ${e.targetHandle} 없음`);
      }
    }
  }
});
