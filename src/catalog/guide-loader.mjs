import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const hash = text => createHash('sha256').update(text).digest('hex');
export async function loadSelectedGuidance(catalog, key, { root = path.dirname(new URL(import.meta.url).pathname), read = readFile } = {}) {
  const profile = catalog.entries.find(p => p.key === key || p.publicId === key);
  if (!profile) throw Error('Unknown selected profile');
  if (profile.dispatchEligible !== true || profile.safetyStatus !== 'REVIEWED_COMPACT_RECIPE') throw Error('Selected profile is quarantined');
  const common = await read(path.resolve(root, catalog.commonGuideRef.path));
  if (hash(common) !== catalog.commonGuideRef.sha256) throw Error('Common guidance changed');
  const source = await read(path.resolve(root, profile.guideRef.path));
  if (hash(source) !== profile.guideRef.sha256) throw Error('Selected guidance changed');
  let profileText = source.toString('utf8');
  if (profile.guideRef.profileKey) {
    const selected = JSON.parse(profileText).profiles.find(p => p.key === key);
    if (!selected) throw Error('First-party selected profile missing');
    profileText = JSON.stringify(selected, null, 2);
  }
  return { key, profileHash: profile.guideRef.sha256, profileText, commonHash: hash(common),
    expectedCommonHash: catalog.commonGuideRef.sha256, commonText: common.toString('utf8') };
}
