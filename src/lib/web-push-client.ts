'use client';

import { buildAuthenticatedHeaders } from '@/lib/auth-headers';

// Notificações do PWA neste aparelho: pedir permissão, inscrever e cancelar.

export type EstadoNotificacoes =
  | 'carregando'
  | 'sem_suporte' // navegador sem Web Push
  | 'instalar_no_iphone' // iPhone/iPad: só funciona com o app na tela de início
  | 'bloqueadas' // a pessoa negou; só destrava nas configurações do navegador
  | 'desligadas'
  | 'ligadas';

const CHAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';

function ehIOS() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

function abertoComoApp() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function suportaPush() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Boolean(CHAVE_PUBLICA);
}

function chaveEmBytes(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const bruto = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bruto, (c) => c.charCodeAt(0));
}

async function registro() {
  return (await navigator.serviceWorker.getRegistration('/')) || navigator.serviceWorker.register('/sw.js');
}

async function inscricaoAtual() {
  if (!suportaPush()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function estadoNotificacoes(): Promise<EstadoNotificacoes> {
  if (typeof window === 'undefined') return 'carregando';
  if (ehIOS() && !abertoComoApp()) return 'instalar_no_iphone';
  if (!suportaPush()) return 'sem_suporte';
  if (Notification.permission === 'denied') return 'bloqueadas';
  if (Notification.permission !== 'granted') return 'desligadas';
  return (await inscricaoAtual()) ? 'ligadas' : 'desligadas';
}

async function enviarInscricao(inscricao: PushSubscription, igrejaId: string | null, locale: string) {
  const json = inscricao.toJSON();
  const resposta = await fetch('/api/push/inscricao', {
    method: 'POST',
    headers: await buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys, igreja_id: igrejaId, locale }),
  });
  if (!resposta.ok) throw new Error('INSCRICAO_RECUSADA');
}

/** Pede permissão e inscreve o aparelho. Devolve o estado final. */
export async function ativarNotificacoes(igrejaId: string | null, locale: string): Promise<EstadoNotificacoes> {
  if (!suportaPush()) return 'sem_suporte';
  const permissao = await Notification.requestPermission();
  if (permissao === 'denied') return 'bloqueadas';
  if (permissao !== 'granted') return 'desligadas';

  const reg = await registro();
  await navigator.serviceWorker.ready;
  const inscricao =
    (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveEmBytes(CHAVE_PUBLICA) }));
  await enviarInscricao(inscricao, igrejaId, locale);
  return 'ligadas';
}

export async function desativarNotificacoes() {
  const inscricao = await inscricaoAtual();
  if (!inscricao) return;
  await fetch('/api/push/inscricao', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: inscricao.endpoint }),
  }).catch(() => undefined);
  await inscricao.unsubscribe();
}

/**
 * Aparelho já inscrito: reenvia a inscrição para ligá-la a quem fez login
 * (ex.: ativou no boletim sem login e depois entrou no sistema).
 */
export async function sincronizarNotificacoes(igrejaId: string | null, locale: string) {
  try {
    if (!suportaPush() || Notification.permission !== 'granted') return;
    const inscricao = await inscricaoAtual();
    if (inscricao) await enviarInscricao(inscricao, igrejaId, locale);
  } catch (erro) {
    console.warn('Não foi possível sincronizar as notificações:', erro);
  }
}

/** Avisos que saem na hora de uma ação; uma falha aqui não atrapalha a ação. */
export function dispararAviso(caminho: string, corpo: unknown) {
  void (async () => {
    try {
      await fetch(caminho, {
        method: 'POST',
        headers: await buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(corpo),
        keepalive: true,
      });
    } catch (erro) {
      console.warn('Aviso não enviado:', erro);
    }
  })();
}
