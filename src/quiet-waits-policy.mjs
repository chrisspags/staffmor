
export function quietRepairNoticeDecision({ repair = null } = {}) {
  if (repair && repair.state === 'done') {
    return { postNote: false, clearWait: true, clearedBy: 'repair', escalate: false, cause: null };
  }
  if (repair && repair.state === 'failed') {
    return {
      postNote: true,
      clearWait: false,
      clearedBy: null,
      escalate: true,
      cause: repair.cause || 'the bridge gave no cause',
    };
  }
  return { postNote: false, clearWait: false, clearedBy: null, escalate: false, cause: null };
}
