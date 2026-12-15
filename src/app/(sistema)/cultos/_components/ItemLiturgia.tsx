'use client';

import { useState } from 'react';
import { useLocale } from '@/i18n/provider';
import { porIdioma } from '@/i18n/por-idioma';
import { tiposLiturgicosPadrao, HABILITAR_BOLETIM_SECOES_NEXT, type CanticoNoItem } from '../_lib/tipos';
import { getRepertorioTextos } from '../_lib/canticos';
import { updateLocalizedDraftValue } from '../_lib/boletim';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { PublicCanticoTextarea } from './PublicCanticoTextarea';
import { LinhaCantico } from './LinhaCantico';

// --- ITEM DA LITURGIA (linha) ---
export function ItemLiturgia({ item, index, canticos, onCreate, onUpdate, onRemove, onMove, isLideranca, podVerTom, canEditarMusica }: any) {
  const locale = useLocale();
  const tr = (pt: string, es: string, en: string) => porIdioma(locale, pt, es, en);
  const [expandido, setExpandido] = useState(true);
  const tiposDisponiveis = item.tiposLiturgicosDisponiveis || tiposLiturgicosPadrao(locale);
  const tipoInputId = `tipo-liturgico-${index}`;
  const nomeItemPadrao = `${tr('Item', 'Elemento', 'Item')} ${index + 1}`;
  const tituloItem = item.tipo?.trim() || nomeItemPadrao;
  const textosRepertorio = getRepertorioTextos(canticos, locale);
  const mostrarHorarioInterno = HABILITAR_BOLETIM_SECOES_NEXT && isLideranca;

  const adicionarCantico = () => {
    onUpdate({ ...item, canticos_lista: [...item.canticos_lista, { cantico_id: null, tom: null }] });
  };

  const atualizarCantico = (idx: number, nova: CanticoNoItem) => {
    const lista = [...item.canticos_lista];
    lista[idx] = nova;
    onUpdate({ ...item, canticos_lista: lista });
  };

  const removerCantico = (idx: number) => {
    onUpdate({ ...item, canticos_lista: item.canticos_lista.filter((_: any, i: number) => i !== idx) });
  };

  return (
    <div className="group overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm transition-all hover:border-emerald-200 hover:shadow-[0_20px_50px_-30px_rgba(5,150,105,0.35)]">
      {/* Cabeçalho do item */}
      {/* No celular os botões (subir, descer, apagar, recolher) descem para
          uma linha própria, para o nome do momento não sumir espremido. */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-[linear-gradient(180deg,rgba(248,250,252,0.95),rgba(255,255,255,0.98))] px-3 py-3 sm:flex-nowrap sm:items-start sm:gap-4 sm:px-5 sm:py-5">
        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-sm font-black text-emerald-700 shadow-inner sm:h-11 sm:w-11">
          {index + 1}
        </div>

        <div className="min-w-0 flex-1">
          <p className="hidden text-[11px] font-black uppercase tracking-[0.24em] text-slate-400 sm:block">
            {tr('Momento da liturgia', 'Momento de la liturgia', 'Part of the service')}
          </p>
          <h3 className="truncate text-base font-black text-slate-900 sm:mt-1 sm:text-lg">{tituloItem}</h3>
          <p className="mt-1 hidden text-sm text-slate-500 sm:block">
            {tr(
              'Edite abaixo o nome desta etapa, o texto que vai aparecer no boletim e as observações internas.',
              'Edita abajo el nombre de esta parte, el texto que aparecerá en el boletín y las notas internas.',
              'Edit the name of this part, the text shown in the bulletin and the internal notes below.'
            )}
          </p>
        </div>

        <div className="flex basis-full items-center justify-end gap-1.5 sm:basis-auto sm:self-start">
          {isLideranca && (
            <div className="flex items-center gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
              <button onClick={() => onMove('cima')} aria-label={tr('Subir', 'Subir', 'Move up')} className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-base text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-600 active:bg-slate-200 sm:h-10 sm:w-10 sm:border-0 sm:text-slate-400">↑</button>
              <button onClick={() => onMove('baixo')} aria-label={tr('Descer', 'Bajar', 'Move down')} className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-base text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-600 active:bg-slate-200 sm:h-10 sm:w-10 sm:border-0 sm:text-slate-400">↓</button>
              <button onClick={onRemove} aria-label={tr('Apagar momento', 'Borrar momento', 'Delete item')} className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-base text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500 active:bg-red-100 sm:h-10 sm:w-10 sm:border-0 sm:text-slate-300">🗑</button>
            </div>
          )}

          <button onClick={() => setExpandido(!expandido)} aria-label={expandido ? tr('Recolher', 'Contraer', 'Collapse') : tr('Expandir', 'Expandir', 'Expand')} className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-600 active:bg-slate-100 sm:h-10 sm:w-10 sm:border-0 sm:text-slate-400">
          {expandido ? '▲' : '▼'}
          </button>
        </div>
      </div>

      {expandido && (
        <div className="space-y-3 px-3 py-3 sm:space-y-5 sm:px-5 sm:py-5">
          <div className="space-y-3 sm:space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 sm:p-4">
              <span className="hidden rounded-full bg-white px-3 py-1 sm:inline-flex text-[11px] font-black uppercase tracking-[0.22em] text-emerald-700 shadow-sm">
                {tr('Comece aqui', 'Empieza aquí', 'Start here')}
              </span>
              <label className="block text-xs font-black sm:mt-3 uppercase tracking-[0.22em] text-slate-400">
                {tr('Nome da etapa', 'Nombre de la parte', 'Name of this part')}
              </label>
              <p className="mt-2 hidden text-sm leading-6 text-slate-500 sm:block">
                {tr(
                  'Dê o nome deste momento do culto. Você pode digitar livremente ou aproveitar uma sugestão já usada pela igreja.',
                  'Ponle nombre a este momento del culto. Puedes escribir libremente o usar una sugerencia que la iglesia ya usó.',
                  'Name this part of the service. Type freely or pick a suggestion your church has used before.'
                )}
              </p>
              {isLideranca ? (
                <>
                  <input
                    list={tipoInputId}
                    value={item.tipo}
                    onChange={e => onUpdate({ ...item, tipo: e.target.value })}
                    onBlur={e => onUpdate({ ...item, tipo: e.target.value.trim() || nomeItemPadrao })}
                    placeholder={tr('Ex.: Pregação da Palavra', 'Ej.: Predicación de la Palabra', 'E.g. Preaching of the Word')}
                    className="mt-3 w-full rounded-2xl border border-slate-200 bg-white px-3 py-3 sm:px-4 text-base font-semibold text-slate-800 outline-none transition-colors focus:border-emerald-400"
                  />
                  <datalist id={tipoInputId}>
                    {tiposDisponiveis.map((t: string) => <option key={t} value={t} />)}
                  </datalist>
                </>
              ) : (
                <div className="mt-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-base font-semibold text-slate-800">
                  {tituloItem}
                </div>
              )}
            </div>

            {mostrarHorarioInterno && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 sm:p-4">
                <span className="hidden rounded-full bg-white px-3 py-1 sm:inline-flex text-[11px] font-black uppercase tracking-[0.22em] text-slate-500 shadow-sm">
                  {tr('Próxima etapa', 'Siguiente paso', 'Next step')}
                </span>
                <label className="block text-xs font-black sm:mt-3 uppercase tracking-[0.22em] text-slate-400">
                  {tr('Horário interno', 'Horario interno', 'Internal timing')}
                </label>
                <p className="mt-2 hidden text-sm leading-6 text-slate-500 sm:block">
                  {tr(
                    'Esse campo ajuda a equipe a se organizar. Você pode usar formatos como',
                    'Este campo ayuda al equipo a organizarse. Puedes usar formatos como',
                    'This helps the team stay organized. You can use formats like'
                  )}{' '}
                  <code>09:30</code> {tr('ou', 'o', 'or')} <code>{tr('9h30-9h40', '9:30-9:40', '9:30-9:40')}</code>.
                </p>
                <input
                  value={item.horario || ''}
                  onChange={e => onUpdate({ ...item, horario: e.target.value })}
                  placeholder={tr('Ex.: 9h30-9h40', 'Ej.: 9:30-9:40', 'E.g. 9:30-9:40')}
                  className="mt-3 w-full rounded-2xl border border-slate-200 bg-white px-3 py-3 sm:px-4 text-base text-slate-700 outline-none transition-colors focus:border-emerald-400"
                />
              </div>
            )}
          </div>

          {/* Campo público */}
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-3 sm:p-4">
              <span className="hidden rounded-full bg-white px-3 py-1 sm:inline-flex text-[11px] font-black uppercase tracking-[0.22em] text-emerald-700 shadow-sm">
                {tr('Texto visível', 'Texto visible', 'Visible text')}
              </span>
              <label className="mb-2 flex items-center sm:mt-3 gap-1.5 text-xs font-black text-emerald-600 uppercase tracking-widest">
                <span>📢</span> {tr('Público', 'Público', 'Public')}
              </label>
              <p className="mb-3 text-sm leading-6 text-emerald-900/70">
                <span dangerouslySetInnerHTML={{ __html: textosRepertorio.ajudaPublico }} />
              </p>
            <PublicCanticoTextarea
              value={item.conteudo_publico || ''}
              onChange={(conteudo) =>
                onUpdate({
                  ...item,
                  conteudo_publico: conteudo,
                  conteudo_publico_i18n: updateLocalizedDraftValue(
                    item.conteudo_publico_i18n,
                    locale,
                    conteudo
                  ),
                })
              }
              canticos={canticos}
              disabled={!isLideranca}
              placeholder={textosRepertorio.placeholderPublico}
              className="w-full rounded-2xl border border-emerald-200 bg-white px-3 py-3 text-base sm:px-4 text-slate-700 outline-none transition-colors focus:border-emerald-400 resize-none disabled:cursor-default disabled:bg-transparent disabled:border-transparent disabled:px-0 disabled:py-0 placeholder:text-slate-300"
            />
          </div>

          {/* Campo interno */}
          {isLideranca && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4">
              <span className="hidden rounded-full bg-white px-3 py-1 sm:inline-flex text-[11px] font-black uppercase tracking-[0.22em] text-slate-500 shadow-sm">
                {tr('Orientação da equipe', 'Orientación del equipo', 'Team notes')}
              </span>
              <label className="mb-2 flex items-center sm:mt-3 gap-1.5 text-xs font-black text-slate-400 uppercase tracking-widest">
                <span>🔒</span> {tr('Interno', 'Interno', 'Internal')}
              </label>
              <p className="mb-3 hidden text-sm leading-6 text-slate-500 sm:block">
                {tr(
                  'Use este espaço para instruções da equipe, lembretes, nomes de pessoas, observações de condução e tudo o que não deve ir para o público.',
                  'Usa este espacio para instrucciones del equipo, recordatorios, nombres, notas de conducción y todo lo que no debe ser público.',
                  'Use this for team instructions, reminders, names, leading notes and anything that should not be public.'
                )}
              </p>
              <AutoResizeTextarea
                value={item.descricao || ''}
                onChange={e => onUpdate({ ...item, descricao: e.target.value })}
                placeholder={tr('Ex.: Quem conduz, qual salmo será lido, orientação para a equipe...', 'Ej.: Quién dirige, qué salmo se leerá, orientación para el equipo...', 'E.g. who leads, which psalm is read, notes for the team...')}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-3 text-base sm:px-4 text-slate-600 outline-none transition-colors focus:border-slate-400 resize-none placeholder:text-slate-300"
              />
            </div>
          )}

          {/* Cânticos */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
            <div className="mb-2 sm:mb-3">
              <span className="hidden rounded-full bg-slate-100 px-3 py-1 sm:inline-flex text-[11px] font-black uppercase tracking-[0.22em] text-slate-600 shadow-sm">
                {tr('Finalize aqui', 'Termina aquí', 'Finish here')}
              </span>
              <label className="flex items-center gap-1.5 text-xs sm:mt-3 font-black uppercase tracking-widest text-slate-400">
                <span>🎵</span> {textosRepertorio.rotuloPlural}
              </label>
              <p className="mt-2 hidden text-sm leading-6 text-slate-500 sm:block">
                {onCreate
                  ? textosRepertorio.descricaoSecaoComCadastro
                  : textosRepertorio.descricaoSecaoSemCadastro}
              </p>
            </div>
            {item.canticos_lista.map((m: CanticoNoItem, idx: number) => (
              <LinhaCantico
                key={idx}
                musica={m}
                canticos={canticos}
                onChange={(nova: CanticoNoItem) => atualizarCantico(idx, nova)}
                onRemove={() => removerCantico(idx)}
                podVerTom={podVerTom}
                onCreate={onCreate}
                canEditarMusica={canEditarMusica}
              />
            ))}
            {canEditarMusica && (
              <button
                onClick={adicionarCantico}
                className="mt-3 ml-2 text-emerald-600 hover:text-emerald-800 text-base font-bold flex items-center gap-2 hover:bg-emerald-50 px-3 py-2.5 rounded-xl transition-colors active:bg-emerald-100"
              >
                <span>🎵</span> {textosRepertorio.acaoAdicionar}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
