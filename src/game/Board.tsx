import type { PointerEvent } from 'react';
import { useRef } from 'react';
import { BLOCKS, BLOCK_NAMES, BURSTS, SPECIALS } from '../assets';
import type { GameSession, GameView, ViewTile } from './session';
import './Board.css';

const CELL = 48;
const SWIPE = 14;
const SPECIAL_NAMES = { '': '', h: ', 가로 줄 폭탄', v: ', 세로 줄 폭탄', bomb: ', 폭탄' };

const labelOf = ({ color, special, row, col }: ViewTile) => `${color < 0 ? '무지개 블록' : BLOCK_NAMES[color] + SPECIAL_NAMES[special]}, ${row + 1}행 ${col + 1}열`;

export function Board({ view, session }: { view: GameView; session: GameSession }) {
  const down = useRef({ x: 0, y: 0, swiped: false });
  const { hint, tutorial } = view;

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    down.current = { x: e.clientX, y: e.clientY, swiped: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerUp = (e: PointerEvent, i: number) => {
    const dx = e.clientX - down.current.x;
    const dy = e.clientY - down.current.y;
    if (view.hammerArmed || Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
    down.current.swiped = true;
    if (Math.abs(dx) > Math.abs(dy)) session.swipe(i, 0, Math.sign(dx));
    else session.swipe(i, Math.sign(dy), 0);
  };
  const onClick = (i: number) => {
    if (down.current.swiped) down.current.swiped = false;
    else session.tap(i);
  };

  return (
    <div className="board">
      <div role="group" aria-label="퍼즐판, 7열 8행" className="board-cells">
        {view.tiles.map((t, i) => {
          const selected = view.selected === i;
          const hinted = hint?.some(([r, k]) => r === t.row && k === t.col);
          const scale = t.popping ? 1.3 : selected ? 1.1 : 1;
          const state = [t.popping && 'popping', t.jumping && 'jumping', selected && 'selected', hinted && 'hinted'].filter(Boolean).join(' ');
          return (
            <button
              key={i} type="button" aria-label={labelOf(t)} aria-pressed={selected} className={`tile ${state}`}
              style={{ transform: `translate(${t.col * CELL}px, ${t.row * CELL}px) scale(${scale})` }}
              onPointerDown={onPointerDown} onPointerUp={(e) => onPointerUp(e, i)} onClick={() => onClick(i)}
            >
              <span>
                <img src={t.color < 0 ? SPECIALS.rainbow : BLOCKS[t.color]} alt="" draggable={false} />
                {t.special && <img src={SPECIALS[t.special]} alt="" draggable={false} />}
              </span>
            </button>
          );
        })}
        {view.bursts.map((b) => (
          <img key={`${view.wave}:${b.row}:${b.col}`} className="burst" src={BURSTS[b.color]} alt="" style={{ left: b.col * CELL - 12, top: b.row * CELL - 12 }} />
        ))}
        {view.beams.map((b, i) => <div key={`${view.wave}:${i}`} className="beam" style={{ left: b.x, top: b.y, width: b.w, height: b.h, borderRadius: b.r }} />)}
      </div>
      {tutorial && hint && (
        <div className={hint[0][0] === hint[1][0] ? 'finger right' : 'finger down'} style={{ left: hint[0][1] * CELL + 22, top: hint[0][0] * CELL + 28 }}>
          <svg aria-hidden="true" width="58" height="58" viewBox="0 0 24 24" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 14V4a2 2 0 0 0-4 0v10M18 12v-2a2 2 0 0 0-4 0v2M14 12V9a2 2 0 0 0-4 0v3" />
            <path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
            <path d="M7 11h11v5H7z" stroke="none" />
          </svg>
        </div>
      )}
    </div>
  );
}
