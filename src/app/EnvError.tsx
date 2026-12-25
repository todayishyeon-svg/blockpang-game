import { Frame } from '../components/Frame';
import './EnvError.css';

/** 환경 변수가 비어 있을 때 게임 대신 보여 준다. 변수 이름만 보여 주고 값은 보여 주지 않는다. */
export function EnvError({ missing }: { missing: string[] }) {
  return (
    <Frame className="env-error">
      <section role="alert" className="card">
        <h1 className="jua">설정값이 비어 있어요</h1>
        <p>.env_example을 .env로 복사해 값을 넣어 주세요</p>
        <ul>{missing.map((name) => <li key={name}>{name}</li>)}</ul>
      </section>
    </Frame>
  );
}
