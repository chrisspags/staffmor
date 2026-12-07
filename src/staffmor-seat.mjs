export const STAFFMOR_ID = 'staffmor';
export const staffmorSeat = () => ({ id: STAFFMOR_ID, name: 'Staffmor', platform: 'chatgpt', enabled: true, staffmor: true });
export const seatOrStaffmor = (id, seat) => (id === STAFFMOR_ID ? staffmorSeat() : seat(id));
