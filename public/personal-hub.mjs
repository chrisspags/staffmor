import {
  DEFAULT_STORES,
  DEFAULT_CATEGORIES,
  isDismissed,
  cleanNote,
  formatDueLabel,
  parseIsoDateTime,
  formatTodayStamp,
  localYmd,
  phIcon,
  selectField,
  findSpecialist,
  orderedAgentsFor,
  renderAgentDot,
  renderAgentChip,
  renderSupplyGauge,
  createNativeDialogController,
  renderReceiptModalContent,
} from './personal-hub-ui.mjs';
import { renderOverviewView } from './personal-hub-overview.mjs';
import { renderFoodView } from './personal-hub-food.mjs';
import { renderFitnessView } from './personal-hub-fitness.mjs';
import { renderPlacesView, renderMoneyView, renderPartnerView } from './personal-hub-life.mjs';
import {
  renderMiniAppsView,
  renderMiniAppQrModal,
  renderMiniAppPasscodeModal,
  renderMiniAppVersionsModal,
  renderMiniAppRequestsModal,
  renderMiniAppShareModal,
  renderMiniAppHandoffModal,
  renderMiniAppClaimModal,
} from './mini-apps-ui.mjs';

export function createPersonalHubUI({
  h,
  api,
  orgPath,
  getOrgId,
  render,
  toast,
  fillDraft,
  openSkillsLibrary,
  getAgents,
  getAllCodingAgents,
  askAgent,
  openChatHref,
}) {
  void openSkillsLibrary;

  const blankItemForm = (section = 'focus') => ({
    title: '',
    section,
    visibility: section === 'focus' || section === 'money' || section === 'nutrition' || section === 'fitness' ? 'private' : 'household',
    visibilityTouched: false,
    dueDate: '',
    dueTime: '',
    dueLabel: '',
    location: '',
    detail: '',
    phone: '',
    url: '',
  });

  const blankWorkoutForm = () => ({
    title: '',
    kind: 'strength',
    source: 'manual',
    date: localYmd(),
    durationMin: '',
    activeKcal: '',
    distanceMi: '',
    avgHrBpm: '',
    score: '',
    effort: '',
    notes: '',
  });

  const blankMetricForm = () => ({
    day: localYmd(),
    source: 'apple_health',
    steps: '',
    activeKcal: '',
    exerciseMin: '',
    sleepHours: '',
    hrvMs: '',
    restingHrBpm: '',
    vo2Max: '',
    weightLb: '',
    readinessScore: '',
    notes: '',
  });

  const blankStapleForm = () => ({
    name: '',
    store: 'Whole Foods',
    category: 'Pantry',
    qty: '',
    cadenceDays: '',
    note: '',
  });

  const blankReceiptForm = (store = 'Whole Foods') => ({
    store: store && store !== 'All' ? store : 'Whole Foods',
    text: '',
    addUnknown: false,
  });

  const st = {
    orgId: null,
    data: null,
    dataHash: '',
    loading: false,
    loadedAt: 0,
    error: '',
    tab: 'overview',
    storeFilter: 'All',
    addMode: null,
    editingItemId: null,
    editingStapleId: null,
    showAllProposals: false,
    showCompleted: false,
    showDismissed: false,
    showCookedMeals: false,
    showDismissedMeals: false,
    showDoneNutrition: false,
    showDismissedNutrition: false,
    showDoneFitness: false,
    showDismissedFitness: false,
    showDismissedPlaces: false,
    showResolvedMoney: false,
    showDismissedMoney: false,
    nutritionEdit: false,
    nutritionBusy: false,
    nutritionForm: { calories: '', proteinG: '', carbsG: '', fatG: '', focus: '' },
    photoOpen: false,
    openMenuId: null,
    openStapleMenuId: null,
    openWorkoutMenuId: null,
    busyIds: new Set(),
    askingIds: new Set(),
    quickTodo: '',
    quickTodoBusy: false,
    quickMeal: '',
    quickMealBusy: false,
    quickFitness: '',
    quickFitnessBusy: false,
    quickPlace: '',
    quickPlaceBusy: false,
    sweepBusy: false,
    receiptBusy: false,
    receiptForm: blankReceiptForm(),
    fitnessIntakeBusy: false,
    fitnessPingBusy: false,
    fitnessImportBusy: false,
    fitnessImportForm: { source: 'auto', text: '', fileName: '', windowDays: '90' },
    workoutForm: blankWorkoutForm(),
    metricForm: blankMetricForm(),
    itemForm: blankItemForm('focus'),
    stapleForm: blankStapleForm(),
    icsForm: { text: '', visibility: 'household', windowDays: '60', busy: false, fileName: '' },
    fridgeNote: '',
    fridgeBusy: false,
    shareBusy: false,
    miniApps: [],
    miniAppsHash: '',
    miniAppsLoading: false,
    openMiniAppMenuId: null,
    activeMiniApp: null,
    miniAppVersions: [],
    miniAppRequests: [],
    miniAppPinForm: { passcode: '' },
    miniAppShareTab: 'hosted',
    miniAppHandoffForm: { includeData: true, detachNow: false },
    miniAppClaimForm: { handoffUrl: '', maintainerSeatId: '' },
    miniAppClaimResult: null,
    miniAppModalBusy: false,
  };

  const dialogCtrl = createNativeDialogController();
  let liveTimer = null;

  function setHubData(hub) {
    st.data = hub || null;
    st.dataHash = hub ? JSON.stringify(hub) : '';
    st.loadedAt = Date.now();
  }

  function isFormActive() {
    return Boolean(dialogCtrl.isOpen() || st.addMode || st.editingItemId || st.editingStapleId || st.nutritionEdit);
  }

  function say(msg, kind = 'info', extra = {}) {
    if (typeof toast === 'function') toast(msg, { kind, ...extra });
  }

  function personalAgents() {
    if (typeof getAgents !== 'function') return [];
    try {
      return getAgents() || [];
    } catch {
      return [];
    }
  }

  function codingAgents() {
    if (typeof getAllCodingAgents === 'function') {
      try {
        const list = getAllCodingAgents() || [];
        if (list.length) return list;
      } catch {}
    }
    return personalAgents();
  }

  function setTab(nextTab) {
    st.tab = nextTab;
    st.openMenuId = null;
    st.openStapleMenuId = null;
    st.openWorkoutMenuId = null;
    if (dialogCtrl.isOpen()) dialogCtrl.close();
    render();
  }

  function clearDialogState() {
    st.addMode = null;
    st.editingItemId = null;
    st.editingStapleId = null;
    render();
  }

  function closeModal() {
    if (dialogCtrl.isOpen()) dialogCtrl.close();
    else clearDialogState();
  }

  function syncOpenModal() {
    if (!dialogCtrl.isOpen()) return;
    const node = buildActiveModalContent();
    if (node) dialogCtrl.refresh(node);
  }

  function openModal(mode, titleId) {
    st.openMenuId = null;
    st.openStapleMenuId = null;
    st.openWorkoutMenuId = null;
    st.addMode = mode;
    const content = buildActiveModalContent();
    if (!content) return;
    dialogCtrl.open({
      titleId,
      content,
      onClose: () => {
        st.addMode = null;
        st.editingItemId = null;
        st.editingStapleId = null;
        render();
      },
    });
    render();
  }

  function openNewItem(section = 'focus') {
    st.editingItemId = null;
    st.editingStapleId = null;
    st.itemForm = blankItemForm(section);
    openModal('item', 'ph-item-dialog-title');
  }

  function openEditItem(item) {
    const dt = parseIsoDateTime(item.calendar?.start || item.dueAt);
    st.editingItemId = item.id;
    st.editingStapleId = null;
    st.itemForm = {
      title: item.title || '',
      section: item.section || 'focus',
      visibility: item.visibility || (item.section === 'focus' ? 'private' : 'household'),
      visibilityTouched: true,
      dueDate: dt.dueDate,
      dueTime: item.calendar?.allDay ? '' : dt.dueTime,
      dueLabel: item.dueLabel || '',
      location: item.calendar?.location || '',
      detail: item.detail || '',
      phone: item.phone || '',
      url: item.url || '',
    };
    openModal('item', 'ph-item-dialog-title');
  }

  function openNewStaple() {
    st.editingItemId = null;
    st.editingStapleId = null;
    st.stapleForm = blankStapleForm();
    if (st.storeFilter !== 'All') st.stapleForm.store = st.storeFilter;
    openModal('staple', 'ph-staple-dialog-title');
  }

  function openEditStaple(s) {
    st.editingItemId = null;
    st.editingStapleId = s.id;
    st.stapleForm = {
      name: s.name || '',
      store: s.store || 'Whole Foods',
      category: s.category || 'Pantry',
      qty: s.qty || '',
      cadenceDays: s.cadenceDays != null ? String(s.cadenceDays) : '',
      note: s.note || '',
    };
    openModal('staple', 'ph-staple-dialog-title');
  }

  function openReceiptDialog(defaultStore = 'Whole Foods') {
    st.editingItemId = null;
    st.editingStapleId = null;
    st.receiptForm = blankReceiptForm(defaultStore);
    openModal('receipt', 'ph-receipt-dialog-title');
  }

  function openIcsDialog() {
    st.editingItemId = null;
    st.editingStapleId = null;
    openModal('ics', 'ph-ics-dialog-title');
  }

  function openWorkoutDialog() {
    st.editingItemId = null;
    st.editingStapleId = null;
    st.workoutForm = blankWorkoutForm();
    openModal('fitness_workout', 'ph-workout-dialog-title');
  }

  function openMetricDialog() {
    st.editingItemId = null;
    st.editingStapleId = null;
    st.metricForm = blankMetricForm();
    openModal('fitness_metric', 'ph-metric-dialog-title');
  }

  function openFitnessUploadDialog() {
    st.editingItemId = null;
    st.editingStapleId = null;
    openModal('fitness_upload', 'ph-fit-upload-dialog-title');
  }

  function renderKey() {
    const busy = st.busyIds.size ? [...st.busyIds].sort().join(',') : '';
    const asking = st.askingIds.size ? [...st.askingIds].sort().join(',') : '';
    const agentNames = personalAgents().map((a) => a.id).join(',');
    return [
      st.orgId || '',
      st.data?.updatedAt || '',
      st.dataHash,
      st.loading ? 1 : 0,
      st.error || '',
      st.tab,
      st.storeFilter,
      st.addMode || '',
      st.editingItemId || '',
      st.editingStapleId || '',
      st.showAllProposals ? 1 : 0,
      st.showCompleted ? 1 : 0,
      st.showDismissed ? 1 : 0,
      st.showCookedMeals ? 1 : 0,
      st.showDismissedMeals ? 1 : 0,
      st.showDoneNutrition ? 1 : 0,
      st.showDismissedNutrition ? 1 : 0,
      st.showDoneFitness ? 1 : 0,
      st.showDismissedFitness ? 1 : 0,
      st.showDismissedPlaces ? 1 : 0,
      st.showResolvedMoney ? 1 : 0,
      st.showDismissedMoney ? 1 : 0,
      st.nutritionEdit ? 1 : 0,
      st.nutritionBusy ? 1 : 0,
      st.quickTodoBusy ? 1 : 0,
      st.quickMealBusy ? 1 : 0,
      st.quickFitnessBusy ? 1 : 0,
      st.quickPlaceBusy ? 1 : 0,
      st.sweepBusy ? 1 : 0,
      st.receiptBusy ? 1 : 0,
      st.fitnessIntakeBusy ? 1 : 0,
      st.fitnessPingBusy ? 1 : 0,
      st.fitnessImportBusy ? 1 : 0,
      st.photoOpen ? 1 : 0,
      st.openMenuId || '',
      st.openStapleMenuId || '',
      st.openWorkoutMenuId || '',
      busy,
      asking,
      agentNames,
      st.fridgeBusy ? 1 : 0,
      st.shareBusy ? 1 : 0,
      st.miniAppsHash || '',
      st.miniAppsLoading ? 1 : 0,
      st.openMiniAppMenuId || '',
      st.miniAppModalBusy ? 1 : 0,
    ].join('|');
  }

  function formatNutritionSummary(nut) {
    if (!nut || typeof nut !== 'object') return '';
    const parts = [];
    if (nut.calories != null) parts.push(`${nut.calories.toLocaleString()} kcal`);
    if (nut.proteinG != null) parts.push(`${nut.proteinG}g protein`);
    if (nut.carbsG != null) parts.push(`${nut.carbsG}g carbs`);
    if (nut.fatG != null) parts.push(`${nut.fatG}g fat`);
    if (nut.focus) parts.push(`focus: ${nut.focus}`);
    return parts.join(' · ');
  }

  function formatFitnessSummaryLine(fit) {
    const s = fit?.summary;
    if (!s) return '';
    const parts = [];
    if (s.weekWorkouts || s.weekMinutes) parts.push(`${s.weekWorkouts} workouts (${s.weekMinutes} min) in last 7d`);
    if (s.weekStrength) parts.push(`${s.weekStrength} strength`);
    if (s.avgSteps7d != null) parts.push(`${s.avgSteps7d.toLocaleString()} avg steps`);
    if (s.latestSleepHours != null) parts.push(`${s.latestSleepHours}h sleep`);
    if (s.latestHrvMs != null) parts.push(`${s.latestHrvMs} ms HRV`);
    if (s.latestRestingHrBpm != null) parts.push(`${s.latestRestingHrBpm} bpm RHR`);
    if (s.latestWeightLb != null) parts.push(`${s.latestWeightLb} lb`);
    if (s.latestScore != null) parts.push(`score ${s.latestScore}`);
    return parts.join(' · ');
  }

  function buildItemHelpPrompt(item) {
    const headline = item.dueLabel ? `${item.title} (${item.dueLabel})` : item.title;
    const lines = [`Help me make progress on this Personal Hub item: ${headline}`];
    if (item.detail) lines.push(`Details: ${item.detail}`);
    if (item.calendar?.location) lines.push(`Location: ${item.calendar.location}`);
    if (item.phone) lines.push(`Phone: ${item.phone}`);
    if (item.url) lines.push(`Link: ${item.url}`);
    if (item.section === 'meals' || item.section === 'nutrition' || item.section === 'fitness') {
      const nutSummary = formatNutritionSummary(st.data?.nutrition);
      if (nutSummary) lines.push(`Daily nutrition targets: ${nutSummary}`);
    }
    if (item.section === 'fitness') {
      const fitLine = formatFitnessSummaryLine(st.data?.fitness);
      if (fitLine) lines.push(`Recent fitness snapshot: ${fitLine}`);
    }
    if (item.visibility === 'private') lines.push('Privacy: Keep this strictly private (do not mention in shared household notes).');
    const goalBySection = {
      schedule: 'Give me concrete options, key booking or prep steps, and tell me what you can handle right now vs. what needs my call.',
      focus: 'Lay out the cleanest game plan, anything you can research or prep right now, and the next decision I need to make.',
      sports: 'Pull together current schedule, pricing, or trial info if available, the right questions to ask, and the easiest way to lock this in.',
      places: 'Compare the best options, ideal timing or booking windows, and give me a concrete recommendation to act on.',
      home: 'Break down the best options, rough budget or vendor approach, and the simplest next step to knock this out.',
      money: 'Help me investigate and recover this money/claim. Check any related messages, notes, or synced emails for verification steps or proof needed, outline the official free way to claim or resolve it, and draft any follow-up message I should send.',
      meals: 'Help me plan or cook this meal/recipe. Match my daily nutrition targets if set, compare needed ingredients against what is stocked in our Food hub, list any missing groceries to add to Need now, and give me simple prep timing or smart swaps.',
      nutrition: 'Help align this nutrition / fueling goal with my training and Food hub. Give concrete macro/protein guidance, timing or swaps, and call out any meal-plan or grocery updates to coordinate with my cooking agent.',
      fitness: 'Help me execute and progress on this fitness goal based on my recent workouts, recovery metrics, and nutrition targets. Give concrete session structure, progression cues, and any recovery adjustments.',
    };
    lines.push(goalBySection[item.section] || goalBySection.focus);
    return lines.join('\n');
  }

  function buildStapleHelpPrompt(s) {
    const desc = [s.qty, s.store].filter(Boolean).join(' · ');
    const lines = [`Help me with this grocery staple: ${s.name}${desc ? ` (${desc})` : ''}`];
    if (s.note) lines.push(`Note: ${s.note}`);
    if (s.cadenceHint) lines.push(`Current status: ${s.cadenceHint}`);
    lines.push('Suggest the best options, pricing/pack value, or an easy way to keep this stocked.');
    return lines.join('\n');
  }

  const REMOTE_OFFICE = 'https://relay.example.invalid';
  const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

  function relayBasePrefix() {
    const m = /^(\/o\/[^/]+)(?:\/|$)/.exec(window.location.pathname || '');
    return m ? m[1] : '';
  }

  function publicOrigin() {
    if (LOOPBACK_HOSTS.has(window.location.hostname)) return REMOTE_OFFICE;
    return window.location.origin + relayBasePrefix();
  }

  function fitnessConnectUrlFor(token) {
    if (!token) return '';
    return publicOrigin() + '/f/' + encodeURIComponent(token);
  }

  function fitnessIntakeUrlFor(token) {
    if (!token) return '';
    return publicOrigin() + '/api/fitness-intake/' + encodeURIComponent(token);
  }

  function shareUrlFor(token) {
    if (!token) return '';
    return publicOrigin() + '/h/' + encodeURIComponent(token);
  }

  function miniAppUrlFor(sharePath) {
    if (!sharePath) return '';
    return publicOrigin() + sharePath;
  }

  function miniAppPreviewUrlFor(appId) {
    if (!appId) return '';
    return window.location.origin + orgPath() + '/mini-apps/' + encodeURIComponent(appId) + '/preview';
  }

  function miniAppExportUrlFor(appId) {
    if (!appId) return '';
    return window.location.origin + orgPath() + '/mini-apps/' + encodeURIComponent(appId) + '/export?includeData=1';
  }

  function miniAppTransferUrlFor(appId) {
    if (!appId) return '';
    return window.location.origin + orgPath() + '/mini-apps/' + encodeURIComponent(appId) + '/transfer?includeData=1';
  }

  async function openMiniAppRequests(app) {
    st.activeMiniApp = app;
    st.miniAppRequests = [];
    st.openMiniAppMenuId = null;
    st.miniAppModalBusy = true;
    openModal('mini_app_requests', 'ph-ma-req-title');
    try {
      const res = await api('GET', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/requests');
      st.miniAppRequests = Array.isArray(res?.requests) ? res.requests : [];
    } catch (err) {
      say(err?.message || 'Could not load change requests', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function toggleMiniAppFlag(app, field, nextVal) {
    const key = 'ma:' + app.id;
    if (st.busyIds.has(key)) return;
    st.busyIds.add(key);
    st.openMiniAppMenuId = null;
    render();
    try {
      await api('PATCH', orgPath() + '/mini-apps/' + encodeURIComponent(app.id), { [field]: Boolean(nextVal) });
      await loadMiniApps(true);
      const label = field === 'allowRecipientRequests'
        ? (nextVal ? 'Direct recipient tweaks turned on' : 'Direct recipient tweaks turned off')
        : (nextVal ? 'Self-handoff downloads turned on' : 'Self-handoff downloads turned off');
      say(label, 'success', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not update setting', 'concern');
    } finally {
      st.busyIds.delete(key);
      render();
    }
  }

  async function importMiniAppFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const bundle = JSON.parse(text);
      const res = await api('POST', orgPath() + '/mini-apps/import', { bundle });
      await loadMiniApps(true);
      say('Mini-app imported', 'success', { detail: res?.app?.title || file.name });
    } catch (err) {
      say(err?.message || 'Could not import mini-app file', 'concern');
    }
  }

  async function loadMiniApps(force = false) {
    const orgId = getOrgId();
    if (!orgId) return;
    if (st.miniAppsLoading && !force) return;
    const prevHash = st.miniAppsHash;
    st.miniAppsLoading = true;
    try {
      const res = await api('GET', orgPath() + '/mini-apps');
      if (getOrgId() === orgId) {
        const list = Array.isArray(res?.apps) ? res.apps : [];
        st.miniApps = list;
        st.miniAppsHash = JSON.stringify(list);
      }
    } catch {
    } finally {
      st.miniAppsLoading = false;
      if (st.miniAppsHash !== prevHash || st.tab === 'apps') render();
    }
  }

  function openMiniAppQr(app) {
    openMiniAppShare(app, 'hosted');
  }

  function openMiniAppShare(app, defaultTab = 'hosted') {
    st.activeMiniApp = app;
    st.miniAppShareTab = defaultTab === 'takeover' ? 'takeover' : 'hosted';
    st.miniAppHandoffForm = { includeData: true, detachNow: false };
    st.openMiniAppMenuId = null;
    openModal('mini_app_share', 'ph-ma-share-title');
  }

  async function setMiniAppFeedbackMode(app, mode) {
    if (!app || st.miniAppModalBusy) return;
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      const res = await api('PATCH', orgPath() + '/mini-apps/' + encodeURIComponent(app.id), { feedbackMode: mode });
      if (res?.app) st.activeMiniApp = res.app;
      await loadMiniApps(true);
      const label = mode === 'owner'
        ? 'Feedback review mode on (comes to you first)'
        : mode === 'agent'
          ? `Auto-handle on (feedback goes straight to ${st.activeMiniApp?.maintainerName || 'agent'})`
          : 'Recipient feedback turned off';
      say(label, 'success', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not update feedback mode', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function toggleMiniAppAllowHandoffInModal(app, nextVal) {
    if (!app || st.miniAppModalBusy) return;
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      const res = await api('PATCH', orgPath() + '/mini-apps/' + encodeURIComponent(app.id), { allowHandoff: Boolean(nextVal) });
      if (res?.app) st.activeMiniApp = res.app;
      await loadMiniApps(true);
      say(nextVal ? 'Self-export & takeover allowed' : 'Self-export turned off', 'info', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not update setting', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function forwardMiniAppFeedback(app, req) {
    if (!app || !req || st.miniAppModalBusy) return;
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      const res = await api('POST', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/requests/' + encodeURIComponent(req.id) + '/forward', {});
      const listRes = await api('GET', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/requests');
      st.miniAppRequests = Array.isArray(listRes?.requests) ? listRes.requests : st.miniAppRequests;
      await loadMiniApps(true);
      say(`Forwarded to ${res?.maintainerName || 'agent'}`, 'success', { detail: req.text.slice(0, 80) });
    } catch (err) {
      say(err?.message || 'Could not forward feedback', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function resolveMiniAppFeedback(app, req, status) {
    if (!app || !req || st.miniAppModalBusy) return;
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      await api('POST', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/requests/' + encodeURIComponent(req.id) + '/resolve', {
        status,
        reply: status === 'done' ? `Updated in v${app.currentVersion}.` : 'Thanks for the feedback — keeping this as-is for now.',
      });
      const listRes = await api('GET', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/requests');
      st.miniAppRequests = Array.isArray(listRes?.requests) ? listRes.requests : st.miniAppRequests;
      await loadMiniApps(true);
      say(status === 'done' ? 'Marked shipped' : 'Feedback declined', 'info');
    } catch (err) {
      say(err?.message || 'Could not update feedback status', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  function openMiniAppHandoff(app) {
    openMiniAppShare(app, 'takeover');
  }

  async function submitCreateMiniAppHandoff(e) {
    e?.preventDefault();
    const app = st.activeMiniApp;
    if (!app || st.miniAppModalBusy) return;
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      const res = await api('POST', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/handoff', {
        includeData: st.miniAppHandoffForm.includeData !== false,
        detachNow: st.miniAppHandoffForm.detachNow === true,
      });
      st.activeMiniApp = res?.app || app;
      await loadMiniApps(true);
      syncOpenModal();
      if (res?.handoffPath) {
        void copyText(miniAppUrlFor(res.handoffPath), 'Handoff link created & copied');
      } else {
        say('Handoff link created', 'success', { detail: app.title });
      }
    } catch (err) {
      say(err?.message || 'Could not create handoff link', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function cancelMiniAppHandoffLink(app) {
    if (!app || st.miniAppModalBusy) return;
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      const res = await api('DELETE', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/handoff');
      st.activeMiniApp = res?.app || app;
      await loadMiniApps(true);
      closeModal();
      say('Handoff link canceled', 'info', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not cancel handoff link', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  function openMiniAppClaim(prefillUrl = '') {
    if (st.tab !== 'apps') {
      st.tab = 'apps';
      void loadMiniApps(true);
    }
    st.openMiniAppMenuId = null;
    st.miniAppClaimResult = null;
    st.miniAppClaimForm = {
      handoffUrl: String(prefillUrl || '').trim(),
      maintainerSeatId: '',
    };
    openModal('mini_app_claim', 'ph-ma-claim-title');
  }

  async function submitClaimMiniAppHandoff(e) {
    e?.preventDefault();
    if (st.miniAppModalBusy) return;
    const handoffUrl = String(st.miniAppClaimForm.handoffUrl || '').trim();
    if (!handoffUrl) {
      say('Paste a Staffmor handoff link first', 'concern');
      return;
    }
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      const payload = { handoffUrl };
      if (st.miniAppClaimForm.maintainerSeatId) payload.maintainerSeatId = st.miniAppClaimForm.maintainerSeatId;
      const res = await api('POST', orgPath() + '/mini-apps/claim-handoff', payload);
      st.miniAppClaimResult = res;
      await loadMiniApps(true);
      syncOpenModal();
      say(`Took over ${res?.app?.title || 'Mini-App'}`, 'success');
    } catch (err) {
      say(err?.message || 'Could not claim handoff link', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function startTweakingClaimedApp(result) {
    const app = result?.app;
    if (!app) { closeModal(); return; }
    const prompt = result.tweakPrompt || `I just took over the "${app.title}" Mini-App (${app.id}). Inspect it with mini_app get ${app.id}, summarize what it does in 3 bullets, and ask me what I want to tweak first.`;
    const allAgents = codingAgents();
    const targetSeat = (app.maintainerSeatId && allAgents.find((a) => a.id === app.maintainerSeatId)) || allAgents[0] || null;
    if (typeof askAgent === 'function' && targetSeat) {
      st.miniAppModalBusy = true;
      syncOpenModal();
      try {
        const sent = await askAgent({ seat: targetSeat, prompt });
        closeModal();
        say(`Opened tweak chat with ${sent?.seatName || targetSeat.name}`, 'success');
        if (sent?.href && typeof openChatHref === 'function') openChatHref(sent.href);
        return;
      } catch (err) {
        say(err?.message || 'Could not start agent chat', 'concern');
      } finally {
        st.miniAppModalBusy = false;
        syncOpenModal();
      }
    }
    closeModal();
    if (typeof fillDraft === 'function') {
      fillDraft((targetSeat?.name ? `@${targetSeat.name} ` : '') + prompt);
      say('Tweak prompt ready in composer', 'info');
    } else {
      void copyText(prompt, 'Tweak prompt copied');
    }
  }

  function openMiniAppPasscode(app) {
    st.activeMiniApp = app;
    st.miniAppPinForm = { passcode: '' };
    st.openMiniAppMenuId = null;
    openModal('mini_app_pin', 'ph-ma-pin-title');
  }

  async function openMiniAppVersions(app) {
    st.activeMiniApp = app;
    st.miniAppVersions = [];
    st.openMiniAppMenuId = null;
    st.miniAppModalBusy = true;
    openModal('mini_app_versions', 'ph-ma-ver-title');
    try {
      const res = await api('GET', orgPath() + '/mini-apps/' + encodeURIComponent(app.id));
      st.activeMiniApp = res?.app || app;
      st.miniAppVersions = Array.isArray(res?.app?.versions) ? res.app.versions : [];
    } catch (err) {
      say(err?.message || 'Could not load version history', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function submitMiniAppPasscode(e) {
    e?.preventDefault();
    const app = st.activeMiniApp;
    if (!app || st.miniAppModalBusy) return;
    const code = String(st.miniAppPinForm.passcode || '').trim();
    if (!/^[A-Za-z0-9]{4,16}$/.test(code)) {
      say('PIN must be 4–16 letters or digits', 'concern');
      return;
    }
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      await api('POST', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/passcode', { passcode: code });
      await loadMiniApps(true);
      closeModal();
      say('PIN lock saved', 'success', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not save PIN', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function clearMiniAppPasscode() {
    const app = st.activeMiniApp;
    if (!app || st.miniAppModalBusy) return;
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      await api('POST', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/passcode', { passcode: null });
      await loadMiniApps(true);
      closeModal();
      say('PIN lock removed', 'info', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not remove PIN', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function rollbackMiniApp(version) {
    const app = st.activeMiniApp;
    if (!app || st.miniAppModalBusy) return;
    st.miniAppModalBusy = true;
    syncOpenModal();
    try {
      const res = await api('POST', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/rollback', { version });
      await loadMiniApps(true);
      st.activeMiniApp = res?.app || app;
      st.miniAppVersions = Array.isArray(res?.app?.versions) ? res.app.versions : st.miniAppVersions;
      say(`Rolled back to v${version}`, 'success', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not roll back version', 'concern');
    } finally {
      st.miniAppModalBusy = false;
      syncOpenModal();
    }
  }

  async function toggleMiniAppStatus(app) {
    const key = 'ma:' + app.id;
    if (st.busyIds.has(key)) return;
    st.busyIds.add(key);
    st.openMiniAppMenuId = null;
    render();
    try {
      const next = app.status === 'active' ? 'paused' : 'active';
      await api('PATCH', orgPath() + '/mini-apps/' + encodeURIComponent(app.id), { status: next });
      await loadMiniApps(true);
      say(next === 'active' ? 'Link turned on' : 'Link paused', 'success', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not update mini-app', 'concern');
    } finally {
      st.busyIds.delete(key);
      render();
    }
  }

  async function rotateMiniAppLink(app) {
    const key = 'ma:' + app.id;
    if (st.busyIds.has(key)) return;
    st.busyIds.add(key);
    st.openMiniAppMenuId = null;
    render();
    try {
      const res = await api('POST', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/rotate-token', {});
      await loadMiniApps(true);
      if (res?.app?.sharePath) void copyText(miniAppUrlFor(res.app.sharePath), 'New link created & copied');
      else say('New link created', 'success', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not rotate link', 'concern');
    } finally {
      st.busyIds.delete(key);
      render();
    }
  }

  async function resetMiniAppData(app) {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`Clear all saved data inside "${app.title}"?`)) return;
    const key = 'ma:' + app.id;
    if (st.busyIds.has(key)) return;
    st.busyIds.add(key);
    st.openMiniAppMenuId = null;
    render();
    try {
      await api('POST', orgPath() + '/mini-apps/' + encodeURIComponent(app.id) + '/reset-state', {});
      await loadMiniApps(true);
      say('Saved app data cleared', 'info', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not clear saved data', 'concern');
    } finally {
      st.busyIds.delete(key);
      render();
    }
  }

  async function removeMiniApp(app) {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`Delete "${app.title}" and deactivate its link permanently?`)) return;
    const key = 'ma:' + app.id;
    if (st.busyIds.has(key)) return;
    st.busyIds.add(key);
    st.openMiniAppMenuId = null;
    render();
    try {
      await api('DELETE', orgPath() + '/mini-apps/' + encodeURIComponent(app.id));
      await loadMiniApps(true);
      say('Mini-app deleted', 'info', { detail: app.title });
    } catch (err) {
      say(err?.message || 'Could not delete mini-app', 'concern');
    } finally {
      st.busyIds.delete(key);
      render();
    }
  }

  function askAgentBuildMiniApp() {
    const prompt = 'Build a Staffmor Mini-App (using mini_app create) for [person] to [what it should do]. Make it mobile/iPad-friendly with saved state via window.staffmorApp.';
    if (typeof fillDraft === 'function') {
      fillDraft(prompt);
      say('Prompt ready in composer — pick an agent and customize it', 'info');
    } else {
      void copyText(prompt, 'Prompt copied');
    }
  }

  function askAgentUpdateMiniApp(app) {
    const who = app.createdByName && app.createdByName !== 'Owner' ? `@${app.createdByName} ` : '';
    const prompt = `${who}Update the "${app.title}" Staffmor Mini-App (${app.id}, currently v${app.currentVersion}): `;
    if (typeof fillDraft === 'function') {
      fillDraft(prompt);
      say('Update prompt ready in composer', 'info');
    } else {
      void copyText(prompt, 'Update prompt copied');
    }
  }

  async function copyText(text, label) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      say(label || 'Copied', 'success');
    } catch {
      say('Copy failed', 'concern');
    }
  }

  async function applyProposal(proposal) {
    const key = `prop:${proposal.id}`;
    if (st.busyIds.has(key)) return;
    st.busyIds.add(key);
    render();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/proposals/' + encodeURIComponent(proposal.id) + '/apply', {});
      setHubData(res.hub);
      const a = res.applied || {};
      const parts = [];
      const itemsN = (a.itemsCreated || 0) + (a.itemsUpdated || 0);
      const staplesN = (a.staplesCreated || 0) + (a.staplesUpdated || 0);
      const workoutsN = (a.workoutsCreated || 0) + (a.workoutsUpdated || 0);
      if (itemsN) parts.push(`${itemsN} item${itemsN === 1 ? '' : 's'}`);
      if (staplesN) parts.push(`${staplesN} grocer${staplesN === 1 ? 'y' : 'ies'}`);
      if (workoutsN) parts.push(`${workoutsN} workout${workoutsN === 1 ? '' : 's'}`);
      if (a.metricsUpserted) parts.push(`${a.metricsUpserted} metric day${a.metricsUpserted === 1 ? '' : 's'}`);
      say('Applied to Hub', 'success', { detail: parts.length ? parts.join(' · ') : proposal.title });
    } catch (err) {
      say(err?.message || 'Could not apply proposal', 'concern');
    } finally {
      st.busyIds.delete(key);
      render();
    }
  }

  async function dismissProposal(proposal) {
    const key = `prop:${proposal.id}`;
    if (st.busyIds.has(key)) return;
    st.busyIds.add(key);
    render();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/proposals/' + encodeURIComponent(proposal.id) + '/dismiss', {});
      setHubData(res.hub);
      say('Proposal dismissed', 'info', { detail: proposal.title });
    } catch (err) {
      say(err?.message || 'Could not dismiss proposal', 'concern');
    } finally {
      st.busyIds.delete(key);
      render();
    }
  }

  async function submitReceipt(e) {
    e?.preventDefault();
    const text = st.receiptForm.text.trim();
    if (!text || st.receiptBusy) {
      if (!text) say('Paste receipt or order text first', 'concern');
      return;
    }
    st.receiptBusy = true;
    syncOpenModal();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/staples/receipt', {
        text,
        store: st.receiptForm.store || 'Whole Foods',
        addUnknown: Boolean(st.receiptForm.addUnknown),
      });
      setHubData(res.hub);
      st.receiptForm = blankReceiptForm(st.receiptForm.store);
      closeModal();
      const matched = res.matched || [];
      const created = res.created || [];
      const recalibrated = matched.find((m) => m.previousCadenceDays && m.cadenceDays && m.previousCadenceDays !== m.cadenceDays);
      if (matched.length || created.length) {
        const headline = matched.length
          ? `Updated ${matched.length} staple${matched.length === 1 ? '' : 's'}${created.length ? ` · Added ${created.length}` : ''}`
          : `Added ${created.length} new staple${created.length === 1 ? '' : 's'}`;
        const detail = recalibrated
          ? `Recalibrated ${recalibrated.staple.name} to ${recalibrated.cadenceDays}d`
          : (res.unmatched?.length ? `${res.unmatched.length} unmatched line${res.unmatched.length === 1 ? '' : 's'} skipped` : '');
        say(headline, 'success', detail ? { detail } : {});
      } else {
        say(
          res.parsedCount
            ? `Parsed ${res.parsedCount} lines — enable "Add unmatched items" to save new staples`
            : 'No grocery lines recognized in that text',
          'info',
        );
      }
    } catch (err) {
      say(err?.message || 'Could not apply receipt', 'concern');
    } finally {
      st.receiptBusy = false;
      syncOpenModal();
      render();
    }
  }

  async function addQuickFitnessGoal(e) {
    e?.preventDefault();
    const title = st.quickFitness.trim();
    if (!title || st.quickFitnessBusy) return;
    st.quickFitnessBusy = true;
    render();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/items', {
        title,
        section: 'fitness',
        visibility: 'private',
      });
      setHubData(res.hub);
      st.quickFitness = '';
      say('Added to fitness goals', 'success');
    } catch (err) {
      say(err?.message || 'Could not add fitness goal', 'concern');
    } finally {
      st.quickFitnessBusy = false;
      render();
    }
  }

  async function saveWorkout(e) {
    e?.preventDefault();
    const f = st.workoutForm;
    const title = f.title.trim();
    if (!title && !f.durationMin) {
      say('Enter a workout title or minutes', 'concern');
      return;
    }
    try {
      const payload = {
        title: title || undefined,
        kind: f.kind || 'strength',
        source: f.source || 'manual',
        startedAt: f.date ? `${f.date}T12:00:00` : new Date().toISOString(),
        durationMin: f.durationMin !== '' ? Number(f.durationMin) : null,
        activeKcal: f.activeKcal !== '' ? Number(f.activeKcal) : null,
        distanceMi: f.distanceMi !== '' ? Number(f.distanceMi) : null,
        avgHrBpm: f.avgHrBpm !== '' ? Number(f.avgHrBpm) : null,
        score: f.score !== '' ? Number(f.score) : null,
        effort: f.effort || '',
        notes: f.notes.trim(),
      };
      const res = await api('POST', orgPath() + '/personal-hub/fitness/workouts', payload);
      setHubData(res.hub);
      st.workoutForm = blankWorkoutForm();
      closeModal();
      say('Workout logged', 'success');
    } catch (err) {
      say(err?.message || 'Could not log workout', 'concern');
    }
  }

  async function removeWorkout(id) {
    if (st.busyIds.has(id)) return;
    st.busyIds.add(id);
    st.openWorkoutMenuId = null;
    render();
    try {
      const res = await api('DELETE', orgPath() + '/personal-hub/fitness/workouts/' + encodeURIComponent(id), {});
      setHubData(res.hub);
      say('Workout removed', 'info');
    } catch (err) {
      say(err?.message || 'Could not remove workout', 'concern');
    } finally {
      st.busyIds.delete(id);
      render();
    }
  }

  async function saveMetricDay(e) {
    e?.preventDefault();
    const f = st.metricForm;
    try {
      const payload = {
        day: f.day || localYmd(),
        source: f.source || 'apple_health',
        steps: f.steps !== '' ? Number(f.steps) : null,
        activeKcal: f.activeKcal !== '' ? Number(f.activeKcal) : null,
        exerciseMin: f.exerciseMin !== '' ? Number(f.exerciseMin) : null,
        sleepHours: f.sleepHours !== '' ? Number(f.sleepHours) : null,
        hrvMs: f.hrvMs !== '' ? Number(f.hrvMs) : null,
        restingHrBpm: f.restingHrBpm !== '' ? Number(f.restingHrBpm) : null,
        vo2Max: f.vo2Max !== '' ? Number(f.vo2Max) : null,
        weightLb: f.weightLb !== '' ? Number(f.weightLb) : null,
        readinessScore: f.readinessScore !== '' ? Number(f.readinessScore) : null,
        notes: f.notes.trim(),
      };
      const res = await api('POST', orgPath() + '/personal-hub/fitness/metrics', payload);
      setHubData(res.hub);
      st.metricForm = blankMetricForm();
      closeModal();
      say('Daily metrics saved', 'success');
    } catch (err) {
      say(err?.message || 'Could not save daily metrics', 'concern');
    }
  }

  function handleFitnessFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      st.fitnessImportForm.text = String(reader.result || '');
      st.fitnessImportForm.fileName = file.name || 'fitness-export';
      syncOpenModal();
    };
    reader.onerror = () => say('Could not read export file', 'concern');
    reader.readAsText(file);
  }

  async function submitFitnessImport(e) {
    e?.preventDefault();
    const content = st.fitnessImportForm.text.trim();
    if (!content) {
      say('Choose an Apple Health XML, fitnessapp JSON, CSV, or GPX file (or paste data) first', 'concern');
      return;
    }
    st.fitnessImportBusy = true;
    syncOpenModal();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/fitness/import', {
        content,
        source: st.fitnessImportForm.source === 'auto' ? 'apple_health' : st.fitnessImportForm.source,
        format: 'auto',
        windowDays: Number(st.fitnessImportForm.windowDays) || 90,
      });
      setHubData(res.hub);
      st.fitnessImportForm = { source: 'auto', text: '', fileName: '', windowDays: '90' };
      closeModal();
      const wTotal = (res.workoutsCreated || 0) + (res.workoutsUpdated || 0);
      const mTotal = res.metricsUpserted || 0;
      say(
        wTotal || mTotal
          ? `Imported ${wTotal} workout${wTotal === 1 ? '' : 's'}${mTotal ? ` · ${mTotal} metric day${mTotal === 1 ? '' : 's'}` : ''}`
          : 'No recent workouts or metrics found in that file',
        wTotal || mTotal ? 'success' : 'info',
      );
    } catch (err) {
      say(err?.message || 'Could not import fitness data', 'concern');
    } finally {
      st.fitnessImportBusy = false;
      syncOpenModal();
      render();
    }
  }

  async function fitnessIntakeTokenAction(action) {
    if (st.fitnessIntakeBusy) return;
    st.fitnessIntakeBusy = true;
    render();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/fitness/intake-token', { action });
      setHubData(res.hub);
      const url = fitnessIntakeUrlFor(res.intake?.token);
      if (action !== 'revoke' && url) await copyText(url, 'Fitness webhook URL copied');
      else if (action === 'revoke') say('Fitness webhook turned off', 'info');
    } catch (err) {
      say(err?.message || 'Could not update fitness webhook', 'concern');
    } finally {
      st.fitnessIntakeBusy = false;
      render();
    }
  }

  async function testFitnessPing(tokenOrUrl) {
    if (!tokenOrUrl || st.fitnessPingBusy) return;
    const raw = String(tokenOrUrl);
    const m = /(fi_[0-9a-f]{48})/.exec(raw);
    const pingUrl = m ? relayBasePrefix() + '/api/fitness-intake/' + encodeURIComponent(m[1]) : raw;
    st.fitnessPingBusy = true;
    render();
    try {
      const res = await fetch(pingUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'apple_health', workouts: [], metrics: [] }),
        credentials: 'omit',
      });
      if (!res.ok) throw new Error(`Webhook returned ${res.status}`);
      await load(true);
      say('Webhook verified · Live sync ready', 'success');
    } catch (err) {
      say(err?.message || 'Webhook test ping failed', 'concern');
    } finally {
      st.fitnessPingBusy = false;
      render();
    }
  }

  async function askFitnessHelper(kind, data, workout = null, seatOverride = null) {
    const busyKey = workout ? `workout:${workout.id}` : `fitness:${kind}`;
    if (st.askingIds.has(busyKey)) return;
    const allAgents = personalAgents();
    const targetAgent = seatOverride || orderedAgentsFor(allAgents, 'fitness')[0] || null;
    const cookingAgent = findSpecialist(allAgents, 'cooking');
    const fitLine = formatFitnessSummaryLine(data?.fitness);
    const nutLine = formatNutritionSummary(data?.nutrition);
    const recentList = (data?.fitness?.workouts || [])
      .slice(0, 5)
      .map((w) => `- ${String(w.startedAt || '').slice(0, 10)}: ${w.title} (${w.sourceLabel || w.source}${w.durationMin ? `, ${w.durationMin}m` : ''}${w.score != null ? `, score ${w.score}` : ''})`)
      .join('\n');
    const goals = (data?.items || [])
      .filter((i) => i.section === 'fitness' && i.status !== 'done' && !isDismissed(i))
      .map((i) => i.title);
    const context = [
      fitLine ? `7-day fitness snapshot: ${fitLine}` : '',
      nutLine ? `Daily nutrition targets: ${nutLine}` : '',
      goals.length ? `Active fitness goals: ${goals.join(', ')}` : '',
      recentList ? `Recent workouts:\n${recentList}` : '',
      'Privacy: Keep all health and fitness metrics strictly private (never push to shared household notes).',
    ].filter(Boolean);

    let prompt = '';
    if (kind === 'workout' && workout) {
      const stats = [
        workout.durationMin ? `${workout.durationMin} min` : '',
        workout.activeKcal ? `${workout.activeKcal} kcal` : '',
        workout.distanceMi ? `${workout.distanceMi} mi` : '',
        workout.avgHrBpm ? `${workout.avgHrBpm} avg bpm` : '',
        workout.score != null ? `score ${workout.score}` : '',
        workout.effort ? `effort: ${workout.effort}` : '',
      ].filter(Boolean).join(' · ');
      prompt = [
        `Review this synced workout from ${workout.sourceLabel || workout.source}: ${workout.title} (${String(workout.startedAt || '').slice(0, 10)})`,
        stats ? `Metrics: ${stats}` : '',
        workout.notes ? `Notes: ${workout.notes}` : '',
        ...context,
        'Tell me how this fits my training load and recovery, what to do next session (progression or mobility/deload), and any nutrition tweak needed today.',
      ].filter(Boolean).join('\n');
    } else if (kind === 'fuel_bridge') {
      prompt = [
        'Align my training load & recovery from the Fitness hub with my daily nutrition targets.',
        ...context,
        cookingAgent && cookingAgent.id !== targetAgent?.id
          ? `Recommend updated daily calories/protein/carbs/fat (training vs. rest days) formatted cleanly so @${cookingAgent.name} can turn them into recipes and Whole Foods groceries.`
          : 'Recommend updated daily calories/protein/carbs/fat (training vs. rest days) and update my Food hub nutrition targets.',
      ].join('\n');
    } else {
      prompt = [
        'Run a weekly Fitness & Readiness check-in using my Fitness hub data.',
        ...context,
        'Assess volume, strength vs. cardio/mobility balance, readiness (sleep/HRV/RHR if synced), and give me my exact next 2–3 sessions plus any missing data I should connect.',
      ].join('\n');
    }

    if (typeof askAgent !== 'function') {
      if (typeof fillDraft === 'function') fillDraft((targetAgent?.name ? `@${targetAgent.name} ` : '') + prompt);
      say('Fitness prompt ready in composer', 'info');
      return;
    }
    st.askingIds.add(busyKey);
    st.openWorkoutMenuId = null;
    render();
    try {
      const res = await askAgent({ seat: targetAgent, prompt });
      const who = res?.seatName || targetAgent?.name || 'Staffmor';
      const detail = workout ? workout.title : kind === 'fuel_bridge' ? 'Training & fuel sync' : 'Weekly fitness check-in';
      say(`Sent to ${who}`, 'success', {
        detail,
        actions: res?.href && typeof openChatHref === 'function'
          ? [{ key: 'open-fit-agent', label: 'Open chat', onClick: () => openChatHref(res.href) }]
          : [],
      });
    } catch (err) {
      say(err?.message || 'Could not reach fitness agent', 'concern');
    } finally {
      st.askingIds.delete(busyKey);
      render();
    }
  }

  function openNutritionEditor(data) {
    const nut = data?.nutrition || null;
    st.nutritionForm = {
      calories: nut?.calories != null ? String(nut.calories) : '',
      proteinG: nut?.proteinG != null ? String(nut.proteinG) : '',
      carbsG: nut?.carbsG != null ? String(nut.carbsG) : '',
      fatG: nut?.fatG != null ? String(nut.fatG) : '',
      focus: nut?.focus || '',
    };
    st.nutritionEdit = true;
    render();
  }

  async function saveNutrition(e, clear = false) {
    e?.preventDefault();
    if (st.nutritionBusy) return;
    st.nutritionBusy = true;
    render();
    try {
      const payload = clear
        ? { nutrition: null }
        : {
            nutrition: {
              calories: st.nutritionForm.calories.trim() === '' ? null : Number(st.nutritionForm.calories),
              proteinG: st.nutritionForm.proteinG.trim() === '' ? null : Number(st.nutritionForm.proteinG),
              carbsG: st.nutritionForm.carbsG.trim() === '' ? null : Number(st.nutritionForm.carbsG),
              fatG: st.nutritionForm.fatG.trim() === '' ? null : Number(st.nutritionForm.fatG),
              focus: st.nutritionForm.focus.trim(),
            },
          };
      const res = await api('POST', orgPath() + '/personal-hub/settings', payload);
      setHubData(res.hub);
      st.nutritionEdit = false;
      say(clear || !res.hub?.nutrition ? 'Nutrition targets cleared' : 'Nutrition targets saved', 'success');
    } catch (err) {
      say(err?.message || 'Could not save nutrition targets', 'concern');
    } finally {
      st.nutritionBusy = false;
      render();
    }
  }

  async function addQuickMeal(e) {
    e?.preventDefault();
    const title = st.quickMeal.trim();
    if (!title || st.quickMealBusy) return;
    st.quickMealBusy = true;
    render();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/items', {
        title,
        section: 'meals',
        visibility: 'household',
      });
      setHubData(res.hub);
      st.quickMeal = '';
      say('Added to meal plan', 'success');
    } catch (err) {
      say(err?.message || 'Could not add meal', 'concern');
    } finally {
      st.quickMealBusy = false;
      render();
    }
  }

  async function askFoodHelper(kind, data) {
    const busyKey = `food:${kind}`;
    if (st.askingIds.has(busyKey)) return;
    const allAgents = personalAgents();
    const isNutritionSync = kind === 'nutrition_sync';
    const targetAgent = orderedAgentsFor(allAgents, isNutritionSync ? 'nutrition' : 'food')[0] || null;
    const cookingAgent = findSpecialist(allAgents, 'cooking');
    const fitnessAgent = findSpecialist(allAgents, 'fitness');
    const staples = data?.staples || [];
    const stocked = staples.filter((s) => s.bucket === 'stocked').map((s) => s.name);
    const low = staples.filter((s) => s.bucket === 'low').map((s) => s.name);
    const need = staples.filter((s) => s.bucket === 'need').map((s) => s.name);
    const meals = (data?.items || []).filter((i) => i.section === 'meals' && i.status !== 'done' && !isDismissed(i)).map((i) => i.title);
    const nutritionNotes = (data?.items || []).filter((i) => i.section === 'nutrition' && i.status !== 'done' && !isDismissed(i)).map((i) => i.title);
    const nutSummary = formatNutritionSummary(data?.nutrition);
    const contextLines = [
      nutSummary ? `Daily nutrition targets: ${nutSummary}` : '',
      nutritionNotes.length ? `Nutrition & fuel notes: ${nutritionNotes.join(', ')}` : '',
      stocked.length ? `Stocked right now: ${stocked.join(', ')}` : '',
      low.length ? `Running low: ${low.join(', ')}` : '',
      need.length ? `Already on grocery list: ${need.join(', ')}` : '',
      meals.length ? `Planned meals/recipes: ${meals.join(', ')}` : '',
      data?.fridgeAudit?.note ? `Latest fridge note: ${data.fridgeAudit.note}` : '',
    ].filter(Boolean);

    const macroGuidance = nutSummary
      ? 'Make sure the meals align with my daily nutrition targets (include approximate protein/calories per serving).'
      : '';
    const cookingHandoffLine =
      cookingAgent && cookingAgent.id !== targetAgent?.id
        ? `Format the updated daily targets and food rules cleanly so @${cookingAgent.name} can turn them straight into recipes and Whole Foods groceries.`
        : 'Format the updated daily targets and food guardrails cleanly so our Food hub and meal planning can run off them.';
    const fitnessPairNote =
      fitnessAgent && fitnessAgent.id !== targetAgent?.id
        ? `Keep everything aligned with @${fitnessAgent.name}'s training & nutrition plan.`
        : '';

    const promptMap = {
      tonight: [
        'Suggest 3 practical dinner ideas based on what we have in our Food hub.',
        ...contextLines,
        macroGuidance,
        fitnessPairNote,
        'Keep them realistic for a weeknight, highlight which ingredients we already have, and list any missing items to add to Whole Foods / Need now.',
      ].filter(Boolean).join('\n'),
      weekly: [
        'Help build a realistic 4-to-5-night meal plan for the week using our Food hub.',
        ...contextLines,
        macroGuidance,
        fitnessPairNote,
        'Include quick prep notes and a clean consolidated shopping list of missing ingredients (grouped by store) that we can add to Need now.',
      ].filter(Boolean).join('\n'),
      fridge: [
        'Use our latest fridge photo / pantry notes to suggest what to cook first so nothing goes to waste.',
        ...contextLines,
        macroGuidance,
        'Give me 2–3 fast meal options and flag any quick grocery restocks we should add.',
      ].filter(Boolean).join('\n'),
      nutrition_sync: [
        'Help calibrate my daily nutrition targets (calories, protein, carbs, fat, and training-day focus) in my Food hub.',
        ...contextLines,
        'Privacy: Keep my nutrition targets strictly private (never push to shared household notes).',
        cookingHandoffLine,
      ].filter(Boolean).join('\n'),
    };
    const prompt = promptMap[kind] || promptMap.tonight;
    if (typeof askAgent !== 'function') {
      if (typeof fillDraft === 'function') fillDraft((targetAgent?.name ? `@${targetAgent.name} ` : '') + prompt);
      say('Food prompt ready in composer', 'info');
      return;
    }
    st.askingIds.add(busyKey);
    render();
    try {
      const res = await askAgent({ seat: targetAgent, prompt });
      const who = res?.seatName || targetAgent?.name || 'Staffmor';
      const detailLabel =
        kind === 'nutrition_sync'
          ? 'Nutrition & macro calibration'
          : kind === 'weekly'
            ? 'Weekly meal plan'
            : kind === 'fridge'
              ? 'Fridge-to-dinner ideas'
              : 'Dinner ideas from pantry';
      say(`Sent to ${who}`, 'success', {
        detail: detailLabel,
        actions: res?.href && typeof openChatHref === 'function'
          ? [{ key: 'open-food-agent', label: 'Open chat', onClick: () => openChatHref(res.href) }]
          : [],
      });
    } catch (err) {
      say(err?.message || 'Could not reach agent', 'concern');
    } finally {
      st.askingIds.delete(busyKey);
      render();
    }
  }

  async function askOverviewHelper(data) {
    const busyKey = 'overview:general';
    if (st.askingIds.has(busyKey)) return;
    const primaryAgent = orderedAgentsFor(personalAgents(), 'general')[0] || null;
    const todos = (data?.items || [])
      .filter((i) => i.section === 'focus' && i.status !== 'done' && !isDismissed(i))
      .slice(0, 8)
      .map((i) => `- ${i.title}${i.dueLabel ? ` (${i.dueLabel})` : ''}`);
    const upcoming = (data?.items || [])
      .filter((i) => i.section === 'schedule' && i.status !== 'done' && !isDismissed(i))
      .slice(0, 5)
      .map((i) => `- ${i.title}${i.dueLabel ? ` (${i.dueLabel})` : ''}`);
    const prompt = [
      'Help me prioritize and knock out my open Personal Hub to-dos and upcoming schedule.',
      upcoming.length ? `Upcoming schedule:\n${upcoming.join('\n')}` : '',
      todos.length ? `Open private to-dos:\n${todos.join('\n')}` : '',
      'Tell me what you can handle or prep right now, what needs a quick decision from me, and propose any hub updates cleanly.',
    ].filter(Boolean).join('\n');

    if (typeof askAgent !== 'function') {
      if (typeof fillDraft === 'function') fillDraft((primaryAgent?.name ? `@${primaryAgent.name} ` : '') + prompt);
      say('Prompt ready in composer', 'info');
      return;
    }
    st.askingIds.add(busyKey);
    render();
    try {
      const res = await askAgent({ seat: primaryAgent, prompt });
      const who = res?.seatName || primaryAgent?.name || 'Staffmor';
      say(`Sent to ${who}`, 'success', {
        detail: 'Rolling to-do & schedule triage',
        actions: res?.href && typeof openChatHref === 'function'
          ? [{ key: 'open-overview-agent', label: 'Open chat', onClick: () => openChatHref(res.href) }]
          : [],
      });
    } catch (err) {
      say(err?.message || 'Could not reach assistant', 'concern');
    } finally {
      st.askingIds.delete(busyKey);
      render();
    }
  }

  async function addQuickTodo(e) {
    e?.preventDefault();
    const title = st.quickTodo.trim();
    if (!title || st.quickTodoBusy) return;
    st.quickTodoBusy = true;
    render();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/items', {
        title,
        section: 'focus',
        visibility: 'private',
      });
      setHubData(res.hub);
      st.quickTodo = '';
      say('Added to rolling list', 'success');
    } catch (err) {
      say(err?.message || 'Could not add item', 'concern');
    } finally {
      st.quickTodoBusy = false;
      render();
    }
  }

  async function addQuickPlace(e) {
    e?.preventDefault();
    const title = st.quickPlace.trim();
    if (!title || st.quickPlaceBusy) return;
    st.quickPlaceBusy = true;
    render();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/items', {
        title,
        section: 'places',
        visibility: 'household',
      });
      setHubData(res.hub);
      st.quickPlace = '';
      say('Saved place for both of you', 'success');
    } catch (err) {
      say(err?.message || 'Could not save place', 'concern');
    } finally {
      st.quickPlaceBusy = false;
      render();
    }
  }

  async function runMoneySweep(playbook = null) {
    const busyKey = playbook ? `pb:${playbook.id}` : 'money-sweep';
    if (st.sweepBusy || st.askingIds.has(busyKey)) return;
    const primaryAgent = personalAgents()[0] || null;
    const prompt = playbook?.prompt || [
      'Run a "Find money I\'m owed" sweep across my messages, notes, reminders, and any synced email.',
      'Check for: (1) unclaimed property or stalled claim verification notices, (2) unpaid payouts, invoices, settlements, deposits, or open splits, (3) unused travel credits or vouchers, (4) class action claims, rebates, or unposted retail refunds, and (5) forgotten recurring subscriptions.',
      'Report only verbatim-verified leads with exact dates and amounts (no guessing), and add any real private leads to my Personal Hub Money & claims tab.',
    ].join('\n');
    if (typeof askAgent !== 'function') {
      if (typeof fillDraft === 'function') fillDraft((primaryAgent?.name ? `@${primaryAgent.name} ` : '') + prompt);
      say('Money sweep ready in composer', 'info');
      return;
    }
    st.askingIds.add(busyKey);
    if (!playbook) st.sweepBusy = true;
    render();
    try {
      const res = await askAgent({ seat: primaryAgent, prompt });
      const who = res?.seatName || primaryAgent?.name || 'Staffmor';
      say(`Money sweep sent to ${who}`, 'success', {
        detail: playbook ? playbook.title : 'Full unclaimed funds, payouts, credits & refunds audit',
        actions: res?.href && typeof openChatHref === 'function'
          ? [{ key: 'open-money-sweep', label: 'Open chat', onClick: () => openChatHref(res.href) }]
          : [],
      });
    } catch (err) {
      say(err?.message || 'Could not start money sweep', 'concern');
    } finally {
      st.askingIds.delete(busyKey);
      if (!playbook) st.sweepBusy = false;
      render();
    }
  }

  async function requestItemHelp(item, seat = null) {
    if (st.askingIds.has(item.id)) return;
    const targetSeat = seat || orderedAgentsFor(personalAgents(), item.section)[0] || null;
    const prompt = buildItemHelpPrompt(item);
    if (typeof askAgent !== 'function') {
      draftItemHelp(item, targetSeat);
      return;
    }
    st.askingIds.add(item.id);
    st.openMenuId = null;
    render();
    try {
      const res = await askAgent({ seat: targetSeat, prompt });
      const agentHelp = {
        seatId: res?.seatId || null,
        seatName: res?.seatName || targetSeat?.name || 'Staffmor',
        channelId: res?.channelId || null,
        messageId: res?.messageId || null,
        href: res?.href || null,
        at: new Date().toISOString(),
      };
      try {
        const nextMeta = { ...(item.meta && typeof item.meta === 'object' ? item.meta : {}), agentHelp };
        const patched = await api('PATCH', orgPath() + '/personal-hub/items/' + encodeURIComponent(item.id), { meta: nextMeta });
        if (patched?.hub) setHubData(patched.hub);
      } catch {
      }
      say(`Sent to ${agentHelp.seatName}`, 'success', {
        detail: item.title,
        actions: agentHelp.href && typeof openChatHref === 'function'
          ? [{ key: 'open-agent-help', label: 'Open chat', onClick: () => openChatHref(agentHelp.href) }]
          : [],
      });
    } catch (err) {
      say(err?.message || 'Could not send to agent', 'concern');
    } finally {
      st.askingIds.delete(item.id);
      render();
    }
  }

  function draftItemHelp(item, seat = null) {
    const targetSeat = seat || orderedAgentsFor(personalAgents(), item.section)[0] || null;
    const prefix = targetSeat?.name ? `@${targetSeat.name} ` : '';
    st.openMenuId = null;
    if (typeof fillDraft === 'function') fillDraft(prefix + buildItemHelpPrompt(item));
    say('Prompt ready in composer', 'info');
    render();
  }

  async function requestStapleHelp(s, seat = null) {
    if (st.askingIds.has(s.id)) return;
    const targetSeat = seat || orderedAgentsFor(personalAgents(), 'food')[0] || null;
    const prompt = buildStapleHelpPrompt(s);
    if (typeof askAgent !== 'function') {
      if (typeof fillDraft === 'function') fillDraft((targetSeat?.name ? `@${targetSeat.name} ` : '') + prompt);
      st.openStapleMenuId = null;
      say('Prompt ready in composer', 'info');
      render();
      return;
    }
    st.askingIds.add(s.id);
    st.openStapleMenuId = null;
    render();
    try {
      const res = await askAgent({ seat: targetSeat, prompt });
      const who = res?.seatName || targetSeat?.name || 'Staffmor';
      say(`Sent to ${who}`, 'success', {
        detail: s.name,
        actions: res?.href && typeof openChatHref === 'function'
          ? [{ key: 'open-staple-help', label: 'Open chat', onClick: () => openChatHref(res.href) }]
          : [],
      });
    } catch (err) {
      say(err?.message || 'Could not send to agent', 'concern');
    } finally {
      st.askingIds.delete(s.id);
      render();
    }
  }

  async function load(force = false) {
    const orgId = getOrgId();
    if (!orgId) return;
    if (st.loading && st.orgId === orgId) return;
    if (!force && st.orgId === orgId && st.data) return;
    const prevHash = st.dataHash;
    const prevError = st.error;
    const hadData = Boolean(st.data);
    st.orgId = orgId;
    st.loading = true;
    st.error = '';
    try {
      const data = await api('GET', orgPath() + '/personal-hub');
      if (getOrgId() === orgId) setHubData(data);
      void loadMiniApps(force);
    } catch (e) {
      if (getOrgId() === orgId) st.error = e?.message || 'Could not load Personal Hub';
    } finally {
      st.loading = false;
      if (!hadData || st.dataHash !== prevHash || st.error !== prevError) render();
    }
  }

  function onLive() {
    if (isFormActive()) return;
    if (liveTimer) return;
    liveTimer = setTimeout(() => {
      liveTimer = null;
      if (!isFormActive()) void load(true);
    }, 600);
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && st.orgId && st.orgId === getOrgId() && !isFormActive() && Date.now() - st.loadedAt > 5000) {
        void load(true);
      }
    });
  }

  async function saveItem(e) {
    e?.preventDefault();
    const title = st.itemForm.title.trim();
    if (!title) return;
    const dueDate = st.itemForm.dueDate.trim();
    const dueTime = st.itemForm.dueTime.trim();
    const dueAt = dueDate ? (dueTime ? `${dueDate}T${dueTime}:00` : dueDate) : null;
    const dueLabel = st.itemForm.dueLabel.trim() || (dueDate ? formatDueLabel(dueDate, dueTime) : '');
    const detail = st.itemForm.detail.trim();
    const location = st.itemForm.location.trim();
    const calendar = dueAt
      ? { title, start: dueAt, allDay: !dueTime, location, details: detail }
      : null;
    const payload = {
      title,
      section: st.itemForm.section,
      visibility: st.itemForm.visibility,
      dueAt,
      dueLabel,
      detail,
      phone: st.itemForm.phone.trim(),
      url: st.itemForm.url.trim(),
      calendar,
    };
    const editId = st.editingItemId;
    try {
      const res = editId
        ? await api('PATCH', orgPath() + '/personal-hub/items/' + encodeURIComponent(editId), payload)
        : await api('POST', orgPath() + '/personal-hub/items', payload);
      setHubData(res.hub);
      st.itemForm = blankItemForm(st.itemForm.section);
      closeModal();
      say(editId ? 'Updated' : 'Saved', 'success');
    } catch (err) {
      say(err?.message || 'Could not save item', 'concern');
    }
  }

  async function submitIcsImport(e) {
    e?.preventDefault();
    const icsText = st.icsForm.text.trim();
    if (!icsText) {
      say('Choose an .ics file or paste calendar text first', 'concern');
      return;
    }
    st.icsForm.busy = true;
    syncOpenModal();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/ics-import', {
        icsText,
        visibility: st.icsForm.visibility,
        windowDays: Number(st.icsForm.windowDays) || 60,
        source: 'ics',
      });
      setHubData(res.hub);
      st.icsForm = { text: '', visibility: 'household', windowDays: '60', busy: false, fileName: '' };
      closeModal();
      const msg =
        res.imported || res.updated
          ? `Calendar synced: ${res.imported} added${res.updated ? `, ${res.updated} updated` : ''}`
          : `No upcoming events in the next ${res.windowDays || 60} days`;
      say(msg, res.imported || res.updated ? 'success' : 'info');
    } catch (err) {
      say(err?.message || 'Could not import calendar', 'concern');
    } finally {
      st.icsForm.busy = false;
      syncOpenModal();
      render();
    }
  }

  function handleIcsFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      st.icsForm.text = String(reader.result || '');
      st.icsForm.fileName = file.name || 'calendar.ics';
      syncOpenModal();
    };
    reader.onerror = () => say('Could not read .ics file', 'concern');
    reader.readAsText(file);
  }

  async function patchItem(id, patch, successMsg = '') {
    if (st.busyIds.has(id)) return;
    st.busyIds.add(id);
    st.openMenuId = null;
    render();
    try {
      const res = await api('PATCH', orgPath() + '/personal-hub/items/' + encodeURIComponent(id), patch);
      setHubData(res.hub);
      if (successMsg) say(successMsg, 'success');
    } catch (err) {
      say(err?.message || 'Could not update item', 'concern');
    } finally {
      st.busyIds.delete(id);
      render();
    }
  }

  async function markCalendarAdded(item, added = true) {
    const nextMeta = { ...(item.meta && typeof item.meta === 'object' ? item.meta : {}) };
    if (added) nextMeta.calendarAddedAt = new Date().toISOString();
    else delete nextMeta.calendarAddedAt;
    await patchItem(item.id, { meta: nextMeta }, added ? 'Marked on calendar' : 'Calendar button restored');
  }

  async function dismissItem(item) {
    if (st.busyIds.has(item.id)) return;
    st.busyIds.add(item.id);
    st.openMenuId = null;
    render();
    try {
      const nextMeta = {
        ...(item.meta && typeof item.meta === 'object' ? item.meta : {}),
        dismissedAt: new Date().toISOString(),
        dismissReason: 'no_action',
      };
      const res = await api('PATCH', orgPath() + '/personal-hub/items/' + encodeURIComponent(item.id), {
        status: 'dismissed',
        meta: nextMeta,
      });
      setHubData(res.hub);
      say("No action — won't resurface", 'info', {
        detail: item.title,
        actions: [{ key: 'undo-dismiss', label: 'Undo', onClick: () => void restoreItem(item) }],
      });
    } catch (err) {
      say(err?.message || 'Could not dismiss item', 'concern');
    } finally {
      st.busyIds.delete(item.id);
      render();
    }
  }

  async function restoreItem(item) {
    const nextMeta = { ...(item.meta && typeof item.meta === 'object' ? item.meta : {}) };
    delete nextMeta.dismissedAt;
    delete nextMeta.dismissReason;
    await patchItem(item.id, { status: 'open', meta: nextMeta }, 'Restored');
  }

  async function removeItem(id) {
    if (st.busyIds.has(id)) return;
    st.busyIds.add(id);
    st.openMenuId = null;
    render();
    try {
      const res = await api('DELETE', orgPath() + '/personal-hub/items/' + encodeURIComponent(id), {});
      setHubData(res.hub);
      say('Removed', 'info');
    } catch (err) {
      say(err?.message || 'Could not remove item', 'concern');
    } finally {
      st.busyIds.delete(id);
      render();
    }
  }

  async function saveStaple(e) {
    e?.preventDefault();
    const name = st.stapleForm.name.trim();
    if (!name) return;
    const cadenceDays = Number(st.stapleForm.cadenceDays) > 0 ? Math.round(Number(st.stapleForm.cadenceDays)) : null;
    const editId = st.editingStapleId;
    const payload = {
      name,
      store: st.stapleForm.store || 'Whole Foods',
      category: st.stapleForm.category || 'Pantry',
      qty: st.stapleForm.qty.trim(),
      cadenceDays,
      note: st.stapleForm.note.trim(),
      ...(editId ? {} : { status: 'need' }),
    };
    try {
      const res = editId
        ? await api('PATCH', orgPath() + '/personal-hub/staples/' + encodeURIComponent(editId), payload)
        : await api('POST', orgPath() + '/personal-hub/staples', payload);
      setHubData(res.hub);
      st.stapleForm = blankStapleForm();
      closeModal();
      say(editId ? 'Updated grocery item' : 'Added to groceries', 'success');
    } catch (err) {
      say(err?.message || 'Could not save grocery', 'concern');
    }
  }

  async function toggleStaple(id, action = 'toggle', opts = {}) {
    if (st.busyIds.has(id)) return;
    st.busyIds.add(id);
    st.openStapleMenuId = null;
    render();
    try {
      const payload = { action };
      if (opts.daysAgo != null) payload.daysAgo = opts.daysAgo;
      if (opts.lastBoughtAt) payload.lastBoughtAt = opts.lastBoughtAt;
      const res = await api('POST', orgPath() + '/personal-hub/staples/' + encodeURIComponent(id) + '/toggle', payload);
      setHubData(res.hub);
      if (opts.label) say(opts.label, 'success');
    } catch (err) {
      say(err?.message || 'Could not update staple', 'concern');
    } finally {
      st.busyIds.delete(id);
      render();
    }
  }

  async function removeStaple(id) {
    if (st.busyIds.has(id)) return;
    st.busyIds.add(id);
    st.openStapleMenuId = null;
    render();
    try {
      const res = await api('DELETE', orgPath() + '/personal-hub/staples/' + encodeURIComponent(id), {});
      setHubData(res.hub);
      say('Removed from groceries', 'info');
    } catch (err) {
      say(err?.message || 'Could not remove grocery item', 'concern');
    } finally {
      st.busyIds.delete(id);
      render();
    }
  }

  async function markOrdered(store) {
    try {
      const res = await api('POST', orgPath() + '/personal-hub/staples/mark-ordered', { store: store || null });
      setHubData(res.hub);
      say(res.orderedCount ? `Marked ${res.orderedCount} ordered` : 'No items waiting', 'success');
      render();
    } catch (err) {
      say(err?.message || 'Could not mark ordered', 'concern');
    }
  }

  async function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read photo'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Unsupported image'));
        img.onload = () => {
          const maxDim = 900;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.74));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleFridgeFile(file) {
    if (!file) return;
    st.fridgeBusy = true;
    render();
    try {
      const photoDataUrl = await compressImage(file);
      const res = await api('POST', orgPath() + '/personal-hub/settings', {
        fridgeAudit: { photoDataUrl, note: st.fridgeNote.trim(), by: 'owner' },
      });
      setHubData(res.hub);
      st.fridgeNote = '';
      say('Fridge photo saved', 'success');
    } catch (err) {
      say(err?.message || 'Could not save photo', 'concern');
    } finally {
      st.fridgeBusy = false;
      render();
    }
  }

  async function shareAction(action) {
    if (st.shareBusy) return;
    st.shareBusy = true;
    render();
    try {
      const res = await api('POST', orgPath() + '/personal-hub/share', { action });
      setHubData(res.hub);
      const url = shareUrlFor(res.share?.token);
      if (action !== 'revoke' && url) await copyText(url, 'Partner link copied');
      else if (action === 'revoke') say('Partner link turned off', 'info');
    } catch (err) {
      say(err?.message || 'Could not update partner link', 'concern');
    } finally {
      st.shareBusy = false;
      render();
    }
  }

  function itemsIn(data, sections, includeDone = false) {
    const set = new Set(sections);
    return (data.items || []).filter((i) => set.has(i.section) && !isDismissed(i) && (includeDone || i.status !== 'done'));
  }

  function renderItemRow(item) {
    const done = item.status === 'done';
    const dismissed = isDismissed(item);
    const busy = st.busyIds.has(item.id);
    const asking = st.askingIds.has(item.id);
    const menuOpen = st.openMenuId === item.id;
    const isPrivate = item.visibility === 'private';
    const isPlace = item.section === 'places';
    const isAgentSurfaced = item.updatedBy === 'agent';
    const allAgents = personalAgents();
    const agents = orderedAgentsFor(allAgents, item.section);
    const primaryAgent = agents[0] || null;
    const askShortLabel = primaryAgent ? `Ask ${primaryAgent.name}` : 'Ask assistant';
    const agentHelp = item.meta?.agentHelp && typeof item.meta.agentHelp === 'object' ? item.meta.agentHelp : null;
    const isCalendarAdded = Boolean(item.calendarAddedAt || item.meta?.calendarAddedAt);

    const isStrictlyPrivateSection = item.section === 'money' || item.section === 'fitness' || item.section === 'nutrition';
    const cleanDue = String(item.dueLabel || '').trim();
    const suppressRedundantDue = isPrivate && /^private$/i.test(cleanDue);

    const metaParts = [];
    if (isPrivate && !isStrictlyPrivateSection) {
      metaParts.push(h('span', { class: 'ph-priv-tag' }, phIcon('lock', 'is-sm'), 'Private'));
    }
    if (cleanDue && !suppressRedundantDue) {
      metaParts.push(h('span', null, cleanDue));
    }
    if (dismissed) {
      if (metaParts.length) metaParts.push(h('span', { class: 'ph-meta-sep', 'aria-hidden': 'true' }, '·'));
      metaParts.push(h('span', null, 'No action'));
    }
    if (!dismissed && isCalendarAdded && item.calendarUrl) {
      if (metaParts.length) metaParts.push(h('span', { class: 'ph-meta-sep', 'aria-hidden': 'true' }, '·'));
      metaParts.push(h('span', { class: 'ph-meta-cal' }, 'On calendar'));
    }
    if (!dismissed && agentHelp?.seatName) {
      if (metaParts.length) metaParts.push(h('span', { class: 'ph-meta-sep', 'aria-hidden': 'true' }, '·'));
      metaParts.push(
        agentHelp.href && typeof openChatHref === 'function'
          ? h('button', {
              type: 'button',
              class: 'ph-meta-ask',
              title: `Open chat with ${agentHelp.seatName}`,
              onclick: () => openChatHref(agentHelp.href),
            }, `Asked ${agentHelp.seatName} ↗`)
          : h('span', { class: 'ph-meta-ask' }, `Asked ${agentHelp.seatName}`),
      );
    }
    if (!isPrivate && item.priority === 'high' && !dismissed) {
      if (metaParts.length) metaParts.push(h('span', { class: 'ph-meta-sep', 'aria-hidden': 'true' }, '·'));
      metaParts.push(h('span', { class: 'ph-meta-low' }, 'Priority'));
    }

    let primaryTrail = null;
    if (dismissed) {
      primaryTrail = h('button', {
        type: 'button',
        class: 'ph-row-chip',
        disabled: busy,
        onclick: () => void restoreItem(item),
      }, 'Restore');
    } else if (item.telHref) {
      primaryTrail = h('a', { class: 'ph-row-chip is-call', href: item.telHref }, phIcon('phone', 'is-sm'), item.phone);
    } else if (item.calendarUrl && !isCalendarAdded) {
      primaryTrail = h('a', {
        class: 'ph-row-chip',
        href: item.calendarUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
        onclick: () => { void markCalendarAdded(item, true); },
      }, phIcon('calendar', 'is-sm'), 'Add to calendar');
    } else if (item.url) {
      primaryTrail = h('a', {
        class: 'ph-row-link is-quiet',
        href: item.url,
        target: '_blank',
        rel: 'noopener noreferrer',
      }, phIcon('external', 'is-sm'), 'Open');
    }

    const hoverAskBtn = !done && !dismissed && primaryAgent
      ? renderAgentChip(h, {
          agent: primaryAgent,
          allAgents,
          label: asking ? 'Sending…' : 'Ask',
          quiet: true,
          disabled: asking,
          ariaLabel: `${askShortLabel} to help with ${item.title}`,
          extraCls: 'ph-row-hover-ask',
          onClick: () => void requestItemHelp(item, primaryAgent),
        })
      : null;

    const dismissInlineBtn = !done && !dismissed && isAgentSurfaced
      ? h('button', {
          type: 'button',
          class: 'ph-row-chip is-dismiss-icon',
          disabled: busy,
          'aria-label': `Take no action on ${item.title}`,
          title: "Take no action (hide & don't resurface)",
          onclick: () => void dismissItem(item),
        }, phIcon('close', 'is-sm'))
      : null;

    const leftControl = isPlace || dismissed
      ? h('span', { class: 'ph-place-mark', 'aria-hidden': 'true' }, phIcon(dismissed ? 'close' : 'pin', 'is-sm'))
      : h('button', {
          type: 'button',
          class: 'ph-check-hit' + (done ? ' is-checked' : ''),
          disabled: busy,
          'aria-label': done ? `Mark ${item.title} open` : `Mark ${item.title} done`,
          onclick: () => patchItem(item.id, { status: done ? 'open' : 'done' }, done ? 'Reopened' : 'Marked done'),
        }, h('span', { class: 'ph-check-circle' }, done ? phIcon('check', 'is-sm') : null));

    const hasTrailChips = Boolean(primaryTrail || dismissInlineBtn);

    return h('li', { class: 'ph-row' + (done || dismissed ? ' is-done' : '') + (hasTrailChips ? ' has-trail-chip' : ''), 'data-item-id': item.id },
      leftControl,
      h('div', { class: 'ph-row-main' },
        metaParts.length ? h('div', { class: 'ph-row-meta' }, metaParts) : null,
        h('p', { class: 'ph-row-title' }, item.title),
        item.detail ? h('p', { class: 'ph-row-note' }, cleanNote(item.detail)) : null,
      ),
      h('div', { class: 'ph-row-inline-acts' },
        hoverAskBtn,
        hasTrailChips ? h('div', { class: 'ph-row-chips' }, primaryTrail, dismissInlineBtn) : null,
        h('button', {
          type: 'button',
          class: 'ph-more-btn',
          'aria-label': `More actions for ${item.title}`,
          'aria-expanded': String(menuOpen),
          onclick: () => { st.openStapleMenuId = null; st.openWorkoutMenuId = null; st.openMenuId = menuOpen ? null : item.id; render(); },
        }, phIcon('more')),
      ),
      menuOpen
        ? h('div', { class: 'ph-row-menu' },
            !dismissed
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act',
                  disabled: asking,
                  onclick: () => void requestItemHelp(item, primaryAgent),
                }, primaryAgent ? renderAgentDot(h, primaryAgent, allAgents, 'is-xs') : null, asking ? 'Sending…' : askShortLabel)
              : null,
            ...(!dismissed
              ? agents.slice(1, 4).map((ag) => h('button', {
                  type: 'button',
                  class: 'ph-text-act is-muted',
                  disabled: asking,
                  onclick: () => void requestItemHelp(item, ag),
                }, `Ask ${ag.name}`))
              : []),
            !dismissed ? h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => draftItemHelp(item, primaryAgent) }, 'Draft prompt') : null,
            !dismissed ? h('button', { type: 'button', class: 'ph-text-act', onclick: () => openEditItem(item) }, 'Edit') : null,
            !dismissed && item.calendarUrl && !isCalendarAdded ? h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => markCalendarAdded(item, true) }, 'Mark on calendar') : null,
            !dismissed && item.calendarUrl && isCalendarAdded ? h('a', { class: 'ph-text-act is-muted', href: item.calendarUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Re-open calendar') : null,
            !dismissed && item.calendarUrl && isCalendarAdded ? h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => markCalendarAdded(item, false) }, 'Not on calendar') : null,
            !dismissed && item.url && item.telHref ? h('a', { class: 'ph-text-act is-muted', href: item.url, target: '_blank', rel: 'noopener noreferrer' }, 'Website') : null,
            !dismissed && item.section !== 'money'
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act is-muted',
                  onclick: () => patchItem(item.id, { visibility: isPrivate ? 'household' : 'private' }, isPrivate ? 'Shared with partner' : 'Moved to private'),
                }, isPrivate ? 'Share with partner' : 'Make private')
              : null,
            !dismissed && !done ? h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => void dismissItem(item) }, 'No action') : null,
            dismissed ? h('button', { type: 'button', class: 'ph-text-act', onclick: () => void restoreItem(item) }, 'Restore') : null,
            h('button', { type: 'button', class: 'ph-text-act is-danger', onclick: () => removeItem(item.id) }, 'Remove'),
          )
        : null,
    );
  }

  function renderStapleRow(s, { compact = false } = {}) {
    const isNeed = s.bucket === 'need';
    const isLow = s.bucket === 'low' || s.predictedLow;
    const busy = st.busyIds.has(s.id);
    const menuOpen = st.openStapleMenuId === s.id;
    const storeLine = [s.qty, s.store].filter(Boolean).join(' · ');
    const allAgents = personalAgents();
    const foodAgents = orderedAgentsFor(allAgents, 'food');
    const primaryFood = foodAgents[0] || null;
    const asking = st.askingIds.has(s.id);

    return h('li', { class: 'ph-row', 'data-staple-id': s.id },
      isNeed
        ? h('button', {
            type: 'button',
            class: 'ph-check-hit',
            disabled: busy,
            'aria-label': `Mark ${s.name} bought today`,
            title: 'Mark bought today',
            onclick: () => toggleStaple(s.id, 'stocked', { daysAgo: 0, label: 'Marked bought today' }),
          }, h('span', { class: 'ph-check-circle' }))
        : h('button', {
            type: 'button',
            class: 'ph-check-hit is-add-btn' + (isLow ? ' is-low-hint' : ''),
            disabled: busy,
            'aria-label': `Add ${s.name} to order`,
            title: 'Add to order',
            onclick: () => toggleStaple(s.id, 'need', { label: 'Added to order' }),
          }, h('span', { class: 'ph-check-circle' }, phIcon('plus', 'is-sm'))),
      h('div', { class: 'ph-row-main' },
        h('p', { class: 'ph-row-title' }, s.name),
        h('div', { class: 'ph-meta-stack' },
          h('span', null, storeLine),
          s.cadenceHint ? h('span', { class: isLow && !isNeed ? 'ph-meta-low' : null }, s.cadenceHint) : null,
        ),
      ),
      h('div', { class: 'ph-row-trail' },
        h('div', { class: 'ph-gauge-wrap' },
          renderSupplyGauge(h, s),
          !compact
            ? (s.store === 'Whole Foods' && s.wholeFoodsUrl
                ? h('a', {
                    class: 'ph-row-link is-quiet is-icon-box',
                    href: s.wholeFoodsUrl,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    'aria-label': `Find ${s.name} on Whole Foods`,
                    title: 'Find on Whole Foods',
                  }, phIcon('external', 'is-sm'))
                : h('span', { class: 'ph-ext-spacer', 'aria-hidden': 'true' }))
            : null,
          h('button', {
            type: 'button',
            class: 'ph-more-btn',
            'aria-label': `Options for ${s.name}`,
            'aria-expanded': String(menuOpen),
            onclick: () => { st.openMenuId = null; st.openWorkoutMenuId = null; st.openStapleMenuId = menuOpen ? null : s.id; render(); },
          }, phIcon('more')),
        ),
      ),
      menuOpen
        ? h('div', { class: 'ph-row-menu' },
            h('button', {
              type: 'button',
              class: 'ph-text-act',
              disabled: asking,
              onclick: () => void requestStapleHelp(s, primaryFood),
            }, primaryFood ? renderAgentDot(h, primaryFood, allAgents, 'is-xs') : null, asking ? 'Sending…' : primaryFood ? `Ask ${primaryFood.name}` : 'Ask assistant'),
            ...foodAgents.slice(1, 3).map((ag) => h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              disabled: asking,
              onclick: () => void requestStapleHelp(s, ag),
            }, `Ask ${ag.name}`)),
            h('button', { type: 'button', class: 'ph-text-act', onclick: () => openEditStaple(s) }, 'Edit'),
            h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => toggleStaple(s.id, 'stocked', { daysAgo: 0, label: `${s.name} marked bought today` }) }, 'Bought today'),
            h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => toggleStaple(s.id, 'stocked', { daysAgo: 3, label: `${s.name} marked bought 3d ago` }) }, 'Bought 3d ago'),
            h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => toggleStaple(s.id, 'stocked', { daysAgo: 7, label: `${s.name} marked bought last week` }) }, 'Bought last week'),
            s.lastBoughtAt ? h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => toggleStaple(s.id, 'reset_bought', { label: `Cleared bought date for ${s.name}` }) }, 'Reset bought') : null,
            !isNeed ? h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => toggleStaple(s.id, 'need', { label: `${s.name} added to order` }) }, 'Need now') : null,
            compact && s.store === 'Whole Foods' && s.wholeFoodsUrl
              ? h('a', { class: 'ph-text-act is-muted', href: s.wholeFoodsUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Whole Foods')
              : null,
            h('button', { type: 'button', class: 'ph-text-act is-danger', onclick: () => removeStaple(s.id) }, 'Remove'),
          )
        : null,
    );
  }

  function buildActiveModalContent() {
    if (!st.addMode) return null;

    if (st.addMode === 'mini_app_qr' && st.activeMiniApp) {
      return renderMiniAppQrModal(h, {
        app: st.activeMiniApp,
        url: miniAppUrlFor(st.activeMiniApp.sharePath),
        onCopy: (u) => void copyText(u, `Copied link for ${st.activeMiniApp.title}`),
        onClose: closeModal,
      });
    }

    if (st.addMode === 'mini_app_pin' && st.activeMiniApp) {
      return renderMiniAppPasscodeModal(h, {
        app: st.activeMiniApp,
        form: st.miniAppPinForm,
        busy: st.miniAppModalBusy,
        onSubmit: submitMiniAppPasscode,
        onClear: clearMiniAppPasscode,
        onClose: closeModal,
      });
    }

    if (st.addMode === 'mini_app_versions' && st.activeMiniApp) {
      return renderMiniAppVersionsModal(h, {
        app: st.activeMiniApp,
        versions: st.miniAppVersions,
        busy: st.miniAppModalBusy,
        onRollback: rollbackMiniApp,
        onClose: closeModal,
      });
    }

    if (st.addMode === 'mini_app_share' && st.activeMiniApp) {
      return renderMiniAppShareModal(h, {
        app: st.activeMiniApp,
        tab: st.miniAppShareTab,
        onSelectTab: (next) => { st.miniAppShareTab = next; syncOpenModal(); },
        shareUrl: miniAppUrlFor(st.activeMiniApp.sharePath),
        handoffUrl: st.activeMiniApp.handoffPath ? miniAppUrlFor(st.activeMiniApp.handoffPath) : '',
        handoffForm: st.miniAppHandoffForm,
        busy: st.miniAppModalBusy,
        onSetFeedbackMode: setMiniAppFeedbackMode,
        onToggleAllowHandoff: toggleMiniAppAllowHandoffInModal,
        onCreateHandoff: submitCreateMiniAppHandoff,
        onCancelHandoff: cancelMiniAppHandoffLink,
        onCopy: (u, msg) => void copyText(u, msg || `Copied link for ${st.activeMiniApp.title}`),
        onOpenFeedback: (a) => void openMiniAppRequests(a),
        onClose: closeModal,
      });
    }

    if (st.addMode === 'mini_app_requests' && st.activeMiniApp) {
      return renderMiniAppRequestsModal(h, {
        app: st.activeMiniApp,
        requests: st.miniAppRequests,
        busy: st.miniAppModalBusy,
        onForward: forwardMiniAppFeedback,
        onResolve: resolveMiniAppFeedback,
        onAskAgentUpdate: askAgentUpdateMiniApp,
        onClose: closeModal,
      });
    }

    if (st.addMode === 'mini_app_handoff' && st.activeMiniApp) {
      return renderMiniAppHandoffModal(h, {
        app: st.activeMiniApp,
        form: st.miniAppHandoffForm,
        busy: st.miniAppModalBusy,
        url: st.activeMiniApp.handoffPath ? miniAppUrlFor(st.activeMiniApp.handoffPath) : '',
        onCreate: submitCreateMiniAppHandoff,
        onCancelHandoff: cancelMiniAppHandoffLink,
        onCopy: (u) => void copyText(u, `Copied handoff link for ${st.activeMiniApp.title}`),
        onClose: closeModal,
      });
    }

    if (st.addMode === 'mini_app_claim') {
      const claimedApp = st.miniAppClaimResult?.app || null;
      return renderMiniAppClaimModal(h, {
        form: st.miniAppClaimForm,
        agents: codingAgents(),
        busy: st.miniAppModalBusy,
        claimedResult: st.miniAppClaimResult,
        appUrl: claimedApp?.sharePath ? miniAppUrlFor(claimedApp.sharePath) : '',
        onSubmit: submitClaimMiniAppHandoff,
        onStartTweaking: startTweakingClaimedApp,
        onCopyLink: (u) => void copyText(u, `Copied link for ${claimedApp?.title || 'app'}`),
        onClose: closeModal,
      });
    }

    if (st.addMode === 'receipt') {
      return renderReceiptModalContent(h, {
        form: st.receiptForm,
        busy: st.receiptBusy,
        stores: DEFAULT_STORES,
        onChange: (field, value) => {
          st.receiptForm[field] = value;
        },
        onSubmit: submitReceipt,
        onCancel: closeModal,
      });
    }

    if (st.addMode === 'fitness_upload') {
      const fitFileId = 'ph-fitness-import-file';
      return h('form', { class: 'ph-dialog-form', onsubmit: submitFitnessImport },
        h('div', { class: 'ph-grabber', 'aria-hidden': 'true' }),
        h('div', { class: 'ph-drawer-head' },
          h('h1', { id: 'ph-fit-upload-dialog-title', class: 'ph-drawer-title' }, 'Upload fitness export'),
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Close'),
        ),
        h('p', { class: 'ph-privacy-hint' }, 'Import Apple Health export.xml, fitnessapp JSON, Health Auto Export JSON, Strava/Garmin/Whoop/Oura/Hevy/Strong CSV or JSON, or GPX.'),
        h('div', { class: 'ph-fields' },
          h('input', {
            id: fitFileId,
            class: 'ph-file-hidden',
            type: 'file',
            accept: '.xml,.json,.csv,.gpx,.txt,application/json,text/xml,text/csv',
            onchange: (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handleFitnessFile(f);
            },
          }),
          h('label', { class: 'ph-btn-quiet is-wide', for: fitFileId },
            phIcon('upload', 'is-sm'),
            st.fitnessImportForm.fileName ? `Selected: ${st.fitnessImportForm.fileName}` : 'Choose export file (.xml, .json, .csv, .gpx)',
          ),
          selectField(h, {
            name: 'source',
            value: st.fitnessImportForm.source,
            'aria-label': 'Source app',
            onchange: (e) => { st.fitnessImportForm.source = e.target.value; },
          }, [
            h('option', { value: 'auto' }, 'Auto-detect app'),
            h('option', { value: 'apple_health' }, 'Apple Health'),
            h('option', { value: 'fitnessapp' }, 'fitnessapp'),
            h('option', { value: 'strava' }, 'Strava'),
            h('option', { value: 'garmin' }, 'Garmin'),
            h('option', { value: 'whoop' }, 'Whoop'),
            h('option', { value: 'oura' }, 'Oura'),
            h('option', { value: 'hevy' }, 'Hevy'),
            h('option', { value: 'strong' }, 'Strong'),
            h('option', { value: 'peloton' }, 'Peloton'),
            h('option', { value: 'other' }, 'Other app'),
          ]),
          selectField(h, {
            name: 'windowDays',
            value: st.fitnessImportForm.windowDays,
            'aria-label': 'Import window',
            onchange: (e) => { st.fitnessImportForm.windowDays = e.target.value; },
          }, [
            h('option', { value: '30' }, 'Last 30 days'),
            h('option', { value: '90' }, 'Last 90 days'),
            h('option', { value: '365' }, 'Last 12 months'),
          ]),
          h('textarea', {
            name: 'content',
            class: 'ph-input ph-textarea is-wide',
            rows: 5,
            'aria-label': 'Paste fitness XML, JSON, CSV, or GPX',
            placeholder: 'Or paste Apple Health XML, fitnessapp JSON, CSV, or GPX here…',
            value: st.fitnessImportForm.text,
            oninput: (e) => { st.fitnessImportForm.text = e.target.value; },
          }),
        ),
        h('div', { class: 'ph-drawer-foot' },
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Cancel'),
          h('button', { type: 'submit', class: 'ph-btn-primary', disabled: st.fitnessImportBusy }, st.fitnessImportBusy ? 'Importing…' : 'Import fitness data'),
        ),
      );
    }

    if (st.addMode === 'fitness_workout') {
      return h('form', { class: 'ph-dialog-form', onsubmit: saveWorkout },
        h('div', { class: 'ph-grabber', 'aria-hidden': 'true' }),
        h('div', { class: 'ph-drawer-head' },
          h('h1', { id: 'ph-workout-dialog-title', class: 'ph-drawer-title' }, 'Log workout'),
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Close'),
        ),
        h('div', { class: 'ph-fields' },
          h('input', {
            name: 'title',
            class: 'ph-input is-wide',
            type: 'text',
            autofocus: true,
            'aria-label': 'Workout title',
            placeholder: 'Workout title (e.g. Upper push/pull, Mobility, 5K run)',
            value: st.workoutForm.title,
            oninput: (e) => { st.workoutForm.title = e.target.value; },
          }),
          selectField(h, {
            name: 'kind',
            value: st.workoutForm.kind,
            'aria-label': 'Workout type',
            onchange: (e) => { st.workoutForm.kind = e.target.value; },
          }, [
            h('option', { value: 'strength' }, 'Strength'),
            h('option', { value: 'mobility' }, 'Mobility & stretch'),
            h('option', { value: 'run' }, 'Run'),
            h('option', { value: 'walk' }, 'Walk'),
            h('option', { value: 'cardio' }, 'Cardio'),
            h('option', { value: 'hiit' }, 'HIIT'),
            h('option', { value: 'ride' }, 'Cycling'),
            h('option', { value: 'swim' }, 'Swim'),
            h('option', { value: 'sport' }, 'Sport'),
          ]),
          selectField(h, {
            name: 'source',
            value: st.workoutForm.source,
            'aria-label': 'Source app',
            onchange: (e) => { st.workoutForm.source = e.target.value; },
          }, [
            h('option', { value: 'manual' }, 'Manual'),
            h('option', { value: 'fitnessapp' }, 'fitnessapp'),
            h('option', { value: 'apple_health' }, 'Apple Health'),
            h('option', { value: 'strava' }, 'Strava'),
            h('option', { value: 'other' }, 'Other app'),
          ]),
          h('input', {
            name: 'date',
            class: 'ph-input',
            type: 'date',
            'aria-label': 'Workout date',
            value: st.workoutForm.date,
            oninput: (e) => { st.workoutForm.date = e.target.value; },
          }),
          h('input', {
            name: 'durationMin',
            class: 'ph-input',
            type: 'number',
            min: '1',
            max: '1440',
            inputmode: 'numeric',
            'aria-label': 'Minutes',
            placeholder: 'Minutes',
            value: st.workoutForm.durationMin,
            oninput: (e) => { st.workoutForm.durationMin = e.target.value; },
          }),
          h('input', {
            name: 'activeKcal',
            class: 'ph-input',
            type: 'number',
            min: '0',
            max: '5000',
            inputmode: 'numeric',
            'aria-label': 'Active calories',
            placeholder: 'Active kcal (opt)',
            value: st.workoutForm.activeKcal,
            oninput: (e) => { st.workoutForm.activeKcal = e.target.value; },
          }),
          h('input', {
            name: 'score',
            class: 'ph-input',
            type: 'number',
            min: '0',
            max: '500',
            inputmode: 'numeric',
            'aria-label': 'Readiness or strain score',
            placeholder: 'fitnessapp / strain score (opt)',
            value: st.workoutForm.score,
            oninput: (e) => { st.workoutForm.score = e.target.value; },
          }),
          h('input', {
            name: 'notes',
            class: 'ph-input is-wide',
            type: 'text',
            'aria-label': 'Workout notes',
            placeholder: 'Lifts, weights, feel, or notes (optional)',
            value: st.workoutForm.notes,
            oninput: (e) => { st.workoutForm.notes = e.target.value; },
          }),
        ),
        h('div', { class: 'ph-drawer-foot' },
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Cancel'),
          h('button', { type: 'submit', class: 'ph-btn-primary' }, 'Save workout'),
        ),
      );
    }

    if (st.addMode === 'fitness_metric') {
      return h('form', { class: 'ph-dialog-form', onsubmit: saveMetricDay },
        h('div', { class: 'ph-grabber', 'aria-hidden': 'true' }),
        h('div', { class: 'ph-drawer-head' },
          h('h1', { id: 'ph-metric-dialog-title', class: 'ph-drawer-title' }, 'Log daily health metrics'),
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Close'),
        ),
        h('div', { class: 'ph-fields' },
          h('input', {
            name: 'day',
            class: 'ph-input',
            type: 'date',
            'aria-label': 'Date',
            value: st.metricForm.day,
            oninput: (e) => { st.metricForm.day = e.target.value; },
          }),
          h('input', {
            name: 'steps',
            class: 'ph-input',
            type: 'number',
            inputmode: 'numeric',
            autofocus: true,
            'aria-label': 'Steps',
            placeholder: 'Steps',
            value: st.metricForm.steps,
            oninput: (e) => { st.metricForm.steps = e.target.value; },
          }),
          h('input', {
            name: 'sleepHours',
            class: 'ph-input',
            type: 'number',
            step: '0.1',
            inputmode: 'decimal',
            'aria-label': 'Sleep hours',
            placeholder: 'Sleep (hrs)',
            value: st.metricForm.sleepHours,
            oninput: (e) => { st.metricForm.sleepHours = e.target.value; },
          }),
          h('input', {
            name: 'hrvMs',
            class: 'ph-input',
            type: 'number',
            inputmode: 'numeric',
            'aria-label': 'HRV ms',
            placeholder: 'HRV (ms)',
            value: st.metricForm.hrvMs,
            oninput: (e) => { st.metricForm.hrvMs = e.target.value; },
          }),
          h('input', {
            name: 'restingHrBpm',
            class: 'ph-input',
            type: 'number',
            inputmode: 'numeric',
            'aria-label': 'Resting heart rate',
            placeholder: 'Resting HR (bpm)',
            value: st.metricForm.restingHrBpm,
            oninput: (e) => { st.metricForm.restingHrBpm = e.target.value; },
          }),
          h('input', {
            name: 'weightLb',
            class: 'ph-input',
            type: 'number',
            step: '0.1',
            inputmode: 'decimal',
            'aria-label': 'Weight in pounds',
            placeholder: 'Weight (lb)',
            value: st.metricForm.weightLb,
            oninput: (e) => { st.metricForm.weightLb = e.target.value; },
          }),
          h('input', {
            name: 'exerciseMin',
            class: 'ph-input',
            type: 'number',
            inputmode: 'numeric',
            'aria-label': 'Exercise minutes',
            placeholder: 'Exercise min',
            value: st.metricForm.exerciseMin,
            oninput: (e) => { st.metricForm.exerciseMin = e.target.value; },
          }),
          h('input', {
            name: 'readinessScore',
            class: 'ph-input',
            type: 'number',
            inputmode: 'numeric',
            'aria-label': 'Readiness score',
            placeholder: 'fitnessapp / readiness score',
            value: st.metricForm.readinessScore,
            oninput: (e) => { st.metricForm.readinessScore = e.target.value; },
          }),
        ),
        h('div', { class: 'ph-drawer-foot' },
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Cancel'),
          h('button', { type: 'submit', class: 'ph-btn-primary' }, 'Save day'),
        ),
      );
    }

    if (st.addMode === 'ics') {
      const fileId = 'ph-ics-file-input';
      return h('form', { class: 'ph-dialog-form', onsubmit: submitIcsImport },
        h('div', { class: 'ph-grabber', 'aria-hidden': 'true' }),
        h('div', { class: 'ph-drawer-head' },
          h('h1', { id: 'ph-ics-dialog-title', class: 'ph-drawer-title' }, 'Import calendar (.ics)'),
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Close'),
        ),
        h('p', { class: 'ph-privacy-hint' }, 'Export an .ics file from Apple Calendar or Google Calendar, or paste .ics text below. Re-imports update matching events without duplicates.'),
        h('div', { class: 'ph-fields' },
          h('div', { class: 'ph-ics-file-row is-wide' },
            h('input', {
              id: fileId,
              class: 'ph-file-hidden',
              type: 'file',
              accept: '.ics,text/calendar',
              onchange: (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleIcsFile(f);
              },
            }),
            h('label', { class: 'ph-btn-quiet', for: fileId },
              phIcon('upload', 'is-sm'),
              st.icsForm.fileName ? `Loaded: ${st.icsForm.fileName}` : 'Choose .ics file',
            ),
          ),
          selectField(h, {
            name: 'visibility',
            value: st.icsForm.visibility,
            'aria-label': 'Visibility',
            onchange: (e) => { st.icsForm.visibility = e.target.value; },
          }, [
            h('option', { value: 'household' }, 'Shared with partner'),
            h('option', { value: 'private' }, 'Private to you'),
          ]),
          selectField(h, {
            name: 'windowDays',
            value: st.icsForm.windowDays,
            'aria-label': 'Import window',
            onchange: (e) => { st.icsForm.windowDays = e.target.value; },
          }, [
            h('option', { value: '14' }, 'Next 14 days'),
            h('option', { value: '30' }, 'Next 30 days'),
            h('option', { value: '60' }, 'Next 60 days'),
            h('option', { value: '180' }, 'Next 6 months'),
          ]),
          h('textarea', {
            name: 'icsText',
            class: 'ph-input ph-textarea is-wide',
            rows: 5,
            'aria-label': 'ICS calendar text',
            placeholder: 'Or paste BEGIN:VCALENDAR ... END:VCALENDAR text here',
            value: st.icsForm.text,
            oninput: (e) => { st.icsForm.text = e.target.value; },
          }),
        ),
        h('div', { class: 'ph-drawer-foot' },
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Cancel'),
          h('button', { type: 'submit', class: 'ph-btn-primary', disabled: st.icsForm.busy }, st.icsForm.busy ? 'Importing…' : 'Import events'),
        ),
      );
    }

    if (st.addMode === 'staple') {
      const isEdit = Boolean(st.editingStapleId);
      return h('form', { class: 'ph-dialog-form', onsubmit: saveStaple },
        h('div', { class: 'ph-grabber', 'aria-hidden': 'true' }),
        h('div', { class: 'ph-drawer-head' },
          h('h1', { id: 'ph-staple-dialog-title', class: 'ph-drawer-title' }, isEdit ? 'Edit grocery item' : 'Add grocery item'),
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Close'),
        ),
        h('div', { class: 'ph-fields' },
          h('input', {
            name: 'name',
            class: 'ph-input is-wide',
            type: 'text',
            required: true,
            autofocus: true,
            'aria-label': 'Grocery item name',
            placeholder: 'Limes, oat milk, paper towels',
            value: st.stapleForm.name,
            oninput: (e) => { st.stapleForm.name = e.target.value; },
          }),
          selectField(h, {
            name: 'store',
            value: st.stapleForm.store,
            'aria-label': 'Store',
            onchange: (e) => { st.stapleForm.store = e.target.value; },
          }, DEFAULT_STORES.map((s) => h('option', { value: s }, s))),
          selectField(h, {
            name: 'category',
            value: st.stapleForm.category,
            'aria-label': 'Category',
            onchange: (e) => { st.stapleForm.category = e.target.value; },
          }, DEFAULT_CATEGORIES.map((c) => h('option', { value: c }, c))),
          h('input', {
            name: 'qty',
            class: 'ph-input',
            type: 'text',
            'aria-label': 'Quantity',
            placeholder: 'Amount (optional)',
            value: st.stapleForm.qty,
            oninput: (e) => { st.stapleForm.qty = e.target.value; },
          }),
          h('input', {
            name: 'cadenceDays',
            class: 'ph-input',
            type: 'number',
            min: '1',
            max: '365',
            inputmode: 'numeric',
            'aria-label': 'Reorder cadence days',
            placeholder: 'Every N days (optional)',
            value: st.stapleForm.cadenceDays,
            oninput: (e) => { st.stapleForm.cadenceDays = e.target.value; },
          }),
          h('input', {
            name: 'note',
            class: 'ph-input is-wide',
            type: 'text',
            'aria-label': 'Note',
            placeholder: 'Note (optional)',
            value: st.stapleForm.note,
            oninput: (e) => { st.stapleForm.note = e.target.value; },
          }),
        ),
        h('div', { class: 'ph-drawer-foot' },
          h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Cancel'),
          h('button', { type: 'submit', class: 'ph-btn-primary' }, isEdit ? 'Save changes' : 'Add to list'),
        ),
      );
    }

    const isEdit = Boolean(st.editingItemId);
    const isPrivate = st.itemForm.visibility === 'private';
    const showCalendarFields = st.itemForm.section === 'schedule' || Boolean(st.itemForm.dueDate);
    return h('form', { class: 'ph-dialog-form', onsubmit: saveItem },
      h('div', { class: 'ph-grabber', 'aria-hidden': 'true' }),
      h('div', { class: 'ph-drawer-head' },
        h('h1', { id: 'ph-item-dialog-title', class: 'ph-drawer-title' }, isEdit ? 'Edit personal item' : st.itemForm.section === 'schedule' ? 'Add calendar event' : 'Add personal item'),
        h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Close'),
      ),
      h('div', { class: 'ph-fields' },
        h('input', {
          name: 'title',
          class: 'ph-input is-wide',
          type: 'text',
          required: true,
          autofocus: true,
          'aria-label': 'Item title',
          placeholder: st.itemForm.section === 'schedule' ? 'Event title' : 'Deadline, call, place, or plan',
          value: st.itemForm.title,
          oninput: (e) => { st.itemForm.title = e.target.value; },
        }),
        selectField(h, {
          name: 'section',
          value: st.itemForm.section,
          'aria-label': 'Section',
          onchange: (e) => {
            st.itemForm.section = e.target.value;
            if (!st.itemForm.visibilityTouched && !isEdit) {
              st.itemForm.visibility = e.target.value === 'focus' || e.target.value === 'money' || e.target.value === 'nutrition' || e.target.value === 'fitness' ? 'private' : 'household';
            }
            if (e.target.value === 'money' || e.target.value === 'nutrition' || e.target.value === 'fitness') st.itemForm.visibility = 'private';
            syncOpenModal();
          },
        }, [
          h('option', { value: 'schedule' }, 'Schedule'),
          h('option', { value: 'focus' }, 'Rolling to-do / private'),
          h('option', { value: 'meals' }, 'Meal plan & recipe'),
          h('option', { value: 'nutrition' }, 'Nutrition & fuel (private)'),
          h('option', { value: 'fitness' }, 'Fitness & training goal (private)'),
          h('option', { value: 'home' }, 'House & shared'),
          h('option', { value: 'sports' }, 'Calls to make'),
          h('option', { value: 'places' }, 'Saved place'),
          h('option', { value: 'money' }, 'Money & claims (private)'),
        ]),
        st.itemForm.section !== 'money' && st.itemForm.section !== 'nutrition' && st.itemForm.section !== 'fitness'
          ? selectField(h, {
              name: 'visibility',
              value: st.itemForm.visibility,
              'aria-label': 'Visibility',
              onchange: (e) => {
                st.itemForm.visibility = e.target.value;
                st.itemForm.visibilityTouched = true;
                syncOpenModal();
              },
            }, [
              h('option', { value: 'private' }, 'Private to you'),
              h('option', { value: 'household' }, 'Shared with partner'),
            ])
          : null,
        h('p', { class: 'ph-privacy-hint is-wide' + (isPrivate ? ' is-private' : '') },
          isPrivate ? 'Hidden from partner link — only visible to you and Personal agents.' : 'Visible on your partner share link.',
        ),
        showCalendarFields
          ? h('input', {
              name: 'dueDate',
              class: 'ph-input',
              type: 'date',
              'aria-label': 'Date',
              value: st.itemForm.dueDate,
              oninput: (e) => { st.itemForm.dueDate = e.target.value; },
            })
          : null,
        showCalendarFields
          ? h('input', {
              name: 'dueTime',
              class: 'ph-input',
              type: 'time',
              'aria-label': 'Start time',
              value: st.itemForm.dueTime,
              oninput: (e) => { st.itemForm.dueTime = e.target.value; },
            })
          : null,
        showCalendarFields
          ? h('input', {
              name: 'location',
              class: 'ph-input is-wide',
              type: 'text',
              'aria-label': 'Location',
              placeholder: 'Location (optional, included in Google Calendar link)',
              value: st.itemForm.location,
              oninput: (e) => { st.itemForm.location = e.target.value; },
            })
          : null,
        h('input', {
          name: 'dueLabel',
          class: 'ph-input',
          type: 'text',
          'aria-label': 'Date label or tag',
          placeholder: showCalendarFields ? 'Custom date label (auto if blank)' : 'When or tag (optional)',
          value: st.itemForm.dueLabel,
          oninput: (e) => { st.itemForm.dueLabel = e.target.value; },
        }),
        h('input', {
          name: 'phone',
          class: 'ph-input',
          type: 'tel',
          autocomplete: 'tel',
          'aria-label': 'Phone number',
          placeholder: 'Phone (optional)',
          value: st.itemForm.phone,
          oninput: (e) => { st.itemForm.phone = e.target.value; },
        }),
        h('input', {
          name: 'url',
          class: 'ph-input is-wide',
          type: 'url',
          autocorrect: 'off',
          autocapitalize: 'none',
          spellcheck: 'false',
          'aria-label': 'Website link',
          placeholder: 'Website link https://… (optional)',
          value: st.itemForm.url,
          oninput: (e) => { st.itemForm.url = e.target.value; },
        }),
        h('input', {
          name: 'detail',
          class: 'ph-input is-wide',
          type: 'text',
          'aria-label': 'Short note',
          placeholder: 'Short note (optional)',
          value: st.itemForm.detail,
          oninput: (e) => { st.itemForm.detail = e.target.value; },
        }),
      ),
      h('div', { class: 'ph-drawer-foot' },
        h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeModal }, 'Cancel'),
        h('button', { type: 'submit', class: 'ph-btn-primary' }, isEdit ? 'Save changes' : 'Save item'),
      ),
    );
  }

  const ctx = {
    h,
    st,
    render,
    setTab,
    load,
    personalAgents,
    itemsIn,
    renderItemRow,
    renderStapleRow,
    openNewItem,
    openEditItem,
    openNewStaple,
    openEditStaple,
    openReceiptDialog,
    openIcsDialog,
    openWorkoutDialog,
    openMetricDialog,
    openFitnessUploadDialog,
    openNutritionEditor,
    saveNutrition,
    addQuickTodo,
    addQuickMeal,
    addQuickFitnessGoal,
    addQuickPlace,
    applyProposal,
    dismissProposal,
    requestItemHelp,
    askOverviewHelper,
    askFoodHelper,
    askFitnessHelper,
    runMoneySweep,
    markOrdered,
    markCalendarAdded,
    handleFridgeFile,
    removeWorkout,
    fitnessConnectUrlFor,
    fitnessIntakeUrlFor,
    fitnessIntakeTokenAction,
    testFitnessPing,
    shareUrlFor,
    shareAction,
    copyText,
    loadMiniApps,
    miniAppUrlFor,
    miniAppPreviewUrlFor,
    miniAppExportUrlFor,
    miniAppTransferUrlFor,
    openMiniAppQr,
    openMiniAppShare,
    openMiniAppHandoff,
    openMiniAppClaim,
    openMiniAppPasscode,
    openMiniAppVersions,
    openMiniAppRequests,
    toggleMiniAppStatus,
    toggleMiniAppFlag,
    importMiniAppFile,
    rotateMiniAppLink,
    resetMiniAppData,
    removeMiniApp,
    askAgentBuildMiniApp,
    askAgentUpdateMiniApp,
  };

  function renderView() {
    const orgId = getOrgId();
    if (orgId && (st.orgId !== orgId || (!st.data && !st.loading))) {
      void load(false);
    }

    const data = st.data;
    const summary = data?.summary || {
      scheduleCount: 0,
      needGroceries: 0,
      lowGroceries: 0,
      sportsCount: 0,
      placesCount: 0,
      moneyCount: 0,
      mealsCount: 0,
      nutritionCount: 0,
      fitnessCount: 0,
    };
    const needCount = summary.needGroceries || 0;
    const schedCount = summary.scheduleCount || 0;
    const openMoney = summary.moneyCount || 0;
    const weekMins = data?.fitness?.summary?.weekMinutes || 0;
    const shareActive = Boolean(data?.share?.active);

    const subParts = [formatTodayStamp()];
    if (needCount) subParts.push(`${needCount} to order`);
    else subParts.push('Pantry stocked');
    if (weekMins) subParts.push(`${weekMins}m active`);
    else if (schedCount) subParts.push(`${schedCount} upcoming`);

    const tabs = [
      { id: 'overview', label: 'Today', dot: null },
      { id: 'food', label: 'Food', dot: needCount > 0 ? 'is-accent' : null },
      { id: 'fitness', label: 'Fitness', dot: null },
      { id: 'places', label: 'Places', dot: null },
      { id: 'money', label: 'Money', dot: openMoney > 0 ? 'is-highlight' : null },
    ];

    const addClick = () => {
      if (st.tab === 'apps') { askAgentBuildMiniApp(); return; }
      if (st.tab === 'food') { openNewStaple(); return; }
      if (st.tab === 'fitness') { openWorkoutDialog(); return; }
      const nextSec = st.tab === 'places' ? 'sports' : st.tab === 'money' ? 'money' : 'focus';
      openNewItem(nextSec);
    };
    const appsCount = Array.isArray(st.miniApps) ? st.miniApps.length : 0;

    return h('div', { class: 'of-home-wrap ph-owner-wrap', 'data-personal-hub': 'owner' },
      h('header', { class: 'ph-canopy' },
        h('div', { class: 'ph-canopy-inner' },
          h('div', { class: 'ph-canopy-top' },
            h('div', { class: 'ph-canopy-brand' },
              h('h1', { class: 'ph-canopy-title' }, data?.householdName || 'Home'),
              h('p', { class: 'ph-canopy-sub' },
                h('span', { class: 'ph-live-dot is-field', 'aria-hidden': 'true' }),
                h('span', null, subParts.join(' · ')),
              ),
            ),
            h('div', { class: 'ph-canopy-acts' },
              h('button', {
                type: 'button',
                class: 'ph-canopy-partner ma-canopy-btn' + (st.tab === 'apps' ? ' is-active' : ''),
                'aria-pressed': String(st.tab === 'apps'),
                onclick: () => {
                  const next = st.tab === 'apps' ? 'overview' : 'apps';
                  setTab(next);
                  if (next === 'apps') void loadMiniApps(true);
                },
              },
                h('span', null, appsCount ? `Apps (${appsCount})` : 'Apps'),
              ),
              h('button', {
                type: 'button',
                class: 'ph-canopy-partner' + (st.tab === 'partner' ? ' is-active' : '') + (!shareActive ? ' is-off' : ''),
                'aria-pressed': String(st.tab === 'partner'),
                onclick: () => setTab(st.tab === 'partner' ? 'overview' : 'partner'),
              },
                shareActive ? h('span', { class: 'ph-live-dot is-field', 'aria-hidden': 'true' }) : null,
                h('span', { class: 'ph-partner-lbl-full' }, shareActive ? 'Partner shared' : 'Share off'),
                h('span', { class: 'ph-partner-lbl-short' }, shareActive ? 'Partner' : 'Share off'),
              ),
              h('button', {
                type: 'button',
                class: 'ph-canopy-add',
                'aria-label': st.tab === 'apps' ? 'Ask agent to build app' : 'Add item',
                title: st.tab === 'apps' ? 'Ask agent to build app' : 'Add item',
                onclick: addClick,
              }, phIcon('plus')),
            ),
          ),
          h('nav', { class: 'ph-canopy-nav', role: 'tablist', 'aria-label': 'Personal sections' },
            tabs.map((t) => h('button', {
              type: 'button',
              role: 'tab',
              'aria-selected': String(st.tab === t.id),
              class: 'ph-canopy-tab' + (st.tab === t.id ? ' is-active' : ''),
              onclick: () => setTab(t.id),
            },
              h('span', null, t.label),
              t.dot ? h('span', { class: 'ph-tab-dot ' + t.dot, 'aria-hidden': 'true' }) : null,
            )),
          ),
        ),
      ),
      h('div', { class: 'ph-sheet' },
        h('div', { class: 'ph-sheet-inner' },
          st.error
            ? h('div', { class: 'ph-error-bar', role: 'alert' },
                h('span', null, st.error),
                h('button', { type: 'button', class: 'ph-text-act', onclick: () => void load(true) }, 'Retry'),
              )
            : null,
          !data
            ? h('p', { class: 'ph-empty-line' }, st.error ? 'Personal Hub could not load.' : 'Loading…')
            : st.tab === 'apps'
              ? renderMiniAppsView(ctx)
              : st.tab === 'food'
                ? renderFoodView(ctx, data)
                : st.tab === 'fitness'
                  ? renderFitnessView(ctx, data)
                  : st.tab === 'places'
                    ? renderPlacesView(ctx, data)
                    : st.tab === 'money'
                      ? renderMoneyView(ctx, data)
                      : st.tab === 'partner'
                        ? renderPartnerView(ctx, data)
                        : renderOverviewView(ctx, data),
        ),
      ),
    );
  }

  return {
    render: renderView,
    reload: () => load(true),
    onLive,
    renderKey,
    openAppsClaim: (url) => openMiniAppClaim(url),
  };
}
