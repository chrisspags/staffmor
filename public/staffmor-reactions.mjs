const entries={
  "send-pending": {
    "asset": "staffmor-send-pending.webp",
    "layout": "bust",
    "truthTrigger": "Ordinary message accepted locally, authoritative delivery not yet confirmed"
  },
  "send-delivered": {
    "asset": "staffmor-send-delivered.webp",
    "layout": "bust",
    "truthTrigger": "Original action/message has authoritative delivery or acceptance receipt"
  },
  "agent-working": {
    "asset": "staffmor-agent-working.webp",
    "layout": "bust",
    "truthTrigger": "Actual current provider lifecycle reports work for this interaction"
  },
  "reply-arrived": {
    "asset": "staffmor-reply-arrived.webp",
    "layout": "bust",
    "truthTrigger": "Authoritative new reply is inserted in the current authorized conversation"
  },
  "new-messages": {
    "asset": "staffmor-new-messages.webp",
    "layout": "bust",
    "truthTrigger": "Verified new arrivals while retained reading anchor is held"
  },
  "catch-up": {
    "asset": "staffmor-catch-up.webp",
    "layout": "bust",
    "truthTrigger": "Explicit latest reveal after actual accepted current history response"
  },
  "all-read": {
    "asset": "staffmor-all-read.webp",
    "layout": "bust",
    "truthTrigger": "Actual compatible read receipt confirms zero remaining unread for the named current scope; never content freshness or a partial receipt"
  },
  "inbox-zero": {
    "asset": "staffmor-inbox-zero.webp",
    "layout": "vacation",
    "truthTrigger": "Current authoritative full Answer inbox zero"
  },
  "loading": {
    "asset": "staffmor-loading.webp",
    "layout": "figure",
    "truthTrigger": "Actual current foreground load, no terminal result yet"
  },
  "load-error": {
    "asset": "staffmor-load-error.webp",
    "layout": "figure",
    "truthTrigger": "Actual current history/load failure"
  },
  "send-uncertain": {
    "asset": "staffmor-send-uncertain.webp",
    "layout": "bust",
    "truthTrigger": "Original Send has ambiguous outcome"
  },
  "send-rejected": {
    "asset": "staffmor-send-rejected.webp",
    "layout": "bust",
    "truthTrigger": "Definitive actual rejection or local refusal before posting"
  },
  "retrying": {
    "asset": "staffmor-retrying.webp",
    "layout": "bust",
    "truthTrigger": "Explicit original-ID recovery is actually in flight"
  },
  "recovered": {
    "asset": "staffmor-recovered.webp",
    "layout": "bust",
    "truthTrigger": "Actual matching recovery result succeeds"
  },
  "offline": {
    "asset": "staffmor-offline.webp",
    "layout": "bust",
    "truthTrigger": "Actual current loss of office connectivity"
  },
  "reconnected": {
    "asset": "staffmor-reconnected.webp",
    "layout": "bust",
    "truthTrigger": "Fresh verified connection and current state restored"
  },
  "pairing": {
    "asset": "staffmor-pairing.webp",
    "layout": "bust",
    "truthTrigger": "Existing accepted pairing flow currently underway"
  },
  "device-paired": {
    "asset": "staffmor-device-paired.webp",
    "layout": "bust",
    "truthTrigger": "Actual verified new device pairing complete"
  },
  "invitation-sent": {
    "asset": "staffmor-invitation-sent.webp",
    "layout": "bust",
    "truthTrigger": "Authoritative invitation outcome confirmed"
  },
  "priority-set": {
    "asset": "staffmor-priority-set.webp",
    "layout": "bust",
    "truthTrigger": "Actual confirmed priority edit saved"
  },
  "priority-completed": {
    "asset": "staffmor-priority-completed.webp",
    "layout": "bust",
    "truthTrigger": "Authoritative work/priority completion"
  },
  "appearance-preview": {
    "asset": "staffmor-appearance-preview.webp",
    "layout": "bust",
    "truthTrigger": "Current user-selected palette applied immediately, still pending save"
  },
  "appearance-saved": {
    "asset": "staffmor-appearance-saved.webp",
    "layout": "bust",
    "truthTrigger": "Actual office confirms latest appearance generation"
  },
  "update-available": {
    "asset": "staffmor-update-available.webp",
    "layout": "bust",
    "truthTrigger": "Actual update mechanism reports eligible update"
  },
  "update-installed": {
    "asset": "staffmor-update-installed.webp",
    "layout": "bust",
    "truthTrigger": "Actual running version reports installation complete"
  },
  "lock-engaged": {
    "asset": "staffmor-lock-engaged.webp",
    "layout": "bust",
    "truthTrigger": "Actual supported target confirms Lock engaged"
  },
  "permission-refused": {
    "asset": "staffmor-permission-refused.webp",
    "layout": "bust",
    "truthTrigger": "Actual unsupported or refused action result"
  },
  "login-code-requested": {
    "asset": "staffmor-login-code-requested.webp",
    "layout": "bust",
    "truthTrigger": "Actual original email-code request accepted; not email delivery, entitlement or authenticated session"
  },
  "signed-in": {
    "asset": "staffmor-signed-in.webp",
    "layout": "bust",
    "truthTrigger": "Actual matching session response verifies signed-in account; not subscription"
  },
  "signed-out": {
    "asset": "staffmor-signed-out.webp",
    "layout": "bust",
    "truthTrigger": "Actual supported sign-out completes and session is cleared"
  },
  "answer-pending": {
    "asset": "staffmor-answer-pending.webp",
    "layout": "bust",
    "truthTrigger": "Original Answer request is actually in flight; original answer draft retained"
  },
  "answer-submitted": {
    "asset": "staffmor-answer-submitted.webp",
    "layout": "bust",
    "truthTrigger": "Actual original Answer is accepted for the matching request"
  },
  "answer-changed": {
    "asset": "staffmor-answer-changed.webp",
    "layout": "bust",
    "truthTrigger": "Actual superseded/changed question response; retain older unsent answer and current request"
  },
  "answer-uncertain": {
    "asset": "staffmor-answer-uncertain.webp",
    "layout": "bust",
    "truthTrigger": "Ambiguous original Answer outcome; retain original request/client ID and draft"
  },
  "notifications-cleared": {
    "asset": "staffmor-notifications-cleared.webp",
    "layout": "bust",
    "truthTrigger": "Successful real receipt clears only observed notices; new arrivals remain"
  },
  "renewal-cancelled": {
    "asset": "staffmor-renewal-cancelled.webp",
    "layout": "bust",
    "truthTrigger": "Actual verified renewal cancellation followed by authoritative current account"
  },
  "upgrade-review": {
    "asset": "staffmor-upgrade-review.webp",
    "layout": "bust",
    "truthTrigger": "Actual authorized upgrade review URL accepted/opened; never claim payment or entitlement"
  }
};
export const staffmorReactions=Object.freeze(Object.fromEntries(Object.entries(entries).map(([key,value])=>[key,Object.freeze(value)])));
export function createStaffmorReactions({h,art='/office/art/'}) {
  return function portrait(key,{home=false}={}) {
    const reaction=staffmorReactions[key];
    if(!reaction)return null;
    return h('span',{class:'staffmor-feedback-portrait staffmor-reaction-portrait'+(home?' staffmor-reaction-home':''),'data-reaction':key,'data-reaction-layout':reaction.layout,'aria-hidden':'true'},
      h('img',{src:art+reaction.asset,alt:'',decoding:'async'}));
  };
}
