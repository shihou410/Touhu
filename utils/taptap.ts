/**
 * TapTap 小游戏 H5 适配层
 * 注意：TapTap 小游戏运行时会自动注入全局 `tap` 对象，无需安装任何第三方 npm SDK。
 */

export type TapVibrateType = 'light' | 'medium' | 'heavy';

export interface TapCallback<T = unknown> {
  onSuccess?: (res?: T) => void;
  onFailure?: (code: number, msg: string) => void;
}

export interface TapLeaderboardManager {
  submitScores: (options: {
    scores: Array<{leaderboardId: string; score: number}>;
    callback?: TapCallback;
  }) => void;
  openLeaderboard: (options: {
    leaderboardId: string;
    collection?: 'public' | 'friends';
    callback?: TapCallback;
  }) => void;
}

export const TAPTAP_LEADERBOARD_ID = '0lrfwi88937sl9cy34';
export const TAPTAP_SHARE_TEMPLATE_ID = '';

export interface TapGlobal {
  vibrateShort?: (options?: {type?: TapVibrateType}) => Promise<void> | void;
  vibrateLong?: () => Promise<void> | void;
  getLeaderboardManager?: () => TapLeaderboardManager;
  showShareboard?: (options?: {
    templateId?: string;
    sceneParam?: string;
    success?: (res?: unknown) => void;
    fail?: (res?: {errMsg?: string}) => void;
  }) => void;
  setShareboardHidden?: (options?: {
    hidden: boolean;
    success?: (res?: unknown) => void;
    fail?: (res?: {errMsg?: string}) => void;
  }) => void;
  onShareMessage?: (options?: {
    success?: (res?: {channel?: string}) => void;
    fail?: (res?: {errMsg?: string}) => void;
  }) => void;
  offShareMessage?: () => void;
  onShow?: (callback: (res?: unknown) => void) => void;
  offShow?: (callback: (res?: unknown) => void) => void;
  onHide?: (callback: () => void) => void;
  offHide?: (callback: () => void) => void;
}

declare global {
  // TapTap 小游戏宿主注入的全局对象
  // eslint-disable-next-line no-var
  var tap: TapGlobal | undefined;
}

function getTapGlobal(): TapGlobal | undefined {
  if (typeof tap !== 'undefined') return tap;
  if (typeof window !== 'undefined') {
    const winTap = (window as unknown as {tap?: TapGlobal}).tap;
    if (winTap) return winTap;
  }
  return undefined;
}

/** 当前是否运行在 TapTap 小游戏环境 */
export function isTapTapEnv(): boolean {
  return Boolean(getTapGlobal());
}

/** 触发短震动（按钮点击、命中、撞击等），非 TapTap 环境安全降级 */
export function tapVibrateShort(type: TapVibrateType = 'light'): void {
  try {
    const t = getTapGlobal();
    if (t?.vibrateShort) {
      Promise.resolve(t.vibrateShort({type})).catch(() => {});
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const ms = type === 'heavy' ? 28 : type === 'medium' ? 18 : 10;
      navigator.vibrate(ms);
    }
  } catch {
    // 忽略不支持震动的设备报错
  }
}

/** 触发长震动（晋升新阶、高光时刻等），非 TapTap 环境安全降级 */
export function tapVibrateLong(): void {
  try {
    const t = getTapGlobal();
    if (t?.vibrateLong) {
      Promise.resolve(t.vibrateLong()).catch(() => {});
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(240);
    }
  } catch {
    // 忽略不支持震动的设备报错
  }
}

/** 注册 TapTap 小游戏前后台生命周期监听，返回清理函数 */
export function registerTapLifecycle(handlers: {
  onShow?: () => void;
  onHide?: () => void;
}): () => void {
  const t = getTapGlobal();
  const handleShow = () => handlers.onShow?.();
  const handleHide = () => handlers.onHide?.();

  if (t?.onShow) {
    try {
      t.onShow(handleShow);
    } catch {
      // ignore
    }
  }
  if (t?.onHide) {
    try {
      t.onHide(handleHide);
    } catch {
      // ignore
    }
  }

  // 同时补充标准浏览器 visibilitychange 作为通用兜底
  const handleVisibility = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      handlers.onHide?.();
    } else {
      handlers.onShow?.();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }

  return () => {
    if (t?.offShow) {
      try {
        t.offShow(handleShow);
      } catch {
        // ignore
      }
    }
    if (t?.offHide) {
      try {
        t.offHide(handleHide);
      } catch {
        // ignore
      }
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
  };
}

/** 提交分数到 TapTap 排行榜（需配置在 TapTap 后台创建的 leaderboardId） */
export function submitTapLeaderboardScore(
  leaderboardId: string,
  score: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    const t = getTapGlobal();
    if (!t?.getLeaderboardManager || !leaderboardId) {
      resolve(false);
      return;
    }
    try {
      const manager = t.getLeaderboardManager();
      manager.submitScores({
        scores: [{leaderboardId, score: Math.max(0, Math.floor(score))}],
        callback: {
          onSuccess: () => resolve(true),
          onFailure: () => resolve(false),
        },
      });
    } catch {
      resolve(false);
    }
  });
}

/** 打开 TapTap 排行榜面板 */
export function openTapLeaderboard(
  leaderboardId = TAPTAP_LEADERBOARD_ID,
): Promise<boolean> {
  return new Promise((resolve) => {
    const t = getTapGlobal();
    if (!t?.getLeaderboardManager || !leaderboardId) {
      resolve(false);
      return;
    }
    try {
      const manager = t.getLeaderboardManager();
      manager.openLeaderboard({
        leaderboardId,
        collection: 'public',
        callback: {
          onSuccess: () => resolve(true),
          onFailure: () => resolve(false),
        },
      });
    } catch {
      resolve(false);
    }
  });
}

/** 唤起 TapTap 分享面板（非 TapTap 环境自动降级为 Web Share / 剪贴板） */
export function showTapShareboard(options?: {
  templateId?: string;
  sceneParam?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const t = getTapGlobal();
    const templateId = options?.templateId || TAPTAP_SHARE_TEMPLATE_ID;
    if (t?.showShareboard) {
      try {
        const payload: {
          templateId?: string;
          sceneParam?: string;
          success: () => void;
          fail: () => void;
        } = {
          success: () => resolve(true),
          fail: () => resolve(false),
        };
        if (templateId) payload.templateId = templateId;
        if (options?.sceneParam) payload.sceneParam = options.sceneParam;
        t.showShareboard(payload);
        return;
      } catch {
        resolve(false);
        return;
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator
        .share({
          title: '庭院投壶',
          text: '我在《庭院投壶》邀你一决高下！',
          url: window.location.href,
        })
        .then(() => resolve(true))
        .catch(() => resolve(false));
      return;
    }

    resolve(false);
  });
}

/** 监听 TapTap 分享结果与开启菜单分享 */
export function registerTapShareListener(
  onShared?: (channel?: string) => void,
): () => void {
  const t = getTapGlobal();
  if (!t) return () => {};

  try {
    t.setShareboardHidden?.({hidden: false});
  } catch {
    // ignore
  }

  try {
    t.onShareMessage?.({
      success: (res) => {
        onShared?.(res?.channel);
      },
      fail: () => {},
    });
  } catch {
    // ignore
  }

  return () => {
    try {
      t.offShareMessage?.();
    } catch {
      // ignore
    }
  };
}
