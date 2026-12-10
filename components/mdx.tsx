import defaultMdxComponents from 'fumadocs-ui/mdx';
import { Tab, Tabs } from 'fumadocs-ui/components/tabs';
import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';
import { Step, Steps } from 'fumadocs-ui/components/steps';
import type { MDXComponents } from 'mdx/types';
import type { AnchorHTMLAttributes, FC } from 'react';
import { Block } from './kb/block';
import { Embed } from './kb/embed';
import { WikiLink } from './kb/wiki-link';
import { NotebookCell } from './kb/notebook-cell';
import { CollectionView } from './kb/collection-view';
import { Prerequisites } from './kb/auto-sections';
import { KbImage } from './kb/kb-image';
import { Mermaid } from './kb/mermaid';

interface Context {
  /** 현재 페이지 ID (<Prerequisites /> 처럼 페이지에 묶인 컴포넌트가 씀) */
  pageId?: string;
  /** Fumadocs의 상대 경로 링크 컴포넌트 */
  relativeLink?: FC<AnchorHTMLAttributes<HTMLAnchorElement>>;
}

export function getMDXComponents(ctx: Context = {}, components?: MDXComponents) {
  const BaseLink = ctx.relativeLink ?? defaultMdxComponents.a;

  return {
    ...defaultMdxComponents,
    Tab,
    Tabs,
    Accordion,
    Accordions,
    Step,
    Steps,
    Block,
    Embed,
    NotebookCell,
    CollectionView,
    KbImage,
    Mermaid,
    Prerequisites: () => (ctx.pageId ? <Prerequisites id={ctx.pageId} /> : null),
    a: (props: AnchorHTMLAttributes<HTMLAnchorElement> & { 'data-kb-id'?: string }) => {
      const id = props['data-kb-id'];
      if (id && props.href) {
        return (
          <WikiLink id={id} href={props.href}>
            {props.children}
          </WikiLink>
        );
      }
      return <BaseLink {...props} />;
    },
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
