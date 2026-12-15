'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  UserX,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { usePermissions } from '@/hooks/usePermissions';
import { useLocale } from '@/i18n/provider';
import { getIntlLocale } from '@/i18n/config';
import { porIdioma } from '@/i18n/por-idioma';
import { supabase } from '@/lib/supabase';
import { getStoredChurchId } from '@/lib/church-utils';
import { resolvePessoaIdForCurrentUser } from '@/lib/client-current-person';
import {
  agruparPorArea,
  camposDaResposta,
  dataLocalISO,
  horaCurta,
  indisponiveisNaData,
  limitesDoMes,
  respostaDe,
  resumoRespostas,
  rotuloCategoria,
  rotuloTipoCulto,
  textoEscalaWhatsApp,
  type Indisponibilidade,
  type RespostaEscala as Resposta,
} from '@/lib/escalas';
import { abrirWhatsApp, carregarIndisponibilidades, carregarPessoasDasEscalas } from '@/lib/escalas-client';
import { useNomeIgreja } from '@/hooks/useNomeIgreja';
import { NovaEscala } from '@/components/escalas/NovaEscala';
import { FolhaDaEscala } from '@/components/escalas/FolhaDaEscala';
import { nomePublico } from '@/lib/nome-publico';
import { RespostaEscala } from '@/components/escalas/RespostaEscala';
import { MinhaDisponibilidade } from '@/components/escalas/MinhaDisponibilidade';
import { DisponibilidadeDaEquipe } from '@/components/escalas/DisponibilidadeDaEquipe';

interface FuncaoNaEscala {
  id: string;
  pessoa_id: string | null;
  confirmado: boolean | null;
  status: string | null;
  observacoes: string | null;
  tags_funcoes: { id: string; nome: string; categoria: string; cor: string | null; icone: string | null; ordem: number | null };
  pessoas: { id: string; nome: string; apelido: string | null; foto_url: string | null };
}

interface EscalaDoMes {
  id: string;
  titulo: string;
  data: string;
  hora_inicio: string;
  hora_fim: string | null;
  tipo_culto: string | null;
  status: string | null;
  observacoes: string | null;
  escalas_funcoes: FuncaoNaEscala[];
}

type Aba = 'minhas' | 'todas' | 'disponibilidade';

const DIAS_MINHAS = 120;

