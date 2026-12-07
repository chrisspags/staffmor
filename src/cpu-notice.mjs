export function routineCpuNoticeSpeaker(text) {
  if (typeof text !== 'string' || /[\r\n]/.test(text)) return null;
  const match = /^\s*(?:@[A-Za-z][\w.-]*[\s,]+)*CPU\s+(?:CLAIM|RELEASE)\s+([A-Za-z][A-Za-z.-]*)(?:\d+)?\s*:\s*\S/i.exec(text);
  return match ? match[1].toLowerCase() : null;
}
