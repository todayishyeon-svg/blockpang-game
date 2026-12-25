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

/** 누르면 바로 로그인 창을 여는 버튼 */
export function GoogleButton({ children, ...rest }: ButtonProps) {
  return <Button {...rest}><Icon name="person" />{children}</Button>;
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
