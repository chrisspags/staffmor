import {
  phIcon,
  cleanNote,
  fmtShortTime,
  isDismissed,
  orderedAgentsFor,
  findSpecialist,
  renderAgentChip,
  renderMacroSplitViz,
  renderQuietBar,
} from './personal-hub-ui.mjs';

export function renderWholeFoodsHero(ctx, data, { storeFilter = 'All', showMealPlanBtn = false } = {}) {
  const { h, st } = ctx;
  const cart = data.cartSummary || {};
  const staples = data.staples || [];
  const activeStore = storeFilter && storeFilter !== 'All' ? storeFilter : null;
  const scopedNeed = staples.filter((s) => s.bucket === 'need' && (!activeStore || s.store === activeStore));
  const needCount = activeStore ? scopedNeed.length : (cart.needCount || 0);
  const wfCount = cart.wholeFoodsCount || 0;
  const lowCount = cart.lowCount || 0;
  const allWholeFoods = !activeStore && needCount > 0 && wfCount === needCount;
  const storeBreakdown = (cart.stores || []).map((g) => `${g.store} (${g.count})`).join(' · ');
  const previewNames = scopedNeed.slice(0, 3).map((s) => s.name).join(', ');
  const extraCount = Math.max(0, scopedNeed.length - 3);

  const heroLabel = activeStore
    ? (needCount === 1 ? `item for ${activeStore}` : `ready for ${activeStore}`)
    : allWholeFoods || needCount === 0
      ? (needCount === 1 ? 'item for Whole Foods' : 'ready for Whole Foods')
      : (needCount === 1 ? 'grocery item to order' : 'grocery items to order');

  const subLine = needCount
    ? `${!activeStore && !allWholeFoods && storeBreakdown ? storeBreakdown + ' — ' : ''}${previewNames}${extraCount ? ` + ${extraCount} more` : ''}${lowCount ? ` · ${lowCount} running low` : ''}`
    : lowCount
      ? `${lowCount} staple${lowCount === 1 ? '' : 's'} running low soon`
      : 'Pantry is stocked right now';

  const orderUrl = cart.wholeFoodsOrderUrl || cart.wholeFoodsStorefrontUrl || 'https://www.amazon.com/alm/storefront?almBrandId=VUZHIFdob2xlIEZvb2Rz';
  const allAgents = ctx.personalAgents();
  const foodAgent = orderedAgentsFor(allAgents, 'food')[0] || null;
  const weeklyBusy = st.askingIds.has('food:weekly');

  return h('div', { class: 'ph-hero-obj' },
    h('div', { class: 'ph-hero-top' },
      h('div', { class: 'ph-hero-num-row' },
        h('span', { class: 'ph-hero-num' + (needCount ? ' is-accent' : '') }, String(needCount)),
        h('span', { class: 'ph-hero-label' }, heroLabel),
      ),
      h('button', {
        type: 'button',
        class: 'ph-btn-quiet ph-receipt-trigger',
        onclick: () => ctx.openReceiptDialog(activeStore || 'Whole Foods'),
      }, phIcon('receipt', 'is-sm'), 'Paste receipt'),
    ),
    h('p', { class: 'ph-hero-sub' }, subLine),
    h('div', { class: 'ph-hero-acts' },
      h('a', {
        class: 'ph-btn-primary',
        href: orderUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
      }, phIcon('cart'), 'Open Whole Foods'),
      showMealPlanBtn
        ? renderAgentChip(h, {
            agent: foodAgent || { name: 'Chef' },
            allAgents,
            label: weeklyBusy ? 'Sending…' : 'Plan meals',
            disabled: weeklyBusy,
            onClick: () => void ctx.askFoodHelper('weekly', data),
          })
        : null,
      needCount
        ? h('div', { class: 'ph-hero-sec-acts' },
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              onclick: () => ctx.copyText(cart.checklistText, 'Grocery list copied'),
            }, 'Copy list'),
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              onclick: () => ctx.markOrdered(activeStore),
            }, activeStore ? `Mark ${activeStore} ordered` : 'Mark ordered'),
          )
        : null,
    ),
  );
}

