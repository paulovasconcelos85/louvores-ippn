'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, UserX } from 'lucide-react';
import { useLocale } from '@/i18n/provider';
import { getIntlLocale } from '@/i18n/config';
import { porIdioma } from '@/i18n/por-idioma';
import { dataDeISO, indisponiveisNaData, proximosDomingos, type Indisponibilidade } from '@/lib/escalas';
import { carregarIndisponibilidades, carregarNomesDaIgreja } from '@/lib/escalas-client';

const DOMINGOS = 8;

/** Para a liderança: quem avisou que está fora em cada um dos próximos domingos. */
export function DisponibilidadeDaEquipe({ igrejaId }: { igrejaId: string }) {
  const locale = useLocale();
  const intlLocale = getIntlLocale(locale);
  const tr = useCallback((pt: string, es: string, en: string) => porIdioma(locale, pt, es, en), [locale]);
  const [domingos] = useState(() => proximosDomingos(DOMINGOS));
  const [periodos, setPeriodos] = useState<Indisponibilidade[]>([]);
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;
    Promise.all([
      carregarIndisponibilidades(igrejaId, domingos[0], domingos[domingos.length - 1]),
      carregarNomesDaIgreja(igrejaId),
    ])
      .then(([lista, mapa]) => {
        if (!ativo) return;
        setPeriodos(lista);
        setNomes(mapa);
      })
      .catch((e) => {
        console.error('Erro ao carregar disponibilidade da equipe:', e);
        if (ativo) setErro(tr('Não foi possível carregar a disponibilidade da equipe.', 'No se pudo cargar la disponibilidad del equipo.', "Could not load the team's availability."));
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [igrejaId, domingos, tr]);

  const rotulo = (data: string) => {
    const texto = dataDeISO(data).toLocaleDateString(intlLocale, { weekday: 'long', day: 'numeric', month: 'long' });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-4 py-3">
        <h2 className="text-base font-bold text-slate-900">{tr('Equipe nos próximos domingos', 'Equipo en los próximos domingos', 'Team on the coming Sundays')}</h2>
        <p className="text-sm text-slate-600">{tr('Quem avisou que não pode.', 'Quién avisó que no puede.', "Who said they can't make it.")}</p>
      </div>
      {carregando ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>
      ) : erro ? (
        <p role="alert" className="px-4 py-4 text-sm text-red-800">{erro}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {domingos.map((domingo) => {
            const fora = [...indisponiveisNaData(periodos, domingo).values()]
              .map((p) => ({ ...p, nome: nomes.get(p.pessoa_id) || tr('Alguém', 'Alguien', 'Someone') }))
              .sort((a, b) => a.nome.localeCompare(b.nome));
            return (
              <li key={domingo} className="px-4 py-3">
                <p className="text-sm font-semibold text-slate-800">{rotulo(domingo)}</p>
                {fora.length === 0 ? (
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    {tr('Ninguém avisou ausência', 'Nadie avisó ausencia', 'Nobody is out')}
                  </p>
                ) : (
                  <ul className="mt-1 space-y-0.5">
                    {fora.map((p) => (
                      <li key={p.id} className="flex items-start gap-1.5 text-sm text-red-800">
                        <UserX className="mt-0.5 h-4 w-4 flex-shrink-0" />
                        <span>
                          <span className="font-medium">{p.nome}</span>
                          {p.motivo && <span className="text-red-700/80"> · {p.motivo}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
