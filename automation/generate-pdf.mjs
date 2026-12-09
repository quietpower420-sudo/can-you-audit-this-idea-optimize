import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT_DIR, readStore } from './store.mjs';

const require = createRequire(import.meta.url);
const Engine = require('../js/engine.js');

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN_X = 48;
const MARGIN_TOP = 54;
const MARGIN_BOTTOM = 52;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

const COLORS = {
  navy: [0.059, 0.078, 0.114],
  slate: [0.094, 0.125, 0.176],
  text: [0.09, 0.11, 0.15],
  muted: [0.35, 0.41, 0.49],
  border: [0.84, 0.87, 0.91],
  cardBg: [0.965, 0.973, 0.984],
  codeBg: [0.955, 0.962, 0.972],
  emerald: [0.04, 0.58, 0.41],
  emeraldBright: [0.063, 0.725, 0.506],
  emeraldSoft: [0.91, 0.985, 0.955],
  amber: [0.76, 0.47, 0.04],
  amberSoft: [0.996, 0.965, 0.89],
  white: [1, 1, 1]
};

/**
 * Normalize Unicode text to clean printable ASCII for Type 1 PDF standard fonts.
 */
function toPdfAscii(str) {
  return String(str ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '--')
    .replace(/\u2192/g, '->')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2713/g, '[x]')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\t/g, '  ')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function escapePdfString(str) {
  return toPdfAscii(str)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Approximate proportional widths (in 1/1000 em) for Helvetica / Helvetica-Bold.
 */
function charWidthUnits(ch, bold) {
  if ('ijlI|!.,:;\'` '.includes(ch)) return bold ? 310 : 275;
  if ('ft r()-[]/"'.includes(ch)) return bold ? 370 : 340;
  if ('mwMW@#%&QOG'.includes(ch)) return bold ? 820 : 760;
  if (ch >= 'A' && ch <= 'Z') return bold ? 700 : 655;
  if (ch >= '0' && ch <= '9') return 560;
  return bold ? 570 : 535;
}

function measureText(text, fontSize, fontKey) {
  const clean = toPdfAscii(text);
  if (fontKey === 'F3') {
    return clean.length * fontSize * 0.6;
  }
  const bold = fontKey === 'F2';
  let units = 0;
  for (let i = 0; i < clean.length; i++) {
    units += charWidthUnits(clean[i], bold);
  }
  return (units / 1000) * fontSize;
}

function wrapLine(text, maxWidth, fontSize, fontKey) {
  const clean = toPdfAscii(text);
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines = [];
  let current = '';

  const pushOversized = (word) => {
    let chunk = '';
    for (let i = 0; i < word.length; i++) {
      const next = chunk + word[i];
      if (measureText(next, fontSize, fontKey) > maxWidth && chunk) {
        lines.push(chunk);
        chunk = word[i];
      } else {
        chunk = next;
      }
    }
    if (chunk) current = chunk;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureText(candidate, fontSize, fontKey) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = '';
      if (measureText(word, fontSize, fontKey) > maxWidth) {
        pushOversized(word);
      } else {
        current = word;
      }
    }
  }
  if (current || lines.length === 0) {
    lines.push(current);
  }
  return lines;
}

function wrapParagraphs(text, maxWidth, fontSize, fontKey) {
  const rawLines = toPdfAscii(text).split(/\r?\n/);
  const out = [];
  for (const line of rawLines) {
    out.push(...wrapLine(line, maxWidth, fontSize, fontKey));
  }
  return out;
}

function rgbStr(rgb) {
  return `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)}`;
}

/**
 * Lightweight zero-dependency PDF 1.4 document builder.
 */
class PdfDocument {
  constructor(title, subtitle) {
    this.title = toPdfAscii(title);
    this.subtitle = toPdfAscii(subtitle);
    this.pages = [];
    this.cmds = [];
    this.y = PAGE_H - MARGIN_TOP;
    this.newPage(true);
  }

  newPage(isCover = false) {
    if (this.cmds.length > 0) {
      this.pages.push(this.cmds);
    }
    this.cmds = [];
    this.y = PAGE_H - MARGIN_TOP;

    if (!isCover) {
      // Subtle running header on pages 2+
      this.cmds.push(`0.85 w ${rgbStr(COLORS.border)} RG`);
      this.cmds.push(`${MARGIN_X} ${PAGE_H - 36} m ${PAGE_W - MARGIN_X} ${PAGE_H - 36} l S`);
      this.drawRawText(this.title, MARGIN_X, PAGE_H - 30, 8.5, 'F2', COLORS.muted);
      this.drawRawText('Complete Audit, Monetization & Technical Blueprint', PAGE_W - MARGIN_X - 210, PAGE_H - 30, 8.5, 'F1', COLORS.muted);
      this.y = PAGE_H - MARGIN_TOP - 4;
    }
  }

