import { source } from '@/lib/source';
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  PageLastUpdate,
} from 'fumadocs-ui/layouts/docs/page';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { createRelativeLink } from 'fumadocs-ui/mdx';
import { getMDXComponents } from '@/components/mdx';
import { getIndexPageByFile } from '@/lib/kb-index';
import { PageHeader } from '@/components/kb/page-header';
import { StatusNotice } from '@/components/kb/notices';
import { AutoSections } from '@/components/kb/auto-sections';

export default async function Page(props: PageProps<'/kb/[[...slug]]'>) {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) notFound();

  const { body: MDX, toc } = await page.data.load();
  const indexPage = getIndexPageByFile(page.path);
  const lastModified = page.data.lastModified;

  return (
    <DocsPage toc={toc} full={page.data.full}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription className="mb-0">{page.data.description}</DocsDescription>
      {indexPage && <PageHeader page={indexPage} />}
      <DocsBody>
        {indexPage && <StatusNotice page={indexPage} />}
        <MDX
          components={getMDXComponents({
            pageId: indexPage?.id,
            relativeLink: createRelativeLink(source, page),
          })}
        />
      </DocsBody>
      {indexPage && <AutoSections page={indexPage} />}
      {lastModified && <PageLastUpdate date={new Date(lastModified)} className="mt-10" />}
    </DocsPage>
  );
}

export async function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata(props: PageProps<'/kb/[[...slug]]'>): Promise<Metadata> {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) notFound();

  return {
    title: page.data.title,
    description: page.data.description,
  };
}
