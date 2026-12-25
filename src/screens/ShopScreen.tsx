import { useState } from 'react';
import { useLocation } from 'react-router';
import type { ItemKind } from '../app/player';
import { buyItem, usePlayer } from '../app/player';
import { previewState } from '../app/preview';
import { ITEMS, UI } from '../assets';
import { Button } from '../components/Button';
import { Frame } from '../components/Frame';
import { CoinAmount, ScreenHeader } from '../components/parts';
import { useToast } from '../components/Toast';
import './ShopScreen.css';

const GOODS: { item: ItemKind; name: string; price: number; lines: [string, string] }[] = [
  { item: 'hammer', name: '망치', price: 100, lines: ['고른 블록 1개를 없애요', '이동 횟수를 쓰지 않아요'] },
  { item: 'shuffle', name: '섞기', price: 80, lines: ['판 전체를 섞어요', '이동 횟수를 쓰지 않아요'] },
  { item: 'plus3', name: '이동 +3', price: 150, lines: ['목표를 못 채웠을 때 3번 더', '한 판에 1번 쓸 수 있어요'] },
];

/** S9 상점 */
export function ShopScreen() {
  const { wallet } = usePlayer();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const { toast, showToast } = useToast(44);
  const [failed, setFailed] = useState(false);

  const buy = (item: ItemKind, name: string, price: number) => {
    const ok = previewState() !== 'fail' && buyItem(item, price);
    setFailed(!ok);
    if (ok) showToast(`${name} 1개를 샀어요`);
  };

  return (
    <Frame rays={{ size: 800, top: -200, opacity: 0.35 }}>
      <ScreenHeader title="상점" backTo={from}><div role="group" aria-label="가진 코인" className="chip"><CoinAmount coins={wallet.coins} /></div></ScreenHeader>
      <div className="scroll shop">
        {failed && <p role="alert" className="alert">구매하지 못했어요. 코인은 그대로예요</p>}
        {GOODS.map(({ item, name, price, lines }) => {
          const lack = price - wallet.coins;
          return (
            <section key={item} aria-label={name} className="card shop-item">
              <div className="shop-info">
                <div className="shop-picture"><img src={ITEMS[item]} alt="" width={68} height={68} /></div>
                <div>
                  <div className="shop-name"><h2 className="jua">{name}</h2><span>{wallet[item]}개 있음</span></div>
                  <p className="soft">{lines[0]}<br />{lines[1]}</p>
                </div>
              </div>
              {lack > 0 ? (
                <button type="button" disabled className="shop-lack jua"><img src={UI.coin} alt="" width={26} height={26} /><span>{price}</span><small>{lack}코인 모자라요</small></button>
              ) : (
                <Button look="primary" aria-label={`${name}, ${price}코인에 사기`} onClick={() => buy(item, name, price)}><img src={UI.coin} alt="" width={26} height={26} /><span>{price}</span><span>사기</span></Button>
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
