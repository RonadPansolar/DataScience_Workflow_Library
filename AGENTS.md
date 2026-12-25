# 작업 안내 (AI 코딩 도구용)

이 저장소는 CRISP-DM 기반 "DataScience 작업 프로세스 라이브러리"입니다. 사람용 설명은 README.md에 있습니다.

작업을 시작하기 전에 HANDOVER.md(명세서 및 인수인계서)를 먼저 읽으세요. 지금까지의 결정, 콘텐츠 현황, 정책과 다르게 구현한 점, 다음 할 일이 정리되어 있습니다. 작업을 마치면 그 문서의 현황과 다음 할 일도 갱신합니다.

## 반드시 지킬 것

- 내용을 고친 뒤에는 `pnpm index`로 검사합니다. 오류가 0개여야 합니다.
- 페이지 id는 파일 이름과 같고, 한 번 정하면 바꾸지 않습니다. 바꿔야 하면 새 페이지의 `former_ids`에 옛 id를 남깁니다.
- 관계는 한쪽에만 적습니다(step→theories/code, code→theories, error→steps/code, guide→steps, term→theory, theory→prerequisites).
- 같은 설명을 두 번 쓰지 않습니다. 이미 있는 내용은 `[[id]]`로 링크하거나 `![[id#블록]]`으로 삽입합니다.
- 작업 사이의 흐름은 `content/roadmap/crisp-dm.json`의 엣지에만 적습니다. 로드맵을 바꾸면 `version`을 올리고 `CHANGELOG.md`에 한 줄을 남깁니다.
- 새 태그는 `content/tags.json`에 먼저 등록합니다.
- MDX 본문에서 `**굵게**`는 닫는 `**` 바로 앞이 문장부호(`)`, `"`)이고 바로 뒤가 한글이면 깨집니다. `**결측치**(missing)`처럼 괄호를 굵게 밖으로 빼세요.
- 노트북을 고치면 `pnpm notebooks`로 다시 실행해 출력까지 저장합니다.
- 태그 이름에는 공백을 쓰지 않습니다(`기술-통계`). 이미지는 페이지 폴더의 `_assets/<페이지 id>/<페이지 id>--<설명>.<확장자>`에 두고 `![[이름|대체 텍스트]]`로 씁니다. 2MB를 넘으면 실패합니다.
- 메뉴 순서는 폴더의 `meta.json` `pages`에 적습니다. 끝의 `"..."`는 빠진 페이지를 보여 주는 안전장치입니다.
- 로드맵 화면에서 사용자가 고친 내용(작업자 모드: 옮기기·숨기기·내 노드·내 연결선)은 sessionStorage에만 두고 원본(`crisp-dm.json`)에는 절대 반영하지 않습니다. 어떤 서버에도 보내지 않고 파일로 내려받기만 합니다(`scripts/check-site-safety.ts`가 빌드 결과를 봄). 탭 저장 형식(schema)을 바꾸면 `@dsl/validate/roadmap-edit`의 변환을 더합니다.
- 로드맵 화면의 편집 부품(창, 검사, 파일)은 편집을 시작할 때 늦게 불러옵니다. 첫 화면 묶음에는 Zod를 쓰는 부품 코드(`@dsl/schema/roadmap-edit`, `@dsl/validate/roadmap-edit-check`)를 직접 import하지 않습니다. 임시 편집이 없을 때의 로드맵 화면은 동등 시험(`equivalence.yml`)이 픽셀까지 기준 빌드와 견주므로, 늘 보이는 자리에 새 단추를 두지 않습니다.
- 콘텐츠 입력 규칙을 바꾸면 claude.ai 프로젝트 문서 `spec/콘텐츠-입력-명세.md`도 함께 고칩니다.
- 로드맵 스키마·검사·배치 계산·노드 부품은 공용 부품 `packages/`(`@dsl/schema`, `@dsl/validate`, `@dsl/roadmap-ui`)에 있고, 편집기 웹앱(`RonadPansolar/DataScience_Workflow_Editor`)이 커밋을 고정해 함께 씁니다. 부품은 파일 시스템·네트워크·Next.js·`@/` 별칭을 쓰지 않고, 상대 import에 `.ts`/`.tsx`를 붙입니다. 바꾸면 `pnpm test`를 돌리고, 저장소 검사의 문장이나 화면이 바뀌는 변경이면 Pull Request 본문에 편집기 쪽 영향을 적습니다.
- 로드맵 확장(구축 6-1): 작업 노드의 `slots`, `content/roadmap/vocab.json`(통제 어휘), `content/kb/methods/**`(방법·방법군), `content/roadmap/recipes/*.json`. 스키마는 `@dsl/schema/extension`, 규칙 S·M·K·Q는 `@dsl/validate/extension`에 있고 편집기도 같은 코드를 씁니다. 방법 폴더마다 방법군 `index.mdx`(`type: family`, id `fam-…`)를 두고, 분류값은 어휘에 있는 것만 씁니다. 어휘 값은 지우거나 이름을 바꾸지 않고 `deprecated`와 `replaced_by`를 씁니다. 규칙을 바꾸면 `packages/validate/test/extension.test.ts`의 표본과 `pnpm index:sample`(견본 방법 3개)을 함께 봅니다. 견본은 시험 자료라 `content/`에 넣지 않습니다.
- `main`에는 Pull Request로만 합칩니다. GitHub Actions(`.github/workflows/ci.yml`)의 "콘텐츠 검사와 빌드"가 통과해야 합니다.

## Fumadocs

이 사이트는 Next.js 위의 [Fumadocs](https://fumadocs.dev)로 만들었습니다. API가 학습 데이터와 다를 수 있으니 작업에 맞는 문서를 확인하세요.

- Writing pages: https://fumadocs.dev/docs/next/markdown.md
- Organizing pages and folders: https://fumadocs.dev/docs/next/page-conventions.md
- Customizing the UI: https://fumadocs.dev/docs/next/guides/customize-ui.md
- Other tasks: https://fumadocs.dev/llms.txt
