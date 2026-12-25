import type { FormEvent } from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { SettingKey } from '../app/player';
import { eraseRecords, setNickname, setSetting, signOut, usePlayer } from '../app/player';
import { UI } from '../assets';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { ScreenHeader } from '../components/parts';
import { useToast } from '../components/Toast';
import './SettingsScreen.css';

const SWITCHES: [SettingKey, string][] = [['bgm', '배경음'], ['sfx', '효과음'], ['vibration', '진동']];
const NICKNAME_MIN = 2;
const NICKNAME_MAX = 10;

/** S8 설정 */
export function SettingsScreen() {
  const { account, nickname, settings } = usePlayer();
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [name, setName] = useState(nickname);
  const [invalid, setInvalid] = useState(false);
  const [asking, setAsking] = useState<'erase' | 'signOut' | null>(null);
  const guest = account === 'guest';
  const close = () => setAsking(null);

  const saveName = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    setInvalid(trimmed.length < NICKNAME_MIN);
    if (trimmed.length < NICKNAME_MIN) return;
    setNickname(trimmed);
    showToast('닉네임을 저장했어요');
  };
  const leave = () => {
    signOut();
    navigate('/', { replace: true });
  };
  const erase = () => {
    eraseRecords();
    navigate('/ranking', { replace: true, state: { erased: true } });
  };

  return (
    <Frame rays={{ size: 800, top: -200, opacity: 0.35 }}>
      <ScreenHeader title="설정" />
      <div className="scroll settings">
        <section aria-label="소리와 진동" className="card settings-list">
          {SWITCHES.map(([key, label]) => (
            <div key={key} className="settings-row">
              <span id={`setting-${key}`}>{label}</span>
              <button type="button" role="switch" className="switch" aria-checked={settings[key]} aria-labelledby={`setting-${key}`} onClick={() => setSetting(key, !settings[key])}><i /></button>
            </div>
          ))}
        </section>

        <form className="card settings-name" onSubmit={saveName}>
          <label htmlFor="nickname">닉네임</label>
          <div>
            <input
              id="nickname" type="text" className="field" maxLength={NICKNAME_MAX} autoComplete="off" aria-describedby="nickname-help" aria-invalid={invalid}
              value={name} onChange={(e) => { setName(e.target.value.slice(0, NICKNAME_MAX)); setInvalid(false); }}
            />
            <button type="submit" className="button button-primary small press">저장</button>
          </div>
          <p id="nickname-help" aria-live="polite" className={invalid ? 'invalid' : 'soft'}>{NICKNAME_MIN}~{NICKNAME_MAX}자로 적어 주세요</p>
        </form>

        <section aria-label="계정" className="card settings-list">
          {guest ? (
            <div className="settings-row tall">
              <span>계정 연결<small className="soft">기록이 이 브라우저에만 있어요</small></span>
              <Button look="primary" className="small" onClick={() => navigate('/link')}>연결하기</Button>
            </div>
          ) : (
            <div className="settings-row"><span>Google 계정</span><span className="linked-tag">연결됨</span></div>
          )}
          <button type="button" className="settings-row" onClick={() => (guest ? setAsking('signOut') : leave())}>로그아웃<Icon name="next" size={20} /></button>
        </section>

        <section aria-label="기타" className="card settings-list">
          <div className="settings-row"><span>문의</span><span className="soft settings-value">[문의 주소]</span></div>
          <button type="button" className="settings-row danger" onClick={() => setAsking('erase')}>기록 삭제<Icon name="next" size={20} /></button>
        </section>
      </div>

      {asking === 'erase' && (
        <Dialog label="기록 삭제 확인" onClose={close}>
          <h2>내 기록을 모두 지울까요?</h2>
          <p className="erase-text">총점, 별, 코인, 아이템이 사라져요.<br />지운 기록은 되돌릴 수 없어요.</p>
          <div className="erase-actions"><Button onClick={close}>취소</Button><Button look="danger" onClick={erase}>기록 삭제</Button></div>
        </Dialog>
      )}
      {asking === 'signOut' && (
        <Dialog label="게스트 로그아웃 경고" onClose={close}>
          <div className="dialog-picture signout-face"><img src={UI.sad} alt="" width={86} height={86} /></div>
          <h2 className="signout-title">로그아웃하면<br />기록을 잃어요</h2>
          <p className="signout-text">게스트 기록은 이 브라우저에만 있어요.<br />계정을 연결하면 그대로 지킬 수 있어요.</p>
          <div className="dialog-actions">
            <Button look="primary" onClick={() => navigate('/link')}>계정 연결하기</Button>
            <Button onClick={close}>취소</Button>
            <Button look="text" onClick={leave}>기록을 버리고 로그아웃</Button>
          </div>
        </Dialog>
      )}
      {toast}
    </Frame>
  );
}
