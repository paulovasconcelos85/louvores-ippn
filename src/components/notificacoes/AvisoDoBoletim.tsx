'use client';

import { useEffect, useState } from 'react';
import { Bell, BellRing, Loader2 } from 'lucide-react';
import { useLocale } from '@/i18n/provider';
import { porIdioma } from '@/i18n/por-idioma';
import {
  ativarNotificacoes,
  estadoNotificacoes,
  type EstadoNotificacoes,
} from '@/lib/web-push-client';

/**
 * No boletim público: "Receber aviso do boletim". Funciona sem login; o
 * aparelho só fica ligado à igreja, para saber quando o boletim sai.
 */
export function AvisoDoBoletim({
  igrejaId,
  className,
  classeDica,
}: {
  igrejaId: string | null;
  className: string;
  classeDica: string;
}) {
  const locale = useLocale();
  const tr = (pt: string, es: string, en: string) => porIdioma(locale, pt, es, en);
  const [estado, setEstado] = useState<EstadoNotificacoes>('carregando');
  const [ocupado, setOcupado] = useState(false);
  const [dica, setDica] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    estadoNotificacoes().then((e) => { if (ativo) setEstado(e); });
    return () => { ativo = false; };
  }, []);

  if (!igrejaId || estado === 'carregando' || estado === 'sem_suporte') return null;

  const alternar = async () => {
    if (estado === 'instalar_no_iphone') {
      setDica(
        tr(
          'No iPhone, os avisos chegam pelo app: toque em Compartilhar (o quadrado com a seta), depois em Adicionar à Tela de Início, abra por lá e toque aqui de novo.',
          'En el iPhone, los avisos llegan por la app: toca Compartir (el cuadrado con la flecha), luego Agregar a pantalla de inicio, ábrela desde ahí y toca aquí de nuevo.',
          'On iPhone, alerts come through the app: tap Share (the square with the arrow), then Add to Home Screen, open it from there and tap here again.'
        )
      );
      return;
    }
    if (estado === 'bloqueadas') {
      setDica(
        tr(
          'As notificações estão bloqueadas neste navegador. Libere nas configurações do site e toque aqui de novo.',
          'Las notificaciones están bloqueadas en este navegador. Habilítalas en la configuración del sitio y toca aquí de nuevo.',
          'Notifications are blocked in this browser. Allow them in the site settings and tap here again.'
        )
      );
      return;
    }
    setOcupado(true);
    setDica(null);
    try {
      setEstado(await ativarNotificacoes(igrejaId, locale));
    } catch (erro) {
      console.error('Erro ao alterar aviso do boletim:', erro);
      setDica(tr('Não deu certo agora. Tente de novo.', 'No funcionó ahora. Inténtalo de nuevo.', "That didn't work. Try again."));
    } finally {
      setOcupado(false);
    }
  };

  const ligadas = estado === 'ligadas';

  // Já ligadas: só confirma. Para parar, a pessoa desliga nas configurações do
  // aparelho (aqui, desligar levaria junto os avisos de escala de quem tem login).
  if (ligadas) {
    return (
      <p className={className} role="status">
        {tr('Avisos do boletim ligados', 'Avisos del boletín activados', 'Bulletin alerts on')}
        <BellRing className="h-5 w-5 flex-shrink-0" aria-hidden />
      </p>
    );
  }

  return (
    <>
      <button type="button" onClick={() => void alternar()} disabled={ocupado} className={className}>
        {tr('Receber aviso do boletim', 'Recibir aviso del boletín', 'Get bulletin alerts')}
        {ocupado ? (
          <Loader2 className="h-5 w-5 flex-shrink-0 animate-spin" aria-hidden />
        ) : (
          <Bell className="h-5 w-5 flex-shrink-0" aria-hidden />
        )}
      </button>
      {dica ? <p className={classeDica}>{dica}</p> : null}
    </>
  );
}
