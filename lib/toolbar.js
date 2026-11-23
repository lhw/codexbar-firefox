import { resolveUsageMode, windowPercent } from "./model.js";

// CodexBar's plain menu-bar icon uses a taller primary quota meter
// above smaller secondary meters. Firefox provides one square toolbar slot.
export function toolbarMeters(snapshot, selectedId, usageDisplay = "server", overviewProvider = "") {
  const mode = resolveUsageMode(snapshot?.host, usageDisplay);
  const providers = (snapshot?.providers || []).filter(provider => provider.enabled !== false);
  const provider = selectedId && selectedId !== "overview"
    ? providers.find(item => item.id === selectedId)
    : providers.find(item => item.id === overviewProvider) ||
      providers.find(item => item.windows?.some(window => Number.isFinite(window.usedPercent)));
  if (!provider) return null;
  const windows = (provider.windows || [])
    .filter(window => window && !window.idle && !/^balance$/i.test(window.label || "") &&
      (Number.isFinite(window.remainingPercent) || Number.isFinite(window.usedPercent)))
    .slice(0, 3)
    .map(window => ({
      label: window.label || "Usage",
      value: Math.max(0, Math.min(100, windowPercent(window, mode)))
    }));
  return windows.length ? {
    name: provider.name || provider.id,
    mode,
    color: /^#[0-9a-f]{6}$/i.test(provider.display?.accentColor || "")
      ? provider.display.accentColor : "#49a3b0",
    windows
  } : null;
}

export function drawToolbarMeters(ctx, meters, size = 32) {
  ctx.clearRect(0, 0, size, size);
  const scale = size / 32;
  const heights = meters.windows.length === 1 ? [18] :
    meters.windows.length === 2 ? [12, 8] : [10, 7, 7];
  const gap = 2;
  const total = heights.reduce((sum, height) => sum + height, 0) + gap * (heights.length - 1);
  let y = (32 - total) / 2;
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i], w = 28;
    ctx.fillStyle = "#777d80";
    ctx.beginPath();
    ctx.roundRect(2 * scale, y * scale, w * scale, h * scale, 2 * scale);
    ctx.fill();
    const fill = w * meters.windows[i].value / 100;
    if (fill > 0) {
      ctx.fillStyle = meters.color;
      ctx.beginPath();
      ctx.roundRect(2 * scale, y * scale, fill * scale, h * scale,
        Math.min(2, fill / 2) * scale);
      ctx.fill();
    }
    y += h + gap;
  }
}
