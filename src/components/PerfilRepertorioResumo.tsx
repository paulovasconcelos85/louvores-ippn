'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, Music, TriangleAlert } from 'lucide-react';
import { useLocale } from '@/i18n/provider';
import { getIntlLocale } from '@/i18n/config';
import { buildAuthenticatedHeaders } from '@/lib/auth-headers';
import {
  criarContextoTexto,
  montarResumoCurto,
  traduzir,
  type AnaliseRepertorio,
} from '@/lib/repertorio-perfil';

// O resumo do perfil da igreja pelo repertório dos últimos 12 meses, para a tela admin.
// Sem dados suficientes (ou em caso de erro) o cartão simplesmente não aparece.
export default function PerfilRepertorioResumo({ igrejaId }: { igrejaId: string }) {
  const locale = useLocale();
  const intlLocale = getIntlLocale(locale);
  const tr = (pt: string, es: string, en: string) => traduzir(locale, pt, es, en);
  const [analise, setAnalise] = useState<AnaliseRepertorio | null>(null);

  useEffect(() => {
    let ativo = true;
    const controller = new AbortController();

    const carregar = async () => {
      try {
        const params = new URLSearchParams({ igreja_id: igrejaId, periodo: '365d' });
        const response = await fetch(`/api/dashboard/repertorio?${params.toString()}`, {
          headers: await buildAuthenticatedHeaders(),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = (await response.json()) as AnaliseRepertorio;
        if (ativo) setAnalise(payload);
      } catch (error) {
        if (controller.signal.aborted || !ativo) return;
        console.error('Erro ao carregar resumo do repertório:', error);
        setAnalise(null);
      }
    };

    void carregar();

    return () => {
      ativo = false;
      controller.abort();
    };
  }, [igrejaId]);

  if (!analise) return null;
  const ctx = criarContextoTexto(locale, intlLocale);
  const resumo = montarResumoCurto(analise, ctx);
  if (!resumo) return null;

  const leitura = analise.leitura;

  return (
    <details className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm [&::-webkit-details-marker]:hidden">
        <Music className="h-4 w-4 shrink-0 text-emerald-700" />
        <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">
          {tr('Perfil da igreja pelo que ela canta', 'Perfil de la iglesia por lo que canta', 'Church profile from what it sings')}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 group-open:rotate-180" />
      </summary>
      <div className="border-t border-slate-100 px-4 py-3">
      <p className="text-base leading-7 text-slate-900">{resumo.perfil}</p>

      {resumo.atencao ? (
        <p className="mt-2 flex items-start gap-2 text-sm leading-6 text-amber-800">
          <TriangleAlert className="mt-1 h-4 w-4 shrink-0" />
          {resumo.atencao}
        </p>
      ) : null}

      <p className="mt-4 text-xs leading-5 text-slate-500">
        {tr('Últimos 12 meses', 'Últimos 12 meses', 'Last 12 months')}
        {' · '}
        {tr(
          `${analise.resumo.execucoes} músicas cantadas em ${analise.resumo.cultos} cultos`,
          `${analise.resumo.execucoes} canciones cantadas en ${analise.resumo.cultos} cultos`,
          `${analise.resumo.execucoes} songs sung in ${analise.resumo.cultos} services`
        )}
        {leitura
          ? ` · ${tr('atualizado com o culto de', 'actualizado con el culto del', 'updated with the service on')} ${ctx.formatarDataCurta(leitura.culto.data)}`
          : ''}
        {resumo.amostraPequena ? ` · ${tr('amostra ainda pequena', 'muestra aún pequeña', 'sample still small')}` : ''}
      </p>

      <Link
        href={`/dashboard?aba=repertorio&igreja_id=${igrejaId}`}
        className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:text-emerald-800"
      >
        {tr('Ver análise completa', 'Ver análisis completo', 'See full analysis')}
        <ArrowRight className="h-4 w-4" />
      </Link>
      </div>
    </details>
  );
}
