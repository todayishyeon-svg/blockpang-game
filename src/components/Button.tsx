import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { LinkProps } from 'react-router';
import { Link } from 'react-router';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import './Button.css';

type Look = 'primary' | 'secondary' | 'danger' | 'text';
interface Common { look?: Look; className?: string; children?: ReactNode }
type ButtonProps = Common & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'>;

const lookClass = (look: Look, className = '') => `button button-${look} press ${className}`;

export function Button({ look = 'secondary', className, ...rest }: ButtonProps) {
  return <button type="button" className={lookClass(look, className)} {...rest} />;
}

/** Google 버튼은 모양만 있다. 좁은 자리(bare)에서는 옆의 글이 10단계라고 알린다. */
export function GoogleButton({ className, bare, children = 'Google 계정에 연결' }: Common & { bare?: boolean }) {
  return <Button className={`google-button ${className ?? ''}`} disabled>{!bare && <Icon name="person" />}<span>{children}{!bare && <small>10단계에서 연결해요</small>}</span></Button>;
}

export function LinkButton({ look = 'secondary', className, ...rest }: Common & LinkProps) {
  return <Link className={lookClass(look, className)} {...rest} />;
}

/** 아이콘 아래에 짧은 이름이 붙는 네모 버튼. */
export function TileLink({ icon, iconSize = 22, className = '', children, ...rest }: Common & LinkProps & { icon: IconName; iconSize?: number }) {
  return <LinkButton className={`button-tile ${className}`} {...rest}><Icon name={icon} size={iconSize} />{children}</LinkButton>;
}

export function IconButton({ icon, className = '', ...rest }: ButtonProps & { icon: IconName; 'aria-label': string }) {
  return <button type="button" className={`icon-button press ${className}`} {...rest}><Icon name={icon} size={24} stroke={icon === 'pause' ? 4 : 2.6} /></button>;
}
