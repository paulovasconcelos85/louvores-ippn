'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronRight } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { useLocale } from '@/i18n/provider';
import { getIntlLocale } from '@/i18n/config';
import { porIdioma } from '@/i18n/por-idioma';
import { supabase } from '@/lib/supabase';
import { resolvePessoaIdForCurrentUser } from '@/lib/client-current-person';
import { camposDaResposta, dataLocalISO, horaCurta, rotuloTipoCulto, type RespostaEscala as Resposta } from '@/lib/escalas';
import { RespostaEscala } from '@/components/escalas/RespostaEscala';

interface MinhaFuncao {
  id: string;
  confirmado: boolean | null;
  status: string | null;
  observacoes: string | null;
  tags_funcoes: { nome: string; icone: string | null } | null;
}

interface MinhaEscala {
  id: string;
  titulo: string;
  data: string;
  hora_inicio: string;
  tipo_culto: string | null;
  escalas_funcoes: MinhaFuncao[];
}

const QUANTAS = 3;

/**
 * No painel: as próximas escalas da pessoa, com a resposta ali mesmo. Some
 * quando ela não está escalada; o caminho para o mês inteiro é o atalho
 * "Escalas".
 */
export function MinhasProximasEscalas({ user, igrejaId }: { user: User; igrejaId: string | null }) {
  const locale = useLocale();
  const intlLocale = getIntlLocale(locale);
  const tr = useCallback((pt: string, es: string, en: string) => porIdioma(locale, pt, es, en), [locale]);
  const [escalas, setEscalas] = useState<MinhaEscala[]>([]);

  const carregar = useCallback(async () => {
    try {
      const pessoaId = await resolvePessoaIdForCurrentUser(user, { allowLegacyTemAcesso: false });
      if (!pessoaId) return setEscalas([]);

      let query = supabase
        .from('escalas')
        .select(`
          id, titulo, data, hora_inicio, tipo_culto,
          escalas_funcoes!inner ( id, confirmado, status, observacoes, pessoa_id, tags_funcoes ( nome, icone ) )
        `)
        .eq('escalas_funcoes.pessoa_id', pessoaId)
        .gte('data', dataLocalISO())
        .eq('status', 'publicada')
        .order('data', { ascending: true })
        .order('hora_inicio', { ascending: true })
        .limit(QUANTAS);
      if (igrejaId) query = query.eq('igreja_id', igrejaId);

      const { data, error } = await query;
      if (error) throw error;
      setEscalas((data || []) as unknown as MinhaEscala[]);
    } catch (error) {
      console.error('Erro ao buscar minhas escalas:', error);
      setEscalas([]);
    }
  }, [user, igrejaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (escalas.length === 0) return null;

  const aoResponder = (escalaId: string, resposta: Resposta, motivo: string | null) =>
    setEscalas((atual) =>
      atual.map((e) =>
        e.id !== escalaId
          ? e
          : {
              ...e,
              escalas_funcoes: e.escalas_funcoes.map((f) => ({
                ...f,
                ...camposDaResposta(resposta),
                ...(resposta === 'recusado' ? { observacoes: motivo } : {}),
              })),
            }
      )
    );

  const rotuloData = (data: string) => {
    const [a, m, d] = data.split('-').map(Number);
    const dia = new Date(a, m - 1, d);
    const hoje = dataLocalISO();
    const amanha = new Date();
    amanha.setDate(amanha.getDate() + 1);
    if (data === hoje) return tr('Hoje', 'Hoy', 'Today');
    if (data === dataLocalISO(amanha)) return tr('Amanhã', 'Mañana', 'Tomorrow');
    const texto = dia.toLocaleDateString(intlLocale, { weekday: 'long', day: 'numeric', month: 'short' });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  };

  return (
    <section
      aria-label={tr('Suas próximas escalas', 'Tus próximas escalas', 'Your upcoming schedules')}
      className="overflow-hidden rounded-2xl border border-emerald-300 bg-white shadow-sm"
    >
      <div className="flex items-center gap-2 border-b border-emerald-100 bg-emerald-50 px-4 py-2.5">
        <CalendarDays className="h-5 w-5 text-emerald-700" aria-hidden />
        <h2 className="flex-1 text-sm font-bold text-emerald-900">
          {tr('Você está escalado', 'Estás asignado', "You're scheduled")}
        </h2>
        <Link href="/escalas" className="inline-flex min-h-10 items-center gap-0.5 text-sm font-medium text-emerald-800 hover:underline">
          {tr('Ver todas', 'Ver todas', 'See all')}
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      <ul className="divide-y divide-slate-100">
        {escalas.map((e) => (
          <li key={e.id} className="px-4 py-3">
            <p className="text-sm text-slate-900">
              <span className="font-bold">{rotuloData(e.data)}</span>
              {' · '}
              {horaCurta(e.hora_inicio)}
              {' · '}
              <span className="text-slate-600">{e.titulo || rotuloTipoCulto(e.tipo_culto, tr)}</span>
            </p>
            <p className="mb-2 text-sm text-emerald-800">
              {e.escalas_funcoes
                .map((f) => `${f.tags_funcoes?.icone || ''} ${f.tags_funcoes?.nome || ''}`.trim())
                .filter(Boolean)
                .join(', ')}
            </p>
            <RespostaEscala compacto funcoes={e.escalas_funcoes} onRespondido={(resposta, motivo) => aoResponder(e.id, resposta, motivo)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
