import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { defineTranslations } from 'fumadocs-core/i18n';
import { uiTranslations } from 'fumadocs-ui/i18n';
import { ko } from '@fumadocs/language/ko';
import { Map, BookOpen, ListOrdered } from 'lucide-react';
import { appShortName, kbRoute, roadmapRoute, sequencesRoute } from './shared';

export const translations = defineTranslations().extend(uiTranslations()).preset(ko());

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="inline-flex items-center gap-2 font-semibold">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <rect x="2" y="4" width="5" height="16" rx="1.5" fill="var(--color-sky-500)" />
            <rect x="9.5" y="4" width="5" height="16" rx="1.5" fill="var(--color-teal-500)" />
            <rect x="17" y="4" width="5" height="16" rx="1.5" fill="var(--color-amber-500)" />
          </svg>
          {appShortName}
        </span>
      ),
    },
    links: [
      { text: '로드맵', url: roadmapRoute, icon: <Map />, active: 'nested-url' },
      { text: '지식 베이스', url: kbRoute, icon: <BookOpen />, active: 'nested-url' },
      { text: '실험 시퀀스', url: sequencesRoute, icon: <ListOrdered />, active: 'nested-url' },
    ],
  };
}
