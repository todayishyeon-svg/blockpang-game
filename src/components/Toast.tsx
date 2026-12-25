import { useCallback, useEffect, useRef, useState } from 'react';
import './Toast.css';

/** 잠깐 떴다 사라지는 안내. 화면이 toast를 원하는 높이에 둔다. */
export function useToast(bottom = 122) {
  const [message, setMessage] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const showToast = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(''), 2200);
  }, []);
  const toast = <div className="toast" aria-live="polite" style={{ bottom }}>{message && <div>{message}</div>}</div>;
  return { toast, showToast };
}
