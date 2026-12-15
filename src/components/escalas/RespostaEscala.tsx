'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { useLocale } from '@/i18n/provider';
import { porIdioma } from '@/i18n/por-idioma';
import { respostaDe, type RespostaEscala as Resposta } from '@/lib/escalas';
import { responderEscala } from '@/lib/escalas-client';

interface FuncaoMinha {
  id: string;
  status?: string | null;
  confirmado?: boolean | null;
  observacoes?: string | null;
}

/**
 * O que a pessoa responde à escala: "Confirmar" ou "Não posso" (com motivo
 * opcional para a liderança). Vale para todas as funções dela naquele culto.
 */
export function RespostaEscala({
  funcoes,
  onRespondido,
  compacto = false,
}: {
  funcoes: FuncaoMinha[];
  onRespondido: (resposta: Resposta, motivo: string | null) => void;
  compacto?: boolean;
}) {
  const locale = useLocale();
  const tr = (pt: string, es: string, en: string) => porIdioma(locale, pt, es, en);
  const [enviando, setEnviando] = useState<Resposta | null>(null);
  const [avisando, setAvisando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');

  const respostas = funcoes.map(respostaDe);
  const atual: Resposta = respostas.includes('recusado')
    ? 'recusado'
    : respostas.length > 0 && respostas.every((r) => r === 'confirmado')
      ? 'confirmado'
      : 'pendente';
  const motivoAtual = funcoes.find((f) => respostaDe(f) === 'recusado')?.observacoes || null;

  const responder = async (resposta: Resposta) => {
    setEnviando(resposta);
    setErro('');
    try {
      await responderEscala(funcoes.map((f) => f.id), resposta, motivo);
      setAvisando(false);
      onRespondido(resposta, resposta === 'recusado' ? motivo.trim() || null : null);
      setMotivo('');
    } catch {
      setErro(tr('Não foi possível enviar sua resposta. Tente de novo.', 'No se pudo enviar tu respuesta. Inténtalo de nuevo.', 'Could not send your answer. Try again.'));
    } finally {
      setEnviando(null);
    }
  };

  const altura = compacto ? 'min-h-10' : 'min-h-11';

  if (avisando) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-3">
        <label className="block text-sm font-medium text-red-900">
          {tr('Avisar a liderança que você não pode', 'Avisar al liderazgo que no puedes', "Tell the leaders you can't make it")}
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder={tr('Motivo (opcional): viagem, trabalho...', 'Motivo (opcional): viaje, trabajo...', 'Reason (optional): travel, work...')}
            className="mt-2 w-full resize-none rounded-lg border border-red-200 bg-white px-3 py-2 text-base text-slate-800 outline-none focus:border-red-400"
          />
        </label>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => void responder('recusado')}
            disabled={enviando !== null}
            className={`${altura} inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60`}
          >
            {enviando === 'recusado' && <Loader2 className="h-4 w-4 animate-spin" />}
            {tr('Avisar que não posso', 'Avisar que no puedo', "Send: I can't")}
          </button>
          <button
            type="button"
            onClick={() => { setAvisando(false); setMotivo(''); }}
            disabled={enviando !== null}
            className={`${altura} rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50`}
          >
            {tr('Voltar', 'Volver', 'Back')}
          </button>
        </div>
        {erro && <p role="alert" className="mt-2 text-sm text-red-700">{erro}</p>}
      </div>
    );
  }

  return (
    <div>
      {atual === 'pendente' ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void responder('confirmado')}
            disabled={enviando !== null}
            className={`${altura} inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60`}
          >
            {enviando === 'confirmado' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {tr('Confirmar', 'Confirmar', 'Confirm')}
          </button>
          <button
            type="button"
            onClick={() => { setErro(''); setAvisando(true); }}
            disabled={enviando !== null}
            className={`${altura} rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50`}
          >
            {tr('Não posso', 'No puedo', "Can't make it")}
          </button>
        </div>
      ) : atual === 'confirmado' ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-800">
            <CheckCircle2 className="h-4 w-4" />
            {tr('Presença confirmada', 'Asistencia confirmada', 'Attendance confirmed')}
          </span>
          <button
            type="button"
            onClick={() => { setErro(''); setAvisando(true); }}
            className="min-h-10 rounded-lg px-2 text-sm text-slate-500 underline-offset-2 hover:underline"
          >
            {tr('Não vou mais poder', 'Ya no podré', "I can't anymore")}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 text-sm text-red-800">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <XCircle className="h-4 w-4" />
              {tr('Você avisou que não pode', 'Avisaste que no puedes', "You said you can't make it")}
            </span>
            {motivoAtual && <span className="block truncate text-red-700/80">“{motivoAtual}”</span>}
          </span>
          <button
            type="button"
            onClick={() => void responder('confirmado')}
            disabled={enviando !== null}
            className="min-h-10 rounded-lg px-2 text-sm font-medium text-emerald-700 underline-offset-2 hover:underline"
          >
            {enviando === 'confirmado' ? <Loader2 className="h-4 w-4 animate-spin" /> : tr('Posso ir, sim', 'Sí puedo ir', 'I can make it')}
          </button>
        </div>
      )}
      {erro && <p role="alert" className="mt-2 text-sm text-red-700">{erro}</p>}
    </div>
  );
}
