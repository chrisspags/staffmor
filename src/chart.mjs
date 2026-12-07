import { InputError, obj, str, bool, channelName, oneOf } from './validate.mjs';
import { WORK_TYPES, ASSISTANTS } from './worktypes.mjs';
import { PLANS, LIMITS, orgFields, seatFields, seatLimitError } from './contract.mjs';
import { parseGuideRef } from './guides.mjs';

export const CHART_FORMAT = 'staffmor.org-chart';
export const CHART_VERSION = 1;

const REF = /^[A-Za-z0-9_-]{1,40}$/;

export function parseChart(chart, knownTemplates = [], plan = PLANS.starter) {
  obj(chart, 'The file', ['format', 'version', 'exportedAt', 'organization', 'seats', 'channels'], ['format', 'version', 'organization']);
  if (chart.format !== CHART_FORMAT) throw new InputError('This is not a Staffmor org chart file.');
  if (chart.version !== CHART_VERSION) {
    throw new InputError(
      typeof chart.version === 'number' && chart.version > CHART_VERSION
        ? 'This org chart was made by a newer Staffmor. Update Staffmor, then import it again.'
        : 'This org chart file has an unsupported version.',
    );
  }
  if (Object.hasOwn(chart, 'exportedAt')) str(chart.exportedAt, 'The export date', { max: 40 });

  const orgIn = obj(chart.organization, 'The organization', ['name', 'mission', 'template', 'setup'], ['name']);
  const { template, setup, ...orgRest } = orgIn;
  const org = { mission: '', ...orgFields(orgRest, 'The organization') };
  if (setup != null) org.setup = parseSetupContext(setup);
  const templateIn = template == null ? '' : str(template, 'The organization template', { max: 40 });
  org.templateId = knownTemplates.includes(templateIn) ? templateIn : 'custom';

  const seatsIn = chart.seats ?? [];
  if (!Array.isArray(seatsIn)) throw new InputError('Seats must be a list.');
  if (seatsIn.length > LIMITS.totalProfiles) {
    throw new InputError('This chart lists ' + seatsIn.length + ' profiles; Staffmor imports at most ' + LIMITS.totalProfiles + '.');
  }
  const refs = new Set();
  const notes = [];
  const seats = seatsIn.map((raw, i) => {
    const where = 'Seat ' + (i + 1);
    obj(raw, where, ['ref', 'reportsTo', 'enabled', 'name', 'job', 'platform', 'personality', 'capabilities', 'guide'], ['ref', 'name', 'job']);
    if (typeof raw.ref !== 'string' || !REF.test(raw.ref)) throw new InputError(where + ' has an invalid ref.');
    if (refs.has(raw.ref)) throw new InputError(where + ' repeats the ref "' + raw.ref + '".');
    refs.add(raw.ref);
    const { ref, reportsTo, enabled, guide, ...fields } = raw;
    const seat = { platform: 'unassigned', personality: '', capabilities: [], ...seatFields(fields, where) };
    seat.ref = ref;
    const parsed = parseGuideRef(guide, where + ' (' + seat.name + ')');
    seat.guide = parsed.guide;
    if (parsed.note) notes.push(parsed.note);
    seat.enabled = Object.hasOwn(raw, 'enabled') ? bool(enabled, where + ' enabled') : true;
    if (reportsTo != null && (typeof reportsTo !== 'string' || !REF.test(reportsTo))) {
      throw new InputError(where + ' reports to an invalid ref.');
    }
    seat.reportsToRef = reportsTo ?? null;
    return seat;
  });

  const enabled = seats.filter((s) => s.enabled).length;
  if (plan.enabledSeatLimit != null && enabled + 1 > plan.enabledSeatLimit) {
    throw seatLimitError(plan, {
      status: 422,
      detail: 'This chart has ' + enabled + ' enabled agents; with you that is ' + (enabled + 1) + ' seats. Set "enabled": false on the extra agents (they stay in the chart, archived) or import on a larger plan.',
    });
  }

  const byRef = new Map(seats.map((s) => [s.ref, s]));
  for (const seat of seats) {
    if (seat.reportsToRef == null) continue;
    if (seat.reportsToRef === seat.ref) throw new InputError('Seat "' + seat.name + '" cannot report to itself.');
    if (!byRef.has(seat.reportsToRef)) throw new InputError('Seat "' + seat.name + '" reports to a seat that is not in the file.');
  }
  for (const seat of seats) {
    const seen = new Set([seat.ref]);
    let up = seat.reportsToRef;
    while (up != null) {
      if (seen.has(up)) throw new InputError('The reporting lines loop back on themselves around "' + seat.name + '".');
      seen.add(up);
      up = byRef.get(up).reportsToRef;
    }
  }
  for (const seat of seats) {
    let up = seat.reportsToRef;
    while (up != null && !byRef.get(up).enabled) up = byRef.get(up).reportsToRef;
    if (seat.enabled) seat.reportsToRef = up;
  }

  const channelsIn = chart.channels ?? [];
  if (!Array.isArray(channelsIn)) throw new InputError('Channels must be a list.');
  if (channelsIn.length > LIMITS.channels) throw new InputError('A chart can include at most ' + LIMITS.channels + ' channels.');
  const names = new Set();
  const channels = channelsIn.map((raw, i) => {
    const where = 'Channel ' + (i + 1);
    obj(raw, where, ['name', 'purpose'], ['name']);
    const name = channelName(raw.name, where + ' name');
    if (names.has(name)) throw new InputError('Two channels are both named #' + name + '.');
    names.add(name);
    const purpose = raw.purpose == null ? '' : str(raw.purpose, where + ' purpose', { max: LIMITS.channelPurpose });
    return { name, purpose };
  });
  if (!channels.length) channels.push({ name: 'general', purpose: 'Team-wide updates and questions.' });

  return { org, seats, channels, notes };
}

