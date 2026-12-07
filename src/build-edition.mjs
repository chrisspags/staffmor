export const BUILD_EDITION = 'oss';
export const isPaidBuild = () => BUILD_EDITION === 'paid';
export const PAID_CODEX_MESSAGE =
  'Add an OpenAI API key, or open this folder in Codex and say “Check Staffmor for work.”';
export function assertCodexAppServerAllowed(where) {
  if (isPaidBuild()) {
    throw Object.assign(new Error(PAID_CODEX_MESSAGE), { code: 'PAID_APP_SERVER_FORBIDDEN', where: where || null });
  }
}