  ensureSpace(neededHeight) {
    if (this.y - neededHeight < MARGIN_BOTTOM) {
      this.newPage(false);
    }
  }

  drawRect(x, yBottom, w, h, fillColor, strokeColor = null, lineWidth = 0.75) {
    if (fillColor) {
      this.cmds.push(`${rgbStr(fillColor)} rg ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    }
    if (strokeColor) {
      this.cmds.push(`${lineWidth} w ${rgbStr(strokeColor)} RG ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
    }
  }

  drawRawText(text, x, y, fontSize, fontKey, color) {
    this.cmds.push(
      `BT /${fontKey} ${fontSize.toFixed(2)} Tf ${rgbStr(color)} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfString(text)}) Tj ET`
    );
  }

  addCoverBanner(badge, heading, subheading, metaLine) {
    const boxH = 126;
    const yBottom = this.y - boxH;
    this.drawRect(MARGIN_X, yBottom, CONTENT_W, boxH, COLORS.navy);
    this.drawRect(MARGIN_X, yBottom, 6, boxH, COLORS.emeraldBright);

    this.drawRawText(badge.toUpperCase(), MARGIN_X + 20, this.y - 26, 8.5, 'F2', COLORS.emeraldBright);

    const headLines = wrapLine(heading, CONTENT_W - 40, 18, 'F2');
    let cy = this.y - 48;
    for (const line of headLines) {
      this.drawRawText(line, MARGIN_X + 20, cy, 18, 'F2', COLORS.white);
      cy -= 21;
    }

    const subLines = wrapLine(subheading, CONTENT_W - 40, 10, 'F1');
    for (const line of subLines) {
      this.drawRawText(line, MARGIN_X + 20, cy - 2, 10, 'F1', [0.78, 0.84, 0.91]);
      cy -= 13;
    }

    this.drawRawText(metaLine, MARGIN_X + 20, yBottom + 14, 8.5, 'F1', [0.60, 0.67, 0.76]);
    this.y = yBottom - 18;
  }

  addSectionTitle(numLabel, title) {
    this.ensureSpace(44);
    this.y -= 6;
    this.drawRawText(`${numLabel}  ${title}`, MARGIN_X, this.y - 12, 13.5, 'F2', COLORS.navy);
    this.cmds.push(`1.5 w ${rgbStr(COLORS.emeraldBright)} RG ${MARGIN_X} ${(this.y - 19).toFixed(2)} m ${(MARGIN_X + 46).toFixed(2)} ${(this.y - 19).toFixed(2)} l S`);
    this.cmds.push(`0.6 w ${rgbStr(COLORS.border)} RG ${(MARGIN_X + 46).toFixed(2)} ${(this.y - 19).toFixed(2)} m ${(PAGE_W - MARGIN_X).toFixed(2)} ${(this.y - 19).toFixed(2)} l S`);
    this.y -= 30;
  }

  addSubTitle(title) {
    this.ensureSpace(26);
    this.drawRawText(title, MARGIN_X, this.y - 10, 10.5, 'F2', COLORS.slate);
    this.y -= 18;
  }

  addParagraph(text, options = {}) {
    const fontSize = options.fontSize || 9.8;
    const fontKey = options.fontKey || 'F1';
    const color = options.color || COLORS.text;
    const lineH = options.lineH || fontSize * 1.42;
    const indent = options.indent || 0;
    const lines = wrapParagraphs(text, CONTENT_W - indent, fontSize, fontKey);

    for (const line of lines) {
      this.ensureSpace(lineH + 2);
      if (line) {
        this.drawRawText(line, MARGIN_X + indent, this.y - fontSize, fontSize, fontKey, color);
      }
      this.y -= lineH;
    }
    this.y -= options.after ?? 6;
  }

  addBullets(items, options = {}) {
    const fontSize = options.fontSize || 9.5;
    const lineH = fontSize * 1.42;
    for (const item of items) {
      const label = item.title ? `${item.title}: ` : '';
      const body = item.body || item;
      const lines = wrapLine(`${label}${body}`, CONTENT_W - 18, fontSize, 'F1');
      this.ensureSpace(lines.length * lineH + 4);
      this.drawRawText('*', MARGIN_X + 4, this.y - fontSize, fontSize, 'F2', COLORS.emerald);
      for (let i = 0; i < lines.length; i++) {
        if (i === 0 && item.title) {
          const prefix = `${item.title}: `;
          const pw = measureText(prefix, fontSize, 'F2');
          const rest = lines[0].slice(prefix.length);
          this.drawRawText(prefix, MARGIN_X + 16, this.y - fontSize, fontSize, 'F2', COLORS.navy);
          this.drawRawText(rest, MARGIN_X + 16 + pw, this.y - fontSize, fontSize, 'F1', COLORS.text);
        } else {
          this.drawRawText(lines[i], MARGIN_X + 16, this.y - fontSize, fontSize, 'F1', COLORS.text);
        }
        this.y -= lineH;
      }
      this.y -= 3;
    }
    this.y -= options.after ?? 5;
  }

  addCallout(title, body, variant = 'emerald') {
    const isAmber = variant === 'amber';
    const bg = isAmber ? COLORS.amberSoft : COLORS.emeraldSoft;
    const bar = isAmber ? COLORS.amber : COLORS.emeraldBright;
    const titleColor = isAmber ? COLORS.amber : COLORS.emerald;
    const fontSize = 9.3;
    const lineH = 13.2;
    const lines = wrapParagraphs(body, CONTENT_W - 28, fontSize, 'F1');
    const boxH = 16 + (title ? 16 : 0) + lines.length * lineH;

    this.ensureSpace(boxH + 8);
    const yBottom = this.y - boxH;
    this.drawRect(MARGIN_X, yBottom, CONTENT_W, boxH, bg, COLORS.border, 0.5);
    this.drawRect(MARGIN_X, yBottom, 4, boxH, bar);

    let cy = this.y - 14;
    if (title) {
      this.drawRawText(title, MARGIN_X + 14, cy, 9.8, 'F2', titleColor);
      cy -= 15;
    }
    for (const line of lines) {
      this.drawRawText(line, MARGIN_X + 14, cy, fontSize, 'F1', COLORS.text);
      cy -= lineH;
    }
    this.y = yBottom - 10;
  }

  addKpiStrip(items) {
    const gap = 8;
    const cardW = (CONTENT_W - gap * (items.length - 1)) / items.length;
    const cardH = 54;
    this.ensureSpace(cardH + 10);
    const yBottom = this.y - cardH;

    items.forEach((item, idx) => {
      const x = MARGIN_X + idx * (cardW + gap);
      this.drawRect(x, yBottom, cardW, cardH, COLORS.cardBg, COLORS.border, 0.75);
      this.drawRawText(item.label, x + 10, this.y - 15, 7.8, 'F2', COLORS.muted);
      this.drawRawText(item.value, x + 10, this.y - 34, 13.5, 'F2', COLORS.navy);
      this.drawRawText(item.sub, x + 10, yBottom + 8, 7.5, 'F1', COLORS.emerald);
    });

    this.y = yBottom - 12;
  }

  addTable(headers, rows, colRatios) {
    const padX = 7;
    const padY = 6;
    const fontSize = 8.6;
    const lineH = 11.6;
    const colWidths = colRatios.map((r) => r * CONTENT_W);

    const drawHeader = () => {
      const headH = 22;
      this.ensureSpace(headH + 24);
      const yBottom = this.y - headH;
      this.drawRect(MARGIN_X, yBottom, CONTENT_W, headH, COLORS.navy);
      let x = MARGIN_X;
      headers.forEach((h, i) => {
        this.drawRawText(h.toUpperCase(), x + padX, this.y - 14, 7.8, 'F2', COLORS.white);
        x += colWidths[i];
      });
      this.y = yBottom;
    };

    drawHeader();

    rows.forEach((row, rIdx) => {
      const cellLines = row.map((cell, i) =>
        wrapParagraphs(String(cell ?? ''), colWidths[i] - padX * 2, fontSize, i === 0 ? 'F2' : 'F1')
      );
      const maxLines = Math.max(...cellLines.map((l) => l.length));
      const rowH = Math.max(20, maxLines * lineH + padY * 2);

      if (this.y - rowH < MARGIN_BOTTOM) {
        this.newPage(false);
        drawHeader();
      }

      const yBottom = this.y - rowH;
      const bg = rIdx % 2 === 1 ? COLORS.cardBg : COLORS.white;
      this.drawRect(MARGIN_X, yBottom, CONTENT_W, rowH, bg, COLORS.border, 0.5);

      let x = MARGIN_X;
      cellLines.forEach((lines, i) => {
        if (i > 0) {
          this.cmds.push(`0.4 w ${rgbStr(COLORS.border)} RG ${x.toFixed(2)} ${yBottom.toFixed(2)} m ${x.toFixed(2)} ${this.y.toFixed(2)} l S`);
        }
        let cy = this.y - padY - fontSize + 1;
        for (const line of lines) {
          if (line) {
            this.drawRawText(line, x + padX, cy, fontSize, i === 0 ? 'F2' : 'F1', i === 0 ? COLORS.navy : COLORS.text);
          }
          cy -= lineH;
        }
        x += colWidths[i];
      });

      this.y = yBottom;
    });

    this.y -= 12;
  }

  addCodeBlock(label, text) {
    const fontSize = 8.1;
    const lineH = 10.8;
    const padX = 10;
    const padY = 8;
    const lines = wrapParagraphs(text, CONTENT_W - padX * 2 - 4, fontSize, 'F3');

    if (label) {
      this.ensureSpace(34);
      this.drawRawText(label, MARGIN_X, this.y - 10, 9.2, 'F2', COLORS.slate);
      this.y -= 15;
    }

    let idx = 0;
    while (idx < lines.length) {
      const avail = this.y - MARGIN_BOTTOM - padY * 2;
      const maxFit = Math.max(1, Math.floor(avail / lineH));
      if (avail < lineH * 2) {
        this.newPage(false);
        continue;
      }
      const slice = lines.slice(idx, idx + maxFit);
      const boxH = slice.length * lineH + padY * 2;
      const yBottom = this.y - boxH;
      this.drawRect(MARGIN_X, yBottom, CONTENT_W, boxH, COLORS.codeBg, COLORS.border, 0.5);
      this.drawRect(MARGIN_X, yBottom, 3, boxH, COLORS.emeraldBright);

      let cy = this.y - padY - fontSize + 1;
      for (const line of slice) {
        if (line) {
          this.drawRawText(line, MARGIN_X + padX + 2, cy, fontSize, 'F3', COLORS.text);
        }
        cy -= lineH;
      }
      this.y = yBottom - 8;
      idx += slice.length;
      if (idx < lines.length) {
        this.newPage(false);
      }
    }
  }

  buildBytes() {
    if (this.cmds.length > 0) {
      this.pages.push(this.cmds);
      this.cmds = [];
    }

    const totalPages = this.pages.length;
    const dateStr = new Date().toISOString().slice(0, 10);

    // Add page footers after total page count is known
    const finalizedStreams = this.pages.map((cmds, idx) => {
      const footer = [
        `0.6 w ${rgbStr(COLORS.border)} RG ${MARGIN_X} ${MARGIN_BOTTOM - 16} m ${PAGE_W - MARGIN_X} ${MARGIN_BOTTOM - 16} l S`,
        `BT /F1 8.00 Tf ${rgbStr(COLORS.muted)} rg 1 0 0 1 ${MARGIN_X} ${MARGIN_BOTTOM - 28} Tm (${escapePdfString(`SoloForge OS v1.0 | Generated ${dateStr}`)}) Tj ET`,
        `BT /F2 8.00 Tf ${rgbStr(COLORS.muted)} rg 1 0 0 1 ${PAGE_W - MARGIN_X - 58} ${MARGIN_BOTTOM - 28} Tm (${escapePdfString(`Page ${idx + 1} of ${totalPages}`)}) Tj ET`
      ];
      return [...cmds, ...footer].join('\n');
    });

    // PDF objects:
    // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, 5: F3 Courier
    // Then pairs of [PageObj, ContentObj] starting at obj 6
    const objects = [];
    const pageObjIds = [];

    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>';

    let nextId = 6;
    for (const streamBody of finalizedStreams) {
      const pageId = nextId++;
      const contentId = nextId++;
      pageObjIds.push(pageId);
      const streamBytes = Buffer.byteLength(streamBody, 'latin1');

      objects[pageId] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>`;
      objects[contentId] = `<< /Length ${streamBytes} >>\nstream\n${streamBody}\nendstream`;
    }

    objects[2] = `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`;

    const chunks = ['%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'];
    const offsets = [0];
    let byteOffset = Buffer.byteLength(chunks[0], 'latin1');

    for (let id = 1; id < objects.length; id++) {
      offsets[id] = byteOffset;
      const entry = `${id} 0 obj\n${objects[id]}\nendobj\n`;
      chunks.push(entry);
      byteOffset += Buffer.byteLength(entry, 'latin1');
    }

    const xrefOffset = byteOffset;
    const xrefLines = [`xref\n0 ${objects.length}\n0000000000 65535 f \n`];
    for (let id = 1; id < objects.length; id++) {
      xrefLines.push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    xrefLines.push(`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

    chunks.push(xrefLines.join(''));
    return Buffer.from(chunks.join(''), 'latin1');
  }
}

function buildEverythingPdf(outputPath) {
  const store = readStore();
  const cfg = store.config;
  const sampleRun = store.runs[0] || Engine.buildDeterministicCampaign(cfg, 1);

  // Use stored leads or default sample leads from the app
  const baseLeads = store.leads.length
    ? store.leads
    : [
        {
          name: 'Jordan Vance',
          email: 'jordan@vancegrowth.co',
          pain: 'Needs faceless YouTube + automated client outreach pipeline',
          stage: 'Qualified'
        },
        {
          name: 'Maya Chen',
          email: 'maya@solocreatorlab.io',
          pain: 'Paying $260/mo across 6 AI tools, wants 1 funnel workflow',
          stage: 'Pitch Sent'
        },
        {
          name: 'Marcus Holloway',
          email: 'marcus@scaleops.ai',
          pain: 'Wants AI agency white-label + automated outreach',
          stage: 'New'
        },
        {
          name: 'Elena Rostova',
          email: 'elena@creatoracademy.com',
          pain: 'Needs faceless YouTube funnel + digital product checkout',
          stage: 'New'
        }
      ];

  const scoredLeads = baseLeads.map((lead) => {
    if (typeof lead.score === 'number' && lead.action) return lead;
    const scored = Engine.scoreLead(lead);
    return { ...lead, score: scored.score, action: scored.action, stage: lead.stage || 'New' };
  });

  // Default unit economics scenario from index.html & js/app.js
  const starter = 20;
  const pro = 18;
  const dfy = 3;
  const blueprints = 12;
  const gross = starter * 29 + pro * 79 + dfy * 497 + blueprints * 39;
  const estApiCost = Math.round((starter * 1.8 + pro * 5.5 + dfy * 12) * 100) / 100;
  const estAffPayout = Math.round(gross * 0.15);
  const net = Math.max(0, Math.round(gross - estApiCost - estAffPayout));
  const netMargin = Math.round((net / gross) * 100);

  const doc = new PdfDocument(
    'SoloForge OS -- Complete Blueprint & Audit',
    'Autonomous One-Person Business Engine'
  );

  doc.addCoverBanner(
    'SOLOFORGE OS v1.0 | COMPLETE SYSTEM BLUEPRINT',
    'Turn One Operator Into a 24/7 Content, Lead & Revenue Machine',
    'Optimized evolution of Dave Nick\'s One Person Business & Sollo.ai -- built around a closed-loop Niche -> Content -> Webhook -> Lead Scoring -> Multi-Layer Checkout pipeline.',
    `Generated: ${new Date().toISOString()}  |  Zero-Dependency Node 22 + Static Web App`
  );

  doc.addKpiStrip([
    { label: 'CORE PIPELINE', value: '5 Stages', sub: 'Scout -> Checkout' },
    { label: 'PROJECTED GROSS', value: `$${gross.toLocaleString()}/mo`, sub: 'Default Offer Mix' },
    { label: 'PROJECTED NET', value: `$${net.toLocaleString()}/mo`, sub: `${netMargin}% est. margin` },
    { label: 'AFFILIATE LEVER', value: '30% Rec.', sub: '$23.70/mo per Pro' }
  ]);

  // SECTION 1: EXECUTIVE OVERVIEW & AUDIT
  doc.addSectionTitle('01', 'Executive Overview & Critical Sollo.ai Audit');
  doc.addParagraph(
    'SoloForge OS replaces fragmented "30 shallow AI wrappers" with one cohesive revenue wedge: every generated traffic asset feeds directly into a deterministic or BYOK AI lead qualifier, headless webhook bus (n8n, Make, Zapier, Discord, Slack), and multi-layer checkout stack designed to generate cash from Day 1.'
  );

  doc.addBullets([
    {
      title: 'Fix #1 -- No 30-Tool Bloat',
      body: 'Instead of thin prompt wrappers that churn in month 2, SoloForge focuses on 1 closed-loop revenue engine with metered credits.'
    },
    {
      title: 'Fix #2 -- Automate the Automation',
      body: 'Runs in-browser or 24/7 headless via Node 22 daemon (node automation/autopilot.mjs --daemon), writing JSON + Markdown bundles to output/ and dispatching webhooks automatically.'
    },
    {
      title: 'Fix #3 -- Day-1 Cash Flow (4-Layer Monetization)',
      body: 'Monetize immediately with $497 Done-For-You setups and $39 Blueprint Packs while $29-$79/mo SaaS MRR and 30% recurring affiliate links compound.'
    }
  ]);

  doc.addTable(
    ['Dimension', 'Typical Sollo.ai Clone', 'Optimized SoloForge OS Architecture'],
    [
      [
        'Product Scope',
        '30 shallow AI widgets; high API costs and high month-2 churn.',
        '1 razor-sharp Revenue Loop (Content -> Lead Score -> Webhook -> Checkout) + metered credits.'
      ],
      [
        'Automation Depth',
        'Manual prompt copy-paste inside a browser dashboard.',
        'Headless cron daemon + n8n/Make/Zapier webhook bus + auto-exported JSON/MD bundles.'
      ],
      [
        'Day-1 Revenue',
        'Waits months for SEO/YouTube to acquire enough $29/mo users.',
        'Sells $497 DFY Automation Setups & $39 Blueprint Packs on Day 1 while SaaS MRR compounds.'
      ],
      [
        'Distribution Moat',
        'Relies on paid ads before unit economics are proven.',
        'Faceless YouTube demo loop + 30% recurring affiliate engine + lead magnet workflows.'
      ]
    ],
    [0.18, 0.39, 0.43]
  );

  // SECTION 2: 5-STAGE PIPELINE & SAMPLE CAMPAIGN ASSETS
  doc.addSectionTitle('02', '5-Stage Autopilot Pipeline & Synchronized Campaign Assets');
  doc.addTable(
    ['Stage', 'Module', 'Responsibility'],
    [
      ['1. Niche Scout', 'Engine.pickAngle()', 'Selects high-intent buyer pain hooks tailored to the configured niche.'],
      ['2. Content Factory', 'Engine.generateCampaign()', 'Builds synchronized YouTube script, X/LinkedIn thread, cold outreach + 48h follow-up, and SEO offer copy (BYOK OpenAI gpt-4o-mini or offline deterministic engine).'],
      ['3. Lead Qualifier', 'Engine.scoreLead()', 'Scores prospects 0-100 on ICP fit and recommends the optimal offer pitch.'],
      ['4. Webhook Bus', 'dispatchWebhook()', 'Posts structured JSON payloads to n8n, Make, Zapier, Discord, or Slack.'],
      ['5. Scale Check', 'Engine.computeScaleLadder()', 'Evaluates current monthly revenue against Tiers 0-3 reinvestment triggers.']
    ],
    [0.18, 0.25, 0.57]
  );

  doc.addSubTitle('Active Campaign Blueprint Config');
  doc.addBullets([
    { title: 'Target Niche', body: cfg.niche },
    { title: 'Ideal Customer Profile (ICP)', body: cfg.icp },
    { title: 'Core Paid Offer', body: cfg.offer },
    { title: 'Destination CTA URL', body: cfg.cta },
    { title: 'Voice / Tone', body: `${cfg.tone} (Cycle #${sampleRun.cycle} • Provider: ${sampleRun.provider})` },
    { title: 'Generated Angle', body: sampleRun.angle }
  ]);

  doc.addCodeBlock('Asset 1: YouTube Faceless Script', sampleRun.assets.youtube);
  doc.addCodeBlock('Asset 2: X / LinkedIn Thread', sampleRun.assets.social);
  doc.addCodeBlock('Asset 3: Cold Outreach & 48h Follow-Up', sampleRun.assets.email);
  doc.addCodeBlock('Asset 4: SEO Micro-Offer Landing Copy', sampleRun.assets.landing);
  doc.addCodeBlock('Asset 5: Webhook Payload JSON', sampleRun.assets.webhook);

  // SECTION 3: AI LEAD PIPELINE & SCORING MODEL
  doc.addSectionTitle('03', 'Autonomous CRM & AI Lead Scoring Model');
  doc.addParagraph(
    'Incoming leads start at a base score of 45. Each matched high-intent keyword (automation, youtube, faceless, funnel, leads, agency, coach, ai, scale, outreach, saas, client) adds +9 points, and a non-Gmail custom domain adds +8 points (clamped to 30-98). Routing rules: >= 82 triggers $497 DFY Setup + Pro ($79/mo); 68-81 triggers Autopilot Pro ($79/mo) Demo + 48h Follow-up; < 68 triggers $39 Blueprint + Starter ($29/mo) Trial.'
  );

  doc.addTable(
    ['Lead', 'Email', 'Pain / Context', 'Score', 'Stage', 'Recommended Action'],
    scoredLeads.map((l) => [l.name, l.email, l.pain, `${l.score}/100`, l.stage, l.action]),
    [0.14, 0.19, 0.26, 0.08, 0.10, 0.23]
  );

  // SECTION 4: 4-LAYER MONETIZATION STACK & UNIT ECONOMICS
  doc.addSectionTitle('04', '4-Layer Monetization Stack & Unit Economics');
  doc.addTable(
    ['Offer / Layer', 'Pricing', 'Target Segment & Deliverables'],
    [
      [
        'Layer 1: Starter Operator',
        '$29/mo',
        'Solo beginners replacing fragmented prompt tools. 150 AI Workflow Credits/mo, YouTube + Social Factory, CSV/MD exports, credit top-ups ($19 / 500 cr).'
      ],
      [
        'Layer 1: Autopilot Pro (Core)',
        '$79/mo',
        'Best margin + retention. 1,000 credits/mo, unlimited webhook & n8n dispatch, AI Lead Qualifier + Cold Follow-ups, includes Digital Blueprint Pack ($39 value).'
      ],
      [
        'Layer 2: DFY Setup + Agency',
        '$497 one-time + $199/mo',
        'Fastest Day-1 cash flow. Done-for-you funnel & n8n install, white-label client sub-workspaces, custom faceless pipeline, priority onboarding.'
      ],
      [
        'Layer 2: Digital Blueprint Pack',
        '$39 one-time',
        'Low-friction tripwire offer for cold traffic and sub-68 ICP leads.'
      ],
      [
        'Layer 3: 30% Recurring Affiliate',
        '30% commission',
        'Pays $23.70/mo per Pro referral ($237/mo for 10 Pro referrals) and $149.10 per DFY setup via ?ref=CODE#monetize tracking.'
      ]
    ],
    [0.24, 0.18, 0.58]
  );

  doc.addCallout(
    'Layer 4: Baseline Monthly Unit Economics Projection (20 Starter + 18 Pro + 3 DFY + 12 Blueprints)',
    `Gross Monthly Revenue: $${gross.toLocaleString()} (Starter: $${starter * 29} + Pro: $${pro * 79} + DFY: $${dfy * 497} + Blueprints: $${blueprints * 39})\n` +
      `Estimated LLM / Infra Cost: -$${estApiCost}  |  Estimated Affiliate Payouts (15% blended): -$${estAffPayout}\n` +
      `Projected Net Profit: $${net.toLocaleString()}/mo (${netMargin}% net margin)`,
    'emerald'
  );

  doc.addCallout(
    'Honest Payment & Reality Check',
    'Until live Stripe Payment Links, LemonSqueezy, or Gumroad URLs are saved in Integrations (or .env), clicking checkout buttons logs tracked checkout intents to localStorage and /api/checkout-intent so you can validate the funnel end-to-end.',
    'amber'
  );

  // SECTION 5: SCALE-UP LADDER & 30-DAY SPRINT
  doc.addSectionTitle('05', 'Automated Reinvestment Scale Ladder & 30-Day Execution Sprint');
  const representativeRevs = [0, 500, 2000, 7500];
  const ladderRows = representativeRevs.map((rev) => {
    const active = Engine.computeScaleLadder(rev).find((t) => t.active);
    return [active.tier, active.focus, active.split];
  });
  doc.addTable(
    ['Scale Tier & Revenue Gate', 'Primary Execution Focus', 'Automated Budget / Reinvestment Split'],
    ladderRows,
    [0.27, 0.41, 0.32]
  );

  doc.addSubTitle('30-Day Zero-Fluff Execution Sprint');
  doc.addBullets([
    {
      title: 'Days 1-3 (Wire Payments & Offer)',
      body: 'Connect Stripe Payment Links + optional OpenAI/Gemini key + n8n/Discord webhook in Integrations. Publish 1 clear DFY + Pro offer.'
    },
    {
      title: 'Days 4-10 (Outreach + Cash-Now)',
      body: 'Use the Lead Qualifier & Cold Outreach generator to send 25 targeted pitches/day to coaches, agencies, and local B2B niches. Close 1-2 DFY setups ($497-$997) for immediate cash.'
    },
    {
      title: 'Days 11-20 (Faceless Content Flywheel)',
      body: 'Run node automation/autopilot.mjs --daemon daily to generate YouTube Shorts/long-form scripts showing live automations. Pin affiliate + checkout links in every description.'
    },
    {
      title: 'Days 21-30 (Reinvest First $1,000)',
      body: 'Allocate 30% of net profit to micro-creator affiliate bounties, 20% to retargeting/ads on winning organic videos, and 50% kept as runway.'
    }
  ]);

  // SECTION 6: TECHNICAL ARCHITECTURE, API, CLI & N8N
  doc.addSectionTitle('06', 'Technical Architecture, REST API, CLI & n8n Automation');
  doc.addTable(
    ['File Path', 'Role in Architecture'],
    [
      ['index.html / styles.css', 'Zero-build 5-view dashboard (Overview, Autopilot Engine, Monetization Hub, Audit & Scale Ladder, Integrations).'],
      ['js/engine.js', 'Shared UMD core engine (campaign generation, OpenAI BYOK fallback, ICP lead scoring, scale ladder).'],
      ['js/app.js', 'Browser state (localStorage), backend health sync, scheduler, profit calculator, and UI event wiring.'],
      ['automation/server.mjs', 'Zero-dependency Node 22 static + REST API server on PORT (default 3000) with data/store.json persistence.'],
      ['automation/store.mjs', 'Env loader, JSON store persistence, webhook dispatcher, and campaign bundle writer (JSON + Markdown to output/).'],
      ['automation/autopilot.mjs', 'Headless CLI & 24/7 daemon runner (--once or --daemon on INTERVAL_MINUTES).'],
      ['automation/n8n-workflow.json', '4-node n8n blueprint: 6h Schedule Trigger -> POST /api/autopilot/run -> Discord/Slack + Digest Email.'],
      ['automation/generate-pdf.mjs', 'Zero-dependency Node 22 PDF 1.4 generator producing this complete SoloForge-OS-Blueprint.pdf document.']
    ],
    [0.30, 0.70]
  );

  doc.addSubTitle('Node 22 REST API Endpoints (automation/server.mjs)');
  doc.addTable(
    ['Method & Endpoint', 'Purpose'],
    [
      ['GET /api/health', 'Health check returning { ok: true, service: "soloforge-os", time }.'],
      ['GET /api/state', 'Returns stored config, leads, runs, logs, and masked API key status.'],
      ['POST /api/config', 'Persists campaign config and integration settings to data/store.json.'],
      ['POST /api/leads', 'Appends a newly scored lead and logs capture event.'],
      ['POST /api/autopilot/run', 'Executes a full autopilot cycle, writes output/ JSON+MD bundles, and dispatches webhook.'],
      ['POST /api/webhook/dispatch', 'Proxies CORS-free webhook POST payloads to external automation endpoints.'],
      ['POST /api/checkout-intent', 'Records plan & price checkout intent telemetry before redirecting to payment links.']
    ],
    [0.32, 0.68]
  );

  doc.addCodeBlock(
    'Quick-Start CLI & Environment (.env.example)',
    [
      '# 1. Start full-stack web app + REST API',
      'node automation/server.mjs',
      '',
      '# 2. Run 1 headless autopilot cycle (writes JSON + Markdown to output/)',
      'cp .env.example .env',
      'node automation/autopilot.mjs --once',
      '',
      '# 3. Run 24/7 hands-free daemon (every 60 minutes)',
      'INTERVAL_MINUTES=60 node automation/autopilot.mjs --daemon',
      '',
      '# 4. Regenerate this complete PDF blueprint',
      'node automation/generate-pdf.mjs',
      '',
      '# .env keys: OPENAI_API_KEY, GEMINI_API_KEY, WEBHOOK_URL,',
      '# CHECKOUT_STARTER_URL, CHECKOUT_PRO_URL, CHECKOUT_AGENCY_URL,',
      '# CHECKOUT_DFY_URL, CHECKOUT_BLUEPRINT_URL, PORT=3000'
    ].join('\n')
  );

  const bytes = doc.buildBytes();
  fs.writeFileSync(outputPath, bytes);
  return { outputPath, byteLength: bytes.length, pageCount: doc.pages.length };
}

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const targetPath = outIdx !== -1 && args[outIdx + 1]
  ? path.resolve(process.cwd(), args[outIdx + 1])
  : path.join(ROOT_DIR, 'SoloForge-OS-Blueprint.pdf');

const result = buildEverythingPdf(targetPath);
console.log(
  `[SoloForge PDF] Generated ${path.relative(ROOT_DIR, result.outputPath)} (${result.pageCount} pages, ${result.byteLength} bytes)`
);
