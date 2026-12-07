#!/usr/bin/env node
import path from "node:path";
import fs from "node:fs";
import { Workspace } from "../src/store.mjs";
import { computeWeeklyUsage, getPilotUsageConfig } from "../src/pilot-usage.mjs";

const args = process.argv.slice(2);
const daysIdx = args.indexOf("--days");
const days = daysIdx >= 0 && args[daysIdx + 1] ? Number(args[daysIdx + 1]) : 7;
const target = args.find((a, i) => !a.startsWith("-") && !(daysIdx >= 0 && i === daysIdx + 1)) || path.join(process.env.HOME || ".", "Staffmor");
const dataDir = fs.existsSync(path.join(target, "data")) ? path.join(target, "data") : target;
const ws = new Workspace(dataDir);
try {
  const out = ws.list().map((org) => {
    const store = ws.get(org.id);
    return { optIn: getPilotUsageConfig(store).optIn, summary: computeWeeklyUsage(store, { days }) };
  });
  console.log(JSON.stringify({ periodDays: days, offices: out }, null, 2));
} finally {
  ws.close();
}
