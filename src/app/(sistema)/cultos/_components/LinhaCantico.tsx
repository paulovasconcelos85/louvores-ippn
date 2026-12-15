'use client';

import { useLocale } from '@/i18n/provider';
import { porIdioma } from '@/i18n/por-idioma';
import { TONS_MUSICAIS_VALIDOS } from '../_lib/canticos';
import type { Cantico } from '../_lib/tipos';
import { CanticoAutocomplete } from './CanticoAutocomplete';

// --- LINHA DE CÂNTICO ---
export function LinhaCantico({ musica, canticos, onChange, onRemove, podVerTom, onCreate, canEditarMusica }: any) {
  const locale = useLocale();
  const cantico =
    canticos.find((c: Cantico) => String(c.id) === String(musica.cantico_id || '')) || null;

  return (
    // No celular o nome do cântico ganha a linha inteira; tom e remover descem
    // para a linha de baixo, em vez de espremer o campo de busca.
    <div className="mt-3 flex flex-wrap items-center gap-2 border-l-2 border-emerald-300 pl-2 sm:flex-nowrap sm:pl-3">
      <span className="hidden flex-shrink-0 text-base text-emerald-500 sm:inline">🎵</span>
      <div className="flex min-w-0 basis-full sm:basis-auto sm:flex-1">
        <CanticoAutocomplete
          value={cantico}
          onChange={c => onChange({ ...musica, cantico_id: c?.id ? String(c.id) : null })}
          canticos={canticos}
          onCreate={onCreate}
          disabled={!canEditarMusica}
        />
      </div>
      {podVerTom && (
        <select
          value={musica.tom || ''}
          onChange={e => onChange({ ...musica, tom: e.target.value })}
          disabled={!canEditarMusica}
          className="border border-slate-200 rounded-xl px-2 py-3 text-base bg-white w-28 focus:outline-none focus:border-emerald-500 disabled:bg-slate-50 flex-shrink-0 sm:w-24"
        >
          <option value="">{porIdioma(locale, 'Tom', 'Tono', 'Key')}</option>
          {TONS_MUSICAIS_VALIDOS.map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      )}
      {canEditarMusica && (
        <button onClick={onRemove} aria-label={porIdioma(locale, 'Remover cântico', 'Quitar cántico', 'Remove song')} className="ml-auto text-slate-400 hover:text-red-400 active:text-red-500 transition-colors text-2xl leading-none w-11 h-11 flex items-center justify-center flex-shrink-0 sm:ml-0 sm:text-slate-300">×</button>
      )}
    </div>
  );
}
