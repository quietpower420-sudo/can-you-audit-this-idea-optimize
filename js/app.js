(function () {
  'use strict';

  const STORAGE_KEY = 'soloforge_os_state_v1';
  const Engine = window.SoloForgeEngine;

  const defaultState = {
    config: {
      niche: 'One-Person AI Automation & Faceless Creators',
      icp: 'Solo coaches, agency owners, and side-hustlers making $0-$10k/mo',
      offer: 'SoloForge Pro ($79/mo) + Done-For-You Funnel Setup ($497)',
      cta: 'https://www.paypal.com/ncp/payment/PLB-7VGNJFD6AQMQ',
      tone: 'direct-roi',
      intervalSeconds: 0
    },
    settings: {
      webhookUrl: '',
      openaiKey: '',
      starterUrl: 'https://www.paypal.com/ncp/payment/PLB-N2VWUD4DWTGE',
      proUrl: 'https://www.paypal.com/ncp/payment/PLB-7VGNJFD6AQMQ',
      dfyUrl: 'https://www.paypal.com/ncp/payment/PLB-PLY4C4BUFB68'
    },
    runs: [],
    leads: [
      {
        id: 'lead_demo_1',
        name: 'Jordan Vance',
        email: 'jordan@vancegrowth.co',
        pain: 'Needs faceless YouTube + automated client outreach pipeline',
        score: 88,
        stage: 'Qualified',
        action: 'Priority Pitch: $497 DFY Setup + Pro ($79/mo)',
        createdAt: new Date().toISOString()
      },
      {
        id: 'lead_demo_2',
        name: 'Maya Chen',
        email: 'maya@solocreatorlab.io',
        pain: 'Paying $260/mo across 6 AI tools, wants 1 funnel workflow',
        score: 79,
        stage: 'Pitch Sent',
        action: 'Send Autopilot Pro ($79/mo) Demo + 48h Follow-up',
        createdAt: new Date().toISOString()
      }
    ],
    logs: [],
    simulatedMonthlyRevenue: 500
  };

  let state = loadState();
  let backendOnline = false;
  let currentAssetTab = 'youtube';
  let schedulerTimer = null;

  function mergeNonEmptySettings(base, incoming) {
    const merged = { ...base };
    if (!incoming) return merged;
    for (const [key, val] of Object.entries(incoming)) {
      if (typeof val === 'string' && !val.trim() && base[key]) continue;
      merged[key] = val;
    }
    return merged;
  }

  function mergeConfig(base, incoming) {
    const merged = { ...base, ...(incoming || {}) };
    if (!merged.cta || merged.cta === 'https://your-checkout-link.com/pro') {
      merged.cta = base.cta;
    }
    return merged;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(defaultState),
        ...parsed,
        config: mergeConfig(defaultState.config, parsed.config),
        settings: mergeNonEmptySettings(defaultState.settings, parsed.settings)
      };
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues
    }
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function appendLog(message) {
    const entry = `[${new Date().toLocaleTimeString()}] ${message}`;
    state.logs.unshift(entry);
    state.logs = state.logs.slice(0, 40);
    saveState();
    renderLogs();
  }

  async function syncBackendHealth() {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      if (data && data.ok) {
        backendOnline = true;
        document.getElementById('backend-dot').classList.add('online');
        document.getElementById('backend-label').textContent = 'Node API Connected';
        await pullFromBackend();
      }
    } catch {
      backendOnline = false;
      document.getElementById('backend-dot').classList.remove('online');
      document.getElementById('backend-label').textContent = 'Browser Mode (Static)';
    }
  }

  async function pullFromBackend() {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) return;
      const remote = await res.json();
      if (remote && Array.isArray(remote.leads)) {
        state.leads = remote.leads.length ? remote.leads : state.leads;
        state.runs = remote.runs && remote.runs.length ? remote.runs : state.runs;
        state.logs = remote.logs && remote.logs.length ? remote.logs : state.logs;
        if (remote.config) state.config = mergeConfig(state.config, remote.config);
        if (remote.settings) state.settings = mergeNonEmptySettings(state.settings, remote.settings);
        saveState();
        renderAll();
      }
    } catch {
      // Fall back silently to localStorage
    }
  }

  async function pushConfigToBackend() {
    if (!backendOnline) return;
    try {
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: state.config, settings: state.settings })
      });
    } catch {
      // Ignore if backend unavailable
    }
  }

  function switchView(viewName) {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });
    window.location.hash = viewName;
  }

  function setPipelineStepState(activeStep, doneUpTo) {
    document.querySelectorAll('#pipeline-visual .step-chip').forEach((chip) => {
      const n = Number(chip.dataset.step);
      chip.classList.remove('running', 'done');
      if (n <= doneUpTo) chip.classList.add('done');
      else if (n === activeStep) chip.classList.add('running');
    });
  }

  function readCampaignInputs() {
    state.config = {
      niche: document.getElementById('cfg-niche').value.trim(),
      icp: document.getElementById('cfg-icp').value.trim(),
      offer: document.getElementById('cfg-offer').value.trim(),
      cta: document.getElementById('cfg-cta').value.trim(),
      tone: document.getElementById('cfg-tone').value,
      intervalSeconds: Number(document.getElementById('cfg-interval').value) || 0
    };
    saveState();
    pushConfigToBackend();
  }

  async function runAutopilotCycle(isScheduled = false) {
    readCampaignInputs();
    const btn = document.getElementById('btn-run-autopilot');
    btn.disabled = true;
    btn.textContent = 'Running Pipeline...';

    try {
      setPipelineStepState(1, 0);
      await delay(140);
      setPipelineStepState(2, 1);

      const cycleNumber = state.runs.length + 1;
      let runResult;

      if (backendOnline) {
        const res = await fetch('/api/autopilot/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config: state.config })
        });
        if (res.ok) {
          runResult = await res.json();
        }
      }

      if (!runResult) {
        runResult = await Engine.generateCampaign(state.config, cycleNumber, state.settings.openaiKey);
      }

      setPipelineStepState(3, 2);
      await delay(120);
      setPipelineStepState(4, 3);

      // Auto-dispatch to webhook if configured
      let webhookStatus = 'not configured';
      if (state.settings.webhookUrl && !backendOnline) {
        const dispatched = await dispatchWebhookPayload(runResult.webhookPayload);
        webhookStatus = dispatched ? 'dispatched (200 OK)' : 'CORS/network skipped in browser';
      } else if (backendOnline && state.settings.webhookUrl) {
        webhookStatus = runResult.webhookStatus || 'dispatched via Node API';
      }

      setPipelineStepState(5, 5);
      state.runs.unshift(runResult);
      state.runs = state.runs.slice(0, 20);
      saveState();

      appendLog(
        `Cycle #${cycleNumber} (${isScheduled ? 'Auto' : 'Manual'}) complete via ${runResult.provider} • Webhook: ${webhookStatus}`
      );
      renderStats();
      renderLatestAsset();
      showToast(`Autopilot Cycle #${cycleNumber} complete!`);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Run Full Autopilot Cycle';
    }
  }

  async function dispatchWebhookPayload(payload) {
    const url = state.settings.webhookUrl && state.settings.webhookUrl.trim();
    if (!url) {
      showToast('Set a Webhook URL in Integrations first.');
      return false;
    }

    if (backendOnline) {
      try {
        const res = await fetch('/api/webhook/dispatch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, payload })
        });
        const data = await res.json();
        appendLog(`Webhook dispatch (${url}): HTTP ${data.status || 'err'}`);
        return Boolean(data.ok);
      } catch (err) {
        appendLog(`Webhook error: ${err.message}`);
        return false;
      }
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      appendLog(`Direct browser webhook HTTP ${res.status}`);
      return res.ok;
    } catch (err) {
      appendLog(`Browser webhook note: ${err.message} (use Node API for CORS-free dispatch)`);
      return false;
    }
  }

  function delay(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function renderLatestAsset() {
    const box = document.getElementById('asset-output');
    const latest = state.runs[0];
    if (!latest) {
      box.textContent =
        'Click "Run Full Autopilot Cycle" to generate a synchronized YouTube script, social thread, cold outreach sequence, SEO landing copy, and webhook payload.';
      return;
    }
    box.textContent = latest.assets[currentAssetTab] || '';
  }

  function renderLeads() {
    const tbody = document.getElementById('leads-tbody');
    if (!state.leads.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted">No leads yet. Add one from Overview or click "Add Sample ICP Leads".</td></tr>';
      return;
    }

    const stages = ['New', 'Qualified', 'Pitch Sent', 'Booked', 'Paid'];
    tbody.innerHTML = state.leads
      .map((lead) => {
        const options = stages
          .map((s) => `<option value="${s}" ${lead.stage === s ? 'selected' : ''}>${s}</option>`)
          .join('');
        return `
          <tr>
            <td><strong>${escapeHtml(lead.name)}</strong><div class="muted" style="font-size:0.78rem;">${escapeHtml(lead.email)}</div></td>
            <td>${escapeHtml(lead.pain)}</td>
            <td><span class="badge ${lead.score >= 80 ? '' : 'amber'}" style="margin:0;">${lead.score}/100</span></td>
            <td>${escapeHtml(lead.stage)}</td>
            <td style="font-size:0.82rem;">${escapeHtml(lead.action)}</td>
            <td>
              <select class="lead-stage-sel" data-id="${escapeHtml(lead.id)}" style="margin:0;padding:0.3rem 0.45rem;font-size:0.8rem;">
                ${options}
              </select>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function addLead(name, email, pain) {
    const { score, action } = Engine.scoreLead({ name, email, pain });
    const lead = {
      id: `lead_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name,
      email,
      pain,
      score,
      stage: score >= 75 ? 'Qualified' : 'New',
      action,
      createdAt: new Date().toISOString()
    };
    state.leads.unshift(lead);
    saveState();

    if (backendOnline) {
      fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lead)
      }).catch(() => {});
    }

    appendLog(`Lead scored: ${name} (${score}/100 -> ${lead.stage})`);
    renderLeads();
    renderStats();
    return lead;
  }

  function updateCalculator() {
    const starter = Math.max(0, Number(document.getElementById('calc-starter').value) || 0);
    const pro = Math.max(0, Number(document.getElementById('calc-pro').value) || 0);
    const dfy = Math.max(0, Number(document.getElementById('calc-dfy').value) || 0);
    const blueprints = Math.max(0, Number(document.getElementById('calc-blueprints').value) || 0);

    const gross = starter * 29 + pro * 79 + dfy * 497 + blueprints * 39;
    const estApiCost = Math.round((starter * 1.8 + pro * 5.5 + dfy * 12) * 100) / 100;
    const estAffPayout = Math.round(gross * 0.15); // assuming 50% traffic from 30% affiliates
    const net = Math.max(0, Math.round(gross - estApiCost - estAffPayout));

    document.getElementById('calc-result').innerHTML =
      `<strong>Gross Monthly Revenue: $${gross.toLocaleString()}</strong><br>` +
      `Est. LLM/Infra Cost: -$${estApiCost} • Est. Affiliate Payouts: -$${estAffPayout}<br>` +
      `<strong>Projected Net Profit: $${net.toLocaleString()}/mo</strong> (${gross ? Math.round((net / gross) * 100) : 0}% margin)`;

    document.getElementById('stat-mrr-proj').textContent = `$${gross.toLocaleString()}`;
  }

  function updateAffiliatePreview() {
    const raw = (document.getElementById('aff-code').value || 'SOLO30').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const base = window.location.origin + window.location.pathname;
    const link = `${base}?ref=${raw || 'SOLO30'}#monetize`;
    document.getElementById('aff-preview').textContent =
      `Partner Link: ${link}\nCommission: 30% recurring ($23.70/mo per Pro user • $149.10 per DFY setup)`;
  }

  function renderScaleLadder() {
    const rev = Number(document.getElementById('scale-rev-input').value) || 0;
    state.simulatedMonthlyRevenue = rev;
    saveState();

    const tiers = Engine.computeScaleLadder(rev);
    const activeTier = tiers.find((t) => t.active) || tiers[0];

    document.getElementById('stat-tier').textContent = activeTier.tier.split(':')[0];
    document.getElementById('stat-tier-sub').textContent = activeTier.tier.split('(')[1]?.replace(')', '') || 'Active';

    document.getElementById('scale-ladder-cards').innerHTML = tiers
      .map(
        (t) => `
        <div class="card" style="${t.active ? 'border-color:var(--accent);background:var(--accent-soft);' : ''}">
          <span class="badge ${t.active ? '' : 'blue'}">${t.active ? 'ACTIVE TRIGGER' : 'MILESTONE'}</span>
          <h3>${escapeHtml(t.tier)}</h3>
          <p class="muted" style="margin-bottom:0.5rem;">${escapeHtml(t.focus)}</p>
          <div style="font-size:0.82rem;font-weight:600;color:var(--text);">${escapeHtml(t.split)}</div>
        </div>
      `
      )
      .join('');
  }

  function renderStats() {
    document.getElementById('stat-runs').textContent = String(state.runs.length);
    document.getElementById('stat-leads').textContent = String(state.leads.length);
    const qualified = state.leads.filter((l) => l.score >= 75).length;
    document.getElementById('stat-qualified').textContent = `${qualified} high-fit (ICP >= 75)`;
  }

  function renderLogs() {
    const box = document.getElementById('logs-box');
    box.textContent = state.logs.length ? state.logs.join('\n') : 'No runs logged yet.';
  }

  function populateInputs() {
    document.getElementById('cfg-niche').value = state.config.niche;
    document.getElementById('cfg-icp').value = state.config.icp;
    document.getElementById('cfg-offer').value = state.config.offer;
    document.getElementById('cfg-cta').value = state.config.cta;
    document.getElementById('cfg-tone').value = state.config.tone;
    document.getElementById('cfg-interval').value = String(state.config.intervalSeconds || 0);

    document.getElementById('set-webhook').value = state.settings.webhookUrl || '';
    document.getElementById('set-openai').value = state.settings.openaiKey || '';
    document.getElementById('set-starter-url').value = state.settings.starterUrl || '';
    document.getElementById('set-pro-url').value = state.settings.proUrl || '';
    document.getElementById('set-dfy-url').value = state.settings.dfyUrl || '';
    document.getElementById('scale-rev-input').value = String(state.simulatedMonthlyRevenue || 500);
  }

  function applyScheduler() {
    clearInterval(schedulerTimer);
    const sec = Number(state.config.intervalSeconds) || 0;
    if (sec > 0) {
      schedulerTimer = setInterval(() => runAutopilotCycle(true), sec * 1000);
      appendLog(`Browser auto-scheduler armed: every ${sec}s`);
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getCheckoutUrl(plan) {
    const urlMap = {
      starter: state.settings.starterUrl,
      pro: state.settings.proUrl,
      dfy: state.settings.dfyUrl
    };
    return (urlMap[plan] || '').trim();
  }

  function renderCheckoutButtons() {
    document.querySelectorAll('.checkout-btn').forEach((btn) => {
      const target = getCheckoutUrl(btn.dataset.plan);
      if (btn.tagName === 'A') {
        btn.href = target && target.startsWith('http') ? target : '#settings';
      }
    });
  }

  function renderAll() {
    populateInputs();
    renderStats();
    renderLatestAsset();
    renderLeads();
    renderLogs();
    renderCheckoutButtons();
    updateCalculator();
    updateAffiliatePreview();
    renderScaleLadder();
  }

  function bindEvents() {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.jump));
    });

    document.getElementById('quick-lead-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('ql-name').value.trim();
      const email = document.getElementById('ql-email').value.trim();
      const pain = document.getElementById('ql-niche').value.trim();
      const lead = addLead(name, email, pain);
      e.target.reset();
      showToast(`Scored ${lead.name}: ${lead.score}/100 (${lead.stage})`);
      switchView('autopilot');
    });

    document.getElementById('btn-run-autopilot').addEventListener('click', () => runAutopilotCycle(false));

    document.getElementById('cfg-interval').addEventListener('change', () => {
      readCampaignInputs();
      applyScheduler();
    });

    document.querySelectorAll('#asset-tabs .subtab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('#asset-tabs .subtab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        currentAssetTab = tab.dataset.asset;
        renderLatestAsset();
      });
    });

    document.getElementById('btn-copy-asset').addEventListener('click', async () => {
      const txt = document.getElementById('asset-output').textContent;
      try {
        await navigator.clipboard.writeText(txt);
        showToast('Asset copied to clipboard');
      } catch {
        showToast('Select and copy from the output box');
      }
    });

    document.getElementById('btn-dispatch-webhook').addEventListener('click', async () => {
      if (!state.runs[0]) {
        showToast('Run an Autopilot cycle first.');
        return;
      }
      const ok = await dispatchWebhookPayload(state.runs[0].webhookPayload);
      showToast(ok ? 'Webhook dispatched!' : 'Check webhook URL or run Node server for CORS-free dispatch.');
    });

    document.getElementById('btn-export-bundle').addEventListener('click', () => {
      if (!state.runs[0]) {
        showToast('Run an Autopilot cycle first.');
        return;
      }
      const blob = new Blob([JSON.stringify(state.runs[0], null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `soloforge-cycle-${state.runs[0].cycle}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Campaign JSON bundle downloaded');
    });

    document.getElementById('btn-seed-leads').addEventListener('click', () => {
      addLead('Marcus Holloway', 'marcus@scaleops.ai', 'Wants AI agency white-label + automated outreach');
      addLead('Elena Rostova', 'elena@creatoracademy.com', 'Needs faceless YouTube funnel + digital product checkout');
      showToast('Added 2 sample ICP leads');
    });

    document.getElementById('leads-tbody').addEventListener('change', (e) => {
      if (!e.target.classList.contains('lead-stage-sel')) return;
      const id = e.target.dataset.id;
      const lead = state.leads.find((l) => l.id === id);
      if (lead) {
        lead.stage = e.target.value;
        saveState();
        appendLog(`Lead ${lead.name} moved to ${lead.stage}`);
        renderLeads();
      }
    });

    document.querySelectorAll('.checkout-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const plan = btn.dataset.plan;
        const price = btn.dataset.price;
        const urlMap = {
          starter: state.settings.starterUrl,
          pro: state.settings.proUrl,
          dfy: state.settings.dfyUrl
        };
        const target = urlMap[plan];
        appendLog(`Checkout intent: ${plan.toUpperCase()} ($${price})`);

        if (backendOnline) {
          fetch('/api/checkout-intent', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ plan, price: Number(price) })
          }).catch(() => {});
        }

        if (target && target.startsWith('http')) {
          window.open(target, '_blank', 'noopener,noreferrer');
        } else {
          showToast(`Logged ${plan.toUpperCase()} ($${price}) checkout intent! Add your live Stripe link in Integrations.`);
        }
      });
    });

    ['calc-starter', 'calc-pro', 'calc-dfy', 'calc-blueprints'].forEach((id) => {
      document.getElementById(id).addEventListener('input', updateCalculator);
    });

    document.getElementById('aff-code').addEventListener('input', updateAffiliatePreview);
    document.getElementById('btn-copy-aff').addEventListener('click', async () => {
      const code = (document.getElementById('aff-code').value || 'SOLO30').trim().toUpperCase();
      const link = `${window.location.origin}${window.location.pathname}?ref=${code}#monetize`;
      try {
        await navigator.clipboard.writeText(link);
        showToast('Partner affiliate link copied');
      } catch {
        showToast('Copied partner code: ' + code);
      }
    });

    document.getElementById('btn-sim-aff').addEventListener('click', () => {
      const cur = Number(document.getElementById('calc-pro').value) || 0;
      document.getElementById('calc-pro').value = String(cur + 10);
      updateCalculator();
      showToast('Simulated +10 Pro referrals in Profit Calculator');
    });

    document.getElementById('scale-rev-input').addEventListener('input', renderScaleLadder);

    document.getElementById('btn-save-settings').addEventListener('click', () => {
      state.settings = {
        webhookUrl: document.getElementById('set-webhook').value.trim(),
        openaiKey: document.getElementById('set-openai').value.trim(),
        starterUrl: document.getElementById('set-starter-url').value.trim(),
        proUrl: document.getElementById('set-pro-url').value.trim(),
        dfyUrl: document.getElementById('set-dfy-url').value.trim()
      };
      saveState();
      pushConfigToBackend();
      appendLog('Updated API & checkout integrations');
      showToast('Integrations saved');
    });

    document.getElementById('btn-test-webhook').addEventListener('click', async () => {
      state.settings.webhookUrl = document.getElementById('set-webhook').value.trim();
      saveState();
      const ok = await dispatchWebhookPayload({
        event: 'soloforge.webhook.ping',
        timestamp: new Date().toISOString(),
        message: 'SoloForge OS test ping successful'
      });
      showToast(ok ? 'Webhook ping succeeded!' : 'Ping sent/logged (check Integrations logs)');
    });
  }

  function handleInitialHash() {
    const hash = window.location.hash.replace('#', '');
    if (['home', 'autopilot', 'monetize', 'audit', 'settings'].includes(hash)) {
      switchView(hash);
    }
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref) {
      appendLog(`Referral visit attributed to partner code: ${ref}`);
    }
  }

  // Boot
  renderAll();
  bindEvents();
  handleInitialHash();
  applyScheduler();
  syncBackendHealth();
})();
