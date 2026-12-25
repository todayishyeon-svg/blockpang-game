import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './app/App';
import './styles/tokens.css';
import './styles/global.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* 저장값 변경과 화면 이동이 같은 렌더에서 처리돼야 App.tsx의 문지기가 옛 주소를 보고 되돌리지 않는다. */}
    <BrowserRouter useTransitions={false}><App /></BrowserRouter>
  </StrictMode>,
);
