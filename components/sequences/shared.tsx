'use client';
/** 목록과 작성 화면이 함께 쓰는 것: 보일 방법, 어휘의 이름, 빠진 것이 있는지의 표시 */
import { Check, CircleAlert, TriangleAlert } from 'lucide-react';
import type { ExtensionFinding } from '@dsl/validate/extension';
import type { MethodInfo, SequenceBody } from '@dsl/validate/sequence';
import { explainFinding, type ExplainContext } from '@dsl/validate/sequence-problems';
import type { SequenceData } from '@/lib/sequence-data';
import { Why } from './parts';

const REASONS = 4;

/** 작업자에게 보일 방법: 공개한 것과, 이미 고른 것(그 뒤로 공개가 풀렸거나 폐기된 것) */
export function visibleMethods(data: SequenceData, body?: SequenceBody): ReadonlyMap<string, MethodInfo> {
  const used = new Set(body?.steps.flatMap((step) => Object.values(step.choices).flatMap((choice) => choice.options.map((option) => option.method))));
  return new Map(data.methods.filter((method) => method.status === 'published' || used.has(method.id)).map((method) => [method.id, method]));
}

export const explainContext = (data: SequenceData, methods: ReadonlyMap<string, MethodInfo>): ExplainContext => ({
  tasks: data.tasks,
  methods,
  phaseTitle: (id) => data.phases[id]?.title ?? id,
  noMethod: '이 자리에 고를 방법을 라이브러리가 아직 공개하지 않았습니다. 공개하면 여기에 나타납니다.',
  unpublished: '공개한 방법으로 바꾸세요.',
});

export const vocabName = (data: SequenceData, group: 'target_kinds' | 'var_types' | 'contexts' | 'data_conditions', key: string) => data.vocab[group].find((item) => item.key === key)?.label ?? key;

export const dataNote = (data: SequenceData, body: SequenceBody): string => {
  const count = Object.values(body.dataProfile.features).reduce((sum, n) => sum + n, 0);
  return `${vocabName(data, 'target_kinds', body.dataProfile.target.kind)} · 변수 ${count}개`;
};

/** 빠진 것이 있는지. 고칠 것이 있어도 저장과 내보내기는 됩니다. */
export function SequenceState({ body, findings, data }: { body: SequenceBody; findings: readonly ExtensionFinding[]; data: SequenceData }) {
  const errors = findings.filter((finding) => finding.level === 'error');
  const shown = errors.length ? errors : findings.filter((finding) => finding.level === 'warning');
  if (!shown.length)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-green-800 dark:text-green-300">
        <Check className="size-3.5" aria-hidden="true" /> 빠진 것 없음
      </span>
    );
  const context = explainContext(data, visibleMethods(data, body));
  const Icon = errors.length ? CircleAlert : TriangleAlert;
  return (
    <Why
      className={errors.length ? 'text-red-700 dark:text-red-300' : 'text-amber-800 dark:text-amber-300'}
      title={errors.length ? '이것을 고치면 시퀀스가 완성됩니다' : '그대로 써도 되지만 확인해 보세요'}
      label={
        <>
          <Icon className="size-3.5" aria-hidden="true" /> {errors.length ? '고칠 것' : '확인할 것'} {shown.length}
        </>
      }
    >
      <ul className="mt-1.5 list-none space-y-2 p-0">
        {shown.slice(0, REASONS).map((finding) => {
          const reason = explainFinding(finding, body, context);
          return (
            <li key={finding.message}>
              {reason.what}
              {reason.todo ? <span className="block text-fd-muted-foreground">{reason.todo}</span> : null}
            </li>
          );
        })}
        {shown.length > REASONS ? <li className="text-fd-muted-foreground">그 밖에 {shown.length - REASONS}개는 시퀀스를 열면 &quot;이 시퀀스의 문제&quot;에 있습니다.</li> : null}
      </ul>
    </Why>
  );
}
