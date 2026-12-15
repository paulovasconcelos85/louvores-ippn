'use client';

import { useEffect, useState } from 'react';
import { Bell, Loader2, Share, X } from 'lucide-react';
import { useLocale } from '@/i18n/provider';
import { porIdioma } from '@/i18n/por-idioma';
import {
  ativarNotificacoes,
  estadoNotificacoes,
  sincronizarNotificacoes,
  type EstadoNotificacoes,
} from '@/lib/web-push-client';

const CHAVE_DISPENSA = 'oikos:notificacoes:dispensado';

/**
 * No painel: convida a ativar as notificações neste aparelho (escalas,
 * pedidos, leads). Some quando já estão ativas ou quando a pessoa dispensa.
 */
export function AtivarNotificacoes({ igrejaId }: { igrejaId: string | null }) {
  const locale = useLocale();
  const tr = (pt: string, es: string, en: string) => porIdioma(locale, pt, es, en);
  const [estado, setEstado] = useState<EstadoNotificacoes>('carregando');
  const [dispensado, setDispensado] = useState(true);
  const [ativando, setAtivando] = useState(false);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    let ativo = true;
    setDispensado(localStorage.getItem(CHAVE_DISPENSA) === '1');
    estadoNotificacoes().then((e) => {
      if (!ativo) return;
      setEstado(e);
      // Já ativas: garante que o aparelho está ligado a quem está logado.
      if (e === 'ligadas') void sincronizarNotificacoes(igrejaId, locale);
    });
    return () => { ativo = false; };
  }, [igrejaId, locale]);

  const dispensar = () => {
    localStorage.setItem(CHAVE_DISPENSA, '1');
    setDispensado(true);
  };

  const ativar = async () => {
    setAtivando(true);
    setErro(false);
    try {
      setEstado(await ativarNotificacoes(igrejaId, locale));
    } catch (e) {
      console.error('Erro ao ativar notificações:', e);
      setErro(true);
    } finally {
      setAtivando(false);
    }
  };

  if (dispensado || !['desligadas', 'instalar_no_iphone'].includes(estado)) return null;

  return (
    <section className="relative rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
      <button
        type="button"
        onClick={dispensar}
        aria-label={tr('Agora não', 'Ahora no', 'Not now')}
        className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-start gap-3 pr-8">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <Bell className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900">
            {tr('Receba avisos neste celular', 'Recibe avisos en este celular', 'Get alerts on this phone')}
          </h2>
          {estado === 'instalar_no_iphone' ? (
            <p className="mt-1 text-sm text-slate-600">
              {tr(
                'No iPhone, as notificações funcionam com o app na tela de início: toque em',
                'En el iPhone, las notificaciones funcionan con la app en la pantalla de inicio: toca',
                'On iPhone, notifications work with the app on your Home Screen: tap'
              )}{' '}
              <Share className="inline h-4 w-4 align-text-bottom" aria-label={tr('Compartilhar', 'Compartir', 'Share')} />{' '}
              {tr(
                'e depois em "Adicionar à Tela de Início". Abra por lá e ative.',
                'y luego "Agregar a inicio". Ábrela desde ahí y actívalas.',
                'then "Add to Home Screen". Open it from there and turn them on.'
              )}
            </p>
          ) : (
            <>
              <p className="mt-1 text-sm text-slate-600">
                {tr(
                  'Saiba na hora quando for escalado e quando chegar algo para você.',
                  'Entérate al momento cuando te asignen y cuando llegue algo para ti.',
                  "Know right away when you're scheduled and when something arrives for you."
                )}
              </p>
              <button
                type="button"
                onClick={() => void ativar()}
                disabled={ativando}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {ativando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
                {tr('Ativar notificações', 'Activar notificaciones', 'Turn on notifications')}
              </button>
              {erro && (
                <p role="alert" className="mt-2 text-sm text-red-700">
                  {tr('Não deu certo agora. Tente de novo.', 'No funcionó ahora. Inténtalo de nuevo.', "That didn't work. Try again.")}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
