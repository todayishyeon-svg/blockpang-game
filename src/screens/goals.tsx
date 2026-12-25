import { BLOCKS, BLOCK_NAMES, UI } from '../assets';
import { formatNumber } from '../components/parts';
import type { Goal } from '../game/rules';

interface GoalItem { key: string; picture: string | null; name: string; count: number; unit: string }

/** 목표를 그림과 개수로 바꾼다. 남은 목표(goalLeft)를 주면 채운 것은 0개로 나온다. */
export function goalItems({ score, ice, collect = {} }: Goal): GoalItem[] {
  return [
    ...(score === undefined ? [] : [{ key: 'score', picture: null, name: '점수', count: score, unit: '점' }]),
    ...(ice === undefined ? [] : [{ key: 'ice', picture: UI.ice, name: '얼음', count: ice, unit: '개' }]),
    ...Object.entries(collect).map(([color, count]) => ({ key: color, picture: BLOCKS[Number(color)], name: BLOCK_NAMES[Number(color)], count, unit: '개' })),
  ];
}

export function GoalBlocks({ items }: { items: GoalItem[] }) {
  return items.map(({ key, picture, name, count, unit }) => (
    <div key={key} className="goal-block">
      {picture ? <img src={picture} alt={name} /> : <span className="goal-word">{name}</span>}
      <span className="jua">{formatNumber(count)}{unit}</span>
    </div>
  ));
}
