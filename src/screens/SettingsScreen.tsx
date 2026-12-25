import type { FormEvent } from 'react';
import { useState } from 'react';
import { useGame, useSave } from '../app/hooks';
import { UI } from '../assets';
import { Button, LinkButton } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { ScreenHeader } from '../components/parts';
import { PopupBlocked } from '../components/PopupBlocked';
import { SaveNotice } from '../components/SaveNotice';
import { useToast } from '../components/Toast';
import { leave, loginAgain } from '../services/auth';
import { eraseRecords } from '../services/erase';
import type { Notice } from '../services/errors';
import { describeError, needsLogin, popupFailure } from '../services/errors';
import { resetLink } from '../services/link';
import type { Settings } from '../services/local';
import { localSettings } from '../services/local';
import { flush, refreshSave, renameSave } from '../services/save';
import { isNickname } from '../services/saveData';
import { clip, NICKNAME_MAX, NICKNAME_MIN, textProblem, tidy } from '../services/text';
import './SettingsScreen.css';

const SWITCHES: [keyof Settings, string][] = [['bgm', '배경음'], ['sfx', '효과음'], ['vibration', '진동']];
const CONTACT = 'evasense@naver.com';
const NAME_HELP = `${NICKNAME_MIN}~${NICKNAME_MAX}자로 적어 주세요`;

