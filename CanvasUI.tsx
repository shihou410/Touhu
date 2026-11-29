import React, {useCallback, useEffect, useRef} from 'react';
import {getConfig, THEME} from './constants';
import type {GuideAnchorState, RoundHudState} from './types';

export type ActiveCanvasModal =
  | 'NONE'
  | 'START'
  | 'PAUSE'
  | 'HOW_TO_PLAY'
  | 'GAME_OVER';

interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

function getSafeAreaInsets(): SafeAreaInsets {
  if (typeof document === 'undefined' || !document.documentElement) {
    return {top: 0, right: 0, bottom: 0, left: 0};
  }
  const cs = getComputedStyle(document.documentElement);
  const parse = (prop: string) => {
    const val = parseFloat(cs.getPropertyValue(prop));
    return Number.isFinite(val) ? val : 0;
  };
  return {
    top: parse('--sat'),
    right: parse('--sar'),
    bottom: parse('--sab'),
    left: parse('--sal'),
  };
}

function isShortLandscapeViewport(vw: number, vh: number): boolean {
  return vw > vh && vh < 520;
}

interface CanvasButtonRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
}

/** Shared helper to trace a rounded rectangle path. */
function traceRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** Rich-text segment wrapping helper so highlighted words render in distinct colors on Canvas. */
interface TextSegment {
  text: string;
  color?: string;
  bold?: boolean;
}

function measureRichTextHeight(
  ctx: CanvasRenderingContext2D,
  segments: TextSegment[],
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
): number {
  let lineW = 0;
  let lineCount = 1;
  for (const seg of segments) {
    ctx.font = `${seg.bold ? '700' : '500'} ${fontSize}px ${THEME.titleFontFamily}`;
    for (let i = 0; i < seg.text.length; i++) {
      const ch = seg.text[i];
      const cw = ctx.measureText(ch).width;
      if (lineW + cw > maxWidth && lineW > 0) {
        lineCount += 1;
        lineW = cw;
      } else {
        lineW += cw;
      }
    }
  }
  return lineCount * lineHeight;
}

function drawRichText(
  ctx: CanvasRenderingContext2D,
  segments: TextSegment[],
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
  defaultColor: string,
) {
  let curX = x;
  let curY = y;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (const seg of segments) {
    ctx.font = `${seg.bold ? '700' : '500'} ${fontSize}px ${THEME.titleFontFamily}`;
    ctx.fillStyle = seg.color ?? defaultColor;
    for (let i = 0; i < seg.text.length; i++) {
      const ch = seg.text[i];
      const cw = ctx.measureText(ch).width;
      if (curX - x + cw > maxWidth && curX > x) {
        curX = x;
        curY += lineHeight;
      }
      ctx.fillText(ch, curX, curY);
      curX += cw;
    }
  }
}

/** Crisp Canvas vector icons matching the classical theme. */
function drawCanvasIcon(
  ctx: CanvasRenderingContext2D,
  type:
    | 'play'
    | 'pause'
    | 'settings'
    | 'home'
    | 'info'
    | 'rotate'
    | 'volume_on'
    | 'volume_off',
  cx: number,
  cy: number,
  size: number,
  color: string,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.6, size * 0.12);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const r = size * 0.5;

  if (type === 'play') {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy - r * 0.72);
    ctx.lineTo(cx + r * 0.82, cy);
    ctx.lineTo(cx - r * 0.55, cy + r * 0.72);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'pause') {
    const bw = Math.max(2.5, r * 0.34);
    const bh = r * 1.18;
    traceRoundRect(ctx, cx - r * 0.55, cy - bh * 0.5, bw, bh, 1.2);
    ctx.fill();
    traceRoundRect(ctx, cx + r * 0.2, cy - bh * 0.5, bw, bh, 1.2);
    ctx.fill();
  } else if (type === 'settings') {
    const teeth = 8;
    const outerR = r * 0.92;
    const innerR = r * 0.64;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const ang = (i * Math.PI) / teeth;
      const rad = i % 2 === 0 ? outerR : innerR;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
    ctx.stroke();
  } else if (type === 'home') {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.82, cy - r * 0.05);
    ctx.lineTo(cx, cy - r * 0.78);
    ctx.lineTo(cx + r * 0.82, cy - r * 0.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.54, cy + r * 0.08);
    ctx.lineTo(cx - r * 0.54, cy + r * 0.74);
    ctx.lineTo(cx + r * 0.54, cy + r * 0.74);
    ctx.lineTo(cx + r * 0.54, cy + r * 0.08);
    ctx.stroke();
  } else if (type === 'info') {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.36, Math.max(1.2, r * 0.12), 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.08);
    ctx.lineTo(cx, cy + r * 0.44);
    ctx.stroke();
  } else if (type === 'rotate') {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, -Math.PI * 0.3, Math.PI * 1.35);
    ctx.stroke();
    const ax = cx + Math.cos(-Math.PI * 0.3) * r * 0.72;
    const ay = cy + Math.sin(-Math.PI * 0.3) * r * 0.72;
    ctx.beginPath();
    ctx.moveTo(ax - r * 0.34, ay - r * 0.1);
    ctx.lineTo(ax + r * 0.08, ay + r * 0.04);
    ctx.lineTo(ax - r * 0.02, ay - r * 0.42);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'volume_on' || type === 'volume_off') {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.78, cy - r * 0.28);
    ctx.lineTo(cx - r * 0.38, cy - r * 0.28);
    ctx.lineTo(cx + r * 0.05, cy - r * 0.65);
    ctx.lineTo(cx + r * 0.05, cy + r * 0.65);
    ctx.lineTo(cx - r * 0.38, cy + r * 0.28);
    ctx.lineTo(cx - r * 0.78, cy + r * 0.28);
    ctx.closePath();
    ctx.fill();
    if (type === 'volume_on') {
      ctx.beginPath();
      ctx.arc(cx + r * 0.12, cy, r * 0.42, -0.75, 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + r * 0.12, cy, r * 0.72, -0.75, 0.75);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.32, cy - r * 0.32);
      ctx.lineTo(cx + r * 0.84, cy + r * 0.32);
      ctx.moveTo(cx + r * 0.84, cy - r * 0.32);
      ctx.lineTo(cx + r * 0.32, cy + r * 0.32);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Draw classical corner gold fret brackets inside a card. */
function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len = 14,
  color = 'rgba(229, 190, 115, 0.65)',
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  const pad = 10;
  // Top-left
  ctx.beginPath();
  ctx.moveTo(x + pad, y + pad + len);
  ctx.lineTo(x + pad, y + pad);
  ctx.lineTo(x + pad + len, y + pad);
  // Top-right
  ctx.moveTo(x + w - pad - len, y + pad);
  ctx.lineTo(x + w - pad, y + pad);
  ctx.lineTo(x + w - pad, y + pad + len);
  // Bottom-left
  ctx.moveTo(x + pad, y + h - pad - len);
  ctx.lineTo(x + pad, y + h - pad);
  ctx.lineTo(x + pad + len, y + h - pad);
  // Bottom-right
  ctx.moveTo(x + w - pad - len, y + h - pad);
  ctx.lineTo(x + w - pad, y + h - pad);
  ctx.lineTo(x + w - pad, y + h - pad - len);
  ctx.stroke();
  ctx.restore();
}

interface DrawBtnOpts {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  variant: 'primary' | 'secondary' | 'ghost' | 'pill';
  icon?:
    | 'play'
    | 'pause'
    | 'settings'
    | 'home'
    | 'info'
    | 'rotate'
    | 'volume_on'
    | 'volume_off';
  hovered: boolean;
  pressed: boolean;
  focused: boolean;
  fontSize?: number;
}

