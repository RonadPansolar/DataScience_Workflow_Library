import { defineConfig } from 'fumadocs-mdx/config';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { remarkMdxMermaid } from 'fumadocs-core/mdx-plugins';
import { remarkWiki } from './plugins/remark-wiki';

// 모든 컬렉션에 적용되는 MDX 설정 (정책: 수식은 LaTeX + KaTeX, 위키링크·삽입 인용, 명세 1.1: Mermaid 흐름도)
export default defineConfig({
  mdxOptions: {
    remarkPlugins: (v) => [remarkMath, remarkWiki, remarkMdxMermaid, ...v],
    rehypePlugins: (v) => [rehypeKatex, ...v],
  },
});
