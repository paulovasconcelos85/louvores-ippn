'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Users,
  UserCog,
  Calendar,
  Music,
  CalendarDays,
  BarChart3,
  BookOpenText,
  CheckCircle2,
  ChevronRight,
  AlertCircle,
  Library,
  Globe,
  MessageSquareHeart,
  MessageSquareText,
  HelpCircle,
  Settings,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { usePermissions } from '@/hooks/usePermissions';
import { useLocale } from '@/i18n/provider';
import { getIntlLocale } from '@/i18n/config';
import { getCargoLabel, getCargoCor } from '@/lib/permissions';
import type { IgrejaSelecionavel } from '@/lib/church-utils';
import { CHURCH_STORAGE_KEY, getStoredChurchId } from '@/lib/church-utils';
import { resolvePessoaIdForCurrentUser } from '@/lib/client-current-person';
import { buildAuthenticatedHeaders } from '@/lib/auth-headers';
import { resolveApiErrorMessage } from '@/lib/api-feedback';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import PerfilRepertorioResumo from '@/components/PerfilRepertorioResumo';
import PrimeirosPassos from '@/components/PrimeirosPassos';
import VersiculoDoDia from '@/components/VersiculoDoDia';
import { useAcessoFinancas } from '@/hooks/useAcessoFinancas';

interface Atalho {
  href: string;
  rotulo: string;
  icone: LucideIcon;
  cor: string;
  visivel: boolean;
  novos?: number;
}

interface MinhaProximaEscala {
  escala_id: string;
  data: string;
  hora_inicio: string;
  funcao: string;
  tipo_culto: string;
  confirmado: boolean;
}