function drawCanvasButton(
  ctx: CanvasRenderingContext2D,
  opts: DrawBtnOpts,
) {
  const {
    x,
    y: rawY,
    w,
    h,
    label,
    variant,
    icon,
    hovered,
    pressed,
    focused,
    fontSize = 17,
  } = opts;
  const y = pressed ? rawY + 1.5 : rawY;
  const radius = variant === 'pill' ? h * 0.5 : 12;

  ctx.save();
  if (variant === 'primary') {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, hovered ? '#df4b39' : '#cc3e2d');
    grad.addColorStop(1, hovered ? '#b83223' : '#9c2619');
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = hovered ? 14 : 8;
    ctx.shadowOffsetY = pressed ? 1 : 3;
    traceRoundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = focused ? 2.5 : 1.5;
    ctx.strokeStyle = focused ? '#ffe680' : 'rgba(245, 211, 136, 0.7)';
    ctx.stroke();
  } else if (variant === 'secondary') {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, hovered ? '#45332a' : '#33241e');
    grad.addColorStop(1, hovered ? '#34251e' : '#251a15');
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = pressed ? 1 : 2;
    traceRoundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = focused ? 2.5 : 1.25;
    ctx.strokeStyle = focused
      ? '#ffe680'
      : hovered
        ? 'rgba(212, 162, 76, 0.85)'
        : 'rgba(212, 162, 76, 0.5)';
    ctx.stroke();
  } else if (variant === 'pill') {
    traceRoundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = hovered ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.lineWidth = focused ? 2 : 1;
    ctx.strokeStyle = focused ? '#ffe680' : 'rgba(255,255,255,0.3)';
    ctx.stroke();
  } else {
    traceRoundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = hovered ? '#332520' : '#241a16';
    ctx.fill();
    ctx.lineWidth = focused ? 2.2 : 1;
    ctx.strokeStyle = focused ? '#ffe680' : '#6e5645';
    ctx.stroke();
  }

  // Subtle top bevel sheen
  if (variant !== 'pill') {
    traceRoundRect(ctx, x + 2, y + 1.5, w - 4, h * 0.42, Math.max(2, radius - 2));
    ctx.fillStyle = 'rgba(255, 245, 220, 0.08)';
    ctx.fill();
  }

  const textColor =
    variant === 'primary'
      ? '#fff8ea'
      : variant === 'secondary'
        ? '#edd08d'
        : variant === 'pill'
          ? '#ffffff'
          : '#c7b8a1';

  ctx.font = `700 ${fontSize}px ${THEME.titleFontFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const textW = ctx.measureText(label).width;
  const iconSize = icon ? Math.round(fontSize * 0.95) : 0;
  const gap = icon ? 8 : 0;
  const totalW = iconSize + gap + textW;
  const startX = x + (w - totalW) * 0.5;
  const midY = y + h * 0.5;

  if (icon) {
    drawCanvasIcon(ctx, icon, startX + iconSize * 0.5, midY, iconSize, textColor);
  }
  ctx.fillStyle = textColor;
  ctx.fillText(label, startX + iconSize + gap, midY + 0.5);
  ctx.restore();
}

function isDigitOrSignGap(ch: string, next: string): boolean {
  return (
    ((ch >= '0' && ch <= '9') || ch === '+' || ch === '×') &&
    next >= '0' &&
    next <= '9'
  );
}

function measureSpacedDigitsWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  digitGap: number,
): number {
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    w += ctx.measureText(text[i]).width;
    if (i < text.length - 1 && isDigitOrSignGap(text[i], text[i + 1])) {
      w += digitGap;
    }
  }
  return w;
}

function drawCenteredSpacedDigits(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  digitGap: number,
  mode: 'fill' | 'stroke',
) {
  const totalW = measureSpacedDigitsWidth(ctx, text, digitGap);
  let curX = centerX - totalW * 0.5;
  ctx.save();
  ctx.textAlign = 'left';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (mode === 'stroke') {
      ctx.strokeText(ch, curX, y);
    } else {
      ctx.fillText(ch, curX, y);
    }
    curX += ctx.measureText(ch).width;
    if (i < text.length - 1 && isDigitOrSignGap(ch, text[i + 1])) {
      curX += digitGap;
    }
  }
  ctx.restore();
}

// ============================================================================
// 0. CLASSICAL SCENE PRELOAD / LOADING OVERLAY (100% Canvas-rendered)
// ============================================================================

export function LoadingCanvas({
  visible,
  progress,
  statusText,
  title,
}: {
  visible: boolean;
  progress: number;
  statusText: string;
  title: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({progress, statusText, title});
  propsRef.current = {progress, statusText, title};

  const renderLoading = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    if (
      canvas.width !== Math.round(vw * dpr) ||
      canvas.height !== Math.round(vh * dpr)
    ) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    const {progress: pctRaw, statusText: msg, title: gameTitle} = propsRef.current;
    const pct = Math.max(0, Math.min(100, pctRaw));

    // Warm dark ink-lacquer atmospheric background
    const bgGrad = ctx.createRadialGradient(
      vw * 0.5,
      vh * 0.45,
      20,
      vw * 0.5,
      vh * 0.45,
      Math.max(vw, vh) * 0.72,
    );
    bgGrad.addColorStop(0, '#2a1d17');
    bgGrad.addColorStop(0.55, '#1a120e');
    bgGrad.addColorStop(1, '#100b09');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, vw, vh);

    const safe = getSafeAreaInsets();
    const isShortLand = isShortLandscapeViewport(vw, vh);

    // Subtle classical outer fret frame
    const framePadX = Math.max(vw < 520 || isShortLand ? 14 : 28, safe.left + 8, safe.right + 8);
    const framePadY = Math.max(vw < 520 || isShortLand ? 12 : 28, safe.top + 8, safe.bottom + 8);
    traceRoundRect(
      ctx,
      framePadX,
      framePadY,
      vw - framePadX * 2,
      vh - framePadY * 2,
      16,
    );
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = 'rgba(212, 162, 76, 0.28)';
    ctx.stroke();
    drawCornerBrackets(
      ctx,
      framePadX,
      framePadY,
      vw - framePadX * 2,
      vh - framePadY * 2,
      isShortLand ? 14 : 18,
      'rgba(229, 190, 115, 0.5)',
    );

    const centerX = vw * 0.5;
    const centerY = vh * (isShortLand ? 0.45 : 0.47);

    // Warm halo behind title
    const halo = ctx.createRadialGradient(
      centerX,
      centerY - (isShortLand ? 28 : 38),
      10,
      centerX,
      centerY - (isShortLand ? 28 : 38),
      isShortLand ? 150 : 190,
    );
    halo.addColorStop(0, 'rgba(212, 162, 76, 0.16)');
    halo.addColorStop(1, 'rgba(212, 162, 76, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(centerX - 200, centerY - 230, 400, 380);

    // Calligraphic Title
    const titleSize = isShortLand ? 48 : vw < 460 ? 54 : 68;
    const titleOffsetY = isShortLand ? 32 : 44;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${titleSize}px ${THEME.titleFontFamily}`;
    const titleGrad = ctx.createLinearGradient(
      0,
      centerY - titleOffsetY - titleSize * 0.5,
      0,
      centerY - titleOffsetY + titleSize * 0.5,
    );
    titleGrad.addColorStop(0, '#fff2b2');
    titleGrad.addColorStop(0.55, '#ecc060');
    titleGrad.addColorStop(1, '#c88c32');
    ctx.shadowColor = 'rgba(212, 162, 76, 0.36)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = titleGrad;
    ctx.fillText(gameTitle, centerX, centerY - titleOffsetY);
    ctx.restore();

    // Subtitle seal divider
    ctx.save();
    ctx.font = `600 ${isShortLand ? 14 : 16}px ${THEME.titleFontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(237, 208, 141, 0.84)';
    ctx.fillText('江南雅韵 · 景致载入', centerX, centerY + (isShortLand ? 8 : 10));
    ctx.restore();

    // Sleek gilded progress bar
    const barW = Math.min(320, vw - 72);
    const barH = isShortLand ? 8 : 10;
    const barX = Math.round(centerX - barW * 0.5);
    const barY = Math.round(centerY + (isShortLand ? 30 : 42));

    traceRoundRect(ctx, barX, barY, barW, barH, barH * 0.5);
    ctx.fillStyle = '#2d201a';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(212, 162, 76, 0.45)';
    ctx.stroke();

    const fillW = Math.max(pct > 0 ? barH : 0, (barW - 2) * (pct / 100));
    if (fillW > 0) {
      ctx.save();
      traceRoundRect(ctx, barX + 1, barY + 1, fillW, barH - 2, (barH - 2) * 0.5);
      const fillGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      fillGrad.addColorStop(0, '#b53425');
      fillGrad.addColorStop(0.55, '#d49a3a');
      fillGrad.addColorStop(1, '#ffe48f');
      ctx.shadowColor = 'rgba(245, 211, 136, 0.55)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = fillGrad;
      ctx.fill();
      ctx.restore();
    }

    // Status & percentage readout
    ctx.save();
    ctx.font = `500 16px ${THEME.titleFontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#dfd2bc';
    drawCenteredSpacedDigits(
      ctx,
      `${msg}  ${Math.round(pct)}%`,
      centerX,
      barY + 30,
      2.5,
      'fill',
    );
    ctx.restore();
  }, []);

  useEffect(() => {
    renderLoading();
  }, [visible, progress, statusText, title, renderLoading]);

  useEffect(() => {
    const onResize = () => renderLoading();
    window.addEventListener('resize', onResize);
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (fonts) {
      fonts.ready.then(renderLoading).catch(() => {});
      fonts.addEventListener?.('loadingdone', renderLoading);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      fonts?.removeEventListener?.('loadingdone', renderLoading);
    };
  }, [renderLoading]);

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-0 z-50 select-none transition-opacity duration-500 ${
        visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}>
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}

