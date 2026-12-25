/**
 * 시험이 기대하는 정본 로드맵의 판과 개수. 숫자를 시험에 적어 두면 로드맵 반영(판 올리기)마다 시험이 깨지므로,
 * 빌드에 쓴 것과 같은 content/roadmap/crisp-dm.json에서 읽습니다.
 */
import fs from 'node:fs';
import path from 'node:path';

const roadmap = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'content/roadmap/crisp-dm.json'), 'utf8')) as {
  version: number;
  nodes: unknown[];
  edges: unknown[];
};

/** 정본의 판 */
export const VERSION = roadmap.version;
/** 정본과 다른 판(판이 다른 파일·탭 저장 시험에 씀) */
export const OTHER_VERSION = roadmap.version + 6;
/** 캔버스에 그려지는 노드(단계 상자 포함)와 엣지 수 */
export const NODE_COUNT = roadmap.nodes.length;
export const EDGE_COUNT = roadmap.edges.length;