export default function AdminPage() {
  const router = useRouter();
  const locale = useLocale();
  const intlLocale = getIntlLocale(locale);
  const tr = useCallback(
    (pt: string, es: string, en: string) =>
      locale === 'es' ? es : locale === 'en' ? en : pt,
    [locale]
  );
  const { user, loading: authLoading } = useAuth();
  const { usuarioPermitido, loading: permLoading, permissoes } = usePermissions();
  
  const [proximaEscala, setProximaEscala] = useState<MinhaProximaEscala | null>(null);
  const [igrejaAtual, setIgrejaAtual] = useState<IgrejaSelecionavel | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState({
    total: 0,
    pastoral: 0,
    escalas: 0,
  });

  const loading = authLoading || permLoading;
  const [boasVindas, setBoasVindas] = useState(false);
  const veTesouraria = useAcessoFinancas(igrejaAtual?.id);

  useEffect(() => {
    setBoasVindas(new URLSearchParams(window.location.search).get('boas-vindas') === '1');
  }, []);

  const buscarProximaEscala = useCallback(async () => {
    if (!user) return;
    
    try {
      const pessoaId = await resolvePessoaIdForCurrentUser(user, {
        allowLegacyTemAcesso: false,
      });

      if (!pessoaId) {
        setProximaEscala(null);
        return;
      }

      const igrejaId = igrejaAtual?.id || getStoredChurchId();
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);
      const dataHoje = hoje.toISOString().split('T')[0];
      
      let query = supabase
        .from('escalas')
        .select(`
          id,
          data,
          hora_inicio,
          tipo_culto,
          escalas_funcoes!inner (
            confirmado,
            tags_funcoes (nome),
            pessoas!inner (id)
          )
        `)
        .eq('escalas_funcoes.pessoas.id', pessoaId)
        .gte('data', dataHoje)
        .eq('status', 'publicada')
        .order('data', { ascending: true })
        .limit(1);

      if (igrejaId) {
        query = query.eq('igreja_id', igrejaId);
      }

      const { data, error } = await query;

      if (!error && data && data.length > 0) {
        const escala = data[0];
        const funcoes = escala.escalas_funcoes as unknown as any[];
        setProximaEscala({
          escala_id: escala.id,
          data: escala.data,
          hora_inicio: escala.hora_inicio,
          tipo_culto: escala.tipo_culto || '',
          funcao: funcoes[0]?.tags_funcoes?.nome || tr('Função', 'Función', 'Role'),
          confirmado: funcoes[0]?.confirmado || false
        });
      } else {
        setProximaEscala(null);
      }
    } catch (error) {
      console.error('Erro ao buscar próxima escala:', error);
      setProximaEscala(null);
    }
  }, [user, igrejaAtual?.id, tr]);

  const carregarResumoNotificacoes = useCallback(async () => {
    if (!user) return;

    try {
      const params = new URLSearchParams();
      const igrejaId = igrejaAtual?.id || getStoredChurchId();

      if (igrejaId) {
        params.set('igreja_id', igrejaId);
      }

      const response = await fetch(`/api/admin/notifications?${params.toString()}`, {
        headers: await buildAuthenticatedHeaders(),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          resolveApiErrorMessage(locale, data, tr('Erro ao carregar notificações.', 'Error al cargar notificaciones.', 'Error loading notifications.'))
        );
      }

      setUnreadNotifications(data.unread || { total: 0, pastoral: 0, escalas: 0 });
    } catch (error) {
      console.error('Erro ao carregar resumo de notificações:', error);
      setUnreadNotifications({ total: 0, pastoral: 0, escalas: 0 });
    }
  }, [user, igrejaAtual?.id, locale, tr]);

  const getTipoCultoLabel = (tipo: string) => {
    const labels: Record<string, string> = {
      dominical_manha: tr('Dominical - Manhã', 'Dominical - Mañana', 'Sunday - Morning'),
      dominical_noite: tr('Dominical - Noite', 'Dominical - Noche', 'Sunday - Evening'),
      quarta: tr('Quarta-feira', 'Miércoles', 'Wednesday'),
      especial: tr('Culto Especial', 'Culto Especial', 'Special Service')
    };
    return labels[tipo] || tipo;
  };

  const getCargoDisplayLabel = (cargo: string) => {
    const labels: Record<string, string> = {
      membro: tr('Membro', 'Miembro', 'Member'),
      diacono: tr('Diácono', 'Diácono', 'Deacon'),
      presbitero: tr('Presbítero', 'Presbítero', 'Elder'),
      pastor: tr('Pastor', 'Pastor', 'Pastor'),
      seminarista: tr('Seminarista', 'Seminarista', 'Seminarian'),
      staff: tr('Staff', 'Staff', 'Staff'),
      musico: tr('Músico', 'Músico', 'Musician'),
      admin: tr('Admin', 'Admin', 'Admin'),
      superadmin: 'Super Admin',
    };

    return labels[cargo] || getCargoLabel(cargo as any, locale);
  };

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
    if (!loading && user && !permissoes.podeAcessarAdmin) {
      router.replace(permissoes.ehMembroComum ? '/membro' : '/');
    }
  }, [user, loading, permissoes.podeAcessarAdmin, permissoes.ehMembroComum, router]);

  useEffect(() => {
    if (user) {
      buscarProximaEscala();
    }
  }, [user, buscarProximaEscala]);

  useEffect(() => {
    if (user) {
      carregarResumoNotificacoes();
    }
  }, [user, carregarResumoNotificacoes]);

  useEffect(() => {
    let ativo = true;

    const carregarIgrejaAtual = async () => {
      try {
        const response = await fetch('/api/igrejas/selecionaveis', {
          headers: await buildAuthenticatedHeaders(),
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            resolveApiErrorMessage(locale, data, 'Erro ao carregar igrejas.')
          );
        }

        if (!ativo) return;

        const lista = (data.igrejas || []) as IgrejaSelecionavel[];
        const igrejaUrl =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('igreja_id')
            : null;
        const igrejaPreferida =
          typeof window !== 'undefined' ? localStorage.getItem(CHURCH_STORAGE_KEY) : null;
        const prioridade = [igrejaUrl, igrejaPreferida, data.igrejaAtualId, lista[0]?.id || null].filter(
          Boolean
        ) as string[];
        const igrejaResolvida =
          prioridade
            .map((id) => lista.find((igreja) => igreja.id === id) || null)
            .find(Boolean) || null;

        setIgrejaAtual(igrejaResolvida);

        if (igrejaResolvida && typeof window !== 'undefined') {
          localStorage.setItem(CHURCH_STORAGE_KEY, igrejaResolvida.id);
        }
      } catch (error) {
        console.error('Erro ao carregar identidade da igreja:', error);
        if (ativo) {
          setIgrejaAtual(null);
        }
      }
    };

    carregarIgrejaAtual();

    return () => {
      ativo = false;
    };
  }, [locale]);

  // Sem acesso ao painel (ex.: membro comum), mantém o carregamento enquanto o
  // redirecionamento acontece, para o painel interno não piscar na tela.
  if (loading || (user && !permissoes.podeAcessarAdmin)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-700 mx-auto"></div>
          <p className="mt-4 text-slate-600">{tr('Carregando...', 'Cargando...', 'Loading...')}</p>
        </div>
      </div>
    );
  }

  if (!user || !usuarioPermitido) {
    return null;
  }

  const podeAcessarMembros = permissoes.podePastorearMembros;
  const podeAcessarPedidosPastorais =
    permissoes.isSuperAdmin || ['pastor', 'seminarista'].includes(usuarioPermitido?.cargo || '');
  const podeGerenciarIgreja =
    permissoes.isSuperAdmin || ['pastor', 'admin'].includes(usuarioPermitido?.cargo || '');
  const nomeIgreja = igrejaAtual?.sigla || igrejaAtual?.nome || 'OIKOS Hub';

  // Ordem pelo uso na semana. A Tesouraria fica por último porque a permissão
  // dela chega depois: assim nenhum botão muda de lugar.
  const atalhos: Atalho[] = [
    { href: '/cultos', rotulo: tr('Boletins', 'Boletines', 'Bulletins'), icone: BookOpenText, cor: 'bg-emerald-600', visivel: permissoes.podeGerenciarCultos },
    { href: '/admin/escalas', rotulo: tr('Escalas', 'Escalas', 'Schedules'), icone: Calendar, cor: 'bg-purple-600', visivel: permissoes.podeGerenciarEscalas },
    { href: '/canticos', rotulo: tr('Músicas', 'Música', 'Music'), icone: Music, cor: 'bg-rose-600', visivel: permissoes.podeGerenciarCanticos },
    { href: '/admin/membros', rotulo: tr('Pastorear Membros', 'Pastorear Miembros', 'Member Care'), icone: UserCog, cor: 'bg-blue-600', visivel: podeAcessarMembros },
    { href: '/admin/pedidos-pastorais', rotulo: tr('Pedidos', 'Solicitudes', 'Requests'), icone: MessageSquareHeart, cor: 'bg-cyan-600', visivel: podeAcessarPedidosPastorais, novos: unreadNotifications.pastoral },
    { href: '/admin/usuarios', rotulo: tr('Usuários', 'Usuarios', 'Users'), icone: Users, cor: 'bg-teal-600', visivel: permissoes.podeGerenciarUsuarios },
    { href: '/eventos', rotulo: tr('Eventos', 'Eventos', 'Events'), icone: CalendarDays, cor: 'bg-orange-600', visivel: true },
    { href: '/recursos', rotulo: tr('Recursos', 'Recursos', 'Resources'), icone: Library, cor: 'bg-indigo-600', visivel: true },
    { href: '/dashboard', rotulo: tr('Estatísticas', 'Estadísticas', 'Statistics'), icone: BarChart3, cor: 'bg-sky-600', visivel: true },
    { href: '/admin/igrejas', rotulo: tr('Dados da igreja', 'Datos de la iglesia', 'Church details'), icone: Settings, cor: 'bg-slate-600', visivel: podeGerenciarIgreja && !permissoes.isSuperAdmin },
    { href: '/admin/igrejas', rotulo: tr('Igrejas', 'Iglesias', 'Churches'), icone: Globe, cor: 'bg-amber-600', visivel: permissoes.isSuperAdmin },
    { href: '/admin/oikos-leads', rotulo: tr('Leads OIKOS', 'Leads OIKOS', 'OIKOS Leads'), icone: MessageSquareText, cor: 'bg-slate-900', visivel: permissoes.isSuperAdmin },
    { href: '/ajuda', rotulo: tr('Ajuda', 'Ayuda', 'Help'), icone: HelpCircle, cor: 'bg-slate-500', visivel: true },
    { href: '/financas', rotulo: tr('Tesouraria', 'Tesorería', 'Treasury'), icone: Wallet, cor: 'bg-green-700', visivel: veTesouraria },
  ];

  const primeirosPassos =
    igrejaAtual?.id && podeGerenciarIgreja ? (
      <PrimeirosPassos igrejaId={igrejaAtual.id} boasVindas={boasVindas} />
    ) : null;

  return (
    <div className="min-h-[calc(100svh-5rem)] bg-slate-50">
      <div className="mx-auto max-w-5xl px-3 pb-24 sm:px-6">
        {/* Igreja recém-criada: o roteiro vem antes de tudo. */}
        {boasVindas && primeirosPassos ? <div className="pt-4">{primeirosPassos}</div> : null}

        {/* Só título e botões, para nada que carregue depois os empurrar. */}
        <section className="flex flex-col justify-center py-4 lg:min-h-[calc(100svh-5rem-8rem)]">
          <div className="mb-4 flex min-w-0 items-center gap-2 px-1 text-sm text-slate-600">
            <h1 className="shrink-0 text-lg font-bold text-slate-900">{nomeIgreja}</h1>
            <span aria-hidden>·</span>
            <span className="truncate">{usuarioPermitido.nome || user.email}</span>
            {permissoes.isSuperAdmin ? (
              <span className="shrink-0 rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-semibold text-yellow-900">Super Admin</span>
            ) : usuarioPermitido.cargo ? (
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${getCargoCor(usuarioPermitido.cargo)}`}>
                {getCargoDisplayLabel(usuarioPermitido.cargo)}
              </span>
            ) : null}
          </div>

          <nav
            aria-label={tr('Atalhos do painel', 'Accesos del panel', 'Panel shortcuts')}
            className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5 lg:gap-4"
          >
            {atalhos.filter((atalho) => atalho.visivel).map(({ href, rotulo, icone: Icone, cor, novos }) => (
              <Link
                key={href}
                href={href}
                className="relative flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-1 py-2 text-center shadow-sm hover:border-emerald-600 hover:bg-emerald-50 active:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-emerald-600 sm:min-h-28 lg:min-h-32"
              >
                <span className={`flex h-11 w-11 items-center justify-center rounded-lg text-white lg:h-12 lg:w-12 ${cor}`}>
                  <Icone className="h-6 w-6" />
                </span>
                <span className="text-sm font-semibold leading-tight text-slate-900 lg:text-base">{rotulo}</span>
                {novos ? (
                  <span
                    className="absolute right-2 top-2 inline-flex min-w-6 items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-xs font-bold text-white"
                    aria-label={tr(`${novos} não lidos`, `${novos} sin leer`, `${novos} unread`)}
                  >
                    {novos}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
        </section>

        <div className="space-y-2">
          {proximaEscala ? (
            <Link
              href={`/escala/${proximaEscala.escala_id}`}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm ${
                proximaEscala.confirmado
                  ? 'border-green-300 bg-green-50 text-green-900 hover:bg-green-100'
                  : 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              {proximaEscala.confirmado ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <AlertCircle className="h-5 w-5 shrink-0" />}
              <span className="min-w-0 flex-1">
                <span className="font-semibold">
                  {proximaEscala.confirmado
                    ? tr('Você está escalado', 'Estás asignado', 'You are scheduled')
                    : tr('Confirme sua presença na escala', 'Confirma tu asistencia', 'Confirm your attendance')}
                </span>
                {' · '}
                {new Date(proximaEscala.data + 'T00:00:00').toLocaleDateString(intlLocale, { weekday: 'short', day: '2-digit', month: 'short' })}
                {' '}
                {proximaEscala.hora_inicio?.slice(0, 5)}
                {' · '}
                {getTipoCultoLabel(proximaEscala.tipo_culto)}
                {' · '}
                {proximaEscala.funcao}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0" />
            </Link>
          ) : null}

          {!boasVindas ? primeirosPassos : null}
          <VersiculoDoDia locale={locale} variante="painel" />
          {igrejaAtual?.id ? <PerfilRepertorioResumo igrejaId={igrejaAtual.id} /> : null}
        </div>
      </div>
    </div>
  );
}
