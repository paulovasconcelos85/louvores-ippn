'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { jsPDF } from 'jspdf';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { usePermissions } from '@/hooks/usePermissions';
import { CargoTipo, getCargoCor } from '@/lib/permissions';
import { formatPhoneNumber, linkWhatsApp } from '@/lib/phone-mask';
import { getStoredChurchId } from '@/lib/church-utils';
import { buildAuthenticatedHeaders } from '@/lib/auth-headers';
import { resolveApiErrorMessage } from '@/lib/api-feedback';
import IconeWhatsApp from '@/components/IconeWhatsApp';
import { carregarLogoIgreja, criarListaComungantesPdf } from '@/lib/lista-comungantes-pdf';
import FamiliaView from '@/components/FamiliaView';
import MembroDetalhe from '@/components/MembroDetalhe';
import { getIntlLocale } from '@/i18n/config';
import { useLocale } from '@/i18n/provider';
import {
  Phone, Heart, AlertCircle, Search, Filter, Cake, Briefcase, Plus, Printer, Send, Copy,
} from 'lucide-react';
import { buildCompletarCadastroUrl, enviarConviteWhatsApp } from '@/lib/cadastro-link';
import { buscarRelacionamentosDasPessoas } from '@/lib/relacionamentos';
import { useIgrejaAtual } from '@/hooks/useNomeIgreja';

interface Membro {
  id: string;
  nome: string;
  apelido: string | null;
  cargo: string;
  email: string | null;
  telefone: string | null;
  foto_url: string | null;
  data_nascimento: string | null;
  data_casamento: string | null;
  data_batismo: string | null;
  situacao_saude: string | null;
  endereco_completo: string | null;
  status_membro: 'ativo' | 'afastado' | 'mudou_se' | 'falecido' | 'visitante' | 'congregado';
  ativo: boolean;
  observacoes: string | null;
  sexo: 'M' | 'F' | null;
  estado_civil: string | null;
  profissao: string | null;
  escolaridade: string | null;
  logradouro: string | null;
  bairro: string | null;
  cep: string | null;
  cidade: string | null;
  uf: string | null;
  batizado: boolean | null;
  data_profissao_fe: string | null;
  grupo_familiar_nome: string | null;
  grupo_familiar_lider: string | null;
  cursos_discipulado: string[] | null;
  naturalidade_cidade: string | null;
  naturalidade_uf: string | null;
  cadastro_token: string | null;
  is_teste: boolean;
  classificacao_membro: 'comungante' | 'nao_comungante' | 'aderente_comungante' | 'aderente_nao_comungante' | null;
  nome_familia_customizado?: string | null;
}

type TipoRelacionamentoFamiliar =
  | 'conjuge' | 'pai' | 'mae' | 'filho' | 'filha'
  | 'irmao' | 'irma' | 'avo_paterno' | 'avo_paterna'
  | 'avo_materno' | 'avo_materna' | 'neto' | 'neta'
  | 'cunhado' | 'cunhada' | 'sogro' | 'sogra'
  | 'genro' | 'nora' | 'tio' | 'tia'
  | 'sobrinho' | 'sobrinha' | 'primo' | 'prima';

type FiltroAniversario = 'todos' | 'hoje' | 'mes' | 'proximos7dias';
type FiltroStatus = 'todos' | 'ativo' | 'afastado' | 'mudou_se' | 'visitante' | 'congregado' | 'falecido';
type FiltroBatismo = 'todos' | 'batizado' | 'nao_batizado';
type FiltroGrupo = string;
type FiltroFaixaEtaria = 'todos' | 'ate_10' | '11_18' | '19_35' | '36_59' | '60_mais';
type FiltroEstadoCivil = 'todos' | 'solteiro' | 'casado' | 'divorciado' | 'viuvo' | 'uniao_estavel';
type FiltroSexo = 'todos' | 'M' | 'F';
type FiltroCargo = 'todos' | string;

interface IgrejaResumo {
  timezone: string | null;
  cidade: string | null;
  uf: string | null;
  pais: string | null;
  slug: string | null;
}

const DEFAULT_TIMEZONE = 'America/Manaus';