/** Draw a single classical pitch-pot feathered arrow (朱漆金羽箭) icon for tolerance / attempts HUD. */
function drawToleranceArrowIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  active: boolean,
) {
  const s = size * 0.55;
  ctx.save();
  ctx.translate(cx, cy);
  // Diagonal pitch-pot arrow tilt pointing toward top-right (matching launch direction)
  ctx.rotate(-Math.PI * 0.28);

  if (active) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 1.5;

    // 1. Fletching feathers at tail (-X)
    ctx.beginPath();
    ctx.moveTo(-s * 0.55, 0);
    ctx.lineTo(-s * 1.04, -s * 0.42);
    ctx.lineTo(-s * 0.84, 0);
    ctx.lineTo(-s * 1.04, s * 0.42);
    ctx.closePath();
    const featherGrad = ctx.createLinearGradient(-s, -s * 0.4, -s * 0.5, s * 0.4);
    featherGrad.addColorStop(0, '#fff7dc');
    featherGrad.addColorStop(1, '#ecc060');
    ctx.fillStyle = featherGrad;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3b1c10';
    ctx.stroke();

    // 2. Vermilion-lacquer arrow shaft
    traceRoundRect(ctx, -s * 0.72, -s * 0.14, s * 1.24, s * 0.28, s * 0.14);
    const shaftGrad = ctx.createLinearGradient(0, -s * 0.14, 0, s * 0.14);
    shaftGrad.addColorStop(0, '#ff775c');
    shaftGrad.addColorStop(0.55, '#d13624');
    shaftGrad.addColorStop(1, '#8f1b10');
    ctx.fillStyle = shaftGrad;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#3b1c10';
    ctx.stroke();

    // 3. Gold ferrule band before arrowhead
    ctx.fillStyle = '#ffe594';
    ctx.fillRect(s * 0.26, -s * 0.15, s * 0.16, s * 0.3);

    // 4. Gleaming bronze/gold arrowhead tip (+X)
    ctx.beginPath();
    ctx.moveTo(s * 1.12, 0);
    ctx.lineTo(s * 0.4, -s * 0.36);
    ctx.lineTo(s * 0.52, 0);
    ctx.lineTo(s * 0.4, s * 0.36);
    ctx.closePath();
    const tipGrad = ctx.createLinearGradient(s * 0.4, -s * 0.34, s * 1.1, s * 0.34);
    tipGrad.addColorStop(0, '#fff7cc');
    tipGrad.addColorStop(0.55, '#f2c663');
    tipGrad.addColorStop(1, '#c48124');
    ctx.fillStyle = tipGrad;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3b1c10';
    ctx.stroke();
  } else {
    // Spent arrow silhouette
    ctx.beginPath();
    ctx.moveTo(-s * 0.58, 0);
    ctx.lineTo(-s * 1.0, -s * 0.36);
    ctx.lineTo(-s * 0.82, 0);
    ctx.lineTo(-s * 1.0, s * 0.36);
    ctx.closePath();
    ctx.fillStyle = 'rgba(32, 22, 18, 0.42)';
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = 'rgba(229, 190, 115, 0.32)';
    ctx.stroke();

    traceRoundRect(ctx, -s * 0.72, -s * 0.12, s * 1.24, s * 0.24, s * 0.12);
    ctx.fillStyle = 'rgba(32, 22, 18, 0.42)';
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(s * 1.08, 0);
    ctx.lineTo(s * 0.42, -s * 0.32);
    ctx.lineTo(s * 0.52, 0);
    ctx.lineTo(s * 0.42, s * 0.32);
    ctx.closePath();
    ctx.fillStyle = 'rgba(32, 22, 18, 0.42)';
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// ============================================================================
// 1. FLOATING TRANSPARENT TOP HUD (5 Life Icons top-left, Calligraphic Score top-center, Settings top-right)
// ============================================================================

export function TopHudCanvas({
  score,
  roundHud,
  onOpenMenu,
}: {
  score: number;
  roundHud: RoundHudState;
  onOpenMenu: () => void;
}) {
  const hudCanvasRef = useRef<HTMLCanvasElement>(null);
  const settingsCanvasRef = useRef<HTMLCanvasElement>(null);
  const hoverMenuRef = useRef(false);
  const pressMenuRef = useRef(false);
  const displayScoreRef = useRef(score);
  const animFromRef = useRef(score);
  const animTargetRef = useRef(score);
  const animStartTimeRef = useRef(0);
  const animDurationRef = useRef(600);
  const scoreScaleRef = useRef(1);
  const scoreGlowRef = useRef(0);
  const animRafRef = useRef<number | null>(null);
  const propsRef = useRef({score, roundHud, onOpenMenu});
  propsRef.current = {score, roundHud, onOpenMenu};

  const renderHud = useCallback(() => {
    const hudCanvas = hudCanvasRef.current;
    const settingsCanvas = settingsCanvasRef.current;
    if (!hudCanvas || !settingsCanvas) return;
    const parent = hudCanvas.parentElement;
    if (!parent) return;

    const width = Math.max(300, parent.clientWidth);
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const safe = getSafeAreaInsets();
    const isShortLand = isShortLandscapeViewport(width, vh);
    const isCompact = width < 520 || isShortLand;
    const height = (isShortLand ? 84 : isCompact ? 104 : 124) + safe.top;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    if (
      hudCanvas.width !== Math.round(width * dpr) ||
      hudCanvas.height !== Math.round(height * dpr)
    ) {
      hudCanvas.width = Math.round(width * dpr);
      hudCanvas.height = Math.round(height * dpr);
      hudCanvas.style.width = `${width}px`;
      hudCanvas.style.height = `${height}px`;
    }

    const ctx = hudCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const {roundHud: hud} = propsRef.current;
    const curScore = Math.round(displayScoreRef.current);

    // Top-Right Settings Button geometry (padded from safe-area corner)
    const settingsW = isShortLand ? 78 : isCompact ? 80 : 88;
    const settingsH = isShortLand ? 42 : 48;
    const settingsRightPad = Math.max(12, safe.right + 10);
    const settingsTop = (isShortLand ? 8 : 10) + safe.top;
    const settingsX = width - settingsW - settingsRightPad;
    const hudMidY = settingsTop + settingsH * 0.5;

    settingsCanvas.style.top = `${settingsTop}px`;
    settingsCanvas.style.right = `${settingsRightPad}px`;

    // Render dedicated Settings button on its own pointer-events-auto canvas
    if (
      settingsCanvas.width !== Math.round(settingsW * dpr) ||
      settingsCanvas.height !== Math.round(settingsH * dpr)
    ) {
      settingsCanvas.width = Math.round(settingsW * dpr);
      settingsCanvas.height = Math.round(settingsH * dpr);
      settingsCanvas.style.width = `${settingsW}px`;
      settingsCanvas.style.height = `${settingsH}px`;
    }
    const sCtx = settingsCanvas.getContext('2d');
    if (sCtx) {
      sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sCtx.clearRect(0, 0, settingsW, settingsH);
      const hover = hoverMenuRef.current;
      const press = pressMenuRef.current;
      const btnY = press ? 2.5 : 1;
      const btnH = settingsH - 4;

      sCtx.save();
      sCtx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      sCtx.shadowBlur = 8;
      sCtx.shadowOffsetY = 2;
      traceRoundRect(sCtx, 1, btnY, settingsW - 2, btnH, btnH * 0.5);
      sCtx.fillStyle = hover
        ? 'rgba(34, 24, 19, 0.88)'
        : 'rgba(22, 16, 13, 0.72)';
      sCtx.fill();
      sCtx.shadowColor = 'transparent';
      sCtx.lineWidth = 1.4;
      sCtx.strokeStyle = hover
        ? 'rgba(245, 211, 136, 0.9)'
        : 'rgba(229, 190, 115, 0.65)';
      sCtx.stroke();

      const label = '设置';
      const fontSize = isCompact ? 15 : 16;
      sCtx.font = `700 ${fontSize}px ${THEME.titleFontFamily}`;
      const labelW = sCtx.measureText(label).width;
      const iconSize = 15;
      const gap = 6;
      const totalW = iconSize + gap + labelW;
      const startX = (settingsW - totalW) * 0.5;
      const midY = btnY + btnH * 0.5;
      drawCanvasIcon(
        sCtx,
        'settings',
        startX + iconSize * 0.5,
        midY,
        iconSize,
        '#f5d388',
      );
      sCtx.fillStyle = '#fff5dc';
      sCtx.textAlign = 'left';
      sCtx.textBaseline = 'middle';
      sCtx.fillText(label, startX + iconSize + gap, midY + 0.5);
      sCtx.restore();
    }

    // 1. Top-Left Tolerance (容错) — 5 crisp pitch-pot arrow icons, zero text/capsule box
    const iconCount = Math.max(1, hud.maxLives);
    const iconSize = isCompact ? 20 : 26;
    const iconStep = isShortLand ? 22 : isCompact ? 20 : 27;
    const livesStartX = Math.max(isCompact ? 20 : 30, safe.left + 18);
    for (let i = 0; i < iconCount; i++) {
      drawToleranceArrowIcon(
        ctx,
        livesStartX + i * iconStep,
        hudMidY,
        iconSize,
        i < hud.lives,
      );
    }
    const livesRight = livesStartX + (iconCount - 1) * iconStep + iconSize * 0.5;

    // 2. Top-Center Score ("分数" stacked above larger number with extra vertical spacing, same calligraphic font as Main Title)
    const scoreLabel = '分数';
    const scoreValue = String(curScore);
    const scoreLabelSize = isShortLand ? 18 : isCompact ? 21 : 25;
    const scoreNumSize = isShortLand ? 40 : isCompact ? 50 : 62;
    const scoreDigitGap = isShortLand ? 5 : isCompact ? 6 : 8;
    const labelY = safe.top + (isShortLand ? 15 : isCompact ? 20 : 23);
    const numY = safe.top + (isShortLand ? 48 : isCompact ? 64 : 76);

    ctx.save();
    ctx.font = `900 ${scoreLabelSize}px ${THEME.titleFontFamily}`;
    const scoreLabelW = ctx.measureText(scoreLabel).width;
    ctx.font = `900 ${scoreNumSize}px ${THEME.titleFontFamily}`;
    const scoreNumW = measureSpacedDigitsWidth(ctx, scoreValue, scoreDigitGap);
    const scoreBlockW = Math.max(scoreLabelW, scoreNumW);

    const minCenterX = livesRight + 12 + scoreBlockW * 0.5;
    const maxCenterX = settingsX - 12 - scoreBlockW * 0.5;
    const scoreCenterX =
      minCenterX <= maxCenterX
        ? Math.max(minCenterX, Math.min(maxCenterX, width * 0.5))
        : (livesRight + settingsX) * 0.5;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    // Top line: 分数 (Main Title font + calligraphy outline & gold gradient)
    ctx.font = `900 ${scoreLabelSize}px ${THEME.titleFontFamily}`;
    ctx.lineWidth = isCompact ? 3.5 : 4.2;
    ctx.strokeStyle = '#3b1c10';
    ctx.strokeText(scoreLabel, scoreCenterX, labelY);

    const labelGrad = ctx.createLinearGradient(
      0,
      labelY - scoreLabelSize * 0.45,
      0,
      labelY + scoreLabelSize * 0.45,
    );
    labelGrad.addColorStop(0, '#fff7cc');
    labelGrad.addColorStop(0.55, '#f2c663');
    labelGrad.addColorStop(1, '#ce8c2a');
    ctx.fillStyle = labelGrad;
    ctx.fillText(scoreLabel, scoreCenterX, labelY);

    // Bottom line: Score Number (Larger size + clear digit spacing + smooth count-up pulse)
    const pulseScale = scoreScaleRef.current;
    const glowAmt = scoreGlowRef.current;
    ctx.save();
    ctx.translate(scoreCenterX, numY);
    ctx.scale(pulseScale, pulseScale);
    ctx.font = `900 ${scoreNumSize}px ${THEME.titleFontFamily}`;
    ctx.lineWidth = isCompact ? 5 : 6;
    ctx.strokeStyle = '#3b1c10';
    if (glowAmt > 0.01) {
      ctx.shadowColor = `rgba(255, 214, 102, ${(0.55 * glowAmt).toFixed(3)})`;
      ctx.shadowBlur = 14 * glowAmt;
    }
    drawCenteredSpacedDigits(
      ctx,
      scoreValue,
      0,
      0,
      scoreDigitGap,
      'stroke',
    );
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;

    const numGrad = ctx.createLinearGradient(
      0,
      -scoreNumSize * 0.45,
      0,
      scoreNumSize * 0.45,
    );
    numGrad.addColorStop(0, '#fff7cc');
    numGrad.addColorStop(0.55, '#f2c663');
    numGrad.addColorStop(1, '#ce8c2a');
    ctx.fillStyle = numGrad;
    drawCenteredSpacedDigits(
      ctx,
      scoreValue,
      0,
      0,
      scoreDigitGap,
      'fill',
    );
    ctx.restore();
    ctx.restore();
  }, []);

  // Smooth ease-out roll-up animation whenever score increases
  useEffect(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }

    if (score <= displayScoreRef.current) {
      displayScoreRef.current = score;
      animFromRef.current = score;
      animTargetRef.current = score;
      scoreScaleRef.current = 1;
      scoreGlowRef.current = 0;
      renderHud();
      return;
    }

    const fromVal = displayScoreRef.current;
    const diff = score - fromVal;
    animFromRef.current = fromVal;
    animTargetRef.current = score;
    animStartTimeRef.current = performance.now();
    animDurationRef.current = Math.max(480, Math.min(920, 400 + Math.sqrt(diff) * 18));

    const step = (now: number) => {
      const elapsed = now - animStartTimeRef.current;
      const t = Math.min(1, Math.max(0, elapsed / animDurationRef.current));
      // Smooth ease-out quintic so numbers glide swiftly at first and settle silkily
      const eased = 1 - Math.pow(1 - t, 4);
      displayScoreRef.current =
        animFromRef.current + (animTargetRef.current - animFromRef.current) * eased;
      const wave = Math.sin(t * Math.PI);
      scoreScaleRef.current = 1 + wave * 0.09;
      scoreGlowRef.current = wave;
      renderHud();

      if (t < 1) {
        animRafRef.current = requestAnimationFrame(step);
      } else {
        displayScoreRef.current = animTargetRef.current;
        scoreScaleRef.current = 1;
        scoreGlowRef.current = 0;
        animRafRef.current = null;
        renderHud();
      }
    };

    animRafRef.current = requestAnimationFrame(step);
    return () => {
      if (animRafRef.current !== null) {
        cancelAnimationFrame(animRafRef.current);
        animRafRef.current = null;
      }
    };
  }, [score, renderHud]);

  useEffect(() => {
    renderHud();
  }, [roundHud, renderHud]);

  useEffect(() => {
    const onResize = () => renderHud();
    window.addEventListener('resize', onResize);
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (fonts) {
      fonts.ready.then(renderHud).catch(() => {});
      fonts.addEventListener?.('loadingdone', renderHud);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      fonts?.removeEventListener?.('loadingdone', renderHud);
    };
  }, [renderHud]);

  return (
    <div className="absolute top-0 left-0 right-0 z-30 pointer-events-none select-none leading-none">
      {/* Transparent floating Score & Lives display (never blocks dragging/aiming) */}
      <canvas ref={hudCanvasRef} className="block w-full pointer-events-none" />

      {/* Exclusive Top-Right Settings Button */}
      <canvas
        ref={settingsCanvasRef}
        aria-label="设置"
        role="button"
        tabIndex={0}
        className="absolute top-[10px] right-[12px] pointer-events-auto touch-manipulation cursor-pointer"
        onPointerEnter={() => {
          hoverMenuRef.current = true;
          renderHud();
        }}
        onPointerLeave={() => {
          hoverMenuRef.current = false;
          pressMenuRef.current = false;
          renderHud();
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          pressMenuRef.current = true;
          renderHud();
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          const wasPressed = pressMenuRef.current;
          pressMenuRef.current = false;
          renderHud();
          if (wasPressed) {
            propsRef.current.onOpenMenu();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            propsRef.current.onOpenMenu();
          }
        }}
      />
    </div>
  );
}

