import { useState } from 'react';
import { localComment } from '../services/local';
import { saveComment } from '../services/save';
import { clip, COMMENT_MAX, textProblem, tidy } from '../services/text';

/** 한 줄 소감. 칸을 벗어나거나 Enter를 누르면 저장한다. 저장하지 못한 글은 이 기기에 남았다가 다시 보내진다. */
export function CommentField({ uid, guest }: { uid: string; guest: boolean }) {
  const [text, setText] = useState(() => localComment(uid).read()?.text ?? '');
  const [saved, setSaved] = useState(false);
  const problem = textProblem(text);

  const save = async () => {
    const next = tidy(text);
    if (problem || next === (localComment(uid).read()?.text ?? '')) return;
    const { pending } = await saveComment(next);
    setSaved(!pending);
  };
  const help = problem ?? (guest ? 'Google 계정에 연결하면 랭킹에 보여요' : saved ? '소감을 랭킹에 저장했어요' : '다 적으면 저절로 저장돼요');
  return (
    <>
      <label htmlFor="comment"><strong>한 줄 소감 (선택)</strong><span className="soft">{text.length}/{COMMENT_MAX}</span></label>
      <input
        id="comment" type="text" className="field" autoComplete="off" enterKeyHint="done" placeholder="랭킹에 함께 보여요" aria-describedby="comment-help" aria-invalid={problem !== null}
        value={text} onChange={(e) => { setText(clip(e.target.value, COMMENT_MAX)); setSaved(false); }}
        onBlur={() => void save()} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
      />
      <p id="comment-help" aria-live="polite" className={`success-help ${problem ? 'invalid' : 'soft'}`}>{help}</p>
    </>
  );
}