function parseSetupContext(input) {
  obj(input, 'The setup context', ['workType', 'workTypeLabel', 'helpFirst', 'note', 'assistant']);
  const out = {
    workType: input.workType == null ? null : oneOf(input.workType, 'The kind of work', WORK_TYPES.map((w) => w.id)),
    workTypeLabel: input.workTypeLabel == null ? '' : str(input.workTypeLabel, 'The kind of work label', { max: 80 }),
    helpFirst: [],
    note: input.note == null ? '' : str(input.note, 'The note', { max: 1000, multiline: true }),
    assistant: input.assistant == null ? null : oneOf(input.assistant, 'The coding assistant', ASSISTANTS.map((a) => a.id)),
  };
  if (input.helpFirst != null) {
    if (!Array.isArray(input.helpFirst) || input.helpFirst.length > 6) throw new InputError('What to help with first must be a short list.');
    out.helpFirst = input.helpFirst.map((h) => str(h, 'What to help with first', { min: 1, max: 60 }));
  }
  return out;
}

export function buildChart(snapshot, now = new Date()) {
  const ordered = [...snapshot.seats].sort((a, b) => a.position - b.position);
  const refOf = new Map(ordered.map((s, i) => [s.id, 'seat-' + (i + 1)]));
  return {
    format: CHART_FORMAT,
    version: CHART_VERSION,
    exportedAt: now.toISOString(),
    organization: {
      name: snapshot.org.name,
      mission: snapshot.org.mission,
      template: snapshot.org.templateId,
      ...(snapshot.org.setup ? { setup: snapshot.org.setup } : {}),
    },
    seats: ordered.map((s) => ({
      ref: refOf.get(s.id),
      name: s.name,
      job: s.job,
      platform: s.platform,
      personality: s.personality,
      capabilities: s.capabilities,
      reportsTo: s.reportsTo ? refOf.get(s.reportsTo) ?? null : null,
      enabled: s.enabled,
      ...(s.guide ? { guide: { key: s.guide.key, version: s.guide.version } } : {}),
    })),
    channels: snapshot.channels.filter((c) => c.kind !== 'direct').map((c) => ({ name: c.name, purpose: c.purpose })),
  };
}
