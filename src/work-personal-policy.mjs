export const DOMAIN_VERSION = 1;
export function domainOfRoom(room, personalRoomIds, personalSeatIds) {
  if (!room) return null;
  if (personalRoomIds.has(room.id)) return 'personal';
  if (room.kind === 'direct' && personalSeatIds.has(room.seat_id || room.seatId)) return 'personal';
  return 'work';
}
export function personalVisibility({ viewer, room, personalRoomIds, personalSeatIds, bothSeatIds = new Set(), access }) {
  if (!room) return false;
  if (viewer.connector) return true;
  const domain = domainOfRoom(room, personalRoomIds, personalSeatIds);
  const seat = viewer.seatId;
  if (seat && domain === 'personal' && !bothSeatIds.has(seat) && !personalSeatIds.has(seat)) return false;
  if (domain !== 'personal') return null;
  if (viewer.local) return false;
  const members = access.get(room.id);
  if (room.kind === 'direct') {
    return Boolean(viewer.member && (room.member_id || room.memberId) === viewer.member.id
      || seat && (room.seat_id || room.seatId) === seat);
  }
  if (!members) return false;
  if (viewer.staffmor) return true;
  return Boolean(viewer.member && members.members.has(viewer.member.id)
    || seat && members.seats.has(seat));
}
export function eligiblePersonalRecipient({ recipient, room, personalRoomIds, personalSeatIds, access, visible }) {
  if (!room) return false;
  if (recipient.staffmor || recipient.to_staffmor === 1) {
    return domainOfRoom(room, personalRoomIds, personalSeatIds) === 'work' || access.has(room.id);
  }
  const seatId = recipient.seatId || recipient.seat_id;
  if (!seatId) return false;
  return visible({ seatId }, room);
}
export function isOwnerMetadataRoute(suffix) {
  return /^\/(?:members|preferences|appearance)(?:\/|$)/.test(suffix);
}
export function assertOwnerMetadata({ suffix, fromOwner }) {
  if (isOwnerMetadataRoute(suffix) && fromOwner !== true) {
    const error = new Error('This office metadata is available only in the owner’s signed-in window.');
    error.status = 403; error.code = 'OWNER_ONLY'; throw error;
  }
}
