export const EARLIER_RELEASES = Object.freeze([
  'staffmor-0.1.0-64897bfa6e99',
  'staffmor-0.1.0-e0138500af4e',
  'staffmor-0.1.0-20ec3af6508c',
  'staffmor-0.1.0-261e92125744',
  'staffmor-0.1.0-225915c23949',
  'staffmor-0.1.0-cc83d405e824',
  'staffmor-0.1.0-04c68ef58388',
  'staffmor-0.1.0-dbacae3f6632',
  'staffmor-0.1.0-e3eb3352dc04',
  'staffmor-0.1.0-e8afe21c29b0',
  'staffmor-0.1.0-59a831ec310e',
  'staffmor-0.1.0-6e227611c801',
  'staffmor-0.1.0-3896e98b484d',
  'staffmor-0.1.0-b4595fa98299',
  'staffmor-0.1.0-9786d2612528',
  'staffmor-0.1.0-fea66aa91ae6',
  'staffmor-0.1.0-1efb26c0f502',
  'staffmor-0.1.0-609a9a970087',
  'staffmor-0.1.0-803737257dc3',
  'staffmor-0.1.0-3908d81daad6',
  'staffmor-0.1.0-788fd4a268e9',
  'staffmor-0.1.0-f299a56e0d8f',
  'staffmor-0.1.0-8815749188f2',
  'staffmor-0.1.0-0bad0bad0bad',
  'staffmor-0.1.0-10d4314f4ea4',
  'staffmor-0.1.0-1777d5ee318e',
  'staffmor-0.1.0-1ab0790adabb',
  'staffmor-0.1.0-1f0d4300b469',
  'staffmor-0.1.0-20f0da0868bb',
  'staffmor-0.1.0-21a70409b4f5',
  'staffmor-0.1.0-3fc61c33d574',
  'staffmor-0.1.0-48ebf7a8f91a',
  'staffmor-0.1.0-4d9d1d2d01e3',
  'staffmor-0.1.0-4dff11cae0d8',
  'staffmor-0.1.0-5596c7731069',
  'staffmor-0.1.0-5c693a69c218',
  'staffmor-0.1.0-6475c4fd8366',
  'staffmor-0.1.0-692511aba8a5',
  'staffmor-0.1.0-6cd292cb5a87',
  'staffmor-0.1.0-800aa2131a4a',
  'staffmor-0.1.0-8aaf89f47d11',
  'staffmor-0.1.0-9a1a7de48e24',
  'staffmor-0.1.0-a4e38752e9a9',
  'staffmor-0.1.0-a9e575c1d9bb',
  'staffmor-0.1.0-a9ebd288a53e',
  'staffmor-0.1.0-bb2bdedcdb29',
  'staffmor-0.1.0-bbd98ba4028f',
  'staffmor-0.1.0-bd83d47db57b',
  'staffmor-0.1.0-c69e4fd1122e',
  'staffmor-0.1.0-c7910f42c86d',
  'staffmor-0.1.0-d1c595f7ed6f',
  'staffmor-0.1.0-d25e5be40414',
  'staffmor-0.1.0-d5eb8261bbde',
  'staffmor-0.1.0-f4b0a2cf205c',
  'staffmor-0.1.0-fba3cb38a8fb',
  'staffmor-0.1.0-192633d2b8d1',
  'staffmor-0.1.0-3747a2555484',
  'staffmor-0.1.0-3c98f07e5028',
  'staffmor-0.1.0-b163cc985b26',
  'staffmor-0.1.0-43173a013f6f',
  'staffmor-0.1.0-d1ae58e75ad9',
  'staffmor-0.1.0-947074fe9ff8',
  'staffmor-0.1.0-a6376fb0d068',
  'staffmor-0.1.0-58f9c680fc5a',
  'staffmor-0.1.0-bea5bbd4b0a2',
  'staffmor-0.1.0-c1e9c9ab7107',
  'staffmor-0.1.0-8fe012aacd79',
  'staffmor-0.1.0-b7b052212b72',
  'staffmor-0.1.0-82befaf8f96a',
  'staffmor-0.1.0-ade2c77460d7',
  'staffmor-0.1.0-7a63b81918aa',
  'staffmor-0.1.0-61bdf053ca08',
  'staffmor-0.1.0-4bd7bfe499b6',
  'staffmor-0.1.0-daeeabc61a66',
  'staffmor-0.1.0-26e0e5d719f2',
  'staffmor-0.1.0-3b2b87a6cff5',
  'staffmor-0.1.0-e960551d7b8d',
  'staffmor-0.1.0-0209482659d8',
  'staffmor-0.1.0-73df4f1ad16e',
  'staffmor-0.1.0-8cba207984f5',
  'staffmor-0.1.0-b09553e6474f',
  'staffmor-0.1.0-f5d02c68fa1e',
  'staffmor-0.1.0-a9adfd350607',
  'staffmor-0.1.0-04f6d9e44536',
  'staffmor-0.1.0-7ef5f0361d90',
  'staffmor-0.1.0-3d38071f618c',
]);
export const EARLIER_HINT = 'it is an earlier release than the one this office runs';

export function downgradeOf(name, { installed, history = [] }) {
  if (!name) return 'no release named';
  if (name === installed) return 'it is the version this office already runs';
  if (EARLIER_RELEASES.includes(name)) return EARLIER_HINT;
  const next = new Map();
  for (const j of history) {
    if (!j.from || !j.to || !['committed', 'rolled-back'].includes(j.state)) continue;
    if (!next.has(j.from)) next.set(j.from, new Set());
    next.get(j.from).add(j.to);
  }
  const seen = new Set([name]);
  const todo = [name];
  while (todo.length) {
    for (const to of next.get(todo.pop()) || []) {
      if (to === installed) return 'this office updated from it to the version it runs now';
      if (!seen.has(to)) { seen.add(to); todo.push(to); }
    }
  }
  return null;
}
