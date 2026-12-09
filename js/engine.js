/**
 * SoloForge OS Core Engine
 * Works identically in browser (offline/BYOK) and via Node backend API.
 */
(function (global) {
  'use strict';

  const ANGLES = [
    'Replace 6 AI subscriptions ($240/mo) with one automated revenue loop',
    'How a 1-person faceless workflow books 5 high-ticket calls on autopilot',
    'Stop prompting manually: wire triggers -> content -> leads -> checkout',
    'The $497 Done-For-You wedge that funds your SaaS growth from Week 1'
  ];

  function pickAngle(niche, seedIndex) {
    const idx = Math.abs(Number(seedIndex) || 0) % ANGLES.length;
    return `${ANGLES[idx]} (${niche})`;
  }

  function buildDeterministicCampaign(cfg, cycleNumber) {
    const niche = cfg.niche || 'One-Person AI Business';
    const icp = cfg.icp || 'Solo creators & service founders';
    const offer = cfg.offer || 'SoloForge Pro ($79/mo)';
    const cta = cfg.cta || 'https://www.paypal.com/ncp/payment/PLB-7VGNJFD6AQMQ';
    const tone = cfg.tone || 'direct-roi';
    const angle = pickAngle(niche, cycleNumber);
    const timestamp = new Date().toISOString();

    const toneHook =
      tone === 'dave-nick'
        ? `Most people think running an online business requires a team. Here is the exact 1-person AI pipeline doing the work of 4 employees.`
        : tone === 'b2b-consultant'
        ? `If your client acquisition depends on manual outreach every morning, your bottleneck isn't leads—it's missing workflow orchestration.`
        : `Stop paying for 7 disconnected AI tools that still make you copy-paste every post. Here is the closed-loop system.`;

    const youtube = [
      `TITLE: ${angle}`,
      `THUMBNAIL TEXT: 1 PERSON. 0 EMPLOYEES. 24/7 PIPELINE.`,
      ``,
      `[0:00 - 0:15 HOOK]`,
      `${toneHook}`,
      ``,
      `[0:15 - 0:45 PROBLEM]`,
      `${icp} spend 12+ hours a week jumping between chat prompts, schedulers, and messy spreadsheets—yet still have an empty pipeline.`,
      ``,
      `[0:45 - 2:15 THE SYSTEM (DEMO)]`,
      `Step 1: Niche Scout pulls high-intent topics for ${niche}.`,
      `Step 2: Content Factory outputs synchronized YouTube scripts, X threads, and cold emails in 10 seconds.`,
      `Step 3: Webhook Bus pushes directly into n8n/Make/Discord so distribution runs hands-free.`,
      `Step 4: Inbound leads get scored 0-100 on ICP fit and routed straight to ${offer}.`,
      ``,
      `[2:15 - 2:45 MONETIZATION CTA]`,
      `Want this system running for your business today? Grab ${offer} here -> ${cta}`
    ].join('\n');

    const social = [
      `1/ Most ${icp.toLowerCase()} don't have a traffic problem.`,
      `They have a disconnected-tool problem.`,
      ``,
      `Here is the 4-part autonomous stack replacing $300/mo in SaaS bloat:`,
      ``,
      `2/ Stage 1 -> Automated Angle & Hook Discovery`,
      `No staring at a blank screen. Every cycle locks onto 1 buyer-intent pain point in ${niche}.`,
      ``,
      `3/ Stage 2 -> Multi-Asset Generation`,
      `One trigger produces: 1 YouTube script, 1 social thread, 1 cold pitch, and 1 SEO offer page.`,
      ``,
      `4/ Stage 3 -> Webhook Execution`,
      `Instead of copy-pasting, JSON payloads fire straight to n8n / Make / Discord / Email.`,
      ``,
      `5/ Stage 4 -> Multi-Layer Monetization`,
      `Sell $497 Done-For-You setups for fast cash while $29-$79/mo SaaS + 30% affiliates compound.`,
      ``,
      `Try the live workflow or book setup: ${cta}`
    ].join('\n');

    const email = [
      `SUBJECT: Quick automation for your ${niche} funnel`,
      ``,
      `Hey {{first_name}},`,
      ``,
      `Noticed you're scaling in ${niche}. Quick question: how many hours a week are you or your team still spending manually writing content and following up with leads?`,
      ``,
      `We built an autonomous pipeline (${offer}) that turns one niche prompt into ready-to-publish YouTube scripts, social threads, and auto-scored lead follow-ups—wired straight into webhooks.`,
      ``,
      `Want me to send over a 90-second walkthrough or set up a live test workspace for you?`,
      ``,
      `Link: ${cta}`,
      ``,
      `---`,
      `FOLLOW-UP (48h later):`,
      `Hey {{first_name}}, bumping this once—happy to waive the onboarding call and share the exact n8n + SoloForge blueprint if you want to test it hands-free.`
    ].join('\n');

    const landing = [
      `HEADLINE: Put Your ${niche} Content, Lead Scoring & Checkout on Autopilot`,
      `SUBHEADLINE: Built for ${icp}. Replace fragmented tools with one autonomous workflow engine.`,
      ``,
      `WHAT YOU GET WITH ${offer.toUpperCase()}:`,
      `- 1-Click & Scheduled Content Factory (YouTube + Social + Outreach)`,
      `- AI ICP Lead Scoring (0-100) + Personalized Follow-Up Scripts`,
      `- Ready-to-Import n8n / Make Webhook Payloads`,
      `- Multi-Layer Monetization & 30% Affiliate Partner Tracking`,
      ``,
      `PRIMARY CTA BUTTON: Start Now -> ${cta}`
    ].join('\n');

    const webhook = {
      event: 'soloforge.autopilot.cycle_completed',
      version: '1.0',
      generatedAt: timestamp,
      cycle: cycleNumber,
      config: { niche, icp, offer, cta, tone },
      angle,
      assets: { youtube, social, email, landing }
    };

    return {
      id: `run_${Date.now()}`,
      cycle: cycleNumber,
      generatedAt: timestamp,
      angle,
      provider: 'deterministic-engine',
      assets: {
        youtube,
        social,
        email,
        landing,
        webhook: JSON.stringify(webhook, null, 2)
      },
      webhookPayload: webhook
    };
  }

  async function generateCampaign(cfg, cycleNumber, openaiKey) {
    const fallback = buildDeterministicCampaign(cfg, cycleNumber);
    if (!openaiKey || !openaiKey.trim().startsWith('sk-')) {
      return fallback;
    }

    try {
      const prompt = [
        `You are SoloForge AI, an autonomous revenue workflow generator.`,
        `Niche: ${cfg.niche}`,
        `ICP: ${cfg.icp}`,
        `Offer: ${cfg.offer}`,
        `CTA URL: ${cfg.cta}`,
        `Tone: ${cfg.tone}`,
        `Return strict JSON with keys: angle, youtube, social, email, landing (all plain strings, concise, high-converting, ready to publish).`
      ].join('\n');

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey.trim()}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7
        })
      });

      if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
      const data = await res.json();
      const parsed = JSON.parse(data.choices[0].message.content);
      const webhookPayload = {
        event: 'soloforge.autopilot.cycle_completed',
        version: '1.0',
        generatedAt: fallback.generatedAt,
        cycle: cycleNumber,
        config: cfg,
        angle: parsed.angle || fallback.angle,
        assets: {
          youtube: parsed.youtube || fallback.assets.youtube,
          social: parsed.social || fallback.assets.social,
          email: parsed.email || fallback.assets.email,
          landing: parsed.landing || fallback.assets.landing
        }
      };

      return {
        id: `run_${Date.now()}`,
        cycle: cycleNumber,
        generatedAt: fallback.generatedAt,
        angle: webhookPayload.angle,
        provider: 'openai:gpt-4o-mini',
        assets: {
          ...webhookPayload.assets,
          webhook: JSON.stringify(webhookPayload, null, 2)
        },
        webhookPayload
      };
    } catch (err) {
      fallback.provider = `deterministic-fallback (${err.message})`;
      return fallback;
    }
  }

  function scoreLead(lead) {
    const text = `${lead.name || ''} ${lead.email || ''} ${lead.pain || ''}`.toLowerCase();
    let score = 45;
    const highIntentTerms = ['automation', 'youtube', 'faceless', 'funnel', 'leads', 'agency', 'coach', 'ai', 'scale', 'outreach', 'saas', 'client'];
    for (const term of highIntentTerms) {
      if (text.includes(term)) score += 9;
    }
    if (lead.email && !lead.email.includes('gmail.com') && lead.email.includes('@')) score += 8;
    score = Math.min(98, Math.max(30, score));

    let action = 'Send $39 Blueprint + Starter ($29/mo) Trial';
    if (score >= 82) {
      action = 'Priority Pitch: $497 DFY Setup + Pro ($79/mo)';
    } else if (score >= 68) {
      action = 'Send Autopilot Pro ($79/mo) Demo + 48h Follow-up';
    }

    return { score, action };
  }

  function computeScaleLadder(monthlyRevenue) {
    const rev = Math.max(0, Number(monthlyRevenue) || 0);
    const tiers = [
      {
        tier: 'Tier 0: $0 - $499/mo (Cash-Now Validation)',
        active: rev < 500,
        focus: 'Zero ad spend. Close 1-2 $497 DFY Automation Setups via warm/cold outreach + daily faceless YouTube demos.',
        split: '100% sweat equity • $0-$30/mo infra (API + domain)'
      },
      {
        tier: 'Tier 1: $500 - $1,999/mo (Automation Lock-In)',
        active: rev >= 500 && rev < 2000,
        focus: 'Deploy 24/7 VPS daemon + n8n distribution, launch 30% affiliate program, upsell Blueprint Packs ($39).',
        split: `Reinvest 25% ($${Math.round(rev * 0.25)}/mo): API credits, dedicated cold-email domains, video hooks`
      },
      {
        tier: 'Tier 2: $2,000 - $7,499/mo (Creator & Paid Amplification)',
        active: rev >= 2000 && rev < 7500,
        focus: 'Sponsor micro-YouTubers / Skool communities on CPA + retarget top-performing organic video viewers.',
        split: `Reinvest 35% ($${Math.round(rev * 0.35)}/mo): Creator bounties + retargeting ads + VA QA`
      },
      {
        tier: 'Tier 3: $7,500+/mo (White-Label Agency & Moat)',
        active: rev >= 7500,
        focus: 'Push $199/mo Agency White-Label licenses so agencies resell your platform to their clients.',
        split: `Reinvest 40% ($${Math.round(rev * 0.4)}/mo): Paid acquisition scaling + partner rev-share + infra`
      }
    ];
    return tiers;
  }

  const exported = {
    generateCampaign,
    buildDeterministicCampaign,
    scoreLead,
    computeScaleLadder
  };

  global.SoloForgeEngine = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
