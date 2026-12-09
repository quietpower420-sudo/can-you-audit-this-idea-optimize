import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../js/engine.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const OUTPUT_DIR = path.join(ROOT_DIR, 'output');

const DEFAULT_STORE = {
  config: {
    niche: 'One-Person AI Automation & Faceless Creators',
    icp: 'Solo coaches, agency owners, and side-hustlers making $0-$10k/mo',
    offer: 'SoloForge Pro ($79/mo) + Done-For-You Funnel Setup ($497)',
    cta: process.env.CHECKOUT_PRO_URL || 'https://www.paypal.com/ncp/payment/PLB-7VGNJFD6AQMQ',
    tone: 'direct-roi',
    intervalSeconds: 0
  },
  settings: {
    webhookUrl: process.env.WEBHOOK_URL || '',
    openaiKey: '',
    starterUrl: process.env.CHECKOUT_STARTER_URL || 'https://www.paypal.com/ncp/payment/PLB-N2VWUD4DWTGE',
    proUrl: process.env.CHECKOUT_PRO_URL || 'https://www.paypal.com/ncp/payment/PLB-7VGNJFD6AQMQ',
    dfyUrl: process.env.CHECKOUT_DFY_URL || 'https://www.paypal.com/ncp/payment/PLB-PLY4C4BUFB68'
  },
  runs: [],
  leads: [],
  logs: [],
  checkoutIntents: []
};

export function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

export function readStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify(DEFAULT_STORE, null, 2));
    return structuredClone(DEFAULT_STORE);
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    return {
      ...structuredClone(DEFAULT_STORE),
      ...parsed,
      config: { ...DEFAULT_STORE.config, ...(parsed.config || {}) },
      settings: { ...DEFAULT_STORE.settings, ...(parsed.settings || {}) }
    };
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

export function writeStore(store) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
}

export async function dispatchWebhook(url, payload) {
  if (!url) return { ok: false, status: 0, message: 'No webhook URL configured' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return { ok: res.ok, status: res.status, message: res.ok ? 'dispatched' : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, status: 0, message: err.message };
  }
}

export async function executeAutopilotCycle(overrideConfig) {
  loadEnvFile();
  const store = readStore();
  const config = { ...store.config, ...(overrideConfig || {}) };
  const cycleNumber = store.runs.length + 1;
  const apiKey = process.env.OPENAI_API_KEY || store.settings.openaiKey || '';
  const webhookUrl = process.env.WEBHOOK_URL || store.settings.webhookUrl || '';

  const runResult = await Engine.generateCampaign(config, cycleNumber, apiKey);

  let webhookStatus = 'skipped (no WEBHOOK_URL)';
  if (webhookUrl) {
    const wh = await dispatchWebhook(webhookUrl, runResult.webhookPayload);
    webhookStatus = wh.ok ? `dispatched (HTTP ${wh.status})` : `failed (${wh.message})`;
  }
  runResult.webhookStatus = webhookStatus;

  // Persist bundle to output/ for downstream tools/uploaders
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const jsonFile = path.join(OUTPUT_DIR, `cycle-${cycleNumber}-${stamp}.json`);
  const mdFile = path.join(OUTPUT_DIR, `cycle-${cycleNumber}-${stamp}.md`);
  fs.writeFileSync(jsonFile, JSON.stringify(runResult, null, 2));
  fs.writeFileSync(
    mdFile,
    [
      `# SoloForge Cycle #${cycleNumber}: ${runResult.angle}`,
      `Generated: ${runResult.generatedAt} (${runResult.provider})`,
      '',
      '## YouTube Faceless Script',
      runResult.assets.youtube,
      '',
      '## X / LinkedIn Thread',
      runResult.assets.social,
      '',
      '## Cold Outreach & Follow-Up',
      runResult.assets.email,
      '',
      '## SEO Micro-Offer Copy',
      runResult.assets.landing
    ].join('\n')
  );

  store.runs.unshift(runResult);
  store.runs = store.runs.slice(0, 30);
  store.logs.unshift(`[${new Date().toISOString()}] Cycle #${cycleNumber} (${runResult.provider}) • Webhook: ${webhookStatus}`);
  store.logs = store.logs.slice(0, 50);
  writeStore(store);

  return { runResult, jsonFile, mdFile };
}
