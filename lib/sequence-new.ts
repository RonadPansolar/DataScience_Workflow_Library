import { sequenceId } from '@dsl/validate/sequence';

export const DEFAULT_SEED = 42;
export const newSequenceId = (): string => sequenceId(Date.now(), crypto.getRandomValues(new Uint8Array(16)));
