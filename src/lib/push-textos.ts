import type { Idioma } from '@/lib/web-push-server';

const LOCALE_INTL: Record<Idioma, string> = { pt: 'pt-BR', es: 'es', en: 'en-US' };

/** "domingo, 20/12 às 09:00" no idioma do aparelho (data AAAA-MM-DD, sem fuso). */
export function quandoCulto(data: string, hora: string | null | undefined, idioma: Idioma) {
  const [a, m, d] = data.split('-').map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).toLocaleDateString(LOCALE_INTL[idioma], {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  });
  const horaCurta = (hora || '').slice(0, 5);
  if (!horaCurta) return dia;
  const as = idioma === 'pt' ? 'às' : idioma === 'es' ? 'a las' : 'at';
  return `${dia} ${as} ${horaCurta}`;
}

export function porIdiomaServidor(idioma: Idioma, pt: string, es: string, en: string) {
  return idioma === 'es' ? es : idioma === 'en' ? en : pt;
}
