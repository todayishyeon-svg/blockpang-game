import { BLOCKS, BLOCK_NAMES, UI } from '../assets';
import { formatNumber } from '../components/parts';
import type { GameState, Stage } from '../game/rules';
import { iceBrokenOf } from '../game/rules';

interface GoalItem { key: string; picture: string | null; name: string; count: number; unit: string }

/** 목표를 그림과 개수로 바꾼다. game을 주면 아직 못 채운 만큼만 돌려준다. */
export function goalItems({ goal }: Stage, game?: GameState): GoalItem[] {
  const items: GoalItem[] = [];
  const add = (item: Omit<GoalItem, 'count'>, target: number, done: number) => {
    if (target > done) items.push({ ...item, count: target - done });
  };
  if (goal.score) add({ key: 'score', picture: null, name: '점수', unit: '점' }, goal.score, game ? game.score - game.bonus : 0);
  if (goal.ice) add({ key: 'ice', picture: UI.ice, name: '얼음', unit: '개' }, goal.ice, game ? iceBrokenOf(game) : 0);
  for (const [color, count] of Object.entries(goal.collect ?? {})) {
    add({ key: color, picture: BLOCKS[Number(color)], name: BLOCK_NAMES[Number(color)], unit: '개' }, count, game ? game.collected[Number(color)] : 0);
  }
  return items;
}

export function GoalBlocks({ items }: { items: GoalItem[] }) {
  return items.map(({ key, picture, name, count, unit }) => (
    <div key={key} className="goal-block">
      {picture ? <img src={picture} alt={name} /> : <span className="goal-word">{name}</span>}
      <span className="jua">{formatNumber(count)}{unit}</span>
    </div>
  ));
}