// ============================================================================
// 2. BOTTOM CONTROL HINT (100% Canvas-rendered, pointer-events-none)
// ============================================================================

export function ControlHintCanvas({
  visible,
  isMobile,
}: {
  visible: boolean;
  isMobile: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const renderHint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible) return;
    const parent = canvas.parentElement;
    const viewW = parent ? parent.clientWidth : window.innerWidth;
    const text = isMobile
      ? '单指按住屏幕向左下拉动蓄力，松手弹射入壶'
      : '按住鼠标向左下方拉弦蓄力，松开弹出羽箭入壶';

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const fontSize = viewW < 460 ? 13 : 14;
    ctx.font = `600 ${fontSize}px ${THEME.titleFontFamily}`;
    const textW = ctx.measureText(text).width;
    const w = Math.min(viewW - 24, Math.ceil(textW + 34));
    const h = 32;

    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    traceRoundRect(ctx, 1, 1, w - 2, h - 2, (h - 2) * 0.5);
    ctx.fillStyle = 'rgba(24, 17, 14, 0.82)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(212, 162, 76, 0.55)';
    ctx.stroke();

    ctx.font = `600 ${fontSize}px ${THEME.titleFontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(247, 240, 224, 0.95)';
    ctx.fillText(text, w * 0.5, h * 0.5 + 0.5, w - 20);
  }, [visible, isMobile]);

  useEffect(() => {
    renderHint();
    window.addEventListener('resize', renderHint);
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(renderHint).catch(() => {});
    }
    return () => window.removeEventListener('resize', renderHint);
  }, [renderHint]);

  if (!visible) return null;

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-none z-10">
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}

// ============================================================================
// 2.5 ANIMATED SLINGSHOT DRAG GUIDING HAND (100% Canvas-rendered, pointer-events-none)
// ============================================================================

/** Draw a crisp, friendly pointing hand icon whose index fingertip sits near (tipX, tipY). */
function drawGuidingHandVector(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  scale: number,
  pressed: boolean,
) {
  ctx.save();
  ctx.translate(tipX, tipY);
  // Natural diagonal pointing posture matching a right hand dragging toward bottom-left
  ctx.rotate(-0.32);
  ctx.scale(scale, scale);

  // Soft drop shadow
  ctx.shadowColor = 'rgba(20, 10, 6, 0.48)';
  ctx.shadowBlur = pressed ? 6 : 12;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = pressed ? 3 : 7;

  // Hand silhouette (fingertip at (0, 0), palm & tucked fingers below-right)
  ctx.beginPath();
  // Index finger left side down from fingertip (0, 0)
  ctx.moveTo(-4.5, 2);
  ctx.lineTo(-4.5, 19);
  // Thumb jutting left-down
  ctx.quadraticCurveTo(-13, 15, -15.5, 21.5);
  ctx.quadraticCurveTo(-17, 26.5, -11.5, 30.5);
  ctx.lineTo(-5, 36.5);
  // Palm bottom curve into wrist cuff
  ctx.quadraticCurveTo(-2, 41, 1.5, 42.5);
  ctx.lineTo(18.5, 42.5);
  // Right outer palm & pinky
  ctx.quadraticCurveTo(23.5, 36, 23.5, 25.5);
  ctx.lineTo(23.5, 18.5);
  ctx.quadraticCurveTo(23.5, 13.5, 18.5, 13.5);
  ctx.quadraticCurveTo(17.5, 11.5, 13, 11.5);
  ctx.quadraticCurveTo(11, 9.5, 6.5, 10.5);
  // Index finger right side up to fingertip
  ctx.lineTo(4.5, 2);
  ctx.quadraticCurveTo(4.2, -3.2, 0, -3.2);
  ctx.quadraticCurveTo(-4.2, -3.2, -4.5, 2);
  ctx.closePath();

  const handGrad = ctx.createLinearGradient(-12, 0, 22, 42);
  handGrad.addColorStop(0, '#fffdf5');
  handGrad.addColorStop(0.6, '#fff1d6');
  handGrad.addColorStop(1, '#f3d7a6');
  ctx.fillStyle = handGrad;
  ctx.fill();

  // Crisp dark lacquer outline
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#3b1c10';
  ctx.stroke();

  // Subtle folded finger creases on middle / ring / pinky fingers
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(110, 62, 34, 0.55)';
  ctx.beginPath();
  ctx.moveTo(6.5, 12.5);
  ctx.lineTo(6.5, 20);
  ctx.moveTo(12.5, 13.5);
  ctx.lineTo(12.5, 21.5);
  ctx.moveTo(18, 15.5);
  ctx.lineTo(18, 22.5);
  ctx.stroke();

  // Fingernail highlight
  ctx.beginPath();
  ctx.ellipse(0, 1.5, 2.3, 2.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fill();

  // Classical cinnabar & gold cuff band at wrist
  traceRoundRect(ctx, 0.5, 40.5, 19, 6.5, 3);
  ctx.fillStyle = '#c83828';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#3b1c10';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(3, 43.7);
  ctx.lineTo(17, 43.7);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = '#f5d388';
  ctx.stroke();

  ctx.restore();
}

export function DragGuideHandCanvas({
  visible,
  anchorRef,
}: {
  visible: boolean;
  anchorRef: React.MutableRefObject<GuideAnchorState>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!visible || !canvas) {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    startTimeRef.current = performance.now();
    let rafId: number | null = null;
    const cycleMs = 2200;

    const tick = (now: number) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      if (
        canvas.width !== Math.round(vw * dpr) ||
        canvas.height !== Math.round(vh * dpr)
      ) {
        canvas.width = Math.round(vw * dpr);
        canvas.height = Math.round(vh * dpr);
        canvas.style.width = `${vw}px`;
        canvas.style.height = `${vh}px`;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      const anchor = anchorRef.current;
      const elapsed = now - startTimeRef.current;
      // Wait briefly while camera glides into side view, then fade in smoothly
      const introFade = Math.max(0, Math.min(1, (elapsed - 320) / 380));
      if (introFade > 0.01 && anchor.ready) {
        const safe = getSafeAreaInsets();
        const isShortLand = isShortLandscapeViewport(vw, vh);
        const isCompact = vw < 520 || isShortLand;
        const padX = Math.max(isCompact ? 46 : 64, safe.left + 32, safe.right + 32);
        const minY = safe.top + (isShortLand ? 88 : isCompact ? 118 : 134);
        const maxY = vh - Math.max(isShortLand ? 44 : isCompact ? 76 : 68, safe.bottom + 28);

        const sx = Math.max(padX, Math.min(vw - padX, anchor.startX));
        const sy = Math.max(minY, Math.min(maxY - 36, anchor.startY));

        let dx = anchor.endX - sx;
        let dy = anchor.endY - sy;
        // Guarantee a clear, readable down-left drag stroke on any screen size
        const minDragLen = isCompact ? 68 : 92;
        const dragLen = Math.hypot(dx, dy);
        if (dragLen < minDragLen) {
          const ux = dragLen > 1 ? dx / dragLen : -0.82;
          const uy = dragLen > 1 ? dy / dragLen : 0.57;
          dx = ux * minDragLen;
          dy = uy * minDragLen;
        }
        const ex = Math.max(28, Math.min(vw - padX, sx + dx));
        const ey = Math.max(sy + 26, Math.min(maxY, sy + dy));

        const phase = ((elapsed - 320) % cycleMs) / cycleMs;
        // Cycle:
        // 0.00 - 0.16: fade in & hover down to press
        // 0.16 - 0.24: press pulse at slingshot anchor
        // 0.24 - 0.68: smooth ease-in-out drag down-left
        // 0.68 - 0.84: brief hold at full pull then release burst
        // 0.84 - 1.00: fade out smoothly
        let cycleAlpha = 1;
        if (phase < 0.12) {
          cycleAlpha = phase / 0.12;
        } else if (phase > 0.84) {
          cycleAlpha = Math.max(0, 1 - (phase - 0.84) / 0.16);
        }

        let dragT = 0;
        if (phase >= 0.24 && phase <= 0.68) {
          const u = (phase - 0.24) / (0.68 - 0.24);
          dragT = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        } else if (phase > 0.68) {
          dragT = 1;
        }

        const isPressed = phase >= 0.15 && phase <= 0.78;
        const liftOff =
          phase > 0.78 ? Math.min(1, (phase - 0.78) / 0.12) * 10 : 0;
        const hx = sx + (ex - sx) * dragT;
        const hy = sy + (ey - sy) * dragT - liftOff;
        const alpha = introFade * cycleAlpha;

        ctx.save();
        ctx.globalAlpha = alpha;

        // 1. Subtle dashed pull-back trajectory path from anchor toward current pull point
        const lineEndX = sx + (ex - sx) * Math.max(0.18, dragT);
        const lineEndY = sy + (ey - sy) * Math.max(0.18, dragT);
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([7, 6]);
        ctx.moveTo(sx, sy);
        ctx.lineTo(lineEndX, lineEndY);
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255, 224, 128, 0.82)';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 4;
        ctx.stroke();

        // Small directional arrowhead at end of guide path
        const ang = Math.atan2(ey - sy, ex - sx);
        const arrowSize = 9;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(
          ex - Math.cos(ang - 0.52) * arrowSize,
          ey - Math.sin(ang - 0.52) * arrowSize,
        );
        ctx.moveTo(ex, ey);
        ctx.lineTo(
          ex - Math.cos(ang + 0.52) * arrowSize,
          ey - Math.sin(ang + 0.52) * arrowSize,
        );
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = 'rgba(255, 224, 128, 0.75)';
        ctx.stroke();
        ctx.restore();

        // 2. Touch press ripple at start & under fingertip during drag
        if (phase >= 0.12 && phase <= 0.42) {
          const rProg = (phase - 0.12) / 0.3;
          ctx.beginPath();
          ctx.arc(sx, sy, 8 + rProg * 20, 0, Math.PI * 2);
          ctx.lineWidth = 2.2;
          ctx.strokeStyle = `rgba(255, 230, 138, ${(1 - rProg) * 0.85})`;
          ctx.stroke();
        }
        if (isPressed) {
          ctx.beginPath();
          ctx.arc(hx, hy, 9, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 226, 130, 0.34)';
          ctx.fill();
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = 'rgba(255, 236, 168, 0.8)';
          ctx.stroke();
        }

        // Release pop ring
        if (phase > 0.78 && phase <= 0.94) {
          const relProg = (phase - 0.78) / 0.16;
          ctx.beginPath();
          ctx.arc(ex, ey, 10 + relProg * 24, 0, Math.PI * 2);
          ctx.lineWidth = 2.2;
          ctx.strokeStyle = `rgba(110, 231, 183, ${(1 - relProg) * 0.85})`;
          ctx.stroke();
        }

        // 3. Calligraphic guiding hand icon
        const handScale = (isCompact ? 1.02 : 1.16) * (isPressed ? 0.92 : 1.0);
        drawGuidingHandVector(ctx, hx, hy, handScale, isPressed);

        // 4. Concise floating label cleanly beneath the drag arc
        const label = '按住向后下拉弦';
        const labelSize = isCompact ? 18 : 20;
        const labelX = Math.max(82, Math.min(vw - 82, (sx + ex) * 0.5 + 8));
        const labelY = Math.min(vh - 26, Math.max(sy, ey) + 58);

        ctx.save();
        ctx.font = `700 ${labelSize}px ${THEME.titleFontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#3b1c10';
        ctx.strokeText(label, labelX, labelY);
        ctx.fillStyle = '#fff3c4';
        ctx.fillText(label, labelX, labelY);
        ctx.restore();

        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [visible, anchorRef]);

  if (!visible) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-20"
    />
  );
}

