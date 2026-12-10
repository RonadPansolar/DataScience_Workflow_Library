'use client';
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  type SharedProps,
} from 'fumadocs-ui/components/dialog/search';
import { useStaticSearch } from 'fumadocs-core/search/client';

export default function DefaultSearchDialog(props: SharedProps) {
  // 정적 내보내기에서 확장자가 있어야 어느 호스팅에서도 JSON으로 제공됩니다.
  // GitHub Pages 하위 주소(/저장소 이름/)에서도 찾도록 basePath를 붙입니다.
  const search = useStaticSearch({ from: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/api/search.json` });

  return (
    <SearchDialog {...search} {...props}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchDialogList />
      </SearchDialogContent>
    </SearchDialog>
  );
}
