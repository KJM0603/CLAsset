import { describe, expect, it } from 'vitest';

import {
  diagnosisSignupState,
  readDiagnosisSignupIntent,
} from '@/features/diagnosis/signupIntent';

describe('진단 회원가입 후 작업', () => {
  it.each(['START_LEARNING', 'COMPLETE_CHAPTER_1'] as const)(
    '%s 작업만 전달한다',
    (action) => {
      const state = diagnosisSignupState({ action });
      expect(readDiagnosisSignupIntent(state)).toEqual({ action });
    },
  );

  it('임의 작업은 무시한다', () => {
    expect(
      readDiagnosisSignupIntent({
        diagnosisSignupIntent: { action: 'OPEN_EXTERNAL_URL' },
      }),
    ).toBeNull();
  });
});
