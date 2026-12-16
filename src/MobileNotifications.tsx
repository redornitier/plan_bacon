import { useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { Icon } from './Icon';
import type { PushPreferences, PushStatus } from '../shared/notifications';

const base = '/api/mi-perfil/notificaciones/push';
const choices: [keyof PushPreferences, string][] = [
  ['respuestas', 'Respuestas en mis conversaciones'],
  ['valoraciones', 'Valoraciones de platos que ya he valorado'],
  ['gustos', 'Me gusta en mi perfil'],
];

function pushRequest<T>(owner: string, path: string, method: string, data: object) {
  return api<T>(base + path, { method, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ perfil_id: owner, ...data }) });
}
function applicationKey(value: string) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
}
export function MobileNotifications({ owner }: { owner: string }) {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone;
  const needsIcon = apple && !installed;
  const supported = !needsIcon && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [state, setState] = useState<PushStatus | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [revision, retry] = useState(0);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (!supported || !opened) return;
    let active = true;
    async function load() {
      setPermission(Notification.permission);
      try {
        await navigator.serviceWorker.register('/avisos-sw.js');
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        const result = await pushRequest<PushStatus>(owner, '/estado', 'POST', { endpoint: sub?.endpoint });
        if (active) { setRegistration(reg); setState(result); setError(''); }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'No se pudieron cargar los avisos móviles.'); }
    }
    void load();
    return () => { active = false; };
  }, [owner, supported, revision, opened]);
  useEffect(() => {
    if (!supported) return;
    const update = () => { if (!document.hidden) setPermission(Notification.permission); };
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => { document.removeEventListener('visibilitychange', update); window.removeEventListener('focus', update); };
  }, [supported]);

  async function change(action: 'activar' | 'desactivar' | 'prueba' | 'preferencias', preferences?: PushPreferences) {
    if (busy || !registration || !state) return;
    setBusy(true); setNotice(''); setError('');
    try {
      if (action === 'activar') {
        // iOS requires the permission prompt to start within the tap handler.
        const granted = await Notification.requestPermission();
        setPermission(granted);
        if (granted !== 'granted') { if (granted === 'default') setNotice('Puedes activar los avisos cuando quieras.'); return; }
      }
      let sub = await registration.pushManager.getSubscription();
      if (action === 'activar') {
        sub ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationKey(state.clave) });
        await pushRequest(owner, '', 'PUT', { endpoint: sub.endpoint, ...sub.toJSON().keys });
        setState(await pushRequest<PushStatus>(owner, '/estado', 'POST', { endpoint: sub.endpoint }));
      } else if (action === 'desactivar') {
        if (sub) {
          await pushRequest(owner, '', 'DELETE', { endpoint: sub.endpoint });
          setState({ ...state, preferencias: null });
          await sub.unsubscribe();
        } else setState({ ...state, preferencias: null });
        setNotice('Avisos desactivados en este móvil.');
      } else if (!sub) {
        setState({ ...state, preferencias: null }); setNotice('Vuelve a activar los avisos en este dispositivo.');
      } else if (action === 'prueba') {
        await pushRequest(owner, '/prueba', 'POST', { endpoint: sub.endpoint });
        setNotice('Prueba enviada. Busca el aviso de Plan Bacon en tu dispositivo.');
      } else if (preferences) {
        await pushRequest(owner, '/preferencias', 'PUT', { endpoint: sub.endpoint, ...preferences });
        setState({ ...state, preferencias: preferences }); setNotice('Preferencias guardadas.');
      }
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 410)) {
        const stale = await registration.pushManager.getSubscription();
        await stale?.unsubscribe().catch(() => false);
        setState({ ...state, preferencias: null });
      }
      setError(e instanceof ApiError ? e.message : 'No pudimos completar el cambio. Comprueba los permisos y vuelve a intentarlo.');
    } finally { setBusy(false); }
  }
  const enabled = state?.preferencias && permission === 'granted';
  return <details className="mobile-alerts" onToggle={e => { if (e.currentTarget.open) setOpened(true); }}>
    <summary><Icon name="bell"/>Avisos en este móvil<Icon name="down"/></summary>
    {needsIcon ? <><p>En iPhone o iPad necesitas iOS o iPadOS 16.4 o posterior.</p>
      <ol><li>En Chrome o Safari, toca <strong>Compartir → Añadir a pantalla de inicio</strong>.</li>
        <li>Si aparece «Abrir como app web», actívalo y toca <strong>Añadir</strong>.</li>
        <li>Abre el icono de Plan Bacon y entra en <strong>Notificaciones → Activar avisos en este móvil → Permitir</strong>.</li></ol></>
      : !supported ? <p>{apple ? 'Comprueba que tienes iOS o iPadOS 16.4 o posterior.' : 'Este navegador no admite avisos móviles. En Android puedes usar Chrome.'}</p>
      : permission === 'denied' ? <p>{apple ? 'En Ajustes → Notificaciones → Plan Bacon, activa «Permitir notificaciones».' : 'Abre los permisos de este sitio en tu navegador y permite las notificaciones. Comprueba también el permiso del navegador en los ajustes del móvil.'}</p>
      : !state ? (!error && <p role="status">Comprobando los avisos de este dispositivo…</p>)
      : enabled ? <><p className="push-active" role="status">Avisos activados en este móvil</p>
        <fieldset disabled={busy}><legend>Qué quieres recibir</legend>{choices.map(([key, title]) =>
          <label key={key}><input type="checkbox" checked={!!state?.preferencias?.[key]} onChange={e =>
            void change('preferencias', { ...state!.preferencias!, [key]: e.target.checked })}/>{title}</label>)}</fieldset>
        <div className="push-actions"><button className="secondary" disabled={busy} onClick={() => change('prueba')}>Enviar aviso de prueba</button>
          <button className="text-button" disabled={busy} onClick={() => change('desactivar')}>Desactivar avisos en este móvil</button></div></>
      : <><p>Recibe las respuestas aunque Plan Bacon esté cerrado. Toca el botón y elige <strong>Permitir</strong>.</p>
        <button className="secondary" disabled={busy || !state} onClick={() => change('activar')}>Activar avisos en este móvil</button></>}
    {error && <div role="alert" className="field-error">{error} {!state && <button className="text-button" onClick={() => { setError(''); retry(n => n + 1); }}>Reintentar</button>}</div>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