// ============================================================================
// 3. FULL-SCREEN MODAL OVERLAYS (START / PAUSE / HOW TO PLAY / GAME OVER)
// ============================================================================

export interface OverlayCanvasProps {
  modal: ActiveCanvasModal;
  title: string;
  wave: number;
  hits: number;
  score: number;
  maxLives: number;
  mainPotScore: number;
  earPotScore: number;
  isSfxMuted: boolean;
  isMusicMuted: boolean;
  onStartGame: () => void;
  onOpenHowToPlay: () => void;
  onCloseHowToPlay: () => void;
  onResumeGame: () => void;
  onToggleSfx: () => void;
  onToggleMusic: () => void;
  onReplayWave: () => void;
  onQuitToMenu: () => void;
  onResetGame: () => void;
  onOpenLeaderboard?: () => void;
  onShareGame?: () => void;
}

export function OverlayCanvas(props: OverlayCanvasProps) {
  const {modal} = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const buttonsRef = useRef<CanvasButtonRect[]>([]);
  const hoverIdRef = useRef<string | null>(null);
  const pressIdRef = useRef<string | null>(null);
  const focusIdxRef = useRef<number>(0);
  const scrollYRef = useRef<number>(0);
  const maxScrollRef = useRef<number>(0);
  const touchDragRef = useRef<{active: boolean; startY: number; startScroll: number; moved: boolean}>({
    active: false,
    startY: 0,
    startScroll: 0,
    moved: false,
  });

  const propsRef = useRef(props);
  propsRef.current = props;

  // Reset scroll & focus index whenever modal switches
  useEffect(() => {
    scrollYRef.current = 0;
    focusIdxRef.current = modal === 'PAUSE' ? 2 : 0;
    hoverIdRef.current = null;
    pressIdRef.current = null;
  }, [modal]);

  const drawOverlay = useCallback(() => {
    const canvas = canvasRef.current;
    const p = propsRef.current;
    if (!canvas || p.modal === 'NONE') return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    if (
      canvas.width !== Math.round(vw * dpr) ||
      canvas.height !== Math.round(vh * dpr)
    ) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    // 1. Backdrop tint (START keeps the live 3D courtyard 100% open with zero black overlay/vignette)
    if (p.modal !== 'START') {
      ctx.fillStyle =
        p.modal === 'GAME_OVER'
          ? 'rgba(58, 13, 10, 0.78)'
          : p.modal === 'HOW_TO_PLAY'
            ? 'rgba(8, 6, 5, 0.88)'
            : 'rgba(12, 9, 7, 0.72)';
      ctx.fillRect(0, 0, vw, vh);
    }

    const safe = getSafeAreaInsets();
    const isShortLand = isShortLandscapeViewport(vw, vh);
    const maxSafeW = vw - safe.left - safe.right - 28;
    const cardW = isShortLand
      ? Math.min(p.modal === 'HOW_TO_PLAY' ? 580 : 480, maxSafeW)
      : Math.min(440, maxSafeW);
    const padX = vw < 400 || isShortLand ? 18 : 26;
    const innerW = cardW - padX * 2;
    const buttons: CanvasButtonRect[] = [];

    if (p.modal === 'START') {
      const centerX = vw * 0.5;
      const isCompact = vw < 520 || isShortLand;
      const titleY = isShortLand
        ? Math.round(Math.max(safe.top + 42, vh * 0.14))
        : Math.round(Math.max(72, Math.min(vh * 0.16, 148)));

      // Calligraphic Main Title (庭院投壶) — crisp outline directly on the 3D scene with no black backdrop
      const titleSize = isShortLand ? Math.min(54, Math.round(vh * 0.145)) : isCompact ? 58 : 78;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.font = `900 ${titleSize}px ${THEME.titleFontFamily}`;

      ctx.lineWidth = isCompact ? 5.5 : 7;
      ctx.strokeStyle = '#3b1c10';
      ctx.strokeText(p.title, centerX, titleY);

      const titleGrad = ctx.createLinearGradient(
        0,
        titleY - titleSize * 0.45,
        0,
        titleY + titleSize * 0.45,
      );
      titleGrad.addColorStop(0, '#fff7cc');
      titleGrad.addColorStop(0.55, '#f2c663');
      titleGrad.addColorStop(1, '#ce8c2a');
      ctx.fillStyle = titleGrad;
      ctx.fillText(p.title, centerX, titleY);
      ctx.restore();

      // Primary "开始游戏" button placed cleanly near the bottom
      const btnW = Math.min(isShortLand ? 204 : 236, vw - 64);
      const btnH = isShortLand ? 46 : 56;
      const subBtnH = isShortLand ? 34 : 38;
      const subGap = 10;
      const hasSubActions = Boolean(p.onOpenLeaderboard || p.onShareGame);
      const extraSubSpace = hasSubActions ? subBtnH + subGap : 0;
      const btnX = Math.round(centerX - btnW * 0.5);
      const bottomMargin = Math.max(isShortLand ? 16 : isCompact ? 34 : 44, safe.bottom + 14);
      const btnY = Math.round(
        Math.max(titleY + (isShortLand ? 56 : 78), vh - btnH - extraSubSpace - bottomMargin),
      );

      const startBtn: CanvasButtonRect = {
        id: 'start_play',
        x: btnX,
        y: btnY,
        w: btnW,
        h: btnH,
        onClick: p.onStartGame,
      };
      buttons.push(startBtn);
      maxScrollRef.current = 0;

      drawCanvasButton(ctx, {
        ...startBtn,
        label: '开始游戏',
        variant: 'primary',
        icon: 'play',
        hovered: hoverIdRef.current === startBtn.id,
        pressed: pressIdRef.current === startBtn.id,
        focused: focusIdxRef.current === 0,
        fontSize: isShortLand ? 18 : 21,
      });

      if (hasSubActions) {
        const subRowY = btnY + btnH + subGap;
        const subHalfW = Math.floor((btnW - subGap) * 0.5);
        if (p.onOpenLeaderboard && p.onShareGame) {
          const rankBtn: CanvasButtonRect = {
            id: 'start_rank',
            x: btnX,
            y: subRowY,
            w: subHalfW,
            h: subBtnH,
            onClick: p.onOpenLeaderboard,
          };
          const shareBtn: CanvasButtonRect = {
            id: 'start_share',
            x: btnX + subHalfW + subGap,
            y: subRowY,
            w: btnW - subHalfW - subGap,
            h: subBtnH,
            onClick: p.onShareGame,
          };
          buttons.push(rankBtn, shareBtn);
          drawCanvasButton(ctx, {
            ...rankBtn,
            label: '排行榜',
            variant: 'pill',
            hovered: hoverIdRef.current === rankBtn.id,
            pressed: pressIdRef.current === rankBtn.id,
            focused: focusIdxRef.current === 1,
            fontSize: isShortLand ? 13 : 14,
          });
          drawCanvasButton(ctx, {
            ...shareBtn,
            label: '分享好友',
            variant: 'pill',
            hovered: hoverIdRef.current === shareBtn.id,
            pressed: pressIdRef.current === shareBtn.id,
            focused: focusIdxRef.current === 2,
            fontSize: isShortLand ? 13 : 14,
          });
        }
      }
    } else if (p.modal === 'PAUSE') {
      const cardH = isShortLand ? 214 : 342;
      const cx = Math.round((vw - cardW) * 0.5);
      const cy = Math.max(safe.top + 10, Math.round((vh - cardH) * 0.5));

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      traceRoundRect(ctx, cx, cy, cardW, cardH, 18);
      ctx.fillStyle = '#1f1713';
      ctx.fill();
      ctx.restore();

      traceRoundRect(ctx, cx, cy, cardW, cardH, 18);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#d4a24c';
      ctx.stroke();
      drawCornerBrackets(ctx, cx, cy, cardW, cardH, 14);

      ctx.font = `900 ${isShortLand ? 28 : 38}px ${THEME.titleFontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e8bf68';
      ctx.fillText('设置', cx + cardW * 0.5, cy + (isShortLand ? 32 : 44));

      const bx = cx + padX;
      let by = cy + (isShortLand ? 62 : 84);
      const rowH = isShortLand ? 46 : 50;

      const drawToggleRow = (
        id: string,
        label: string,
        isOn: boolean,
        rowX: number,
        rowY: number,
        rowW: number,
        focused: boolean,
      ) => {
        const hovered = hoverIdRef.current === id;
        const pressed = pressIdRef.current === id;
        const y = pressed ? rowY + 1.5 : rowY;

        ctx.save();
        traceRoundRect(ctx, rowX, y, rowW, rowH, 12);
        ctx.fillStyle = hovered ? '#362720' : '#2a1e19';
        ctx.fill();
        ctx.lineWidth = focused ? 2.2 : 1.25;
        ctx.strokeStyle = focused
          ? '#ffe680'
          : hovered
            ? 'rgba(212, 162, 76, 0.85)'
            : 'rgba(212, 162, 76, 0.45)';
        ctx.stroke();

        // Left icon + label
        const compactRow = rowW < 230;
        drawCanvasIcon(
          ctx,
          isOn ? 'volume_on' : 'volume_off',
          rowX + (compactRow ? 18 : 24),
          y + rowH * 0.5,
          compactRow ? 16 : 18,
          isOn ? '#edd08d' : '#9c8b76',
        );
        ctx.font = `700 ${compactRow ? 16 : 19}px ${THEME.titleFontFamily}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f5ead6';
        ctx.fillText(label, rowX + (compactRow ? 34 : 44), y + rowH * 0.5 + 0.5);

        // Right pill switch track + thumb + status text
        const swW = compactRow ? 56 : 64;
        const swH = compactRow ? 26 : 30;
        const swX = rowX + rowW - swW - (compactRow ? 10 : 14);
        const swY = y + (rowH - swH) * 0.5;
        traceRoundRect(ctx, swX, swY, swW, swH, swH * 0.5);
        ctx.fillStyle = isOn ? '#159c6b' : '#4a3b34';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = isOn
          ? 'rgba(110, 231, 183, 0.8)'
          : 'rgba(255, 255, 255, 0.2)';
        ctx.stroke();

        ctx.font = `700 ${compactRow ? 12.5 : 14}px ${THEME.titleFontFamily}`;
        ctx.fillStyle = isOn ? '#ecfdf5' : '#cfc2b2';
        ctx.textAlign = 'center';
        ctx.fillText(
          isOn ? '开' : '关',
          isOn ? swX + (compactRow ? 17 : 20) : swX + swW - (compactRow ? 17 : 20),
          swY + swH * 0.5 + 0.5,
        );

        const knobR = compactRow ? 9.5 : 11;
        const knobX = isOn ? swX + swW - (compactRow ? 13 : 15) : swX + (compactRow ? 13 : 15);
        ctx.beginPath();
        ctx.arc(knobX, swY + swH * 0.5, knobR, 0, Math.PI * 2);
        ctx.fillStyle = '#fff8ea';
        ctx.fill();
        ctx.restore();
      };

      const colGap = 12;
      const halfW = Math.floor((innerW - colGap) * 0.5);

      const musicBtn: CanvasButtonRect = isShortLand
        ? {
            id: 'pause_music',
            x: bx,
            y: by,
            w: halfW,
            h: rowH,
            onClick: p.onToggleMusic,
          }
        : {
            id: 'pause_music',
            x: bx,
            y: by,
            w: innerW,
            h: rowH,
            onClick: p.onToggleMusic,
          };

      const sfxBtn: CanvasButtonRect = isShortLand
        ? {
            id: 'pause_sfx',
            x: bx + halfW + colGap,
            y: by,
            w: innerW - halfW - colGap,
            h: rowH,
            onClick: p.onToggleSfx,
          }
        : {
            id: 'pause_sfx',
            x: bx,
            y: by + 60,
            w: innerW,
            h: rowH,
            onClick: p.onToggleSfx,
          };

      by += isShortLand ? rowH + 14 : 126;

      const resumeBtn: CanvasButtonRect = isShortLand
        ? {
            id: 'pause_resume',
            x: bx,
            y: by,
            w: halfW,
            h: 46,
            onClick: p.onResumeGame,
          }
        : {
            id: 'pause_resume',
            x: bx,
            y: by,
            w: innerW,
            h: 50,
            onClick: p.onResumeGame,
          };

      const quitBtn: CanvasButtonRect = isShortLand
        ? {
            id: 'pause_quit',
            x: bx + halfW + colGap,
            y: by,
            w: innerW - halfW - colGap,
            h: 46,
            onClick: p.onQuitToMenu,
          }
        : {
            id: 'pause_quit',
            x: bx,
            y: by + 60,
            w: innerW,
            h: 48,
            onClick: p.onQuitToMenu,
          };

      buttons.push(musicBtn, sfxBtn, resumeBtn, quitBtn);
      maxScrollRef.current = 0;

      drawToggleRow(
        musicBtn.id,
        '音乐',
        !p.isMusicMuted,
        musicBtn.x,
        musicBtn.y,
        musicBtn.w,
        focusIdxRef.current === 0,
      );
      drawToggleRow(
        sfxBtn.id,
        '音效',
        !p.isSfxMuted,
        sfxBtn.x,
        sfxBtn.y,
        sfxBtn.w,
        focusIdxRef.current === 1,
      );
      drawCanvasButton(ctx, {
        ...resumeBtn,
        label: '继续投壶',
        variant: 'primary',
        icon: 'play',
        hovered: hoverIdRef.current === resumeBtn.id,
        pressed: pressIdRef.current === resumeBtn.id,
        focused: focusIdxRef.current === 2,
        fontSize: isShortLand ? 16 : 18,
      });
      drawCanvasButton(ctx, {
        ...quitBtn,
        label: '返回主页',
        variant: 'secondary',
        icon: 'home',
        hovered: hoverIdRef.current === quitBtn.id,
        pressed: pressIdRef.current === quitBtn.id,
        focused: focusIdxRef.current === 3,
        fontSize: isShortLand ? 15 : 16,
      });
    } else if (p.modal === 'HOW_TO_PLAY') {
      const blocks: Array<{heading: string; segments: TextSegment[]}> = [
        {
          heading: '1. 拖拽拉弦蓄力',
          segments: [
            {text: '在画面任意位置'},
            {text: '按住鼠标左键或单指触屏', color: '#fcd34d', bold: true},
            {text: '，向左下方拉动弓弦即可调整抛射仰角与力度；拉回原点松开可取消投掷。'},
          ],
        },
        {
          heading: '2. 键盘辅助操作',
          segments: [
            {text: '也可用 '},
            {text: 'W/S', color: '#fcd34d', bold: true},
            {text: ' 调仰角、'},
            {text: 'A/D', color: '#fcd34d', bold: true},
            {text: ' 调力度，长按并松开 '},
            {text: '空格键', color: '#fcd34d', bold: true},
            {text: ' 弹出羽箭。'},
          ],
        },
        {
          heading: '3. 贯口、贯耳与穿环翻倍',
          segments: [
            {text: '投入主壶口（'},
            {text: '贯口', color: '#6ee7b7', bold: true},
            {text: `）得 ${p.mainPotScore} 分，投入双耳（`},
            {text: '贯耳', color: '#fcd34d', bold: true},
            {text: `）得 ${p.earPotScore} 分！第 2 阶起空中会出现`},
            {text: '桃花花环', color: '#f9a8d4', bold: true},
            {text: '，箭矢穿过并成功入壶时，每穿一环得分翻倍（×2 / ×4 / ×8）！'},
          ],
        },
        {
          heading: '4. 无尽进阶与容错',
          segments: [
            {
              text: `初始拥有 ${p.maxLives} 次失手容错，命中不扣次数；投中贯耳或每 5 连中可恢复 1 次容错。每命中 3 箭进阶一次，后期青花花瓶会不断加速往复移动并加入高低起伏升降挑战！`,
            },
          ],
        },
      ];

      const boxPad = 12;
      const fontSize = 13.5;
      const lineH = 20;
      const boxWidths = innerW - boxPad * 2;
      const boxHeights = blocks.map(
        (b) =>
          14 +
          22 +
          measureRichTextHeight(ctx, b.segments, boxWidths, fontSize, lineH) +
          12,
      );
      const totalBoxesH =
        boxHeights.reduce((a, b) => a + b, 0) + (blocks.length - 1) * 10;

      const cardH = Math.min(
        vh - safe.top - safe.bottom - (isShortLand ? 16 : 28),
        (isShortLand ? 118 : 152) + totalBoxesH,
      );
      const cx = Math.round((vw - cardW) * 0.5);
      const cy = Math.round((vh - cardH) * 0.5);

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.7)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      traceRoundRect(ctx, cx, cy, cardW, cardH, 18);
      ctx.fillStyle = '#1f1713';
      ctx.fill();
      ctx.restore();

      traceRoundRect(ctx, cx, cy, cardW, cardH, 18);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#d4a24c';
      ctx.stroke();
      drawCornerBrackets(ctx, cx, cy, cardW, cardH, 14);

      ctx.font = `900 ${isShortLand ? 24 : 30}px ${THEME.titleFontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e8bf68';
      ctx.fillText('投壶礼法与操作', cx + cardW * 0.5, cy + (isShortLand ? 28 : 38));

      const viewportTop = cy + (isShortLand ? 52 : 68);
      const viewportH = cardH - (isShortLand ? 112 : 144);
      const maxScroll = Math.max(0, totalBoxesH - viewportH);
      maxScrollRef.current = maxScroll;
      scrollYRef.current = Math.max(0, Math.min(maxScroll, scrollYRef.current));

      ctx.save();
      ctx.beginPath();
      ctx.rect(cx + 8, viewportTop, cardW - 16, viewportH);
      ctx.clip();

      let curY = viewportTop - scrollYRef.current;
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        const bh = boxHeights[i];
        traceRoundRect(ctx, cx + padX, curY, innerW, bh, 12);
        ctx.fillStyle = '#2a1f1a';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(212, 162, 76, 0.32)';
        ctx.stroke();

        ctx.font = `700 16px ${THEME.titleFontFamily}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#e8bf68';
        ctx.fillText(b.heading, cx + padX + boxPad, curY + 11);

        drawRichText(
          ctx,
          b.segments,
          cx + padX + boxPad,
          curY + 34,
          boxWidths,
          fontSize,
          lineH,
          '#ece1cd',
        );
        curY += bh + 10;
      }
      ctx.restore();

      const backBtn: CanvasButtonRect = {
        id: 'help_back',
        x: cx + padX,
        y: cy + cardH - (isShortLand ? 52 : 64),
        w: innerW,
        h: isShortLand ? 40 : 48,
        onClick: p.onCloseHowToPlay,
      };
      buttons.push(backBtn);

      drawCanvasButton(ctx, {
        ...backBtn,
        label: '返回',
        variant: 'primary',
        hovered: hoverIdRef.current === backBtn.id,
        pressed: pressIdRef.current === backBtn.id,
        focused: focusIdxRef.current === 0,
        fontSize: isShortLand ? 16 : 17,
      });
    } else if (p.modal === 'GAME_OVER') {
      const hasSocialActions = Boolean(p.onOpenLeaderboard && p.onShareGame);
      const cardH = isShortLand
        ? hasSocialActions ? 254 : 206
        : hasSocialActions ? 392 : 336;
      const cx = Math.round((vw - cardW) * 0.5);
      const cy = Math.max(safe.top + 10, Math.round((vh - cardH) * 0.5));

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.68)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      traceRoundRect(ctx, cx, cy, cardW, cardH, 18);
      ctx.fillStyle = '#251412';
      ctx.fill();
      ctx.restore();

      traceRoundRect(ctx, cx, cy, cardW, cardH, 18);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#e09a4b';
      ctx.stroke();
      drawCornerBrackets(ctx, cx, cy, cardW, cardH, 14, 'rgba(245, 194, 107, 0.65)');

      ctx.font = `900 ${isShortLand ? 34 : 46}px ${THEME.titleFontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd166';
      ctx.fillText('雅集结束', cx + cardW * 0.5, cy + (isShortLand ? 36 : 56));

      // Stats summary card inside Game Over modal
      const statBoxY = cy + (isShortLand ? 64 : 96);
      const statBoxH = isShortLand ? 62 : 74;
      traceRoundRect(ctx, cx + padX, statBoxY, innerW, statBoxH, 12);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(224, 154, 75, 0.35)';
      ctx.stroke();

      ctx.font = `600 ${isShortLand ? 15 : 17}px ${THEME.titleFontFamily}`;
      ctx.fillStyle = '#f5dfd0';
      drawCenteredSpacedDigits(
        ctx,
        `坚持至第 ${p.wave} 阶 · 共命中 ${p.hits} 箭`,
        cx + cardW * 0.5,
        statBoxY + (isShortLand ? 18 : 22),
        2.5,
        'fill',
      );

      ctx.font = `900 ${isShortLand ? 24 : 28}px ${THEME.titleFontFamily}`;
      ctx.fillStyle = '#ffe074';
      drawCenteredSpacedDigits(
        ctx,
        `最终总分 ${p.score} 分`,
        cx + cardW * 0.5,
        statBoxY + (isShortLand ? 44 : 53),
        4,
        'fill',
      );

      const overGap = 12;
      const overHalfW = Math.floor((innerW - overGap) * 0.5);
      const overBtnY = cy + (isShortLand ? 142 : 194);
      const againBtn: CanvasButtonRect = isShortLand
        ? {
            id: 'over_again',
            x: cx + padX,
            y: overBtnY,
            w: overHalfW,
            h: 44,
            onClick: p.onResetGame,
          }
        : {
            id: 'over_again',
            x: cx + padX,
            y: overBtnY,
            w: innerW,
            h: 50,
            onClick: p.onResetGame,
          };
      const menuBtn: CanvasButtonRect = isShortLand
        ? {
            id: 'over_menu',
            x: cx + padX + overHalfW + overGap,
            y: overBtnY,
            w: innerW - overHalfW - overGap,
            h: 44,
            onClick: p.onQuitToMenu,
          }
        : {
            id: 'over_menu',
            x: cx + padX,
            y: cy + 258,
            w: innerW,
            h: 46,
            onClick: p.onQuitToMenu,
          };
      buttons.push(againBtn, menuBtn);
      maxScrollRef.current = 0;

      drawCanvasButton(ctx, {
        ...againBtn,
        label: '再来一局',
        variant: 'primary',
        icon: 'rotate',
        hovered: hoverIdRef.current === againBtn.id,
        pressed: pressIdRef.current === againBtn.id,
        focused: focusIdxRef.current === 0,
        fontSize: isShortLand ? 17 : 19,
      });
      drawCanvasButton(ctx, {
        ...menuBtn,
        label: '返回主页',
        variant: 'pill',
        hovered: hoverIdRef.current === menuBtn.id,
        pressed: pressIdRef.current === menuBtn.id,
        focused: focusIdxRef.current === 1,
        fontSize: isShortLand ? 15 : 15,
      });

      if (hasSocialActions && p.onOpenLeaderboard && p.onShareGame) {
        const socialY = isShortLand ? overBtnY + 54 : cy + 318;
        const socialH = isShortLand ? 40 : 44;
        const rankBtn: CanvasButtonRect = {
          id: 'over_rank',
          x: cx + padX,
          y: socialY,
          w: overHalfW,
          h: socialH,
          onClick: p.onOpenLeaderboard,
        };
        const shareBtn: CanvasButtonRect = {
          id: 'over_share',
          x: cx + padX + overHalfW + overGap,
          y: socialY,
          w: innerW - overHalfW - overGap,
          h: socialH,
          onClick: p.onShareGame,
        };
        buttons.push(rankBtn, shareBtn);
        drawCanvasButton(ctx, {
          ...rankBtn,
          label: '排行榜',
          variant: 'pill',
          hovered: hoverIdRef.current === rankBtn.id,
          pressed: pressIdRef.current === rankBtn.id,
          focused: focusIdxRef.current === 2,
          fontSize: 15,
        });
        drawCanvasButton(ctx, {
          ...shareBtn,
          label: '分享战绩',
          variant: 'pill',
          hovered: hoverIdRef.current === shareBtn.id,
          pressed: pressIdRef.current === shareBtn.id,
          focused: focusIdxRef.current === 3,
          fontSize: 15,
        });
      }
    }

    buttonsRef.current = buttons;
  }, []);

  useEffect(() => {
    drawOverlay();
  }, [
    modal,
    props.score,
    props.wave,
    props.hits,
    props.isSfxMuted,
    props.isMusicMuted,
    drawOverlay,
  ]);

  useEffect(() => {
    const onResize = () => drawOverlay();
    window.addEventListener('resize', onResize);
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (fonts) {
      fonts.ready.then(drawOverlay).catch(() => {});
      fonts.addEventListener?.('loadingdone', drawOverlay);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      fonts?.removeEventListener?.('loadingdone', drawOverlay);
    };
  }, [drawOverlay]);

  // Keyboard navigation on overlay (Up/Down/Left/Right/Enter/Space)
  useEffect(() => {
    if (modal === 'NONE') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const btns = buttonsRef.current;
      if (!btns.length) return;
      if (
        e.key === 'ArrowDown' ||
        e.key === 'ArrowRight' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
        focusIdxRef.current = (focusIdxRef.current + 1) % btns.length;
        drawOverlay();
      } else if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowLeft' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowLeft'
      ) {
        e.preventDefault();
        focusIdxRef.current =
          (focusIdxRef.current - 1 + btns.length) % btns.length;
        drawOverlay();
      } else if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
        const active = document.activeElement;
        if (
          active instanceof HTMLButtonElement &&
          active.dataset.testid === 'start-button'
        ) {
          return;
        }
        e.preventDefault();
        const target = btns[focusIdxRef.current] ?? btns[0];
        target?.onClick();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, drawOverlay]);

  const findButtonAt = (
    e: React.PointerEvent<HTMLCanvasElement>,
  ): CanvasButtonRect | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    for (const b of buttonsRef.current) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        return b;
      }
    }
    return null;
  };

  if (modal === 'NONE') return null;

  const zIndexClass =
    modal === 'HOW_TO_PLAY' ? 'z-[1002]' : modal === 'PAUSE' ? 'z-[1000]' : 'z-40';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={getConfig('title')}
      data-overlay-container=""
      data-playground-modal="true"
      className={`fixed inset-0 ${zIndexClass} select-none touch-none`}>
      <canvas
        ref={canvasRef}
        className="block w-full h-full"
        onWheel={(e) => {
          if (maxScrollRef.current > 0) {
            scrollYRef.current = Math.max(
              0,
              Math.min(maxScrollRef.current, scrollYRef.current + e.deltaY * 0.65),
            );
            drawOverlay();
          }
        }}
        onPointerMove={(e) => {
          if (touchDragRef.current.active && maxScrollRef.current > 0) {
            const dy = e.clientY - touchDragRef.current.startY;
            if (Math.abs(dy) > 4) touchDragRef.current.moved = true;
            scrollYRef.current = Math.max(
              0,
              Math.min(
                maxScrollRef.current,
                touchDragRef.current.startScroll - dy,
              ),
            );
            drawOverlay();
            return;
          }
          const hit = findButtonAt(e);
          const nextId = hit ? hit.id : null;
          if (nextId !== hoverIdRef.current) {
            hoverIdRef.current = nextId;
            e.currentTarget.style.cursor = nextId ? 'pointer' : 'default';
            drawOverlay();
          }
        }}
        onPointerLeave={() => {
          touchDragRef.current.active = false;
          if (hoverIdRef.current || pressIdRef.current) {
            hoverIdRef.current = null;
            pressIdRef.current = null;
            drawOverlay();
          }
        }}
        onPointerDown={(e) => {
          const hit = findButtonAt(e);
          if (hit) {
            pressIdRef.current = hit.id;
            const idx = buttonsRef.current.findIndex((b) => b.id === hit.id);
            if (idx >= 0) focusIdxRef.current = idx;
            drawOverlay();
          } else if (maxScrollRef.current > 0) {
            touchDragRef.current = {
              active: true,
              startY: e.clientY,
              startScroll: scrollYRef.current,
              moved: false,
            };
          }
        }}
        onPointerUp={(e) => {
          const wasMoved = touchDragRef.current.moved;
          touchDragRef.current.active = false;
          const pressedId = pressIdRef.current;
          pressIdRef.current = null;
          if (pressedId && !wasMoved) {
            const hit = findButtonAt(e);
            drawOverlay();
            if (hit && hit.id === pressedId) {
              hit.onClick();
            }
          } else {
            drawOverlay();
          }
        }}
      />

      {/* Visually-hidden accessibility / test trigger for START & GAME_OVER */}
      {(modal === 'START' || modal === 'GAME_OVER') && (
        <button
          type="button"
          data-testid="start-button"
          autoFocus
          onClick={modal === 'START' ? props.onStartGame : props.onResetGame}
          className="sr-only">
          {modal === 'START' ? '开始游戏' : '再来一局'}
        </button>
      )}
    </div>
  );
}
