'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, X } from 'lucide-react';
import { useLocale } from '@/i18n/provider';
import { getIntlLocale } from '@/i18n/config';
import { porIdioma } from '@/i18n/por-idioma';
import { supabase } from '@/lib/supabase';
import { dataDeISO, proximosDomingos, rotuloTipoCulto } from '@/lib/escalas';

const TIPOS = ['dominical_manha', 'dominical_noite', 'quarta', 'especial'] as const;
const HORA_PADRAO: Record<(typeof TIPOS)[number], string> = {
  dominical_manha: '09:00',
  dominical_noite: '18:00',
  quarta: '19:30',
  especial: '19:00',
};

/**
 * Criar escala em três toques: tipo, dia e hora. O nome sai sozinho (dá para
 * trocar) e a escala nasce como rascunho, já abrindo a montagem da equipe.
 */
export function NovaEscala({ igrejaId, userId, onFechar }: { igrejaId: string; userId: string; onFechar: () => void }) {
  const router = useRouter();
  const locale = useLocale();
  const intlLocale = getIntlLocale(locale);
  const tr = (pt: string, es: string, en: string) => porIdioma(locale, pt, es, en);
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]>('dominical_manha');
  const [data, setData] = useState(() => proximosDomingos(1)[0]);
  const [hora, setHora] = useState(HORA_PADRAO.dominical_manha);
  const [nome, setNome] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const nomeAutomatico = () => {
    const dia = data ? dataDeISO(data).toLocaleDateString(intlLocale, { day: 'numeric', month: 'long' }) : '';
    return [rotuloTipoCulto(tipo, tr), dia].filter(Boolean).join(' · ');
  };

  const criar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    try {
      const { data: nova, error } = await supabase
        .from('escalas')
        .insert({
          titulo: nome.trim() || nomeAutomatico(),
          data,
          hora_inicio: hora,
          tipo_culto: tipo,
          status: 'rascunho',
          igreja_id: igrejaId,
          criado_por: userId,
        })
        .select('id')
        .single();
      if (error) throw error;
      router.push(`/admin/escalas/${nova.id}`);
    } catch (falha) {
      console.error('Erro ao criar escala:', falha);
      setErro(tr('Não foi possível criar a escala. Tente de novo.', 'No se pudo crear la escala. Inténtalo de nuevo.', 'Could not create the schedule. Try again.'));
      setSalvando(false);
    }
  };

  const campo = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900';

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 sm:items-center" onClick={onFechar}>
      <form
        onSubmit={criar}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-6"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">{tr('Nova escala', 'Nueva escala', 'New schedule')}</h2>
          <button
            type="button"
            onClick={onFechar}
            aria-label={tr('Fechar', 'Cerrar', 'Close')}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={tr('Culto', 'Culto', 'Service')}>
          {TIPOS.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tipo === t}
              onClick={() => { setTipo(t); setHora(HORA_PADRAO[t]); }}
              className={`min-h-11 rounded-lg border-2 px-2 text-sm font-semibold ${
                tipo === t ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {rotuloTipoCulto(t, tr)}
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="text-sm font-medium text-slate-700">
            {tr('Dia', 'Día', 'Day')}
            <input type="date" required value={data} onChange={(e) => setData(e.target.value)} className={campo} />
          </label>
          <label className="text-sm font-medium text-slate-700">
            {tr('Horário', 'Horario', 'Time')}
            <input type="time" required value={hora} onChange={(e) => setHora(e.target.value)} className={campo} />
          </label>
        </div>

        <label className="mt-3 block text-sm font-medium text-slate-700">
          {tr('Nome (opcional)', 'Nombre (opcional)', 'Name (optional)')}
          <input
            type="text"
            maxLength={120}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder={nomeAutomatico()}
            className={campo}
          />
        </label>

        {erro && <p role="alert" className="mt-3 text-sm text-red-700">{erro}</p>}

        <button
          type="submit"
          disabled={salvando || !data || !hora}
          className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          {salvando && <Loader2 className="h-5 w-5 animate-spin" />}
          {tr('Criar e montar a equipe', 'Crear y armar el equipo', 'Create and build the team')}
        </button>
      </form>
    </div>
  );
}
