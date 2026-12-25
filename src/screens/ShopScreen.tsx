import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { useGame } from '../app/hooks';
import { ITEMS, UI } from '../assets';
import { Button } from '../components/Button';
import { Frame } from '../components/Frame';
import { CoinAmount, ScreenHeader } from '../components/parts';
import { SaveNotice } from '../components/SaveNotice';
import { useToast } from '../components/Toast';
import { BUY_FAILED, BUY_UNKNOWN } from '../services/errors';
import type { ItemCount } from '../services/save';
import { coinsOf } from '../services/save';
import { PRICES } from '../services/saveData';
import { buy, getShopState, recheck, resultSeen, subscribeShop } from '../services/shop';
import './ShopScreen.css';

const GOODS: { item: keyof ItemCount; name: string; lines: [string, string] }[] = [
  { item: 'hammer', name: '망치', lines: ['고른 블록 1개를 없애요', '이동 횟수를 쓰지 않아요'] },
  { item: 'shuffle', name: '섞기', lines: ['판 전체를 섞어요', '이동 횟수를 쓰지 않아요'] },
  { item: 'moves', name: '이동 +3', lines: ['목표를 못 채웠을 때 3번 더', '한 판에 1번 쓸 수 있어요'] },
];

/** S9 상점. 코인과 개수는 구매가 서버에 저장된 뒤에만 바뀐다. */
export function ShopScreen() {
  const { uid, save } = useGame();
  const coins = coinsOf(save);
  const from = (useLocation().state as { from?: string } | null)?.from;
  const { toast, showToast } = useToast(44);
  const shop = useSyncExternalStore(subscribeShop, getShopState);
  const phase = shop.owner === uid ? shop.phase : 'idle';
  const [failed, setFailed] = useState(false);

  // 사는 동안 다른 화면에 다녀왔어도 결과를 알린다.
  useEffect(() => {
    const tell = () => {
      const { owner, item, result } = getShopState();
      if (!result || owner !== uid) return;
      resultSeen();
      setFailed(result === 'failed');
      if (result === 'bought') showToast(`${GOODS.find((goods) => goods.item === item)!.name} 1개를 샀어요`);
    };
    tell();
    return subscribeShop(tell);
  }, [uid, showToast]);
  const ask = (work: Promise<unknown>) => {
    if (getShopState().phase !== 'idle') setFailed(false);
    void work;
  };

  return (
    <Frame rays={{ size: 800, top: -200, opacity: 0.35 }}>
      <ScreenHeader title="상점" backTo={from}><div role="group" aria-label="가진 코인" className="chip"><CoinAmount coins={coins} /></div></ScreenHeader>
      <div className="scroll shop">
        {failed && phase === 'idle' && <p role="alert" className="alert">{BUY_FAILED}</p>}
        {phase === 'checking' && <p role="status" className="notice">답이 늦어지고 있어요. 구매했는지 확인하는 중이에요</p>}
        {phase === 'unknown' && <div role="alert" className="notice"><span>{BUY_UNKNOWN}</span><Button onClick={() => ask(recheck())}>다시 확인</Button></div>}
        <SaveNotice />
        {GOODS.map(({ item, name, lines }) => {
          const price = PRICES[item];
          const lack = price - coins;
          return (
            <section key={item} aria-label={name} className="card shop-item">
              <div className="shop-info">
                <div className="shop-picture"><img src={ITEMS[item]} alt="" width={68} height={68} /></div>
                <div>
                  <div className="shop-name"><h2 className="jua">{name}</h2><span>{save.bought[item] - save.used[item]}개 있음</span></div>
                  <p className="soft">{lines[0]}<br />{lines[1]}</p>
                </div>
              </div>
              {lack > 0 ? (
                <button type="button" disabled className="shop-lack jua"><img src={UI.coin} alt="" width={26} height={26} /><span>{price}</span><small>{lack}코인 모자라요</small></button>
              ) : (
                <Button look="primary" aria-label={`${name}, ${price}코인에 사기`} aria-disabled={phase !== 'idle'} onClick={() => ask(buy(item))}>
                  <img src={UI.coin} alt="" width={26} height={26} /><span>{price}</span><span>{phase === 'buying' && shop.item === item ? '사는 중' : '사기'}</span>
                </Button>
              )}
            </section>
          );
        })}
        <p className="note shop-note">새 별 1개에 50코인, 스테이지를 깰 때마다 10코인</p>
      </div>
      {toast}
    </Frame>
  );
}