function renderFridgeDrawer(ctx, data) {
  const { h, st } = ctx;
  if (!st.photoOpen) return null;
  const fc = data.fridgeAudit;
  const fileId = 'ph-owner-fridge-input';
  const allAgents = ctx.personalAgents();
  const foodAgent = orderedAgentsFor(allAgents, 'food')[0] || null;
  const busy = st.askingIds.has('food:fridge');

  return h('div', { class: 'ph-photo-panel' },
    h('div', { class: 'ph-drawer-head' },
      h('h3', { class: 'ph-drawer-title' }, 'Fridge photo'),
      h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => { st.photoOpen = false; ctx.render(); } }, 'Done'),
    ),
    fc?.photoDataUrl ? h('img', { class: 'ph-photo-img', src: fc.photoDataUrl, alt: 'Latest fridge photo' }) : null,
    fc?.note ? h('p', { class: 'ph-row-note' }, cleanNote(fc.note)) : null,
    fc?.at ? h('span', { class: 'ph-sec-meta' }, 'Saved ' + fmtShortTime(fc.at)) : null,
    h('input', {
      class: 'ph-input',
      type: 'text',
      name: 'fridgeNote',
      'aria-label': 'Fridge photo note',
      placeholder: 'Note (e.g. half a carton of milk left)',
      value: st.fridgeNote,
      oninput: (e) => { st.fridgeNote = e.target.value; },
    }),
    h('div', { class: 'ph-hero-acts' },
      h('input', {
        id: fileId,
        class: 'ph-file-hidden',
        type: 'file',
        accept: 'image/*',
        onchange: (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void ctx.handleFridgeFile(f);
        },
      }),
      h('label', { class: 'ph-btn-quiet', for: fileId },
        phIcon('camera', 'is-sm'),
        st.fridgeBusy ? 'Saving…' : fc?.photoDataUrl ? 'Replace photo' : 'Upload fridge photo',
      ),
      renderAgentChip(h, {
        agent: foodAgent || { name: 'Chef' },
        allAgents,
        label: busy ? 'Sending…' : 'What to cook',
        disabled: busy,
        onClick: () => void ctx.askFoodHelper('fridge', data),
      }),
    ),
  );
}