export default function EscalasPage() {
  const router = useRouter();
  const locale = useLocale();
  const intlLocale = getIntlLocale(locale);
  const tr = useCallback((pt: string, es: string, en: string) => porIdioma(locale, pt, es, en), [locale]);
  const { user, loading: authLoading } = useAuth();
  const { loading: permLoading, permissoes } = usePermissions();
  const lidera = permissoes.podeGerenciarEscalas;
  const podeVer = permissoes.podeVerEscalas || lidera;

  const [pessoaId, setPessoaId] = useState<string | null>(null);
  const [abaEscolhida, setAba] = useState<Aba | null>(null);
  const [mes, setMes] = useState(() => new Date());
  const [escalas, setEscalas] = useState<EscalaDoMes[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  // Para a liderança: quem avisou que está fora nas datas da lista.
  const [ausencias, setAusencias] = useState<Indisponibilidade[]>([]);
  const hoje = dataLocalISO();
  const igrejaId = getStoredChurchId();
  const nomeIgreja = useNomeIgreja();
  const [novaAberta, setNovaAberta] = useState(false);
  const [folha, setFolha] = useState<EscalaDoMes | null>(null);

  // Links antigos (/admin/escalas?nova=1) chegam aqui já abrindo a criação.
  useEffect(() => {
    if (!lidera || !new URLSearchParams(window.location.search).has('nova')) return;
    window.history.replaceState(null, '', '/escalas');
    setNovaAberta(true);
  }, [lidera]);

  const compartilhar = (escala: EscalaDoMes) =>
    abrirWhatsApp(
      textoEscalaWhatsApp(escala, escala.escalas_funcoes, {
        tr,
        intlLocale,
        nomeIgreja,
        link: `${window.location.origin}/escalas`,
      })
    );

  useEffect(() => {
    if (authLoading || permLoading) return;
    if (!user) router.push('/login');
    else if (!podeVer) router.push('/admin');
  }, [authLoading, permLoading, user, podeVer, router]);

  useEffect(() => {
    if (!user) return;
    let ativo = true;
    resolvePessoaIdForCurrentUser(user, { allowLegacyTemAcesso: false })
      .then((id) => { if (ativo) setPessoaId(id); })
      .catch(() => { if (ativo) setPessoaId(null); });
    return () => { ativo = false; };
  }, [user]);

  // Quem monta escala começa vendo o mês; quem serve, as próprias escalas.
  const aba: Aba | null = abaEscolhida ?? (permLoading ? null : lidera ? 'todas' : 'minhas');

  const periodo = useMemo(() => {
    if (aba === 'minhas') {
      const fim = new Date();
      fim.setDate(fim.getDate() + DIAS_MINHAS);
      return { inicio: hoje, fim: dataLocalISO(fim) };
    }
    return limitesDoMes(mes);
  }, [aba, mes, hoje]);

  const carregar = useCallback(async () => {
    const igrejaId = getStoredChurchId();
    if (!igrejaId) {
      setErro(tr('Selecione uma igreja para ver as escalas.', 'Selecciona una iglesia para ver las escalas.', 'Select a church to see schedules.'));
      setCarregando(false);
      return;
    }
    setCarregando(true);
    setErro('');
    try {
      let query = supabase
        .from('escalas')
        .select(`
          id, titulo, data, hora_inicio, hora_fim, tipo_culto, status, observacoes,
          escalas_funcoes (
            id, pessoa_id, confirmado, status, observacoes,
            tags_funcoes ( id, nome, categoria, cor, icone, ordem )
          )
        `)
        .eq('igreja_id', igrejaId)
        .gte('data', periodo.inicio)
        .lte('data', periodo.fim)
        .order('data', { ascending: true })
        .order('hora_inicio', { ascending: true });
      // Rascunho é trabalho da liderança; quem serve só vê o que foi publicado.
      if (!lidera) query = query.in('status', ['publicada', 'concluida']);

      const [{ data, error }, foraNoPeriodo] = await Promise.all([
        query,
        lidera
          ? carregarIndisponibilidades(igrejaId, periodo.inicio, periodo.fim).catch((e) => {
              console.error('Erro ao carregar ausências:', e);
              return [] as Indisponibilidade[];
            })
          : Promise.resolve([] as Indisponibilidade[]),
      ]);
      if (error) throw error;
      setAusencias(foraNoPeriodo);
      // Nome e foto vêm pela função que só devolve isso (o cadastro não é aberto).
      const lista = data || [];
      const pessoas = await carregarPessoasDasEscalas(lista.flatMap((e) => e.escalas_funcoes.map((f) => f.pessoa_id)));
      setEscalas(
        lista.map((e) => ({
          ...e,
          escalas_funcoes: e.escalas_funcoes.flatMap((f) => {
            const pessoa = f.pessoa_id ? pessoas.get(f.pessoa_id) : undefined;
            return pessoa && f.tags_funcoes ? [{ ...f, tags_funcoes: f.tags_funcoes, pessoas: pessoa }] : [];
          }),
        }))
      );
    } catch (e) {
      console.error('Erro ao carregar escalas:', e);
      setErro(tr('Não foi possível carregar as escalas.', 'No se pudieron cargar las escalas.', 'Could not load schedules.'));
    } finally {
      setCarregando(false);
    }
  }, [periodo, lidera, tr]);

  useEffect(() => {
    if (user && podeVer && aba && aba !== 'disponibilidade') void carregar();
  }, [user, podeVer, aba, carregar]);

  const minhasFuncoes = (escala: EscalaDoMes) =>
    pessoaId ? escala.escalas_funcoes.filter((f) => f.pessoa_id === pessoaId || f.pessoas.id === pessoaId) : [];

  const visiveis = aba === 'minhas' ? escalas.filter((e) => minhasFuncoes(e).length > 0) : escalas;

  const porDia = useMemo(() => {
    const grupos = new Map<string, EscalaDoMes[]>();
    for (const e of visiveis) grupos.set(e.data, [...(grupos.get(e.data) || []), e]);
    return [...grupos.entries()];
  }, [visiveis]);

  const aoResponder = (escalaId: string, funcaoIds: string[], resposta: Resposta, motivo: string | null) => {
    setEscalas((atual) =>
      atual.map((e) =>
        e.id !== escalaId
          ? e
          : {
              ...e,
              escalas_funcoes: e.escalas_funcoes.map((f) =>
                funcaoIds.includes(f.id)
                  ? { ...f, ...camposDaResposta(resposta), ...(resposta === 'recusado' ? { observacoes: motivo } : {}) }
                  : f
              ),
            }
      )
    );
  };

  const nomeMes = mes.toLocaleDateString(intlLocale, { month: 'long', year: 'numeric' });
  const ehMesAtual = mes.getFullYear() === new Date().getFullYear() && mes.getMonth() === new Date().getMonth();
  const mudarMes = (delta: number) => setMes((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));

  const rotuloDia = (data: string) => {
    const [a, m, d] = data.split('-').map(Number);
    const texto = new Date(a, m - 1, d).toLocaleDateString(intlLocale, { weekday: 'long', day: 'numeric', month: 'long' });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  };

  if (authLoading || permLoading || !aba) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-700" />
      </div>
    );
  }
  if (!user || !podeVer) return null;

  return (
    <div className="min-h-[calc(100svh-5rem)] bg-slate-50">
      <main className="mx-auto max-w-3xl px-3 pb-24 pt-4 sm:px-6">
        <div className="mb-4 flex items-center gap-3">
          <h1 className="mr-auto text-2xl font-bold text-slate-900">{tr('Escalas', 'Escalas', 'Schedules')}</h1>
          {lidera && (
            <button
              type="button"
              onClick={() => setNovaAberta(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <Plus className="h-4 w-4" />
              {tr('Nova escala', 'Nueva escala', 'New schedule')}
            </button>
          )}
        </div>

        <div role="tablist" className="mb-4 flex rounded-xl border border-slate-200 bg-white p-1">
          {([
            ['minhas', tr('Minhas escalas', 'Mis escalas', 'My schedules')],
            ['todas', tr('Do mês', 'Del mes', 'This month')],
            ['disponibilidade', tr('Disponibilidade', 'Disponibilidad', 'Availability')],
          ] as const).map(([id, rotulo]) => (
            <button
              key={id}
              role="tab"
              aria-selected={aba === id}
              onClick={() => setAba(id)}
              className={`min-h-11 flex-1 rounded-lg px-1.5 text-[13px] font-semibold sm:px-3 sm:text-sm ${
                aba === id ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {rotulo}
            </button>
          ))}
        </div>

        {aba === 'todas' && (
          <div className="mb-4 flex items-center gap-2">
            <button
              onClick={() => mudarMes(-1)}
              aria-label={tr('Mês anterior', 'Mes anterior', 'Previous month')}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <p className="flex-1 text-center text-lg font-semibold capitalize text-slate-900">{nomeMes}</p>
            {!ehMesAtual && (
              <button
                onClick={() => setMes(new Date())}
                className="min-h-11 rounded-lg px-3 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
              >
                {tr('Hoje', 'Hoy', 'Today')}
              </button>
            )}
            <button
              onClick={() => mudarMes(1)}
              aria-label={tr('Próximo mês', 'Mes siguiente', 'Next month')}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}

        {erro && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{erro}</p>}

        {aba === 'disponibilidade' ? (
          <div className="space-y-6">
            {lidera && igrejaId && <DisponibilidadeDaEquipe igrejaId={igrejaId} />}
            {pessoaId && igrejaId ? (
              <div>
                {lidera && <h2 className="mb-2 px-1 text-sm font-bold text-slate-700">{tr('As suas datas', 'Tus fechas', 'Your dates')}</h2>}
                <MinhaDisponibilidade pessoaId={pessoaId} igrejaId={igrejaId} />
              </div>
            ) : !lidera ? (
              <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-emerald-700" /></div>
            ) : null}
          </div>
        ) : carregando ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-emerald-700" /></div>
        ) : porDia.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-12 text-center">
            <CalendarDays className="mx-auto mb-3 h-10 w-10 text-slate-300" />
            <p className="font-medium text-slate-700">
              {aba === 'minhas'
                ? tr('Você não está em nenhuma escala nos próximos meses.', 'No estás en ninguna escala en los próximos meses.', "You're not on any schedule in the coming months.")
                : tr(`Nenhuma escala em ${nomeMes}.`, `Ninguna escala en ${nomeMes}.`, `No schedules in ${nomeMes}.`)}
            </p>
            {aba === 'minhas' ? (
              <div className="mt-3 flex flex-col items-center gap-1">
                <button onClick={() => setAba('todas')} className="min-h-11 rounded-lg px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
                  {tr('Ver as escalas do mês', 'Ver las escalas del mes', 'See this month')}
                </button>
                <button onClick={() => setAba('disponibilidade')} className="min-h-11 rounded-lg px-4 text-sm text-slate-600 hover:bg-slate-100">
                  {tr('Avisar datas em que não posso', 'Avisar fechas en que no puedo', "Mark dates I can't make")}
                </button>
              </div>
            ) : lidera ? (
              <button type="button" onClick={() => setNovaAberta(true)} className="mt-3 inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
                {tr('Criar uma escala', 'Crear una escala', 'Create a schedule')}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-6">
            {porDia.map(([data, doDia]) => (
              <section key={data} aria-label={rotuloDia(data)} className={data < hoje ? 'opacity-60' : ''}>
                <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-bold text-slate-700">
                  {rotuloDia(data)}
                  {data === hoje && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">{tr('Hoje', 'Hoy', 'Today')}</span>}
                </h2>
                <div className="space-y-3">
                  {doDia.map((escala) => (
                    <CartaoEscala
                      key={escala.id}
                      escala={escala}
                      minhas={minhasFuncoes(escala)}
                      lidera={lidera}
                      passada={data < hoje}
                      abertaDeInicio={aba === 'minhas'}
                      fora={lidera ? indisponiveisNaData(ausencias, data) : undefined}
                      tr={tr}
                      onResponder={(ids, resposta, motivo) => aoResponder(escala.id, ids, resposta, motivo)}
                      onCompartilhar={() => setFolha(escala)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

      </main>
      {folha && (
        <FolhaDaEscala
          escala={folha}
          nomeIgreja={nomeIgreja}
          intlLocale={intlLocale}
          tr={tr}
          onEnviarTexto={() => compartilhar(folha)}
          onFechar={() => setFolha(null)}
        />
      )}
      {novaAberta && igrejaId && user && (
        <NovaEscala igrejaId={igrejaId} userId={user.id} onFechar={() => setNovaAberta(false)} />
      )}
    </div>
  );
}

function CartaoEscala({
  escala,
  minhas,
  lidera,
  passada,
  abertaDeInicio,
  fora,
  tr,
  onResponder,
  onCompartilhar,
}: {
  escala: EscalaDoMes;
  minhas: FuncaoNaEscala[];
  lidera: boolean;
  passada: boolean;
  abertaDeInicio: boolean;
  /** Só para a liderança: quem avisou que está fora neste dia. */
  fora?: Map<string, Indisponibilidade>;
  tr: (pt: string, es: string, en: string) => string;
  onResponder: (funcaoIds: string[], resposta: Resposta, motivo: string | null) => void;
  onCompartilhar: () => void;
}) {
  const [equipeAberta, setEquipeAberta] = useState(false);
  const estouNela = minhas.length > 0;
  const resumo = resumoRespostas(escala.escalas_funcoes);
  const areas = agruparPorArea(escala.escalas_funcoes);
  const tipo = rotuloTipoCulto(escala.tipo_culto, tr);
  const pessoasUnicas = [...new Map(escala.escalas_funcoes.map((f) => [f.pessoas.id, f.pessoas])).values()];
  // Escalado, ainda sem recusar, mas avisou antes que não pode neste dia.
  const conflitos = fora ? pessoasUnicas.filter((p) => fora.has(p.id) && escala.escalas_funcoes.some((f) => f.pessoas.id === p.id && respostaDe(f) !== 'recusado')) : [];
  const mostrarEquipe = equipeAberta || (abertaDeInicio && pessoasUnicas.length <= 8);

  return (
    <article className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${estouNela ? 'border-emerald-300' : 'border-slate-200'}`}>
      <div className="flex gap-3 p-4">
        <div className="w-16 shrink-0 text-center">
          <p className="text-xl font-bold leading-tight text-slate-900">{horaCurta(escala.hora_inicio)}</p>
          {escala.hora_fim && <p className="text-xs text-slate-500">{tr('até', 'hasta', 'to')} {horaCurta(escala.hora_fim)}</p>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="font-semibold leading-snug text-slate-900">{escala.titulo}</h3>
            {escala.status === 'rascunho' && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {tr('Rascunho', 'Borrador', 'Draft')}
              </span>
            )}
          </div>
          {tipo && tipo !== escala.titulo && <p className="text-sm text-slate-500">{tipo}</p>}
          {lidera && escala.escalas_funcoes.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
              <span className="text-green-700">{resumo.confirmado} {tr('confirmados', 'confirmados', 'confirmed')}</span>
              {resumo.pendente > 0 && <span className="text-amber-700">{resumo.pendente} {tr('aguardando', 'pendientes', 'pending')}</span>}
              {resumo.recusado > 0 && <span className="font-semibold text-red-700">{resumo.recusado} {tr('não podem', 'no pueden', "can't")}</span>}
            </p>
          )}
          {conflitos.length > 0 && (
            <p className="mt-1 flex items-start gap-1.5 rounded-lg bg-red-50 px-2 py-1 text-xs font-medium text-red-800">
              <UserX className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {tr(
                `Avisou que não pode neste dia: ${conflitos.map(nomePublico).join(', ')}`,
                `Avisó que no puede este día: ${conflitos.map(nomePublico).join(', ')}`,
                `Said they can't make this day: ${conflitos.map(nomePublico).join(', ')}`
              )}
            </p>
          )}
        </div>
      </div>

      {estouNela && (
        <div className="border-t border-emerald-100 bg-emerald-50/60 px-4 py-3">
          <p className="mb-2 text-sm text-emerald-900">
            <span className="font-semibold">{tr('Você está escalado:', 'Estás asignado:', "You're on:")}</span>{' '}
            {minhas.map((f) => `${f.tags_funcoes.icone || ''} ${f.tags_funcoes.nome}`.trim()).join(', ')}
          </p>
          {passada ? null : (
            <RespostaEscala funcoes={minhas} onRespondido={(resposta, motivo) => onResponder(minhas.map((f) => f.id), resposta, motivo)} />
          )}
        </div>
      )}

      {escala.observacoes && (
        <p className="border-t border-slate-100 px-4 py-2 text-sm text-slate-600">{escala.observacoes}</p>
      )}

      {escala.escalas_funcoes.length > 0 && (
        <div className="border-t border-slate-100">
          {!mostrarEquipe ? (
            <button
              onClick={() => setEquipeAberta(true)}
              aria-expanded={false}
              className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left text-sm text-slate-600 hover:bg-slate-50"
            >
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium text-slate-800">{tr('Equipe', 'Equipo', 'Team')}:</span>{' '}
                {pessoasUnicas.map(nomePublico).join(', ')}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0" />
            </button>
          ) : (
            <div className="px-4 py-3">
              {areas.map(({ categoria, funcoes }) => (
                <div key={categoria} className="mb-3 last:mb-0">
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{rotuloCategoria(categoria, tr)}</p>
                  <ul className="space-y-1">
                    {funcoes.map((f) => {
                      const resposta = respostaDe(f);
                      return (
                        <li key={f.id} className="flex items-start gap-2 text-sm">
                          <IconeResposta resposta={resposta} tr={tr} />
                          <span className="min-w-0 flex-1">
                            <span className={`font-medium ${resposta === 'recusado' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                              {nomePublico(f.pessoas)}
                            </span>{' '}
                            <span className="text-slate-500">· {f.tags_funcoes.nome}</span>
                            {lidera && resposta === 'recusado' && f.observacoes && (
                              <span className="block text-xs text-red-700">“{f.observacoes}”</span>
                            )}
                            {resposta !== 'recusado' && fora?.has(f.pessoas.id) && (
                              <span className="block text-xs text-red-700">
                                {tr('Avisou que não pode neste dia', 'Avisó que no puede este día', "Said they can't make this day")}
                                {fora.get(f.pessoas.id)?.motivo ? ` · ${fora.get(f.pessoas.id)?.motivo}` : ''}
                              </span>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {equipeAberta && (
                <button
                  onClick={() => setEquipeAberta(false)}
                  className="mt-1 min-h-10 text-sm text-slate-500 hover:text-slate-700"
                >
                  {tr('Recolher equipe', 'Ocultar equipo', 'Hide team')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex divide-x divide-slate-100 border-t border-slate-100">
        <button
          type="button"
          onClick={onCompartilhar}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
        >
          <MessageCircle className="h-4 w-4" />
          {tr('Compartilhar', 'Compartir', 'Share')}
        </button>
        {lidera && (
          <Link
            href={`/admin/escalas/${escala.id}`}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            <Pencil className="h-4 w-4" />
            {escala.escalas_funcoes.length === 0 ? tr('Montar equipe', 'Armar equipo', 'Build team') : tr('Editar equipe', 'Editar equipo', 'Edit team')}
          </Link>
        )}
      </div>
    </article>
  );
}

function IconeResposta({ resposta, tr }: { resposta: Resposta; tr: (pt: string, es: string, en: string) => string }) {
  if (resposta === 'confirmado') {
    return <CheckCircle2 aria-label={tr('Confirmado', 'Confirmado', 'Confirmed')} className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />;
  }
  if (resposta === 'recusado') {
    return <XCircle aria-label={tr('Não pode', 'No puede', "Can't")} className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />;
  }
  return <Clock3 aria-label={tr('Aguardando resposta', 'Esperando respuesta', 'Awaiting answer')} className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />;
}
