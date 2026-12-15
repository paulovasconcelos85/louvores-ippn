'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarOff, Loader2, Plus, Trash2 } from 'lucide-react';
import { useLocale } from '@/i18n/provider';
import { getIntlLocale } from '@/i18n/config';
import { porIdioma } from '@/i18n/por-idioma';
import { dataDeISO, dataLocalISO, periodoCobre, proximosDomingos, type Indisponibilidade } from '@/lib/escalas';
import { carregarIndisponibilidades, marcarIndisponivel, removerIndisponibilidade } from '@/lib/escalas-client';

const DOMINGOS = 8;
const MESES_A_FRENTE = 12;

/**
 * Onde a pessoa avisa, de antemão, quando não pode servir. Os próximos
 * domingos ficam a um toque; viagens e outros dias vão pelo formulário. A
 * liderança vê essas datas ao montar a escala.
 */
export function MinhaDisponibilidade({ pessoaId, igrejaId }: { pessoaId: string; igrejaId: string }) {
  const locale = useLocale();
  const intlLocale = getIntlLocale(locale);
  const tr = useCallback((pt: string, es: string, en: string) => porIdioma(locale, pt, es, en), [locale]);
  const hoje = dataLocalISO();
  const domingos = proximosDomingos(DOMINGOS);

  const [periodos, setPeriodos] = useState<Indisponibilidade[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [motivo, setMotivo] = useState('');

  useEffect(() => {
    let ativo = true;
    const limite = new Date();
    limite.setMonth(limite.getMonth() + MESES_A_FRENTE);
    carregarIndisponibilidades(igrejaId, dataLocalISO(), dataLocalISO(limite), pessoaId)
      .then((lista) => { if (ativo) setPeriodos(lista); })
      .catch((e) => {
        console.error('Erro ao carregar disponibilidade:', e);
        if (ativo) setErro(tr('Não foi possível carregar suas datas.', 'No se pudieron cargar tus fechas.', 'Could not load your dates.'));
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [igrejaId, pessoaId, tr]);

  const falhou = () =>
    setErro(tr('Não foi possível salvar. Tente de novo.', 'No se pudo guardar. Inténtalo de nuevo.', 'Could not save. Try again.'));

  const adicionar = async (de: string, ate: string, porque?: string) => {
    setErro('');
    const novo = await marcarIndisponivel({ igrejaId, pessoaId, inicio: de, fim: ate, motivo: porque });
    setPeriodos((atual) => [...atual, novo].sort((a, b) => a.data_inicio.localeCompare(b.data_inicio)));
  };

  const remover = async (id: string) => {
    setErro('');
    await removerIndisponibilidade(id);
    setPeriodos((atual) => atual.filter((p) => p.id !== id));
  };

  const alternarDomingo = async (domingo: string) => {
    const cobre = periodos.find((p) => periodoCobre(p, domingo));
    // Um período maior (férias) se desfaz na lista abaixo, não pelo domingo.
    if (cobre && cobre.data_inicio !== cobre.data_fim) return;
    setOcupado(domingo);
    try {
      if (cobre) await remover(cobre.id);
      else await adicionar(domingo, domingo);
    } catch {
      falhou();
    } finally {
      setOcupado(null);
    }
  };

  const enviarPeriodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inicio) return;
    setOcupado('form');
    try {
      await adicionar(inicio, fim || inicio, motivo);
      setInicio('');
      setFim('');
      setMotivo('');
    } catch {
      falhou();
    } finally {
      setOcupado(null);
    }
  };

  const curta = (data: string) => dataDeISO(data).toLocaleDateString(intlLocale, { day: 'numeric', month: 'short' });
  const longa = (data: string) => dataDeISO(data).toLocaleDateString(intlLocale, { weekday: 'short', day: 'numeric', month: 'short' });
  const rotuloPeriodo = (p: Indisponibilidade) =>
    p.data_inicio === p.data_fim ? longa(p.data_inicio) : `${curta(p.data_inicio)} – ${curta(p.data_fim)}`;

  if (carregando) {
    return <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-emerald-700" /></div>;
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">
          {tr('Quais domingos você não pode?', '¿Qué domingos no puedes?', "Which Sundays can't you make?")}
        </h2>
        <p className="mb-3 text-sm text-slate-600">
          {tr(
            'Toque para marcar. Quem monta a escala vai ver antes de chamar você.',
            'Toca para marcar. Quien arma la escala lo verá antes de llamarte.',
            'Tap to mark. Whoever builds the schedule will see it before asking you.'
          )}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {domingos.map((domingo) => {
            const cobre = periodos.find((p) => periodoCobre(p, domingo));
            const fora = Boolean(cobre);
            const doPeriodo = cobre && cobre.data_inicio !== cobre.data_fim;
            return (
              <button
                key={domingo}
                type="button"
                aria-pressed={fora}
                disabled={ocupado !== null || Boolean(doPeriodo)}
                onClick={() => void alternarDomingo(domingo)}
                className={`flex min-h-14 flex-col items-center justify-center rounded-xl border-2 px-2 text-sm transition-colors disabled:cursor-default ${
                  fora
                    ? 'border-red-300 bg-red-50 text-red-800'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-emerald-300 hover:bg-emerald-50'
                }`}
              >
                <span className="font-semibold">
                  {ocupado === domingo ? <Loader2 className="h-4 w-4 animate-spin" /> : curta(domingo)}
                </span>
                <span className="text-xs">
                  {fora
                    ? doPeriodo
                      ? tr('No período abaixo', 'En el período abajo', 'In a period below')
                      : tr('Não posso', 'No puedo', "Can't")
                    : tr('Disponível', 'Disponible', 'Available')}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <form onSubmit={enviarPeriodo} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">
          {tr('Outra data ou período', 'Otra fecha o período', 'Another date or period')}
        </h2>
        <p className="mb-3 text-sm text-slate-600">
          {tr('Cultos de semana, viagem, férias.', 'Cultos entre semana, viaje, vacaciones.', 'Weekday services, travel, vacation.')}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium text-slate-700">
            {tr('De', 'Desde', 'From')}
            <input
              type="date"
              required
              min={hoje}
              value={inicio}
              onChange={(e) => { setInicio(e.target.value); if (fim && fim < e.target.value) setFim(''); }}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            {tr('Até (opcional)', 'Hasta (opcional)', 'Until (optional)')}
            <input
              type="date"
              min={inicio || hoje}
              value={fim}
              onChange={(e) => setFim(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base"
            />
          </label>
        </div>
        <label className="mt-3 block text-sm font-medium text-slate-700">
          {tr('Motivo (opcional, só a liderança vê)', 'Motivo (opcional, solo lo ve el liderazgo)', 'Reason (optional, only leaders see it)')}
          <input
            type="text"
            maxLength={200}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder={tr('Viagem, plantão...', 'Viaje, guardia...', 'Travel, shift...')}
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base"
          />
        </label>
        <button
          type="submit"
          disabled={!inicio || ocupado !== null}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 sm:w-auto"
        >
          {ocupado === 'form' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {tr('Marcar que não posso', 'Marcar que no puedo', "Mark as can't")}
        </button>
      </form>

      {erro && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{erro}</p>}

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 px-4 py-3 text-base font-bold text-slate-900">
          {tr('Datas que você avisou', 'Fechas que avisaste', "Dates you've marked")}
        </h2>
        {periodos.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-6 text-sm text-slate-500">
            <CalendarOff className="h-5 w-5 text-slate-300" />
            {tr('Nenhuma. Você aparece como disponível.', 'Ninguna. Apareces como disponible.', "None. You show as available.")}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {periodos.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold capitalize text-slate-900">{rotuloPeriodo(p)}</p>
                  {p.motivo && <p className="truncate text-sm text-slate-500">{p.motivo}</p>}
                </div>
                <button
                  type="button"
                  disabled={ocupado !== null}
                  onClick={async () => {
                    setOcupado(p.id);
                    try { await remover(p.id); } catch { falhou(); } finally { setOcupado(null); }
                  }}
                  aria-label={tr(`Remover ${rotuloPeriodo(p)}`, `Quitar ${rotuloPeriodo(p)}`, `Remove ${rotuloPeriodo(p)}`)}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  {ocupado === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
