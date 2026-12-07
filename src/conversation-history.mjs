import { InputError } from './validate.mjs';

export function conversationIdentity(store, message) {
  const kind = message.authorKind;
  const name = kind === 'human' ? (store.member(message.memberId)?.name || 'A teammate')
    : kind === 'agent' ? (message.speakerSeatId && store.seat(message.speakerSeatId)?.name || 'Staffmor')
    : kind === 'staffmor' ? 'Staffmor' : 'Simulator';
  return { kind, memberId: message.memberId || null, speakerSeatId: message.speakerSeatId || null, name };
}

export function conversationHistory(store, { memberId, channelId, rootId = null, order = 'presentation', ...pageOptions }) {
  const member = store.requireActiveMember(memberId);
  if (!store.canSee(member, channelId)) throw new InputError('That conversation is not available.', { status: 403, code: 'NOT_ALLOWED' });
  if (!['presentation', 'storage'].includes(order)) throw new InputError('Unknown history order.');
  const channel = store.channel(channelId);
  const conversation = { orgId: store.orgRow().id, channelId, kind: channel.kind === 'direct' ? 'dm' : 'channel', rootId };
  if (rootId !== null) {
    const thread = store.thread({ channelId, rootId, memberId: member.id });
    return { ...thread, conversation, order: 'chronological' };
  }
  const page = store.messages(channelId, pageOptions);
  const newestFirst = order === 'presentation' && channel.kind !== 'direct';
  return { ...page, messages: newestFirst ? [...page.messages].reverse() : page.messages,
    conversation, order: newestFirst ? 'newest-first' : 'chronological' };
}
