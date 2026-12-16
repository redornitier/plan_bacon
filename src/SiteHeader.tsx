import { useCallback, useRef, useState } from 'react';
import type { Member } from '../shared/domain';
import { Icon } from './Icon';
import { Avatar } from './Avatar';
import { useDismiss } from './useDismiss';
import { usePringueActivo } from './PringueActivo';

interface HeaderProps {
  route: string;
  profile: Member | null;
  unread: number;
  login: boolean;
  onLogin: () => void;
  onLogout: () => void;
  onNavigate: () => void;
  onRefresh: () => void;
}

export function SiteHeader({ route, profile, unread, login, onLogin, onLogout, onNavigate, onRefresh }: HeaderProps) {
  const pringue = usePringueActivo();
  const [menu, setMenu] = useState<'account' | 'nav' | null>(null);
  const account = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const close = useCallback(() => setMenu(null), []);
  useDismiss(menu === 'account' ? account : menu === 'nav' ? navigation : null, close);
  const current = (active: boolean) => active && !login ? 'page' : undefined;
  const restaurants = route === '/restaurantes' || route.startsWith('/restaurantes/');
  const counter = unread > 0 && <span className="notification-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>;
  const updates = unread ? ', ' + unread + (unread === 1 ? ' notificación nueva' : ' notificaciones nuevas') : '';
  return <header className="site-header" onClick={event => {
    if ((event.target as Element).closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      close();
      onNavigate();
    }
  }}>
    <div className="header-inner">
      <a href="#/" className="brand" aria-label="Plan Bacon, inicio">
        <img className="brand-logo" src="/brand/plan-bacon.svg" alt="Plan Bacon" width="1529" height="748"/>
      </a>
      <nav className="main-nav" aria-label="Principal" ref={navigation}>
        <button type="button" className="nav-toggle icon-button" aria-label="Secciones" aria-expanded={menu === 'nav'}
          aria-controls="sections" onClick={() => setMenu(menu === 'nav' ? null : 'nav')}>
          <Icon name={menu === 'nav' ? 'close' : 'menu'} size={24}/>
        </button>
        <div id="sections" className="nav-links" data-open={menu === 'nav'}>
          <a href="#/" aria-current={current(route === '/' || route.startsWith('/platos/'))}><Icon name="meal"/>Platos</a>
          <a href="#/restaurantes" aria-current={current(restaurants)}><Icon name="restaurant"/>Restaurantes</a>
          <a href="#/titulos" aria-current={current(route.startsWith('/titulos'))}><Icon name="trophy"/>Títulos</a>
          {!!profile?.lab_nivel && <a href="#/bacon-lab" aria-current={current(route === '/bacon-lab')}><Icon name="lab"/>Bacon Lab</a>}
        </div>
      </nav>
      <div className="header-actions">
        {profile ? <>
          <a className="icon-button inbox-shortcut" aria-label={'Abrir notificaciones' + updates}
            href="#/notificaciones" aria-current={current(route.startsWith('/notificaciones'))}>
            <Icon name="bell" size={23}/>{counter}
          </a>
          <div className="account-menu" ref={account}>
            <button type="button" className="account-toggle" aria-label={'Menú de ' + profile.nombre_visible + updates}
              aria-expanded={menu === 'account'} aria-controls="account-options"
              onClick={() => { if (!menu) onRefresh(); setMenu(menu === 'account' ? null : 'account'); }}>
              <Avatar person={profile}/><Icon name="down" size={16}/>
            </button>
            <div className="account-options" id="account-options" hidden={menu !== 'account'}>
              <strong>{profile.nombre_visible}</strong>
              <a href="#/mi-perfil"><Icon name="user"/>Mi perfil</a>
              <a href="#/notificaciones"><Icon name="bell"/>Notificaciones{counter}</a>
              <a href="#/mi-perfil/titulos"><Icon name="trophy"/>Mis títulos y firma</a>
              {pringue && <a href="#/pringue"><Icon name="star"/>Mi pringue</a>}
              {!!profile.lab_nivel && <a href="#/bacon-lab"><Icon name="lab"/>Bacon Lab</a>}
              {(profile.administrador || profile.lab_nivel === 1) && <a href="#/administracion"><Icon name="settings"/>Administrar la mesa</a>}
              <button type="button" className="text-button" onClick={() => { close(); onLogout(); }}><Icon name="exit"/>Cerrar sesión</button>
            </div>
          </div>
        </> : !login && <button className="header-login secondary" onClick={onLogin}><Icon name="user" size={18}/>Entrar</button>}
      </div>
    </div>
  </header>;
}
