import { loader } from 'fumadocs-core/source';
import { defineDocs } from 'fumadocs-mdx/macro';
import { metaSchema } from 'fumadocs-core/source/schema';
import { lucideIconsPlugin } from 'fumadocs-core/source/lucide-icons';
import { statusBadgesPlugin } from 'fumadocs-core/source/status-badges';
import { schemaForPath, STATUS_LABEL } from './kb-schema';
import { kbRoute } from './shared';

/**
 * 지식 베이스 컬렉션: content/kb
 * 파일 경로(컬렉션 폴더)에 따라 유형별 속성 스키마로 검증합니다. (lib/kb-schema.ts)
 */
const kb = defineDocs({
  dir: 'content/kb',
  docs: {
    // . 이나 _ 로 시작하는 폴더(.obsidian, .trash, _templates, _assets)는 페이지로 읽지 않습니다. (명세 1.1)
    files: ['**/*.{mdx,md}', '!**/_*/**', '!**/.*/**'],
    schema: ({ path }) => schemaForPath(path),
    lastModified: true,
  },
  meta: {
    files: ['**/meta.json', '!**/_*/**', '!**/.*/**'],
    schema: metaSchema,
  },
});

export const source = loader({
  baseUrl: kbRoute,
  source: kb.toFumadocsSource(),
  plugins: [
    lucideIconsPlugin(),
    // 사이드바: 공개 페이지는 표시 없음, 나머지는 상태 배지
    statusBadgesPlugin({
      renderBadge: (status) =>
        status === 'published' ? null : (
          <span className="kb-status-badge" data-status={status}>
            {STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? status}
          </span>
        ),
    }),
  ],
});