function renderNutritionCard(ctx, data) {
  const { h, st } = ctx;
  const nut = data.nutrition || null;
  const activeNutrition = ctx.itemsIn(data, ['nutrition'], false);
  const doneNutrition = (data.items || []).filter((i) => i.section === 'nutrition' && i.status === 'done');
  const dismissedNutrition = (data.items || []).filter((i) => i.section === 'nutrition' && isDismissed(i));
  const allAgents = ctx.personalAgents();
  const fitnessAgent = findSpecialist(allAgents, 'fitness');
  const cookingAgent = findSpecialist(allAgents, 'cooking');
  const nutritionPrimary = orderedAgentsFor(allAgents, 'nutrition')[0] || null;
  const syncBusy = st.askingIds.has('food:nutrition_sync');
  const weeklyBusy = st.askingIds.has('food:weekly');

  const syncLabel =
    fitnessAgent && cookingAgent
      ? `Sync ${fitnessAgent.name} → ${cookingAgent.name}`
      : fitnessAgent
        ? `Align with ${fitnessAgent.name}`
        : 'Calibrate targets';

  return h('div', { class: 'ph-card-box' },
    h('div', { class: 'ph-sec-head' },
      h('h2', { class: 'ph-sec-label' }, phIcon('lock', 'is-sm'), 'Daily fuel targets'),
      h('div', { class: 'ph-sec-acts' },
        h('button', {
          type: 'button',
          class: 'ph-text-act is-muted',
          onclick: () => (st.nutritionEdit ? ((st.nutritionEdit = false), ctx.render()) : ctx.openNutritionEditor(data)),
        }, st.nutritionEdit ? 'Cancel' : nut ? 'Edit targets' : 'Set targets'),
        h('button', {
          type: 'button',
          class: 'ph-text-act is-muted',
          onclick: () => ctx.openNewItem('nutrition'),
        }, '+ Note'),
        h('button', {
          type: 'button',
          class: 'ph-text-act is-muted',
          onclick: () => ctx.setTab('fitness'),
        }, 'Fitness →'),
      ),
    ),
    st.nutritionEdit
      ? h('form', { class: 'ph-inline-form', onsubmit: (e) => void ctx.saveNutrition(e, false) },
          h('div', { class: 'ph-macro-fields' },
            h('input', {
              class: 'ph-input',
              type: 'number',
              min: '500',
              max: '10000',
              inputmode: 'numeric',
              'aria-label': 'Daily calories',
              placeholder: 'Calories',
              value: st.nutritionForm.calories,
              oninput: (e) => { st.nutritionForm.calories = e.target.value; },
            }),
            h('input', {
              class: 'ph-input',
              type: 'number',
              min: '0',
              max: '600',
              inputmode: 'numeric',
              'aria-label': 'Daily protein grams',
              placeholder: 'Protein (g)',
              value: st.nutritionForm.proteinG,
              oninput: (e) => { st.nutritionForm.proteinG = e.target.value; },
            }),
            h('input', {
              class: 'ph-input',
              type: 'number',
              min: '0',
              max: '1200',
              inputmode: 'numeric',
              'aria-label': 'Daily carbs grams',
              placeholder: 'Carbs (g)',
              value: st.nutritionForm.carbsG,
              oninput: (e) => { st.nutritionForm.carbsG = e.target.value; },
            }),
            h('input', {
              class: 'ph-input',
              type: 'number',
              min: '0',
              max: '400',
              inputmode: 'numeric',
              'aria-label': 'Daily fat grams',
              placeholder: 'Fat (g)',
              value: st.nutritionForm.fatG,
              oninput: (e) => { st.nutritionForm.fatG = e.target.value; },
            }),
          ),
          h('input', {
            class: 'ph-input',
            type: 'text',
            'aria-label': 'Nutrition or training focus',
            placeholder: 'Goal / training focus (e.g. High-protein training week)',
            value: st.nutritionForm.focus,
            oninput: (e) => { st.nutritionForm.focus = e.target.value; },
          }),
          h('div', { class: 'ph-drawer-foot' },
            nut
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act is-danger',
                  disabled: st.nutritionBusy,
                  onclick: () => void ctx.saveNutrition(null, true),
                }, 'Clear')
              : null,
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              onclick: () => { st.nutritionEdit = false; ctx.render(); },
            }, 'Cancel'),
            h('button', {
              type: 'submit',
              class: 'ph-btn-primary',
              disabled: st.nutritionBusy,
            }, st.nutritionBusy ? 'Saving…' : 'Save targets'),
          ),
        )
      : h('div', { class: 'ph-nutrition-block' },
          renderMacroSplitViz(h, {
            nutrition: nut,
            fitnessAgent,
            cookingAgent,
            onSetTargets: () => ctx.openNutritionEditor(data),
          }),
          h('div', { class: 'ph-card-foot' },
            h('span', { class: 'ph-nutrition-focus' },
              nut?.focus ? cleanNote(nut.focus) : 'Private targets feed directly into meal planning',
            ),
            h('div', { class: 'ph-card-foot-acts' },
              renderAgentChip(h, {
                agent: fitnessAgent || nutritionPrimary || { name: 'Coach' },
                allAgents,
                label: syncBusy ? 'Sending…' : syncLabel,
                disabled: syncBusy,
                onClick: () => void ctx.askFoodHelper('nutrition_sync', data),
              }),
              cookingAgent && (fitnessAgent || nut)
                ? renderAgentChip(h, {
                    agent: cookingAgent,
                    allAgents,
                    label: weeklyBusy ? 'Sending…' : 'Macro menu',
                    quiet: true,
                    disabled: weeklyBusy,
                    onClick: () => void ctx.askFoodHelper('weekly', data),
                  })
                : null,
            ),
          ),
        ),
    activeNutrition.length ? h('ul', { class: 'ph-list ph-card-list' }, activeNutrition.map((item) => ctx.renderItemRow(item))) : null,
    (doneNutrition.length || dismissedNutrition.length)
      ? h('div', { class: 'ph-collapse-row' },
          doneNutrition.length
            ? h('button', {
                type: 'button',
                class: 'ph-text-act is-muted',
                'aria-expanded': String(st.showDoneNutrition),
                onclick: () => { st.showDoneNutrition = !st.showDoneNutrition; ctx.render(); },
              }, `Done (${doneNutrition.length})`, phIcon('chev', 'is-sm' + (st.showDoneNutrition ? ' is-open' : '')))
            : null,
          dismissedNutrition.length
            ? h('button', {
                type: 'button',
                class: 'ph-text-act is-muted',
                'aria-expanded': String(st.showDismissedNutrition),
                onclick: () => { st.showDismissedNutrition = !st.showDismissedNutrition; ctx.render(); },
              }, `No action (${dismissedNutrition.length})`, phIcon('chev', 'is-sm' + (st.showDismissedNutrition ? ' is-open' : '')))
            : null,
        )
      : null,
    st.showDoneNutrition && doneNutrition.length ? h('ul', { class: 'ph-list' }, doneNutrition.map((item) => ctx.renderItemRow(item))) : null,
    st.showDismissedNutrition && dismissedNutrition.length ? h('ul', { class: 'ph-list' }, dismissedNutrition.map((item) => ctx.renderItemRow(item))) : null,
  );
}

