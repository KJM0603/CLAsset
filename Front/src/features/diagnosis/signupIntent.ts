export type DiagnosisSignupIntent =
  { action: 'START_LEARNING' } | { action: 'COMPLETE_CHAPTER_1' };

export interface DiagnosisSignupNavigationState {
  diagnosisSignupIntent: DiagnosisSignupIntent;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function diagnosisSignupState(
  intent: DiagnosisSignupIntent,
): DiagnosisSignupNavigationState {
  return { diagnosisSignupIntent: intent };
}

export function readDiagnosisSignupIntent(
  state: unknown,
): DiagnosisSignupIntent | null {
  if (!isRecord(state) || !isRecord(state.diagnosisSignupIntent)) return null;

  const action = state.diagnosisSignupIntent.action;
  return action === 'START_LEARNING' || action === 'COMPLETE_CHAPTER_1'
    ? { action }
    : null;
}