/** S8 설정 */
export function SettingsScreen() {
  const { uid, guest, save } = useGame();
  const { syncing, pending } = useSave();
  const { toast, showToast } = useToast();
  const [settings, setSettings] = useState(() => localSettings.read() ?? { bgm: true, sfx: true, vibration: true });
  /** 고치기 전에는 null. 저장이 실패해도 적은 글은 남는다. */
  const [draft, setDraft] = useState<string | null>(null);
  /** 저장할 수 없는 까닭 */
  const [invalid, setInvalid] = useState<string | null>(null);
  const [asking, setAsking] = useState<'erase' | 'signOut' | null>(null);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState<Notice | null>(null);
  /** 로그인한 지 오래된 Google 계정이라 지우기 전에 다시 로그인해야 한다. */
  const [relogin, setRelogin] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const name = draft ?? save.nickname;

  const toggle = (key: keyof Settings) => {
    const next = { ...settings, [key]: !settings[key] };
    localSettings.write(next);
    setSettings(next);
  };
  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = tidy(name);
    const problem = isNickname(trimmed) ? textProblem(trimmed) : NAME_HELP;
    setInvalid(problem);
    if (problem) return;
    const { pending } = await renameSave(trimmed);
    if (!pending) showToast('닉네임을 저장했어요');
  };
  const close = () => {
    setAsking(null);
    // 서버의 세이브까지 지운 뒤에 실패했으면 새 기록으로 다시 시작한다.
    if (asking === 'erase' && (failed || relogin)) void refreshSave();
    setFailed(null);
    setRelogin(false);
    setBlocked(false);
  };
  /** 성공하면 로그아웃되면서 문지기가 시작 화면으로 보낸다. */
  const run = async (action: 'erase' | 'signOut') => {
    setWorking(true);
    setFailed(null);
    try {
      await (action === 'erase' ? eraseRecords(uid) : leave());
      resetLink();
    } catch (error) {
      setAsking(action);
      if (action === 'erase' && !guest && needsLogin(error)) setRelogin(true);
      else setFailed(describeError(error, action));
    }
    setWorking(false);
  };
  /** 미전송 기록을 먼저 보낸다. 보내지 못했으면 로그아웃하기 전에 알린다. */
  const signOut = async () => {
    setWorking(true);
    const sent = await flush();
    setWorking(false);
    if (sent.pending) setAsking('signOut');
    else await run('signOut');
  };
  const loginAndErase = async () => {
    // 로그인 창은 누른 즉시 열어야 막히지 않는다.
    const login = loginAgain();
    setWorking(true);
    setBlocked(false);
    setFailed(null);
    try {
      await login;
    } catch (error) {
      const failure = popupFailure(error);
      setBlocked(failure === 'blocked');
      if (failure === 'failed') setFailed(describeError(error, 'login'));
      return setWorking(false);
    }
    await run('erase');
  };
  const failure = failed && <p role="alert" className="alert dialog-alert">{failed.message}</p>;

  return (
    <Frame rays={{ size: 800, top: -200, opacity: 0.35 }}>
      <ScreenHeader title="설정" />
      <div className="scroll settings">
        <section aria-label="소리와 진동" className="card settings-list">
          {SWITCHES.map(([key, label]) => (
            <div key={key} className="settings-row">
              <span id={`setting-${key}`}>{label}</span>
              <button type="button" role="switch" className="switch" aria-checked={settings[key]} aria-labelledby={`setting-${key}`} onClick={() => toggle(key)}><i /></button>
            </div>
          ))}
        </section>

        <form className="card settings-name" onSubmit={(e) => void saveName(e)}>
          <label htmlFor="nickname">닉네임</label>
          <div>
            <input
              id="nickname" type="text" className="field" autoComplete="off" aria-describedby="nickname-help" aria-invalid={invalid !== null}
              value={name} onChange={(e) => { setDraft(clip(e.target.value, NICKNAME_MAX)); setInvalid(null); }}
            />
            <button type="submit" disabled={syncing} className="button button-primary small press">{syncing ? '저장 중' : '저장'}</button>
          </div>
          <p id="nickname-help" aria-live="polite" className={invalid ? 'invalid' : 'soft'}>{invalid ?? NAME_HELP}</p>
        </form>

        <SaveNotice />

        <section aria-label="계정" className="card settings-list">
          {guest ? (
            <div className="settings-row tall">
              <span>계정 연결<small className="soft">기록이 이 브라우저에만 있어요</small></span>
              <LinkButton look="primary" className="small" to="/link" state={{ from: '/settings' }}>연결하기</LinkButton>
            </div>
          ) : (
            <div className="settings-row"><span>Google 계정</span><span className="linked-tag">연결됨</span></div>
          )}
          <button type="button" className="settings-row" disabled={working} onClick={() => (guest ? setAsking('signOut') : void signOut())}>로그아웃<Icon name="next" size={20} /></button>
        </section>

        <section aria-label="기타" className="card settings-list">
          <a className="settings-row" href={`mailto:${CONTACT}?subject=${encodeURIComponent('블록팡 문의')}`}><span>문의</span><span className="soft settings-value">{CONTACT}</span></a>
          <button type="button" className="settings-row danger" onClick={() => setAsking('erase')}>기록 삭제<Icon name="next" size={20} /></button>
        </section>
      </div>

      {asking === 'erase' && (
        <Dialog label="기록 삭제 확인" onClose={working ? undefined : close}>
          <h2>내 기록을 모두 지울까요?</h2>
          <p className="erase-text">총점, 별, 코인, 아이템과 계정이 사라져요.<br />지운 기록은 되돌릴 수 없어요.</p>
          {relogin && <p role="alert" className="alert dialog-alert">로그인한 지 오래됐어요.<br />같은 Google 계정으로 다시 로그인하면 이어서 지워요</p>}
          {blocked && <PopupBlocked />}
          {failure}
          <div className="erase-actions">
            <Button disabled={working} onClick={close}>취소</Button>
            {relogin
              ? <Button look="danger" disabled={working} onClick={() => void loginAndErase()}>{working ? '지우는 중' : '다시 로그인'}</Button>
              : <Button look="danger" disabled={working} onClick={() => void run('erase')}>{working ? '지우는 중' : failed ? '다시 시도' : '기록 삭제'}</Button>}
          </div>
        </Dialog>
      )}
      {asking === 'signOut' && (
        <Dialog label={guest ? '게스트 로그아웃 경고' : '로그아웃'} onClose={working ? undefined : close}>
          <div className="dialog-picture signout-face"><img src={UI.sad} alt="" width={86} height={86} /></div>
          {guest ? (
            <>
              <h2 className="signout-title">로그아웃하면<br />기록을 잃어요</h2>
              <p className="signout-text">게스트 기록은 이 브라우저에만 있어요.<br />계정을 연결하면 그대로 지킬 수 있어요.</p>
            </>
          ) : !pending ? <h2 className="signout-title">로그아웃할까요?</h2> : (
            <>
              <h2 className="signout-title">아직 보내지 못한<br />기록이 있어요</h2>
              <p className="signout-text">지금 로그아웃하면 이 브라우저에만 남아요.<br />여기서 다시 로그인하면 보낼게요.</p>
            </>
          )}
          {failure}
          <div className="dialog-actions">
            {guest
              ? <LinkButton look="primary" to="/link" state={{ from: '/settings' }}>계정 연결하기</LinkButton>
              : pending && <Button look="primary" disabled={working} onClick={() => void signOut()}>{working ? '보내는 중' : '다시 보내기'}</Button>}
            <Button disabled={working} onClick={close}>취소</Button>
            <Button look="text" disabled={working} onClick={() => void run('signOut')}>{failed ? '다시 시도' : guest ? '기록을 버리고 로그아웃' : pending ? '그래도 로그아웃' : '로그아웃'}</Button>
          </div>
        </Dialog>
      )}
      {toast}
    </Frame>
  );
}
