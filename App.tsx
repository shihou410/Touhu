// tslint:disable
/* eslint-disable */
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  type ActiveCanvasModal,
  DragGuideHandCanvas,
  LoadingCanvas,
  OverlayCanvas,
  TopHudCanvas,
} from './CanvasUI';
import {getConfig, THEME} from './constants';
import {Game} from './Game';
import {createInitialInputSnapshot, type InputSnapshot} from './input';
import type {GuideAnchorState, RoundHudState} from './types';
import BackgroundMusic from './utils/BackgroundMusic';
import {gameAudio, GameState, useIsMobile} from './utils/helper';
import {
  openTapLeaderboard,
  registerTapLifecycle,
  registerTapShareListener,
  showTapShareboard,
  submitTapLeaderboardScore,
  tapVibrateShort,
  TAPTAP_LEADERBOARD_ID,
} from './utils/taptap';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
  useRpc,
} from './utils/usePlayground';

export default function App() {
  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const [exitChat] = useRpc<Record<string, unknown>, void>('ExitChat');
  useIsMobile();
  const sharedInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());

  const [sceneReady, setSceneReady] = useState(false);
  const [showLoading, setShowLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(12);
  const [loadStatusText, setLoadStatusText] = useState('正在加载书法字体…');

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      assetsReady: sceneReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = Math.max(1, initialLevel);
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [runId, setRunId] = useState(0);
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isMusicMuted, setIsMusicMuted] = useState(false);
  const [isSfxMuted, setIsSfxMuted] = useState(() => gameAudio.getMuteState());
  const [showDragGuide, setShowDragGuide] = useState(true);
  const guideAnchorRef = useRef<GuideAnchorState>({
    ready: false,
    startX: 0,
    startY: 0,
    endX: 0,
    endY: 0,
  });

  const maxLives = getConfig('maxMissLives');
  const [roundHud, setRoundHud] = useState<RoundHudState>({
    combo: 0,
    lives: maxLives,
    maxLives,
    hits: 0,
    wave: startLevel,
    lastFeedback: null,
  });

  // Sync SFX default volume on mount
  useEffect(() => {
    gameAudio.setVolume(getConfig('defaultSfxVolume'));
  }, []);

  const [isAppHidden, setIsAppHidden] = useState(false);
  useEffect(() => {
    return registerTapLifecycle({
      onHide: () => {
        setIsAppHidden(true);
        if (gameStateRef.current.status === 'PLAYING') {
          setIsGameMenuOpen(true);
        }
      },
      onShow: () => {
        setIsAppHidden(false);
      },
    });
  }, []);

  const handleLoadProgress = useCallback((pct: number, text: string) => {
    setLoadProgress((prev) => Math.max(prev, pct));
    setLoadStatusText(text);
  }, []);

  const handleSceneReady = useCallback(() => {
    setLoadProgress(100);
    setSceneReady(true);
  }, []);

  const handleFirstPlayerAction = useCallback(() => {
    setShowDragGuide(false);
  }, []);

  useEffect(() => {
    if (!sceneReady) return;
    const id = window.setTimeout(() => setShowLoading(false), 520);
    const handleOpenLeaderboard = useCallback(() => {
    tapVibrateShort('light');
    gameAudio.playCrispClick();
    openTapLeaderboard(TAPTAP_LEADERBOARD_ID);
  }, []);

  const handleShareGame = useCallback(() => {
    tapVibrateShort('light');
    gameAudio.playCrispClick();
    showTapShareboard({
      sceneParam: JSON.stringify({
        wave: roundHud.wave,
        score: gameStateRef.current.score,
      }),
    });
  }, [roundHud.wave]);

  return () => window.clearTimeout(id);
  }, [sceneReady]);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  // Status SFX stingers + TapTap leaderboard auto-submit on game over
  useEffect(() => {
    if (gameState.status === 'GAME_OVER') {
      gameAudio.playDefeatMotif();
      submitTapLeaderboardScore(TAPTAP_LEADERBOARD_ID, gameStateRef.current.score);
    }
  }, [gameState.status]);

  useEffect(() => {
    return registerTapShareListener();
  }, []);

  useEffect(() => {
    const canHandleBackKey =
      ['PLAYING', 'PAUSED'].includes(gameState.status) ||
      isGameMenuOpen ||
      isHowToPlayOpen;
    (window as unknown as Record<string, unknown>).canHandleBackKey = [
      'PLAYING',
      'PAUSED',
    ].includes(gameState.status);
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status, isGameMenuOpen, isHowToPlayOpen]);

  // Escape key handler for Game Menu & How to Play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.code !== 'Escape') return;
      if (isHowToPlayOpen) {
        e.preventDefault();
        setIsHowToPlayOpen(false);
        return;
      }
      const st = gameStateRef.current.status;
      if (st === 'PLAYING') {
        e.preventDefault();
        setIsGameMenuOpen((prev) => !prev);
      } else if (st === 'START') {
        exitChat({}).catch(() => {});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const handleOpenLeaderboard = useCallback(() => {
    tapVibrateShort('light');
    gameAudio.playCrispClick();
    openTapLeaderboard(TAPTAP_LEADERBOARD_ID);
  }, []);

  const handleShareGame = useCallback(() => {
    tapVibrateShort('light');
    gameAudio.playCrispClick();
    showTapShareboard({
      sceneParam: JSON.stringify({
        wave: roundHud.wave,
        score: gameStateRef.current.score,
      }),
    });
  }, [roundHud.wave]);

  return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHowToPlayOpen, exitChat]);

  const startRun = useCallback(
    (level: number, score: number) => {
      const clampedLevel = Math.max(1, level);
      levelStartScoreRef.current = score;
      prevLevelRef.current = clampedLevel;
      runWonRef.current = false;
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      guideAnchorRef.current.ready = false;
      setShowDragGuide(true);
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());
      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level: clampedLevel,
        score,
      }));
      setRunId((prev) => prev + 1);

      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk],
  );

  const initGame = useCallback(() => {
    tapVibrateShort('light');
    gameAudio.playConfirmSelect();
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current);
    } else {
      startRun(1, 0);
    }
  }, [startRun, persistenceEnabled]);

  const resetGame = useCallback(() => {
    tapVibrateShort('light');
    gameAudio.playConfirmSelect();
    startRun(1, 0);
  }, [startRun]);

  const handleQuitToMenu = useCallback(() => {
    tapVibrateShort('light');
    gameAudio.playCrispClick();
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setGameState((prev) => ({...prev, status: 'START'}));
  }, []);

  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is in URL (wait for scene preload)
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      sceneReady &&
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [sceneReady, initGame]);

  const isPhysicsPaused = isGameMenuOpen || isHowToPlayOpen || isAppHidden;
  const isMusicPlaying =
    ['PLAYING', 'PAUSED'].includes(gameState.status) &&
    !isPhysicsPaused &&
    !isAppHidden;

  let activeModal: ActiveCanvasModal = 'NONE';
  if (sceneReady) {
    if (isHowToPlayOpen) {
      activeModal = 'HOW_TO_PLAY';
    } else if (gameState.status === 'GAME_OVER') {
      activeModal = 'GAME_OVER';
    } else if (gameState.status === 'PLAYING' && isGameMenuOpen) {
      activeModal = 'PAUSE';
    } else if (gameState.status === 'START' && !autoStartPending) {
      activeModal = 'START';
    }
  }

  const handleOpenLeaderboard = useCallback(() => {
    tapVibrateShort('light');
    gameAudio.playCrispClick();
    openTapLeaderboard(TAPTAP_LEADERBOARD_ID);
  }, []);

  const handleShareGame = useCallback(() => {
    tapVibrateShort('light');
    gameAudio.playCrispClick();
    showTapShareboard({
      sceneParam: JSON.stringify({
        wave: roundHud.wave,
        score: gameStateRef.current.score,
      }),
    });
  }, [roundHud.wave]);

  return (
    <div
      className="fixed inset-0 overflow-hidden touch-none flex flex-col bg-[#1c1411] text-[#f7f0e0] select-none"
      style={{fontFamily: THEME.titleFontFamily}}>
      <style>{`
        @keyframes hudReveal {
          from { opacity: 0; transform: translateY(-6px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <BackgroundMusic
        url={getConfig('backgroundMusicUrl')}
        isPlaying={isMusicPlaying}
        isMuted={isMusicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* Persistent 3D Courtyard Canvas Area (mounted once across Loading / Menu / Gameplay) */}
      <div className="flex-1 w-full min-h-0 relative flex items-center justify-center overflow-hidden">
        <Game
          runId={runId}
          gameState={gameState}
          setGameState={setGameState}
          exitChat={exitChat}
          gameStateRef={gameStateRef}
          externalInputRef={sharedInputRef}
          isPaused={isPhysicsPaused}
          onHudSync={setRoundHud}
          onLoadProgress={handleLoadProgress}
          onSceneReady={handleSceneReady}
          guideAnchorRef={guideAnchorRef}
          onFirstPlayerAction={handleFirstPlayerAction}
        />

        {/* Floating Transparent Top HUD + Animated Guiding Hand (reveals smoothly when clicking Start) */}
        {gameState.status === 'PLAYING' && (
          <div
            className="absolute inset-0 pointer-events-none z-30"
            style={{animation: 'hudReveal 420ms ease-out both'}}>
            <TopHudCanvas
              score={gameState.score}
              roundHud={roundHud}
              onOpenMenu={() => {
                gameAudio.playCrispClick();
                setIsGameMenuOpen(true);
              }}
            />
            <DragGuideHandCanvas
              visible={!isPhysicsPaused && showDragGuide}
              anchorRef={guideAnchorRef}
            />
          </div>
        )}
      </div>

      {/* Initial Preloading Overlay (fades out once 3D scene & shaders are ready) */}
      {showLoading && (
        <LoadingCanvas
          visible={!sceneReady}
          progress={loadProgress}
          statusText={loadStatusText}
          title={getConfig('title')}
        />
      )}

      {/* Full-Screen Canvas Overlays (Start / Pause / How to Play / Game Over) */}
      <OverlayCanvas
        modal={activeModal}
        title={getConfig('title')}
        wave={roundHud.wave}
        hits={roundHud.hits}
        score={gameState.score}
        maxLives={maxLives}
        mainPotScore={getConfig('mainPotScore')}
        earPotScore={getConfig('earPotScore')}
        isSfxMuted={isSfxMuted}
        isMusicMuted={isMusicMuted}
        onStartGame={initGame}
        onOpenHowToPlay={() => {
          gameAudio.playCrispClick();
          setIsHowToPlayOpen(true);
        }}
        onCloseHowToPlay={() => {
          gameAudio.playCrispClick();
          setIsHowToPlayOpen(false);
        }}
        onResumeGame={() => {
          gameAudio.playCrispClick();
          setIsGameMenuOpen(false);
        }}
        onToggleSfx={() => {
          const nextMuted = gameAudio.toggleMute();
          setIsSfxMuted(nextMuted);
          if (!nextMuted) gameAudio.playCrispClick();
        }}
        onToggleMusic={() => {
          gameAudio.playCrispClick();
          setIsMusicMuted((prev) => !prev);
        }}
        onReplayWave={() => {
          gameAudio.playCrispClick();
          setIsGameMenuOpen(false);
          startRun(gameStateRef.current.level, levelStartScoreRef.current);
        }}
        onQuitToMenu={handleQuitToMenu}
        onResetGame={resetGame}
        onOpenLeaderboard={handleOpenLeaderboard}
        onShareGame={handleShareGame}
      />
    </div>
  );
}