function parseDateOnly(data: string | null) {
  if (!data) return null;
  const match = data.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function getTodayInTimeZone(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  return {
    year: Number(parts.find((part) => part.type === 'year')?.value),
    month: Number(parts.find((part) => part.type === 'month')?.value),
    day: Number(parts.find((part) => part.type === 'day')?.value),
  };
}

function getBirthdayDateForYear(data: string | null, year: number) {
  const parsed = parseDateOnly(data);
  return parsed ? new Date(year, parsed.month - 1, parsed.day) : null;
}

// Cache em memória dos membros já carregados, para evitar recarregar a lista
// toda vez que o usuário sai da tela e volta. É invalidado quando a igreja ou o
// usuário muda (o superadmin vê cadastros de teste; os demais, não).
const membrosCache: {
  carregado: boolean;
  igrejaId: string | null;
  usuarioId: string | null;
  membros: Membro[];
  igreja: IgrejaResumo | null;
} = { carregado: false, igrejaId: null, usuarioId: null, membros: [], igreja: null };

const CONSULTA_DESKTOP = '(min-width: 1024px)';
const estaNoDesktop = () => window.matchMedia(CONSULTA_DESKTOP).matches;
function observarDesktop(aoMudar: () => void) {
  const consulta = window.matchMedia(CONSULTA_DESKTOP);
  consulta.addEventListener('change', aoMudar);
  return () => consulta.removeEventListener('change', aoMudar);
}

// ─── Avatar do membro ─────────────────────────────────────────────────────────
function MembroAvatar({ nome, fotoUrl, size = 'md' }: { nome: string; fotoUrl: string | null; size?: 'sm' | 'md' }) {
  const [error, setError] = useState(false);
  const sz = size === 'sm' ? 'w-9 h-9 text-xs' : 'w-12 h-12 text-sm';
  const initials = nome.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase();

  if (fotoUrl && !error) {
    return (
      <img src={fotoUrl} alt={nome} onError={() => setError(true)}
        className={`${sz} rounded-full object-cover border-2 border-slate-200 flex-shrink-0`} />
    );
  }
  return (
    <div className={`${sz} rounded-full bg-gradient-to-br from-blue-100 to-blue-200 border-2 border-blue-200 flex items-center justify-center flex-shrink-0`}>
      <span className="font-bold text-blue-600">{initials}</span>
    </div>
  );
}

export default function PastorarMembrosPage() {
  const router = useRouter();
  const locale = useLocale();
  const intlLocale = getIntlLocale(locale);
  const { user, loading: authLoading } = useAuth();
  const { loading: permLoading, permissoes } = usePermissions();
  const { pais: paisIgreja } = useIgrejaAtual();
  const tr = useCallback(
    (pt: string, es: string, en: string) =>
      locale === 'es' ? es : locale === 'en' ? en : pt,
    [locale]
  );

  const [membros, setMembros] = useState<Membro[]>(() => membrosCache.membros);
  const [loading, setLoading] = useState(!membrosCache.carregado);
  const [mensagem, setMensagem] = useState('');
  const [visao, setVisao] = useState<'lista' | 'tabela' | 'familia'>('lista');
  const [filtrosExpandidos, setFiltrosExpandidos] = useState(false);
  const [igrejaResumo, setIgrejaResumo] = useState<IgrejaResumo | null>(() => membrosCache.igreja);
  const [membroSelecionadoId, setMembroSelecionadoId] = useState<string | null>(null);
  const [menuAberto, setMenuAberto] = useState(false);
  const [gerandoPdfFamilia, setGerandoPdfFamilia] = useState(false);

  // Filtros
  const [filtroTexto, setFiltroTexto] = useState('');
  const [filtroAniversario, setFiltroAniversario] = useState<FiltroAniversario>('todos');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('todos');
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [filtroBatismo, setFiltroBatismo] = useState<FiltroBatismo>('todos');
  const [filtroGrupo, setFiltroGrupo] = useState<FiltroGrupo>('todos');
  const [filtroProfissao, setFiltroProfissao] = useState('');
  const [filtroFaixaEtaria, setFiltroFaixaEtaria] = useState<FiltroFaixaEtaria>('todos');
  const [filtroEstadoCivil, setFiltroEstadoCivil] = useState<FiltroEstadoCivil>('todos');
  const [filtroSexo, setFiltroSexo] = useState<FiltroSexo>('todos');
  const [filtroCargo, setFiltroCargo] = useState<FiltroCargo>('todos');

  const totalLoading = authLoading || permLoading;
  const podeAcessar = permissoes.podePastorearMembros;

  useEffect(() => {
    if (!totalLoading && !user) { router.push('/login'); return; }
    if (!totalLoading && user && !podeAcessar) router.push('/admin');
  }, [user, totalLoading, podeAcessar, router]);

  const carregarMembros = useCallback(async (silencioso = false) => {
    try {
      if (!silencioso) setLoading(true);
      const params = new URLSearchParams();
      const igrejaId = getStoredChurchId();
      if (igrejaId) params.set('igreja_id', igrejaId);

      const response = await fetch(`/api/pessoas?${params.toString()}`, {
        headers: await buildAuthenticatedHeaders(),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(
          resolveApiErrorMessage(
            locale,
            payload,
            tr(
              'Erro ao carregar membros',
              'Error al cargar miembros',
              'Error loading members'
            )
          )
        );
      }

      const dados: Membro[] = payload.data || [];
      const igreja: IgrejaResumo | null = payload.igreja || null;
      setMembros(dados);
      setIgrejaResumo(igreja);

      // Guarda no cache para não recarregar ao voltar para a tela
      membrosCache.carregado = true;
      membrosCache.igrejaId = igrejaId;
      membrosCache.usuarioId = user?.id ?? null;
      membrosCache.membros = dados;
      membrosCache.igreja = igreja;
    } catch (error) {
      console.error('Erro ao carregar membros:', error);
      setMensagem(
        tr(
          'Erro ao carregar membros',
          'Error al cargar miembros',
          'Error loading members'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [tr, locale, user?.id]);

  useEffect(() => {
    if (!user || !podeAcessar) return;
    // Só recarrega se ainda não há cache ou se a igreja selecionada mudou.
    const igrejaId = getStoredChurchId();
    const mesmoUsuario = membrosCache.usuarioId === user.id;
    if (membrosCache.carregado && membrosCache.igrejaId === igrejaId && mesmoUsuario) return;
    if (!mesmoUsuario) setMembros([]);
    void carregarMembros();
  }, [user, podeAcessar, carregarMembros]);

  // No computador, lista e ficha ficam lado a lado e a primeira pessoa já vem
  // aberta. No celular, começa pela lista.
  const ehDesktop = useSyncExternalStore(observarDesktop, estaNoDesktop, () => false);
  const autoSelecaoFeitaRef = useRef(false);
  useEffect(() => {
    if (!ehDesktop || autoSelecaoFeitaRef.current) return;
    if (membroSelecionadoId || membros.length === 0) return;
    autoSelecaoFeitaRef.current = true;
    setMembroSelecionadoId((membros.find(m => m.ativo) ?? membros[0]).id);
  }, [ehDesktop, membros, membroSelecionadoId]);

  // No celular, a ficha entra no histórico: o "voltar" do aparelho volta à lista.
  const rolagemListaRef = useRef(0);
  const painelFichaRef = useRef<HTMLDivElement>(null);
  const abrirMembro = (id: string) => {
    if (!ehDesktop && !membroSelecionadoId) {
      rolagemListaRef.current = window.scrollY;
      window.history.pushState({ fichaMembro: true }, '');
    }
    setMembroSelecionadoId(id);
    window.scrollTo(0, 0);
    painelFichaRef.current?.scrollTo(0, 0);
  };

  const fecharMembro = () => {
    if (!ehDesktop && window.history.state?.fichaMembro) window.history.back();
    else setMembroSelecionadoId(null);
  };

  useEffect(() => {
    if (ehDesktop) return;
    const aoVoltar = () => setMembroSelecionadoId(null);
    window.addEventListener('popstate', aoVoltar);
    return () => window.removeEventListener('popstate', aoVoltar);
  }, [ehDesktop]);

  useLayoutEffect(() => {
    if (!ehDesktop && !membroSelecionadoId && rolagemListaRef.current) {
      window.scrollTo(0, rolagemListaRef.current);
      rolagemListaRef.current = 0;
    }
  }, [ehDesktop, membroSelecionadoId]);

  const churchTimezone = igrejaResumo?.timezone || DEFAULT_TIMEZONE;

  // ── Helpers de data ──
  const calcularIdade = (dataNascimento: string | null) => {
    if (!dataNascimento) return null;
    const hoje = getTodayInTimeZone(churchTimezone);
    const nascimento = parseDateOnly(dataNascimento);
    if (!nascimento) return null;
    let idade = hoje.year - nascimento.year;
    const mes = hoje.month - nascimento.month;
    if (mes < 0 || (mes === 0 && hoje.day < nascimento.day)) idade--;
    return idade;
  };

  const ehAniversarioHoje = (data: string | null) => {
    if (!data) return false;
    const hoje = getTodayInTimeZone(churchTimezone);
    const d = parseDateOnly(data);
    return !!d && hoje.month === d.month && hoje.day === d.day;
  };

  const ehAniversarioNesteMes = (data: string | null) =>
    data ? getTodayInTimeZone(churchTimezone).month === parseDateOnly(data)?.month : false;

  const ehAniversarioProximos7Dias = (data: string | null) => {
    if (!data) return false;
    const hojeParts = getTodayInTimeZone(churchTimezone);
    const hoje = new Date(hojeParts.year, hojeParts.month - 1, hojeParts.day);
    const prox = new Date(hoje);
    prox.setDate(prox.getDate() + 7);
    const anivEsteAno = getBirthdayDateForYear(data, hojeParts.year);
    const anivProximoAno = getBirthdayDateForYear(data, hojeParts.year + 1);
    return [anivEsteAno, anivProximoAno].some((aniv) => aniv && aniv >= hoje && aniv <= prox);
  };

  const formatarData = (data: string | null) =>
    (() => {
      const parsed = parseDateOnly(data);
      return parsed
        ? new Date(parsed.year, parsed.month - 1, parsed.day).toLocaleDateString(intlLocale)
        : tr('-', '-', '-');
    })();

  const getStatusLabel = (status: string) =>
    ({
      ativo: tr('Ativo', 'Activo', 'Active'),
      afastado: tr('Afastado', 'Alejado', 'Away'),
      mudou_se: tr('Mudou-se', 'Se mudó', 'Moved away'),
      falecido: tr('Falecido', 'Fallecido', 'Deceased'),
      visitante: tr('Visitante', 'Visitante', 'Visitor'),
      congregado: tr('Congregado', 'Congregante', 'Congregant'),
    }[status] || status);

  const getCargoLabelLocalized = (cargo: CargoTipo) =>
    ({
      membro: tr('Membro', 'Miembro', 'Member'),
      diacono: tr('Diácono', 'Diácono', 'Deacon'),
      musico: tr('Músico', 'Músico', 'Musician'),
      staff: tr('Staff', 'Staff', 'Staff'),
      seminarista: tr('Seminarista', 'Seminarista', 'Seminarian'),
      presbitero: tr('Presbítero', 'Presbítero', 'Elder'),
      pastor: tr('Pastor', 'Pastor', 'Pastor'),
      admin: tr('Administrador', 'Administrador', 'Administrator'),
      secretario: tr('Secretário', 'Secretario', 'Clerk'),
      tesoureiro: tr('Tesoureiro', 'Tesorero', 'Treasurer'),
      congregado: tr('Congregado', 'Congregante', 'Congregant'),
      visitante: tr('Visitante', 'Visitante', 'Visitor'),
      superadmin: tr('Super Admin', 'Super Admin', 'Super Admin'),
    } satisfies Record<CargoTipo, string>)[cargo];

  const getMaritalStatusLabel = (value: string | null) =>
    value
      ? ({
          solteiro: tr('Solteiro(a)', 'Soltero(a)', 'Single'),
          casado: tr('Casado(a)', 'Casado(a)', 'Married'),
          divorciado: tr('Divorciado(a)', 'Divorciado(a)', 'Divorced'),
          viuvo: tr('Viúvo(a)', 'Viudo(a)', 'Widowed'),
          uniao_estavel: tr('União Estável', 'Unión Estable', 'Civil Union'),
        }[value] || value)
      : null;

  const getStatusCor = (status: string) =>
    ({ ativo: 'bg-green-100 text-green-800 border-green-300', afastado: 'bg-yellow-100 text-yellow-800 border-yellow-300', mudou_se: 'bg-orange-100 text-orange-800 border-orange-300', falecido: 'bg-gray-100 text-gray-800 border-gray-300', visitante: 'bg-blue-100 text-blue-800 border-blue-300', congregado: 'bg-purple-100 text-purple-800 border-purple-300' }[status] || 'bg-slate-100 text-slate-800 border-slate-300');

  const enderecoResumido = (m: Membro) => {
    if (m.bairro && m.cidade) return `${m.bairro}, ${m.cidade}/${m.uf || ''}`;
    if (m.endereco_completo) return m.endereco_completo;
    return null;
  };

  const camposIncompletos = (m: Membro) => {
    const faltando: string[] = [];
    if (!m.telefone) faltando.push(tr('telefone', 'teléfono', 'phone'));
    if (!m.email) faltando.push('email');
    if (!m.data_nascimento) faltando.push(tr('nascimento', 'nacimiento', 'birth date'));
    if (!m.sexo) faltando.push(tr('sexo', 'sexo', 'sex'));
    if (!m.estado_civil) faltando.push(tr('estado civil', 'estado civil', 'marital status'));
    if (!m.logradouro && !m.endereco_completo) faltando.push(tr('endereço', 'dirección', 'address'));
    if (!m.cidade) faltando.push(tr('cidade', 'ciudad', 'city'));
    if (!m.uf) faltando.push(tr('UF', 'provincia/estado', 'state'));
    return faltando;
  };

  const gruposUnicos = Array.from(
    new Set(membros.map(m => m.grupo_familiar_nome).filter(Boolean))
  ) as string[];

  const cargosUnicos = Array.from(
    new Set(membros.map(m => m.cargo).filter(Boolean))
  ) as string[];

  const estaNaFaixaEtaria = (dataNascimento: string | null, faixa: FiltroFaixaEtaria) => {
    if (faixa === 'todos') return true;
    const idade = calcularIdade(dataNascimento);
    if (idade === null) return false;
    switch (faixa) {
      case 'ate_10': return idade <= 10;
      case '11_18': return idade >= 11 && idade <= 18;
      case '19_35': return idade >= 19 && idade <= 35;
      case '36_59': return idade >= 36 && idade <= 59;
      case '60_mais': return idade >= 60;
      default: return true;
    }
  };

  // ── Detecção de possíveis duplicatas ──
  const duplicatasIds = useMemo(() => {
    const ids = new Set<string>();
    const normNome = (n: string) =>
      n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

    const porTelefone = new Map<string, string[]>();
    const porEmail = new Map<string, string[]>();
    const porAssinatura = new Map<string, string[]>();

    for (const m of membros) {
      if (m.telefone) {
        const tel = m.telefone.replace(/\D/g, '');
        if (tel) { if (!porTelefone.has(tel)) porTelefone.set(tel, []); porTelefone.get(tel)!.push(m.id); }
      }
      if (m.email) {
        const email = m.email.toLowerCase().trim();
        if (!porEmail.has(email)) porEmail.set(email, []); porEmail.get(email)!.push(m.id);
      }
      const partes = normNome(m.nome).split(' ').filter(Boolean);
      if (partes.length >= 2) {
        const sig = `${partes[0]}|${partes[partes.length - 1]}`;
        if (!porAssinatura.has(sig)) porAssinatura.set(sig, []); porAssinatura.get(sig)!.push(m.id);
      }
    }
    for (const list of [...porTelefone.values(), ...porEmail.values(), ...porAssinatura.values()])
      if (list.length > 1) list.forEach(id => ids.add(id));
    return ids;
  }, [membros]);

  // ── Filtros aplicados ──
  const membrosFiltrados = membros.filter(m => {
    if (!mostrarInativos && !m.ativo) return false;
    if (filtroStatus !== 'todos' && m.status_membro !== filtroStatus) return false;
    if (filtroAniversario === 'hoje' && !ehAniversarioHoje(m.data_nascimento)) return false;
    if (filtroAniversario === 'mes' && !ehAniversarioNesteMes(m.data_nascimento)) return false;
    if (filtroAniversario === 'proximos7dias' && !ehAniversarioProximos7Dias(m.data_nascimento)) return false;
    if (filtroBatismo === 'batizado' && !m.batizado) return false;
    if (filtroBatismo === 'nao_batizado' && m.batizado) return false;
    if (filtroGrupo !== 'todos' && m.grupo_familiar_nome !== filtroGrupo) return false;
    if (filtroProfissao && !(m.profissao || '').toLowerCase().includes(filtroProfissao.toLowerCase())) return false;
    if (filtroFaixaEtaria !== 'todos' && !estaNaFaixaEtaria(m.data_nascimento, filtroFaixaEtaria)) return false;
    if (filtroEstadoCivil !== 'todos' && m.estado_civil !== filtroEstadoCivil) return false;
    if (filtroSexo !== 'todos' && m.sexo !== filtroSexo) return false;
    if (filtroCargo !== 'todos' && m.cargo !== filtroCargo) return false;
    if (!filtroTexto) return true;
    const busca = filtroTexto.toLowerCase();
    return (
      m.nome.toLowerCase().includes(busca) ||
      (m.email && m.email.toLowerCase().includes(busca)) ||
      (m.telefone && formatPhoneNumber(m.telefone).includes(busca)) ||
      (m.bairro && m.bairro.toLowerCase().includes(busca)) ||
      (m.cidade && m.cidade.toLowerCase().includes(busca)) ||
      (m.profissao && m.profissao.toLowerCase().includes(busca)) ||
      (m.grupo_familiar_nome && m.grupo_familiar_nome.toLowerCase().includes(busca)) ||
      (m.endereco_completo && m.endereco_completo.toLowerCase().includes(busca))
    );
  });

  const aniversariantesHoje = membros.filter(m =>
    !m.is_teste && m.ativo && m.status_membro === 'ativo' && ehAniversarioHoje(m.data_nascimento)
  );

  const membrosParaVotacao = membros
    .filter((m) => m.ativo && m.status_membro === 'ativo' && m.classificacao_membro === 'comungante' && !m.is_teste)
    .sort((a, b) => a.nome.localeCompare(b.nome, intlLocale, { sensitivity: 'base' }));
  const todosParaImpressao = [...membros]
    .filter((m) => !m.is_teste)
    .sort((a, b) => a.nome.localeCompare(b.nome, intlLocale, { sensitivity: 'base' }));
  const localizacaoIgreja = [igrejaResumo?.cidade, igrejaResumo?.uf, igrejaResumo?.pais].filter(Boolean).join(', ');

  const baixarListaComungantes = async () => {
    try {
      const { data } = await supabase
        .from('igrejas')
        .select('nome, nome_completo, endereco_completo, cidade, uf, logo_url')
        .eq('id', getStoredChurchId() || '')
        .maybeSingle();
      const cidadeUf = [data?.cidade, data?.uf].filter(Boolean).join(' – ');
      const doc = criarListaComungantesPdf(
        membrosParaVotacao.map((m) => ({ nome: m.nome, telefone: m.telefone ? formatPhoneNumber(m.telefone) : '' })),
        {
          igrejaNome: data?.nome_completo?.trim() || data?.nome?.trim() || '',
          igrejaLocal: data?.endereco_completo?.trim() || cidadeUf,
          cidade: data?.cidade?.trim() || '',
          logo: await carregarLogoIgreja(data?.logo_url),
          intlLocale,
          tr,
        }
      );
      doc.save(`${tr('rol-de-comungantes', 'rol-de-comulgantes', 'communicant-roll')}-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (err) {
      console.error('Erro ao gerar lista de comungantes:', err);
      setMensagem(tr('Erro ao gerar a lista de comungantes.', 'Error al generar la lista de comulgantes.', 'Error generating the communicant list.'));
    }
  };

  type ColunaImpressao = { label: string; width: number; align?: 'left' | 'center'; get: (m: Membro, numero: number) => string };
  type BlocoImpressao =
    | { tipo: 'secao'; texto: string }
    | { tipo: 'linha'; membro: Membro; zebra: boolean };

  const construirColunasImpressao = (): ColunaImpressao[] => [
    { label: '#', width: 7, align: 'center', get: (_m, numero) => String(numero) },
    { label: tr('Nome', 'Nombre', 'Name'), width: 46, get: (m) => m.nome + (m.apelido ? ` "${m.apelido}"` : '') },
    { label: tr('Sexo', 'Sexo', 'Sex'), width: 9, align: 'center', get: (m) => (m.sexo === 'M' ? 'M' : m.sexo === 'F' ? 'F' : '—') },
    { label: tr('Nascimento', 'Nacimiento', 'Birth'), width: 20, get: (m) => {
      const idade = calcularIdade(m.data_nascimento);
      return m.data_nascimento ? `${formatarData(m.data_nascimento)}${idade !== null ? ` (${idade})` : ''}` : '—';
    } },
    { label: tr('Estado Civil', 'Estado Civil', 'Marital'), width: 20, get: (m) => getMaritalStatusLabel(m.estado_civil) || '—' },
    { label: tr('Telefone', 'Teléfono', 'Phone'), width: 24, get: (m) => (m.telefone ? formatPhoneNumber(m.telefone) : '—') },
    { label: 'Email', width: 40, get: (m) => m.email || '—' },
    { label: tr('Bairro/Cidade', 'Barrio/Ciudad', 'Neighborhood/City'), width: 32, get: (m) => enderecoResumido(m) || '—' },
    { label: tr('Profissão', 'Profesión', 'Profession'), width: 26, get: (m) => m.profissao || '—' },
    { label: tr('Grupo', 'Grupo', 'Group'), width: 20, get: (m) => m.grupo_familiar_nome || '—' },
    { label: tr('Bat.', 'Baut.', 'Bap.'), width: 10, align: 'center', get: (m) => (m.batizado ? tr('Sim', 'Sí', 'Yes') : tr('Não', 'No', 'No')) },
    { label: tr('Status', 'Estado', 'Status'), width: 20, get: (m) => getStatusLabel(m.status_membro) + (!m.ativo ? ` / ${tr('Inativo', 'Inactivo', 'Inactive')}` : '') },
  ];

  // Monta e baixa um PDF profissional (paisagem, tabela com quebra de linha
  // automática) a partir de uma lista de blocos — linhas de pessoas e,
  // opcionalmente, cabeçalhos de seção (usados na divisão por família).
  const montarPdfMembros = (titulo: string, blocosEntrada: BlocoImpressao[], totalPessoas: number, nomeArquivoBase: string) => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const marginX = 10;
    const marginBottom = 10;
    const headerBandHeight = 22;
    const headerRowHeight = 7;
    const secaoRowHeight = 7.5;
    const bodyFontSize = 7.2;
    const lineH = 3.3;
    const rowPadY = 1.6;

    const colunas = construirColunasImpressao();
    const tableWidth = colunas.reduce((s, c) => s + c.width, 0);
    const startX = Math.max(marginX, (pw - tableWidth) / 2);
    const geradoEm = new Date().toLocaleString(intlLocale);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(bodyFontSize);

    // Numera apenas as linhas de pessoa, ignorando cabeçalhos de seção.
    let numeroSeq = 0;
    type BlocoMedido =
      | { tipo: 'secao'; texto: string; altura: number }
      | { tipo: 'linha'; membro: Membro; zebra: boolean; colTexts: string[][]; altura: number };
    const blocosMedidos: BlocoMedido[] = blocosEntrada.map((bloco) => {
      if (bloco.tipo === 'secao') return { ...bloco, altura: secaoRowHeight };
      numeroSeq += 1;
      const numero = numeroSeq;
      const colTexts = colunas.map((col) => doc.splitTextToSize(col.get(bloco.membro, numero), col.width - 3) as string[]);
      const maxLinhas = Math.max(1, ...colTexts.map((t) => t.length));
      return { ...bloco, colTexts, altura: maxLinhas * lineH + rowPadY };
    });

    // Distribui os blocos entre páginas respeitando a altura disponível
    // (cada linha pode ter altura diferente, por causa da quebra de texto),
    // evitando deixar um cabeçalho de seção "órfão" no fim de uma página.
    const alturaDisponivel = ph - headerBandHeight - 4 - headerRowHeight - marginBottom;
    const paginasAgrupadas: BlocoMedido[][] = [];
    let atual: BlocoMedido[] = [];
    let usado = 0;
    for (let i = 0; i < blocosMedidos.length; i++) {
      const bloco = blocosMedidos[i];
      const alturaExtra = bloco.tipo === 'secao' ? (blocosMedidos[i + 1]?.altura ?? 0) : 0;
      if (usado + bloco.altura + alturaExtra > alturaDisponivel && atual.length > 0) {
        paginasAgrupadas.push(atual);
        atual = [];
        usado = 0;
      }
      atual.push(bloco);
      usado += bloco.altura;
    }
    if (atual.length > 0) paginasAgrupadas.push(atual);
    if (paginasAgrupadas.length === 0) paginasAgrupadas.push([]);
    const totalPaginas = Math.max(1, paginasAgrupadas.length);

    const desenharCabecalhoPagina = (pagina: number) => {
      doc.setFillColor(30, 64, 175);
      doc.rect(0, 0, pw, headerBandHeight, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text(titulo, marginX, 9);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      const subtitulo = [igrejaResumo?.slug, localizacaoIgreja].filter(Boolean).join(' — ');
      if (subtitulo) doc.text(subtitulo, marginX, 15);
      doc.setFontSize(8);
      doc.text(
        `${tr('Gerado em', 'Generado el', 'Generated on')}: ${geradoEm}  •  ${tr('Total', 'Total', 'Total')}: ${totalPessoas}`,
        marginX,
        headerBandHeight - 3
      );
      doc.text(`${tr('Página', 'Página', 'Page')} ${pagina}/${totalPaginas}`, pw - marginX, headerBandHeight - 3, { align: 'right' });
      doc.setTextColor(0, 0, 0);
    };

    const desenharCabecalhoTabela = (y: number) => {
      doc.setFillColor(226, 232, 240);
      doc.rect(startX, y, tableWidth, headerRowHeight, 'F');
      doc.setDrawColor(148, 163, 184);
      doc.setTextColor(30, 41, 59);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      let x = startX;
      for (const col of colunas) {
        const tx = col.align === 'center' ? x + col.width / 2 : x + 1.5;
        doc.text(col.label, tx, y + headerRowHeight - 2, col.align === 'center' ? { align: 'center' } : undefined);
        x += col.width;
      }
      doc.rect(startX, y, tableWidth, headerRowHeight);
      x = startX;
      for (const col of colunas) { doc.line(x, y, x, y + headerRowHeight); x += col.width; }
      doc.line(x, y, x, y + headerRowHeight);
      return y + headerRowHeight;
    };

    paginasAgrupadas.forEach((blocosPagina, paginaIdx) => {
      if (paginaIdx > 0) doc.addPage();
      desenharCabecalhoPagina(paginaIdx + 1);
      let y = desenharCabecalhoTabela(headerBandHeight + 4);

      for (const bloco of blocosPagina) {
        if (bloco.tipo === 'secao') {
          doc.setFillColor(191, 219, 254);
          doc.rect(startX, y, tableWidth, bloco.altura, 'F');
          doc.setDrawColor(148, 163, 184);
          doc.rect(startX, y, tableWidth, bloco.altura);
          doc.setTextColor(30, 58, 138);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.text(bloco.texto, startX + 2, y + bloco.altura - 2.2);
          y += bloco.altura;
          continue;
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(bodyFontSize);
        if (bloco.zebra) {
          doc.setFillColor(248, 250, 252);
          doc.rect(startX, y, tableWidth, bloco.altura, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.setTextColor(15, 23, 42);
        let x = startX;
        colunas.forEach((col, ci) => {
          const tx = col.align === 'center' ? x + col.width / 2 : x + 1.5;
          bloco.colTexts[ci].forEach((linhaTexto, li) => {
            const ty = y + rowPadY / 2 + lineH * (li + 1) - 1.0;
            doc.text(linhaTexto, tx, ty, col.align === 'center' ? { align: 'center' } : undefined);
          });
          x += col.width;
        });
        doc.rect(startX, y, tableWidth, bloco.altura);
        x = startX;
        for (const col of colunas) { doc.line(x, y, x, y + bloco.altura); x += col.width; }
        doc.line(x, y, x, y + bloco.altura);
        y += bloco.altura;
      }
    });

    const dataArquivo = new Date().toISOString().slice(0, 10);
    const slugIgreja = (igrejaResumo?.slug || 'igreja').replace(/[^a-z0-9-]+/gi, '-');
    doc.save(`${nomeArquivoBase}-${slugIgreja}-${dataArquivo}.pdf`);
  };

  // Gera um PDF profissional (paisagem, tabela) com os dados de todos os
  // cadastros, em vez de acionar a impressão nativa da tela (que expõe
  // cabeçalho/rodapé do navegador).
  const gerarPdfTodos = () => {
    const pessoas = todosParaImpressao;
    const blocos: BlocoImpressao[] = pessoas.map((membro, idx) => ({ tipo: 'linha', membro, zebra: idx % 2 === 1 }));
    montarPdfMembros(
      tr('Lista Geral de Membros', 'Lista General de Miembros', 'Full Member List'),
      blocos,
      pessoas.length,
      'membros'
    );
  };

  // Mesma lista, mas dividida por família — usando a mesma lógica de
  // agrupamento (relacionamentos + chefe de família) da aba "Famílias".
  const gerarPdfPorFamilia = async () => {
    setGerandoPdfFamilia(true);
    try {
      const pessoas = todosParaImpressao;
      const pessoasMap = new Map(pessoas.map((p) => [p.id, p]));

      const relacionamentosData = await buscarRelacionamentosDasPessoas(pessoas.map((p) => p.id));

      type RelacionamentoRow = { pessoa_id: string; pessoa_relacionada_id: string; tipo: TipoRelacionamentoFamiliar };
      const relacionamentos = ((relacionamentosData || []) as RelacionamentoRow[])
        .filter((r) => pessoasMap.has(r.pessoa_relacionada_id));

      const mapaRel = new Map<string, Membro[]>();
      relacionamentos.forEach((r) => {
        const relacionada = pessoasMap.get(r.pessoa_relacionada_id);
        if (!relacionada) return;
        if (!mapaRel.has(r.pessoa_id)) mapaRel.set(r.pessoa_id, []);
        mapaRel.get(r.pessoa_id)!.push(relacionada);
      });

      const pessoasComRelacao = new Set<string>();
      relacionamentos.forEach((r) => {
        if (pessoasMap.has(r.pessoa_id)) pessoasComRelacao.add(r.pessoa_id);
        if (pessoasMap.has(r.pessoa_relacionada_id)) pessoasComRelacao.add(r.pessoa_relacionada_id);
      });

      const ehDependente = new Set<string>();
      relacionamentos.forEach((r) => {
        if (['filho', 'filha', 'neto', 'neta'].includes(r.tipo)) ehDependente.add(r.pessoa_relacionada_id);
      });

      const conjugesLadoB = new Set<string>();
      relacionamentos.forEach((r) => {
        if (r.tipo === 'conjuge' && r.pessoa_id > r.pessoa_relacionada_id) conjugesLadoB.add(r.pessoa_id);
      });

      const chefesVistos = new Set<string>();
      const familias: { chefe: Membro; membros: Membro[] }[] = [];
      pessoas.forEach((p) => {
        const temRelacao = pessoasComRelacao.has(p.id);
        const eDependente = ehDependente.has(p.id);
        const eLadoB = conjugesLadoB.has(p.id);
        if (temRelacao && !eDependente && !eLadoB && !chefesVistos.has(p.id)) {
          chefesVistos.add(p.id);
          familias.push({
            chefe: p,
            membros: (mapaRel.get(p.id) || [])
              .slice()
              .sort((a, b) => a.nome.localeCompare(b.nome, intlLocale, { sensitivity: 'base' })),
          });
        }
      });

      const semFamilia = pessoas.filter((p) => !pessoasComRelacao.has(p.id));

      const getNomeFamilia = (chefe: Membro) => {
        const custom = chefe.nome_familia_customizado?.trim();
        if (custom) return custom;
        const sobrenome = chefe.nome.trim().split(' ').slice(-1)[0];
        return `${tr('Família', 'Familia', 'Family')} ${sobrenome}`;
      };

      familias.sort((a, b) => getNomeFamilia(a.chefe).localeCompare(getNomeFamilia(b.chefe), intlLocale, { sensitivity: 'base' }));

      const pessoaLabel = (n: number) => (n !== 1 ? tr('pessoas', 'personas', 'people') : tr('pessoa', 'persona', 'person'));
      const blocos: BlocoImpressao[] = [];
      familias.forEach((familia) => {
        const total = familia.membros.length + 1;
        blocos.push({ tipo: 'secao', texto: `${getNomeFamilia(familia.chefe)}  •  ${total} ${pessoaLabel(total)}` });
        blocos.push({ tipo: 'linha', membro: familia.chefe, zebra: false });
        familia.membros.forEach((m, i) => blocos.push({ tipo: 'linha', membro: m, zebra: i % 2 === 0 }));
      });

      if (semFamilia.length > 0) {
        blocos.push({
          tipo: 'secao',
          texto: `${tr('Sem relacionamentos cadastrados', 'Sin relaciones registradas', 'No relationships registered')}  •  ${semFamilia.length} ${pessoaLabel(semFamilia.length)}`,
        });
        semFamilia.forEach((m, i) => blocos.push({ tipo: 'linha', membro: m, zebra: i % 2 === 1 }));
      }

      montarPdfMembros(
        tr('Membros por Família', 'Miembros por Familia', 'Members by Family'),
        blocos,
        pessoas.length,
        'membros-por-familia'
      );
    } catch (err) {
      console.error('Erro ao gerar PDF por família:', err);
      setMensagem(
        tr('Erro ao gerar PDF por família.', 'Error al generar PDF por familia.', 'Error generating PDF by family.')
      );
    } finally {
      setGerandoPdfFamilia(false);
    }
  };

  const abrirWhatsApp = (telefone: string | null, nome: string) => {
    if (!telefone) {
      setMensagem(
        tr(
          'Este membro não possui telefone cadastrado',
          'Este miembro no tiene teléfono registrado',
          'This member has no phone number on file'
        )
      );
      return;
    }
    const msg = tr(
      `Olá ${nome}! Que a paz do Senhor esteja contigo!`,
      `Hola ${nome}. Que la paz del Senor esté contigo.`,
      `Hello ${nome}. May the Lord's peace be with you.`
    );
    window.open(linkWhatsApp(telefone, paisIgreja, msg), '_blank');
  };

  const ligarPara = (telefone: string | null) => {
    if (!telefone) {
      setMensagem(
        tr(
          'Este membro não possui telefone cadastrado',
          'Este miembro no tiene teléfono registrado',
          'This member has no phone number on file'
        )
      );
      return;
    }
    window.location.href = `tel:${telefone}`;
  };

  const copiarLinkCadastro = async (membro: Membro) => {
    if (!membro.cadastro_token) {
      setMensagem(tr('Link indisponível para este cadastro.', 'Enlace no disponible.', 'Link unavailable.'));
      return;
    }
    try {
      await navigator.clipboard.writeText(buildCompletarCadastroUrl(membro.cadastro_token));
      setMensagem(tr('Link de cadastro copiado com sucesso!', '¡Enlace copiado con éxito!', 'Registration link copied successfully!'));
    } catch {
      setMensagem(tr('Não foi possível copiar o link.', 'No se pudo copiar el enlace.', 'Could not copy the link.'));
    }
  };

  const pedirCadastro = (membro: Membro) => {
    if (!membro.cadastro_token) {
      setMensagem(tr('Link indisponível para este cadastro.', 'Enlace no disponible.', 'Link unavailable.'));
      return;
    }
    enviarConviteWhatsApp(membro.nome, membro.telefone, membro.cadastro_token, paisIgreja);
  };

  const semTestes = membros.filter(m => !m.is_teste);
  const totalListado = membrosFiltrados.filter(m => !m.is_teste).length;
  const fichaAberta = visao === 'lista' && !!membroSelecionadoId;

  const filtrosAtivos = [
    filtroStatus !== 'todos', filtroAniversario !== 'todos', mostrarInativos, filtroBatismo !== 'todos',
    filtroGrupo !== 'todos', !!filtroProfissao, filtroFaixaEtaria !== 'todos', filtroEstadoCivil !== 'todos',
    filtroSexo !== 'todos', filtroCargo !== 'todos',
  ].filter(Boolean).length;

  const limparFiltros = () => {
    setFiltroStatus('todos');
    setFiltroAniversario('todos');
    setMostrarInativos(false);
    setFiltroBatismo('todos');
    setFiltroGrupo('todos');
    setFiltroProfissao('');
    setFiltroFaixaEtaria('todos');
    setFiltroEstadoCivil('todos');
    setFiltroSexo('todos');
    setFiltroCargo('todos');
  };

  if (totalLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-700 mx-auto" />
          <p className="mt-4 text-slate-600">
            {tr(
              'Verificando permissões...',
              'Verificando permisos...',
              'Checking permissions...'
            )}
          </p>
        </div>
      </div>
    );
  }

  if (!user || !podeAcessar) return null;

  return (
    <div className="min-h-screen bg-slate-50 lg:min-h-0">
      {/* No computador a tela ocupa exatamente a altura da janela: a barra de
          cima fica parada e só a lista e a ficha rolam, cada uma por si. */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 pb-24 lg:flex lg:h-[calc(100dvh-5rem)] lg:flex-col lg:pb-4">

        {/* Barra: título, visões e ações. No celular, some enquanto a ficha está aberta. */}
        <div className={`${fichaAberta ? 'hidden lg:block' : ''} lg:shrink-0`}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h1 className="mr-auto text-xl font-bold text-slate-900">
              {tr('Pastorear Membros', 'Pastorear Miembros', 'Member Care')}
            </h1>
            <button
              onClick={() => router.push('/admin/membros/novo')}
              className="order-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              {tr('Adicionar', 'Agregar', 'Add')}
            </button>
            <div className="relative order-3">
              <button
                onClick={() => setMenuAberto((v) => !v)}
                aria-expanded={menuAberto}
                aria-label={tr('Imprimir e baixar', 'Imprimir y descargar', 'Print and download')}
                title={tr('Imprimir e baixar', 'Imprimir y descargar', 'Print and download')}
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-5 w-5" />
              </button>
              {menuAberto && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setMenuAberto(false)} />
                  <div className="absolute right-0 z-40 mt-1 w-72 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    {[
                      { rotulo: tr('Lista de comungantes (PDF)', 'Lista de comulgantes (PDF)', 'Communicant list (PDF)'), acao: baixarListaComungantes },
                      { rotulo: tr('Baixar PDF com todos', 'Descargar PDF con todos', 'Download PDF of everyone'), acao: gerarPdfTodos },
                      { rotulo: tr('Baixar PDF por família', 'Descargar PDF por familia', 'Download PDF by family'), acao: gerarPdfPorFamilia },
                    ].map(({ rotulo, acao }) => (
                      <button
                        key={rotulo}
                        onClick={() => { setMenuAberto(false); void acao(); }}
                        disabled={gerandoPdfFamilia}
                        className="block w-full px-4 py-3 text-left text-sm text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                      >
                        {rotulo}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="order-4 flex w-full rounded-lg border border-slate-300 bg-white p-1 sm:order-1 sm:w-auto">
              {([
                { id: 'lista', rotulo: tr('Pessoas', 'Personas', 'People') },
                { id: 'familia', rotulo: tr('Famílias', 'Familias', 'Families') },
                { id: 'tabela', rotulo: tr('Tabela', 'Tabla', 'Table') },
              ] as const).map(({ id, rotulo }) => (
                <button
                  key={id}
                  onClick={() => setVisao(id)}
                  aria-pressed={visao === id}
                  className={`min-h-9 flex-1 rounded-md px-4 text-sm font-medium ${
                    visao === id ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          </div>

          {visao !== 'familia' && (
            <>
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={filtroTexto}
                    onChange={e => setFiltroTexto(e.target.value)}
                    placeholder={tr('Buscar por nome, telefone, bairro...', 'Buscar por nombre, teléfono, barrio...', 'Search by name, phone, neighborhood...')}
                    aria-label={tr('Buscar membro', 'Buscar miembro', 'Search member')}
                    className="min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-3 focus:border-transparent focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <button
                  onClick={() => setFiltrosExpandidos(!filtrosExpandidos)}
                  aria-expanded={filtrosExpandidos}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium ${
                    filtrosAtivos > 0 ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Filter className="h-4 w-4" />
                  {tr('Filtros', 'Filtros', 'Filters')}
                  {filtrosAtivos > 0 && ` (${filtrosAtivos})`}
                </button>
              </div>

              {filtrosExpandidos && (
                <div className="mt-2 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <select value={filtroStatus} onChange={e => setFiltroStatus(e.target.value as FiltroStatus)}
                    className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Todos os Status', 'Todos los estados', 'All statuses')}</option>
                    <option value="ativo">{tr('Ativos', 'Activos', 'Active')}</option>
                    <option value="visitante">{tr('Visitantes', 'Visitantes', 'Visitors')}</option>
                    <option value="congregado">{tr('Congregados', 'Congregantes', 'Congregants')}</option>
                    <option value="afastado">{tr('Afastados', 'Alejados', 'Away')}</option>
                    <option value="mudou_se">{tr('Mudaram-se', 'Se mudaron', 'Moved away')}</option>
                    <option value="falecido">{tr('Falecidos', 'Fallecidos', 'Deceased')}</option>
                  </select>
                  <select value={filtroAniversario} onChange={e => setFiltroAniversario(e.target.value as FiltroAniversario)}
                    className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Todos os Aniversários', 'Todos los cumpleaños', 'All birthdays')}</option>
                    <option value="hoje">{tr('Hoje', 'Hoy', 'Today')}</option>
                    <option value="proximos7dias">{tr('Próximos 7 dias', 'Próximos 7 días', 'Next 7 days')}</option>
                    <option value="mes">{tr('Este mês', 'Este mes', 'This month')}</option>
                  </select>
                  <label className="flex items-center gap-2 px-4 py-2 bg-slate-50 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100">
                    <input type="checkbox" checked={mostrarInativos} onChange={e => setMostrarInativos(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600" />
                    <span className="text-sm text-slate-700 font-medium whitespace-nowrap">
                      {tr('Mostrar inativos', 'Mostrar inactivos', 'Show inactive')}
                    </span>
                  </label>
                  <select value={filtroBatismo} onChange={e => setFiltroBatismo(e.target.value as FiltroBatismo)}
                    className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Batismo: Todos', 'Bautismo: Todos', 'Baptism: All')}</option>
                    <option value="batizado">{tr('Batizados', 'Bautizados', 'Baptized')}</option>
                    <option value="nao_batizado">{tr('Não batizados', 'No bautizados', 'Not baptized')}</option>
                  </select>
                  <select value={filtroGrupo} onChange={e => setFiltroGrupo(e.target.value)}
                    className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Todos os grupos', 'Todos los grupos', 'All groups')}</option>
                    {gruposUnicos.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                  <div className="relative">
                    <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input type="text" placeholder={tr(
                      'Filtrar por profissão...',
                      'Filtrar por profesión...',
                      'Filter by profession...'
                    )} value={filtroProfissao}
                      onChange={e => setFiltroProfissao(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
                  </div>
                  <select value={filtroFaixaEtaria} onChange={e => setFiltroFaixaEtaria(e.target.value as FiltroFaixaEtaria)}
                    className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Todas as idades', 'Todas las edades', 'All ages')}</option>
                    <option value="ate_10">{tr('Até 10 anos', 'Hasta 10 años', 'Up to 10 years')}</option>
                    <option value="11_18">{tr('11 a 18 anos', '11 a 18 años', '11 to 18 years')}</option>
                    <option value="19_35">{tr('19 a 35 anos', '19 a 35 años', '19 to 35 years')}</option>
                    <option value="36_59">{tr('36 a 59 anos', '36 a 59 años', '36 to 59 years')}</option>
                    <option value="60_mais">{tr('60 anos ou mais', '60 años o más', '60 years or more')}</option>
                  </select>
                  <select value={filtroEstadoCivil} onChange={e => setFiltroEstadoCivil(e.target.value as FiltroEstadoCivil)}
                    className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Estado Civil: Todos', 'Estado Civil: Todos', 'Marital Status: All')}</option>
                    <option value="solteiro">{tr('Solteiro(a)', 'Soltero(a)', 'Single')}</option>
                    <option value="casado">{tr('Casado(a)', 'Casado(a)', 'Married')}</option>
                    <option value="uniao_estavel">{tr('União Estável', 'Unión Estable', 'Civil Union')}</option>
                    <option value="divorciado">{tr('Divorciado(a)', 'Divorciado(a)', 'Divorced')}</option>
                    <option value="viuvo">{tr('Viúvo(a)', 'Viudo(a)', 'Widowed')}</option>
                  </select>
                  <select value={filtroSexo} onChange={e => setFiltroSexo(e.target.value as FiltroSexo)}
                    className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Sexo: Todos', 'Sexo: Todos', 'Sex: All')}</option>
                    <option value="M">{tr('Masculino', 'Masculino', 'Male')}</option>
                    <option value="F">{tr('Feminino', 'Femenino', 'Female')}</option>
                  </select>
                  <select value={filtroCargo} onChange={e => setFiltroCargo(e.target.value)}
                    className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Função: Todas', 'Función: Todas', 'Role: All')}</option>
                    {cargosUnicos.map(c => (
                      <option key={c} value={c}>{getCargoLabelLocalized(c as CargoTipo)}</option>
                    ))}
                  </select>
                  <button
                    onClick={limparFiltros}
                    disabled={filtrosAtivos === 0}
                    className="min-h-11 rounded-lg px-3 py-2 font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40"
                  >
                    {tr('Limpar filtros', 'Limpiar filtros', 'Clear filters')}
                  </button>
                </div>
              )}

              <p className="mb-3 mt-2 px-1 text-sm text-slate-500">
                {filtrosAtivos > 0 || filtroTexto
                  ? tr(`${totalListado} encontrados`, `${totalListado} encontrados`, `${totalListado} found`)
                  : [
                      `${semTestes.length} ${tr('cadastros', 'registros', 'records')}`,
                      `${semTestes.filter(m => m.status_membro === 'ativo').length} ${tr('ativos', 'activos', 'active')}`,
                      `${semTestes.filter(m => m.batizado).length} ${tr('batizados', 'bautizados', 'baptized')}`,
                      `${semTestes.filter(m => ehAniversarioNesteMes(m.data_nascimento)).length} ${tr('aniversários no mês', 'cumpleaños en el mes', 'birthdays this month')}`,
                    ].join(' · ')}
              </p>

              {aniversariantesHoje.length > 0 && filtroAniversario !== 'hoje' && (
                <button
                  onClick={() => { setVisao('lista'); setFiltroAniversario('hoje'); }}
                  className="mb-3 flex w-full items-center gap-2 rounded-lg border border-pink-300 bg-pink-50 px-3 py-2.5 text-left text-sm text-pink-900 hover:bg-pink-100"
                >
                  <Cake className="h-4 w-4 shrink-0 text-pink-600" />
                  <span className="min-w-0 truncate">
                    <strong>{tr('Aniversário hoje:', 'Cumpleaños hoy:', 'Birthday today:')}</strong>{' '}
                    {aniversariantesHoje.map(m => m.nome).join(', ')}
                  </span>
                </button>
              )}
            </>
          )}
        </div>

        {mensagem && (
          <div className={`mb-3 flex items-center justify-between rounded-lg border p-3 text-sm lg:shrink-0 ${mensagem.includes('sucesso') ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
            <span>{mensagem}</span>
            <button onClick={() => setMensagem('')} className="px-2" aria-label={tr('Fechar mensagem', 'Cerrar mensaje', 'Close message')}>✕</button>
          </div>
        )}

        {visao === 'familia' ? (
          <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            <FamiliaView podeEditar={permissoes.podePastorearMembros} />
          </div>
        ) : visao === 'tabela' ? (
          <div className="rounded-xl border border-slate-200 bg-white p-2 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
              <div className="overflow-x-auto lg:min-h-0 lg:flex-1 lg:overflow-auto">
                <table className="w-full text-sm">
                  <thead className="lg:sticky lg:top-0 lg:z-10 lg:bg-white">
                    <tr className="border-b-2 border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <th className="text-left py-2 px-2 w-8">#</th>
                      <th className="text-left py-2 px-2">{tr('Nome', 'Nombre', 'Name')}</th>
                      <th className="text-left py-2 px-2">{tr('Status', 'Estado', 'Status')}</th>
                      <th className="text-left py-2 px-2">{tr('Sexo', 'Sexo', 'Sex')}</th>
                      <th className="text-left py-2 px-2">{tr('Nascimento', 'Nacimiento', 'Birth')}</th>
                      <th className="text-left py-2 px-2">{tr('Telefone', 'Teléfono', 'Phone')}</th>
                      <th className="text-left py-2 px-2">Email</th>
                      <th className="text-left py-2 px-2">{tr('Estado Civil', 'Estado Civil', 'Marital Status')}</th>
                      <th className="text-left py-2 px-2">{tr('Profissão', 'Profesión', 'Profession')}</th>
                      <th className="text-left py-2 px-2">{tr('Bairro', 'Barrio', 'Neighborhood')}</th>
                      <th className="text-left py-2 px-2">{tr('Grupo', 'Grupo', 'Group')}</th>
                      <th className="text-center py-2 px-2">{tr('Bat.', 'Baut.', 'Bap.')}</th>
                      <th className="text-left py-2 px-2">{tr('Ações', 'Acciones', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {membrosFiltrados.map((membro, idx) => {
                      const idade = calcularIdade(membro.data_nascimento);
                      return (
                        <tr
                          key={membro.id}
                          onClick={() => { setVisao('lista'); abrirMembro(membro.id); }}
                          className={`border-b border-slate-100 cursor-pointer transition-colors ${
                            !membro.ativo ? 'opacity-50' : ''
                          } ${
                            ehAniversarioHoje(membro.data_nascimento)
                              ? 'bg-pink-50 hover:bg-pink-100'
                              : idx % 2 === 0
                              ? 'bg-white hover:bg-blue-50'
                              : 'bg-slate-50/60 hover:bg-blue-50'
                          }`}
                        >
                          <td className="py-2 px-2 text-slate-400 text-xs">{idx + 1}</td>
                          <td className="py-2 px-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <MembroAvatar nome={membro.nome} fotoUrl={membro.foto_url} size="sm" />
                              <div className="min-w-0">
                                <span className="font-medium text-slate-900 truncate block max-w-[180px]">
                                  {membro.nome}
                                </span>
                                {membro.apelido && (
                                  <span className="text-xs text-slate-400 truncate block">"{membro.apelido}"</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-2 px-2">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${getStatusCor(membro.status_membro)}`}>
                              {getStatusLabel(membro.status_membro)}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-center text-base">
                            {membro.sexo === 'M' ? '♂' : membro.sexo === 'F' ? '♀' : '—'}
                          </td>
                          <td className="py-2 px-2 text-slate-600 whitespace-nowrap">
                            {membro.data_nascimento ? (
                              <span title={formatarData(membro.data_nascimento)}>
                                {idade} {tr('anos', 'años', 'yrs')}
                                {ehAniversarioHoje(membro.data_nascimento) && ' 🎂'}
                                {ehAniversarioProximos7Dias(membro.data_nascimento) && !ehAniversarioHoje(membro.data_nascimento) && (
                                  <Cake className="inline w-3 h-3 ml-1 text-blue-500" />
                                )}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="py-2 px-2 text-slate-600 whitespace-nowrap">
                            {membro.telefone ? formatPhoneNumber(membro.telefone) : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2 px-2 text-slate-600 max-w-[160px] truncate">
                            {membro.email || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2 px-2 text-slate-600 whitespace-nowrap">
                            {getMaritalStatusLabel(membro.estado_civil) || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2 px-2 text-slate-600 max-w-[140px] truncate">
                            {membro.profissao || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2 px-2 text-slate-600 max-w-[140px] truncate">
                            {membro.bairro || membro.cidade || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2 px-2 text-slate-600 max-w-[120px] truncate">
                            {membro.grupo_familiar_nome || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2 px-2 text-center">
                            {membro.batizado ? (
                              <svg className="w-4 h-4 text-indigo-600 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex items-center gap-1">
                              <button
                                onClick={e => { e.stopPropagation(); abrirWhatsApp(membro.telefone, membro.nome); }}
                                disabled={!membro.telefone}
                                title="WhatsApp"
                                className="p-1.5 rounded text-green-600 hover:bg-green-100 disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                <IconeWhatsApp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={e => { e.stopPropagation(); ligarPara(membro.telefone); }}
                                disabled={!membro.telefone}
                                title={tr('Ligar', 'Llamar', 'Call')}
                                className="p-1.5 rounded text-blue-600 hover:bg-blue-100 disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={e => { e.stopPropagation(); pedirCadastro(membro); }}
                                title={tr('Pedir cadastro (WhatsApp)', 'Pedir registro (WhatsApp)', 'Request data (WhatsApp)')}
                                className="p-1.5 rounded text-emerald-600 hover:bg-emerald-100"
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={e => { e.stopPropagation(); copiarLinkCadastro(membro); }}
                                title={tr('Copiar link de cadastro', 'Copiar enlace', 'Copy link')}
                                className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
          </div>
        ) : (
          <div className="lg:flex lg:min-h-0 lg:flex-1 lg:gap-5">
            <div className={`${fichaAberta ? 'hidden lg:block' : ''} overflow-hidden rounded-xl border border-slate-200 bg-white lg:w-80 lg:shrink-0 lg:overflow-y-auto`}>
              {loading && membros.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-slate-500">
                  {tr('Carregando membros...', 'Cargando miembros...', 'Loading members...')}
                </p>
              ) : membrosFiltrados.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-slate-500">
                  {tr('Nenhum membro encontrado', 'No se encontraron miembros', 'No members found')}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {membrosFiltrados.map(m => {
                    const idade = calcularIdade(m.data_nascimento);
                    const faltando = camposIncompletos(m);
                    const selecionado = m.id === membroSelecionadoId;
                    return (
                      <li
                        key={m.id}
                        className={`flex items-center ${selecionado ? 'bg-blue-50 shadow-[inset_4px_0_0_#2563eb]' : 'hover:bg-slate-50'}`}
                      >
                        <button
                          onClick={() => abrirMembro(m.id)}
                          aria-current={selecionado ? 'true' : undefined}
                          className={`flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-left ${!m.ativo ? 'opacity-60' : ''}`}
                        >
                          <MembroAvatar nome={m.nome} fotoUrl={m.foto_url} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-base font-medium text-slate-900 lg:text-sm">{m.nome}</span>
                            <span className="flex items-center gap-1 text-xs text-slate-500">
                              <span className="truncate">
                                {[
                                  getStatusLabel(m.status_membro),
                                  m.cargo && m.cargo !== 'membro' && m.cargo !== m.status_membro ? getCargoLabelLocalized(m.cargo as CargoTipo) : null,
                                  idade !== null ? `${idade} ${tr('anos', 'años', 'yrs')}` : null,
                                  !m.ativo ? tr('Inativo', 'Inactivo', 'Inactive') : null,
                                  m.is_teste ? 'TESTE' : null,
                                ].filter(Boolean).join(' · ')}
                              </span>
                              {ehAniversarioProximos7Dias(m.data_nascimento) && (
                                <span title={tr('Aniversário nos próximos dias', 'Cumpleaños en los próximos días', 'Birthday coming up')}>
                                  <Cake className="h-3.5 w-3.5 text-pink-600" />
                                </span>
                              )}
                              {m.situacao_saude && (
                                <span title={`${tr('Saúde:', 'Salud:', 'Health:')} ${m.situacao_saude}`}>
                                  <Heart className="h-3.5 w-3.5 text-red-600" />
                                </span>
                              )}
                              {faltando.length > 0 && (
                                <span title={`${tr('Falta no cadastro:', 'Falta en el registro:', 'Missing:')} ${faltando.join(', ')}`}>
                                  <AlertCircle className="h-3.5 w-3.5 text-orange-500" />
                                </span>
                              )}
                              {permissoes.isSuperAdmin && duplicatasIds.has(m.id) && (
                                <span title={tr('Possível cadastro duplicado', 'Posible duplicado', 'Possible duplicate')}>
                                  <Copy className="h-3.5 w-3.5 text-yellow-600" />
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                        {m.telefone && (
                          <button
                            onClick={() => abrirWhatsApp(m.telefone, m.nome)}
                            aria-label={`WhatsApp ${m.nome}`}
                            title="WhatsApp"
                            className="flex h-12 w-12 shrink-0 items-center justify-center text-green-600 hover:bg-green-50"
                          >
                            <IconeWhatsApp className="h-5 w-5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div ref={painelFichaRef} className="min-w-0 flex-1 lg:overflow-y-auto lg:overscroll-contain">
              {membroSelecionadoId ? (
                <MembroDetalhe
                  key={membroSelecionadoId}
                  membroId={membroSelecionadoId}
                  embutido
                  membroInicial={membros.find(m => m.id === membroSelecionadoId) ?? null}
                  pessoasConhecidas={membros}
                  onVoltar={fecharMembro}
                  onNavegarMembro={abrirMembro}
                  onAtualizado={() => void carregarMembros(true)}
                />
              ) : (
                <p className="hidden rounded-xl border border-dashed border-slate-300 py-16 text-center text-slate-500 lg:block">
                  {tr('Escolha uma pessoa na lista.', 'Elige una persona de la lista.', 'Pick someone from the list.')}
                </p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
