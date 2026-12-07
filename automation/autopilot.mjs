import { executeAutopilotCycle, loadEnvFile } from './store.mjs';

loadEnvFile();

const args = process.argv.slice(2);
const isDaemon = args.includes('--daemon');
const intervalMinutes = Math.max(1, Number(process.env.INTERVAL_MINUTES) || 60);

async function runOnce() {
  const { runResult, jsonFile, mdFile } = await executeAutopilotCycle();
  console.log(
    `[SoloForge Autopilot] Cycle #${runResult.cycle} complete | Provider: ${runResult.provider} | Webhook: ${runResult.webhookStatus}`
  );
  console.log(`  JSON bundle: ${jsonFile}`);
  console.log(`  Markdown bundle: ${mdFile}`);
}

await runOnce();

if (isDaemon) {
  console.log(`[SoloForge Autopilot] Daemon active. Next run in ${intervalMinutes} minute(s)...`);
  setInterval(() => {
    runOnce().catch((err) => console.error('[SoloForge Autopilot] Cycle failed:', err.message));
  }, intervalMinutes * 60 * 1000);
}