export function renderFoodView(ctx, data) {
  const { h, st } = ctx;
  const staples = data.staples || [];
  const storesUsed = ['All', ...Array.from(new Set(staples.map((s) => s.store).filter(Boolean)))];
  const filtered = st.storeFilter === 'All' ? staples : staples.filter((s) => s.store === st.storeFilter);
  const needNow = filtered.filter((s) => s.bucket === 'need');
  const predictedLow = filtered.filter((s) => s.bucket === 'low');
  const stocked = filtered.filter((s) => s.bucket === 'stocked');
  const activeMeals = ctx.itemsIn(data, ['meals'], false);
  const cookedMeals = (data.items || []).filter((i) => i.section === 'meals' && i.status === 'done');
  const dismissedMeals = (data.items || []).filter((i) => i.section === 'meals' && isDismissed(i));
  const allAgents = ctx.personalAgents();
  const foodAgent = orderedAgentsFor(allAgents, 'food')[0] || null;
  const tonightBusy = st.askingIds.has('food:tonight');

  return h('div', { class: 'ph-grid' },
    h('div', { class: 'ph-col' },
      renderWholeFoodsHero(ctx, data, { storeFilter: st.storeFilter, showMealPlanBtn: true }),
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Meal plan & recipes'),
          h('div', { class: 'ph-sec-acts' },
            renderAgentChip(h, {
              agent: foodAgent || { name: 'Chef' },
              allAgents,
              label: tonightBusy ? 'Sending…' : 'Dinner ideas',
              quiet: true,
              disabled: tonightBusy,
              onClick: () => void ctx.askFoodHelper('tonight', data),
            }),
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              onclick: () => ctx.openNewItem('meals'),
            }, '+ Details'),
          ),
        ),
        h('form', { class: 'ph-quick-add', onsubmit: ctx.addQuickMeal },
          h('input', {
            class: 'ph-quick-input',
            type: 'text',
            name: 'quickMeal',
            enterkeyhint: 'done',
            'aria-label': 'Add a meal idea or recipe',
            placeholder: 'Add a meal idea, dinner plan, or recipe…',
            value: st.quickMeal,
            disabled: st.quickMealBusy,
            oninput: (e) => { st.quickMeal = e.target.value; },
          }),
          h('button', {
            type: 'submit',
            class: 'ph-quick-btn',
            disabled: st.quickMealBusy,
          }, st.quickMealBusy ? 'Adding…' : 'Add'),
        ),
        activeMeals.length
          ? h('ul', { class: 'ph-list' }, activeMeals.map((item) => ctx.renderItemRow(item)))
          : renderQuietBar(h, {
              title: 'Meal plan',
              detail: foodAgent ? `Add a recipe above or ask ${foodAgent.name} for dinner ideas` : 'No meals planned yet',
            }),
      ),
      (cookedMeals.length || dismissedMeals.length)
        ? h('section', { class: 'ph-section' },
            h('div', { class: 'ph-collapse-row' },
              cookedMeals.length
                ? h('button', {
                    type: 'button',
                    class: 'ph-text-act is-muted',
                    'aria-expanded': String(st.showCookedMeals),
                    onclick: () => { st.showCookedMeals = !st.showCookedMeals; ctx.render(); },
                  }, `Cooked (${cookedMeals.length})`, phIcon('chev', 'is-sm' + (st.showCookedMeals ? ' is-open' : '')))
                : null,
              dismissedMeals.length
                ? h('button', {
                    type: 'button',
                    class: 'ph-text-act is-muted',
                    'aria-expanded': String(st.showDismissedMeals),
                    onclick: () => { st.showDismissedMeals = !st.showDismissedMeals; ctx.render(); },
                  }, `No action (${dismissedMeals.length})`, phIcon('chev', 'is-sm' + (st.showDismissedMeals ? ' is-open' : '')))
                : null,
            ),
            st.showCookedMeals && cookedMeals.length ? h('ul', { class: 'ph-list' }, cookedMeals.map((item) => ctx.renderItemRow(item))) : null,
            st.showDismissedMeals && dismissedMeals.length ? h('ul', { class: 'ph-list' }, dismissedMeals.map((item) => ctx.renderItemRow(item))) : null,
          )
        : null,
      storesUsed.length > 2
        ? h('div', { class: 'ph-filter-bar', role: 'tablist', 'aria-label': 'Filter by store' },
            storesUsed.map((store) => h('button', {
              type: 'button',
              role: 'tab',
              'aria-selected': String(st.storeFilter === store),
              class: 'ph-filter-btn' + (st.storeFilter === store ? ' is-active' : ''),
              onclick: () => { st.storeFilter = store; ctx.render(); },
            }, store)),
          )
        : null,
      needNow.length
        ? h('section', { class: 'ph-section' },
            h('div', { class: 'ph-sec-head' },
              h('h2', { class: 'ph-sec-label' }, 'Need now'),
              h('button', {
                type: 'button',
                class: 'ph-text-act is-muted',
                onclick: () => ctx.openNewStaple(),
              }, '+ Add grocery'),
            ),
            h('ul', { class: 'ph-list' }, needNow.map((s) => ctx.renderStapleRow(s))),
          )
        : renderQuietBar(h, {
            title: 'Need now',
            detail: st.storeFilter === 'All' ? 'Nothing queued to order' : `Nothing queued for ${st.storeFilter}`,
            action: h('button', { type: 'button', class: 'ph-text-act', onclick: () => ctx.openNewStaple() }, '+ Add'),
          }),
    ),
    h('div', { class: 'ph-col' },
      renderNutritionCard(ctx, data),
      predictedLow.length || st.photoOpen
        ? h('section', { class: 'ph-section' },
            h('div', { class: 'ph-sec-head' },
              h('h2', { class: 'ph-sec-label' }, 'Running low soon'),
              h('button', {
                type: 'button',
                class: 'ph-text-act is-muted',
                onclick: () => { st.photoOpen = !st.photoOpen; ctx.render(); },
              }, phIcon('camera', 'is-sm'), data.fridgeAudit?.photoDataUrl ? 'Fridge photo' : 'Scan fridge'),
            ),
            renderFridgeDrawer(ctx, data),
            predictedLow.length
              ? h('ul', { class: 'ph-list' }, predictedLow.map((s) => ctx.renderStapleRow(s)))
              : renderQuietBar(h, { title: 'Running low', detail: 'All other staples stocked 4+ days' }),
          )
        : renderQuietBar(h, {
            title: 'Running low',
            detail: 'All other staples stocked 4+ days',
            action: h('button', {
              type: 'button',
              class: 'ph-text-act',
              onclick: () => { st.photoOpen = true; ctx.render(); },
            }, phIcon('camera', 'is-sm'), data.fridgeAudit?.photoDataUrl ? 'Fridge photo' : 'Fridge'),
          }),
      stocked.length
        ? h('section', { class: 'ph-section' },
            h('div', { class: 'ph-sec-head' },
              h('h2', { class: 'ph-sec-label' }, 'Stocked at home'),
              h('span', { class: 'ph-sec-meta' }, String(stocked.length)),
            ),
            h('ul', { class: 'ph-list' }, stocked.map((s) => ctx.renderStapleRow(s))),
          )
        : null,
    ),
  );
}
