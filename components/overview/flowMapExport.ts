export interface ExportNode {
  id: string;
  type: "project" | "epic" | "story" | "task" | "person";
  x: number;
  y: number;
  w: number;
  h: number;
  status: string;
  kind?: string;
  label: string;
  sub: string;
  code?: string | null;
  progress?: number;
  initials?: string;
  color?: string;
}

export interface ExportEdge {
  from: string;
  to: string;
  status: string;
  kind: string;
  path: string;
  stroke: string;
  dashed?: boolean;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function truncateText(value: string, maxChars: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

export function buildFlowMapSvg(params: {
  title: string;
  width: number;
  height: number;
  nodes: ExportNode[];
  edges: ExportEdge[];
  isLight: boolean;
}): string {
  const { title, width, height, nodes, edges, isLight } = params;
  const pad = 32;
  const viewW = Math.max(320, Math.ceil(width + pad * 2));
  const viewH = Math.max(240, Math.ceil(height + pad * 2 + 28));

  const bg = isLight ? "#FAF8F5" : "#0B0907";
  const cardBg = isLight ? "#FFFFFF" : "#161311";
  const cardBorder = isLight ? "#D6CFC4" : "#2C2520";
  const bugBg = isLight ? "#FEF2F2" : "#1B1212";
  const bugBorder = isLight ? "#DC2626" : "#F43F5E";
  const textPrimary = isLight ? "#0F172A" : "#F5F5F4";
  const textMuted = isLight ? "#64748B" : "#A8A29E";
  const accent = "#F97316";

  const edgeSvg = edges
    .map((e) => {
      const dash = e.dashed ? ` stroke-dasharray="6 5"` : "";
      return `<path d="${escapeXml(e.path)}" fill="none" stroke="${escapeXml(
        e.stroke,
      )}" stroke-width="2" stroke-opacity="0.88" stroke-linecap="round"${dash} />`;
    })
    .join("\n    ");

  const nodeSvg = nodes
    .map((n) => {
      if (n.type === "project") {
        const cx = n.x + n.w / 2;
        const cy = n.y + n.h / 2;
        const r = n.w / 2 - 4;
        const pct = Math.max(0, Math.min(100, n.progress ?? 0));
        return `<g>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="${cardBg}" stroke="${accent}" stroke-width="3" />
      <text x="${cx}" y="${cy - 22}" text-anchor="middle" font-size="10" font-weight="700" fill="${accent}" font-family="Inter,Segoe UI,Arial,sans-serif">PROJECT</text>
      <text x="${cx}" y="${cy}" text-anchor="middle" font-size="13" font-weight="700" fill="${textPrimary}" font-family="Inter,Segoe UI,Arial,sans-serif">${escapeXml(
        truncateText(n.label, 20),
      )}</text>
      <text x="${cx}" y="${cy + 20}" text-anchor="middle" font-size="14" font-weight="700" fill="${accent}" font-family="ui-monospace,Consolas,monospace">${pct}%</text>
      <text x="${cx}" y="${cy + 36}" text-anchor="middle" font-size="10" fill="${textMuted}" font-family="Inter,Segoe UI,Arial,sans-serif">${escapeXml(
        truncateText(n.sub, 24),
      )}</text>
    </g>`;
      }

      if (n.type === "person") {
        const rx = n.h / 2;
        const cx = n.x + 28;
        const cy = n.y + n.h / 2;
        const avatarColor = /^#[0-9a-fA-F]{6}$/.test(n.color ?? "") ? n.color! : accent;
        return `<g>
      <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${rx}" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1.25" />
      <circle cx="${cx}" cy="${cy}" r="16" fill="${avatarColor}" />
      <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif">${escapeXml(
        truncateText(n.initials ?? "?", 3),
      )}</text>
      <text x="${n.x + 52}" y="${cy - 2}" font-size="11.5" font-weight="600" fill="${textPrimary}" font-family="Inter,Segoe UI,Arial,sans-serif">${escapeXml(
        truncateText(n.label, 18),
      )}</text>
      <text x="${n.x + 52}" y="${cy + 13}" font-size="10" fill="${textMuted}" font-family="Inter,Segoe UI,Arial,sans-serif">${escapeXml(
        truncateText(n.sub, 22),
      )}</text>
    </g>`;
      }

      const isBug = n.kind === "bug";
      const fill = isBug ? bugBg : cardBg;
      const stroke = isBug ? bugBorder : cardBorder;
      const kickerColor = isBug ? (isLight ? "#B91C1C" : "#FB7185") : textMuted;
      const kicker =
        n.type === "epic"
          ? "MODULE"
          : isBug
            ? `BUG ${n.code ?? ""}`.trim()
            : n.type === "story"
              ? `STORY ${n.code ?? ""}`.trim()
              : n.code ?? "TASK";
      return `<g>
      <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="12" fill="${fill}" stroke="${stroke}" stroke-width="1.25" />
      <text x="${n.x + 12}" y="${n.y + 20}" font-size="9.5" font-weight="700" fill="${kickerColor}" font-family="ui-monospace,Consolas,monospace">${escapeXml(
        truncateText(kicker, 22),
      )}</text>
      <text x="${n.x + 12}" y="${n.y + 42}" font-size="11.5" font-weight="600" fill="${textPrimary}" font-family="Inter,Segoe UI,Arial,sans-serif">${escapeXml(
        truncateText(n.label, 26),
      )}</text>
      <text x="${n.x + 12}" y="${n.y + n.h - 14}" font-size="10" fill="${textMuted}" font-family="Inter,Segoe UI,Arial,sans-serif">${escapeXml(
        truncateText(n.sub, 28),
      )}</text>
    </g>`;
    })
    .join("\n    ");

  const safeTitle = escapeXml(truncateText(title, 60));
  const stamp = escapeXml(new Date().toLocaleString());

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${viewW}" height="${viewH}" viewBox="0 0 ${viewW} ${viewH}">
  <rect width="100%" height="100%" fill="${bg}" />
  <text x="${pad}" y="28" font-size="14" font-weight="700" fill="${textPrimary}" font-family="Inter,Segoe UI,Arial,sans-serif">REQly Flow Map — ${safeTitle}</text>
  <text x="${viewW - pad}" y="28" text-anchor="end" font-size="10.5" fill="${textMuted}" font-family="Inter,Segoe UI,Arial,sans-serif">${stamp}</text>
  <g transform="translate(${pad}, ${pad + 18})">
    ${edgeSvg}
    ${nodeSvg}
  </g>
</svg>`;
}

function slugifyFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "project-flow-map";
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadFlowSvg(svgString: string, projectName: string) {
  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  triggerDownload(blob, `${slugifyFilename(projectName)}-flow.svg`);
}

export async function downloadFlowPng(
  svgString: string,
  projectName: string,
  width: number,
  height: number,
): Promise<void> {
  const scale = Math.min(2, Math.max(1, 2400 / Math.max(600, width)));
  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not rasterize flow map snapshot."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("PNG export failed."))),
        "image/png",
      );
    });
    triggerDownload(pngBlob, `${slugifyFilename(projectName)}-flow.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
