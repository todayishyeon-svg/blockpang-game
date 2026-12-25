import * as Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import type { GameEnd, GameStart, Hud, Turn } from './bus';
import { bus } from './bus';
import { BoardScene, VIEW } from './scenes/BoardScene';
import './GameCanvas.css';

interface GameCanvasProps {
  /** 게임이 준비되면 한 번 부른다. 돌려준 판으로 시작한다. */
  onReady: () => GameStart;
  onHud: (hud: Hud) => void;
  onTurn: (turn: Turn) => void;
  onCleared: (end: GameEnd) => void;
  onFailed: (end: GameEnd) => void;
}

const MAX_RATIO = 2;
const gameConfig = {
  type: Phaser.AUTO, transparent: true, banner: false, autoFocus: false, disableContextMenu: true,
  audio: { noAudio: true }, input: { keyboard: false }, scale: { mode: Phaser.Scale.NONE },
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 700 } } },
} satisfies Phaser.Types.Core.GameConfig;

/** 브라우저가 쓰는 WebGL 자리는 몇 개뿐이라, 드나들 때마다 바로 돌려준다. */
function freeWebGL(game: Phaser.Game) {
  const { renderer } = game;
  if (renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) renderer.gl.getExtension('WEBGL_lose_context')?.loseContext();
}

export function GameCanvas(props: GameCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  // 바뀌는 함수는 ref에 담는다. 화면이 다시 그려져도 게임은 그대로다.
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });

  useEffect(() => {
    const host = hostRef.current!;
    const off = [
      bus.on('hud:changed', (hud) => latest.current.onHud(hud)),
      bus.on('turn:ended', (turn) => latest.current.onTurn(turn)),
      bus.on('game:cleared', (end) => latest.current.onCleared(end)),
      bus.on('game:failed', (end) => latest.current.onFailed(end)),
    ];
    const pixels = window.devicePixelRatio * (host.getBoundingClientRect().width / VIEW.width || 1);
    const ratio = Math.max(1, Math.min(MAX_RATIO, Math.ceil(pixels)));
    const board = new BoardScene(ratio, () => bus.emit('game:start', latest.current.onReady()));
    const game = new Phaser.Game({ ...gameConfig, width: VIEW.width * ratio, height: VIEW.height * ratio, parent: host, scene: board });
    game.events.once(Phaser.Core.Events.DESTROY, () => freeWebGL(game));
    return () => {
      off.forEach((stop) => stop());
      // destroy는 다음 프레임에 정리된다. 그사이 새 게임의 이벤트를 듣지 않게 Scene부터 닫는다.
      board.close();
      game.destroy(true);
    };
  }, []);

  return <div className="game-canvas" role="img" aria-label="퍼즐판, 7열 8행"><div ref={hostRef} /></div>;
}
