'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import FamiliaView from '@/components/FamiliaView';
import MembroDetalhe from '@/components/MembroDetalhe';
import { getIntlLocale } from '@/i18n/config';
import { useLocale } from '@/i18n/provider';
import {
  Users, Phone, MapPin, Calendar, Heart, AlertCircle,
  Search, Filter, Cake, Church, Mail, Briefcase, Home, BookOpen, Printer,
  LayoutList, Table2, Send, Copy, ChevronDown,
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

const CURSOS_DISCIPULADO: Record<string, string> = {
  apostila_01: 'Ap. 01 — Conhecendo a Jesus',
  apostila_02: 'Ap. 02 — Conhecendo a Nova Vida',
  apostila_03: 'Ap. 03 — Conhecendo a Nossa Fé',
};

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

  // A visualização padrão é a de detalhe (lista + membro selecionado ao lado),
  // por isso já abrimos com o primeiro membro selecionado assim que a lista chega.
  const autoSelecaoFeitaRef = useRef(false);
  useEffect(() => {
    if (autoSelecaoFeitaRef.current) return;
    if (membroSelecionadoId || membros.length === 0) return;
    autoSelecaoFeitaRef.current = true;
    setMembroSelecionadoId(membros[0].id);
  }, [membros, membroSelecionadoId]);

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
  const tituloListaVotacao = tr('Lista de Membros Comungantes', 'Lista de Miembros Comulgantes', 'Communicant Member List');
  const descricaoListaVotacao = tr(
    'Comungantes ativos — habilitados a votar (Art. 12–13, CI/IPB)',
    'Comulgantes activos — habilitados para votar (Art. 12–13, CI/IPB)',
    'Active communicants — eligible to vote (Art. 12–13, CI/IPB)'
  );

  const imprimirListaVotacao = () => window.print();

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

  const excluirMembro = async (membro: Membro) => {
    const confirmar = window.confirm(
      tr(
        `Excluir o cadastro de ${membro.nome}? Esta ação não pode ser desfeita.`,
        `¿Eliminar el registro de ${membro.nome}? Esta acción no se puede deshacer.`,
        `Delete ${membro.nome}'s registration? This cannot be undone.`
      )
    );
    if (!confirmar) return;

    const igrejaId = getStoredChurchId();
    const params = new URLSearchParams();
    if (igrejaId) params.set('igreja_id', igrejaId);

    const res = await fetch(`/api/pessoas/${membro.id}?${params}`, { method: 'DELETE' });
    const payload = await res.json();

    if (!res.ok) {
      setMensagem(payload?.message || tr('Erro ao excluir cadastro.', 'Error al eliminar el registro.', 'Error deleting record.'));
      return;
    }

    setMensagem(payload?.message || tr('Cadastro excluído.', 'Registro eliminado.', 'Record deleted.'));
    setMembros(prev => {
      const atualizados = prev.filter(m => m.id !== membro.id);
      membrosCache.membros = atualizados;
      return atualizados;
    });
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
    <div className="min-h-screen bg-slate-50">
      <style>{`
        @media print {
          body {
            background: #ffffff !important;
          }

          #membros-admin-screen {
            display: none !important;
          }

          #lista-membros-impressao {
            display: block !important;
            position: static !important;
            width: 100%;
            padding: 0;
          }

          @page {
            margin: 16mm;
          }
        }
      `}</style>

      <section
        id="lista-membros-impressao"
        className="hidden bg-white text-slate-900 print:block"
        aria-hidden="true"
      >
        <header className="mb-6 border-b-2 border-slate-900 pb-3">
          <h1 className="m-0 text-[22px] font-bold">
            {tituloListaVotacao}
          </h1>
          <p className="m-0 mt-1 text-sm text-slate-600">
            {localizacaoIgreja || igrejaResumo?.slug || ''}
          </p>
          <p className="m-0 mt-1 text-sm text-slate-600">
            {descricaoListaVotacao} · {membrosParaVotacao.length}
          </p>
        </header>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="w-10 border border-slate-300 bg-slate-100 p-2 text-center text-slate-700">#</th>
              <th className="border border-slate-300 bg-slate-100 p-2 text-left text-slate-700">
                {tr('Nome', 'Nombre', 'Name')}
              </th>
              <th className="border border-slate-300 bg-slate-100 p-2 text-left text-slate-700">
                {tr('Telefone', 'Teléfono', 'Phone')}
              </th>
              <th className="w-1/3 border border-slate-300 bg-slate-100 p-2 text-left text-slate-700">
                {tr('Assinatura', 'Firma', 'Signature')}
              </th>
            </tr>
          </thead>
          <tbody>
            {membrosParaVotacao.map((membro, index) => (
              <tr key={membro.id}>
                <td className="border border-slate-300 p-2 text-center">{index + 1}</td>
                <td className="border border-slate-300 p-2">{membro.nome}</td>
                <td className="border border-slate-300 p-2">
                  {membro.telefone ? formatPhoneNumber(membro.telefone) : ''}
                </td>
                <td className="border border-slate-300 p-2">&nbsp;</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <main id="membros-admin-screen" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
              <Users className="w-8 h-8 text-blue-600" />{' '}
              {tr('Pastorear Membros', 'Pastorear Miembros', 'Member Care')}
            </h1>
            <p className="text-slate-600 mt-1">
              {tr(
                'Acompanhamento e cuidado pastoral da igreja',
                'Seguimiento y cuidado pastoral de la iglesia',
                'Pastoral follow-up and care for the church'
              )}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={imprimirListaVotacao}
              className="flex items-center gap-2 px-4 py-2 bg-white text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors font-semibold text-sm shadow-sm"
            >
              <Printer className="w-4 h-4" />
              {tr('Imprimir membros', 'Imprimir miembros', 'Print members')}
            </button>
            <button
              onClick={gerarPdfTodos}
              className="flex items-center gap-2 px-4 py-2 bg-white text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors font-semibold text-sm shadow-sm"
            >
              <Printer className="w-4 h-4" />
              {tr('Baixar PDF (todos)', 'Descargar PDF (todos)', 'Download PDF (all)')}
            </button>
            <button
              onClick={gerarPdfPorFamilia}
              disabled={gerandoPdfFamilia}
              className="flex items-center gap-2 px-4 py-2 bg-white text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors font-semibold text-sm shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Users className="w-4 h-4" />
              {gerandoPdfFamilia
                ? tr('Gerando...', 'Generando...', 'Generating...')
                : tr('Baixar PDF (por família)', 'Descargar PDF (por familia)', 'Download PDF (by family)')}
            </button>
            <button onClick={() => router.push('/admin/membros/novo')}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors font-semibold text-sm shadow-sm">
              <span className="text-lg leading-none">+</span>{' '}
              {tr('Adicionar', 'Agregar', 'Add')}
            </button>
            <button onClick={() => router.push('/admin')} className="px-4 py-2 text-slate-600 hover:text-slate-900 transition-colors font-medium">
              ← {tr('Voltar', 'Volver', 'Back')}
            </button>
          </div>
        </div>

        {/* Mensagem */}
        {mensagem && (
          <div className={`mb-6 p-4 rounded-lg ${mensagem.includes('sucesso') ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-red-50 text-red-800 border border-red-200'}`}>
            <div className="flex items-center justify-between">
              <span className="text-sm">{mensagem}</span>
              <button
                onClick={() => setMensagem('')}
                className="text-current opacity-50 hover:opacity-100"
                aria-label={tr('Fechar mensagem', 'Cerrar mensaje', 'Close message')}
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {membroSelecionadoId ? (
          /* ── Split view: lista compacta à esquerda + detalhe à direita ── */
          <div className="flex flex-col lg:flex-row gap-6">
            <aside className="hidden lg:block lg:w-72 lg:shrink-0">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)]">
                <div className="px-3 py-2.5 border-b border-slate-200 shrink-0">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={filtroTexto}
                      onChange={e => setFiltroTexto(e.target.value)}
                      placeholder={tr('Buscar...', 'Buscar...', 'Search...')}
                      className="w-full pl-8 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
                  {membrosFiltrados.map(m => (
                    <button
                      key={m.id}
                      onClick={() => setMembroSelecionadoId(m.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors border-l-4 ${
                        m.id === membroSelecionadoId
                          ? 'bg-blue-50 border-blue-600'
                          : 'border-transparent hover:bg-slate-50'
                      } ${!m.ativo ? 'opacity-60' : ''}`}
                    >
                      <MembroAvatar nome={m.nome} fotoUrl={m.foto_url} size="sm" />
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 text-sm truncate">{m.nome}</p>
                        <p className="text-xs text-slate-500 truncate">{getStatusLabel(m.status_membro)}</p>
                      </div>
                    </button>
                  ))}
                  {membrosFiltrados.length === 0 && (
                    <p className="px-3 py-6 text-center text-sm text-slate-400">
                      {tr('Nenhum membro encontrado', 'No se encontraron miembros', 'No members found')}
                    </p>
                  )}
                </div>
              </div>
            </aside>
            <div className="flex-1 min-w-0">
              <MembroDetalhe
                key={membroSelecionadoId}
                membroId={membroSelecionadoId}
                embutido
                membroInicial={membros.find(m => m.id === membroSelecionadoId) ?? null}
                pessoasConhecidas={membros}
                onVoltar={() => setMembroSelecionadoId(null)}
                onNavegarMembro={(id) => setMembroSelecionadoId(id)}
                onAtualizado={() => void carregarMembros(true)}
              />
            </div>
          </div>
        ) : (
        <>
        {/* Aniversariantes de Hoje */}
        {aniversariantesHoje.length > 0 && (
          <div className="bg-gradient-to-r from-pink-50 to-purple-50 border-2 border-pink-300 rounded-xl p-6 mb-6">
            <div className="flex items-center gap-3 mb-4">
              <Cake className="w-8 h-8 text-pink-600" />
              <div>
                <h3 className="text-xl font-bold text-pink-900">
                  {tr(
                    'Aniversariantes de Hoje',
                    'Cumpleañeros de Hoy',
                    "Today's Birthdays"
                  )}
                </h3>
                <p className="text-sm text-pink-700">
                  {tr(
                    'Não esqueça de parabenizar',
                    'No olvides felicitar',
                    "Don't forget to congratulate them"
                  )}
                </p>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {aniversariantesHoje.map(membro => (
                <div key={membro.id}
                  className="bg-white rounded-lg p-4 border-2 border-pink-200 hover:border-pink-400 transition-colors cursor-pointer"
                  onClick={() => setMembroSelecionadoId(membro.id)}>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <MembroAvatar nome={membro.nome} fotoUrl={membro.foto_url} />
                      <div>
                        <p className="font-bold text-slate-900">
                          {membro.nome}
                          {membro.apelido && <span className="ml-1.5 font-normal text-slate-400 text-sm">"{membro.apelido}"</span>}
                        </p>
                        <p className="text-sm text-slate-600">
                          {calcularIdade(membro.data_nascimento)}{' '}
                          {tr('anos', 'años', 'years')}
                        </p>
                        {membro.profissao && <p className="text-xs text-slate-500">{membro.profissao}</p>}
                      </div>
                    </div>
                    <Cake className="w-6 h-6 text-pink-500 flex-shrink-0" />
                  </div>
                  <div className="flex gap-2">
                    <button onClick={e => { e.stopPropagation(); abrirWhatsApp(membro.telefone, membro.nome); }}
                      className="flex-1 bg-green-600 text-white px-3 py-2 rounded-lg hover:bg-green-700 text-sm font-medium flex items-center justify-center gap-1">
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                      WhatsApp
                    </button>
                    <button onClick={e => { e.stopPropagation(); ligarPara(membro.telefone); }}
                      className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                      <Phone className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Stats */}
        <details className="group bg-white rounded-xl shadow-sm border border-slate-200 mb-6 overflow-hidden">
          <summary className="cursor-pointer select-none list-none px-6 py-3 flex items-center justify-between hover:bg-slate-50">
            <span className="font-semibold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-500" />{' '}
              {tr('Estatísticas', 'Estadísticas', 'Statistics')}
            </span>
            <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180" />
          </summary>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 p-4 pt-1">
            {[
              { label: tr('Total', 'Total', 'Total'), val: membros.filter(m => !m.is_teste).length, cor: 'bg-white border-slate-200', text: 'text-slate-900', sub: 'text-slate-500', icone: <Users className="w-3.5 h-3.5" /> },
              { label: tr('Ativos', 'Activos', 'Active'), val: membros.filter(m => !m.is_teste && m.status_membro === 'ativo').length, cor: 'bg-green-50 border-green-200', text: 'text-green-900', sub: 'text-green-600', icone: <Church className="w-3.5 h-3.5" /> },
              { label: tr('Aniv. Hoje', 'Cumpl. Hoy', 'Birthdays Today'), val: aniversariantesHoje.length, cor: 'bg-pink-50 border-pink-200', text: 'text-pink-900', sub: 'text-pink-600', icone: <Cake className="w-3.5 h-3.5" /> },
              { label: tr('Este Mês', 'Este Mes', 'This Month'), val: membros.filter(m => !m.is_teste && ehAniversarioNesteMes(m.data_nascimento)).length, cor: 'bg-blue-50 border-blue-200', text: 'text-blue-900', sub: 'text-blue-600', icone: <Calendar className="w-3.5 h-3.5" /> },
              { label: tr('Batizados', 'Bautizados', 'Baptized'), val: membros.filter(m => !m.is_teste && m.batizado).length, cor: 'bg-indigo-50 border-indigo-200', text: 'text-indigo-900', sub: 'text-indigo-600', icone: <Church className="w-3.5 h-3.5" /> },
              { label: tr('Grupos', 'Grupos', 'Groups'), val: gruposUnicos.length, cor: 'bg-amber-50 border-amber-200', text: 'text-amber-900', sub: 'text-amber-600', icone: <Home className="w-3.5 h-3.5" /> },
            ].map(stat => (
              <div key={stat.label} className={`rounded-lg border p-4 ${stat.cor}`}>
                <p className={`text-xs flex items-center gap-1 mb-1 ${stat.sub}`}>{stat.icone}{stat.label}</p>
                <p className={`text-2xl font-bold ${stat.text}`}>{stat.val}</p>
              </div>
            ))}
          </div>
        </details>

        {/* Filtros */}
        {visao !== 'familia' && (
          <details className="group bg-white rounded-xl shadow-sm border border-slate-200 mb-6 overflow-hidden">
            <summary className="cursor-pointer select-none list-none px-6 py-3 flex items-center justify-between hover:bg-slate-50">
              <span className="font-semibold text-slate-900 flex items-center gap-2">
                <Filter className="w-4 h-4 text-slate-500" />{' '}
                {tr('Filtros', 'Filtros', 'Filters')}
              </span>
              <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-6 pb-6 pt-1">
            <div className="flex items-center justify-end mb-3">
              <button onClick={() => setFiltrosExpandidos(!filtrosExpandidos)} className="text-sm text-blue-600 hover:text-blue-800 font-medium">
                {filtrosExpandidos
                  ? tr('Menos filtros ▲', 'Menos filtros ▲', 'Fewer filters ▲')
                  : tr('Mais filtros ▼', 'Más filtros ▼', 'More filters ▼')}
              </button>
            </div>
            <div className="space-y-3">
              {/* Busca geral — agora inclui bairro, profissão, grupo */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input type="text" placeholder={tr(
                  'Buscar por nome, email, telefone, bairro, profissão, grupo familiar...',
                  'Buscar por nombre, correo, teléfono, barrio, profesión o grupo familiar...',
                  'Search by name, email, phone, neighborhood, profession, or family group...'
                )}
                  value={filtroTexto} onChange={e => setFiltroTexto(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <select value={filtroStatus} onChange={e => setFiltroStatus(e.target.value as FiltroStatus)}
                  className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                  <option value="todos">{tr('Todos os Status', 'Todos los estados', 'All statuses')}</option>
                  <option value="ativo">{tr('Ativos', 'Activos', 'Active')}</option>
                  <option value="visitante">{tr('Visitantes', 'Visitantes', 'Visitors')}</option>
                  <option value="congregado">{tr('Congregados', 'Congregantes', 'Congregants')}</option>
                  <option value="afastado">{tr('Afastados', 'Alejados', 'Away')}</option>
                  <option value="mudou_se">{tr('Mudaram-se', 'Se mudaron', 'Moved away')}</option>
                  <option value="falecido">{tr('Falecidos', 'Fallecidos', 'Deceased')}</option>
                </select>
                <select value={filtroAniversario} onChange={e => setFiltroAniversario(e.target.value as FiltroAniversario)}
                  className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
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
              </div>
              {filtrosExpandidos && (
                <div className="grid sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                  <select value={filtroBatismo} onChange={e => setFiltroBatismo(e.target.value as FiltroBatismo)}
                    className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Batismo: Todos', 'Bautismo: Todos', 'Baptism: All')}</option>
                    <option value="batizado">{tr('Batizados', 'Bautizados', 'Baptized')}</option>
                    <option value="nao_batizado">{tr('Não batizados', 'No bautizados', 'Not baptized')}</option>
                  </select>
                  <select value={filtroGrupo} onChange={e => setFiltroGrupo(e.target.value)}
                    className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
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
                    className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Todas as idades', 'Todas las edades', 'All ages')}</option>
                    <option value="ate_10">{tr('Até 10 anos', 'Hasta 10 años', 'Up to 10 years')}</option>
                    <option value="11_18">{tr('11 a 18 anos', '11 a 18 años', '11 to 18 years')}</option>
                    <option value="19_35">{tr('19 a 35 anos', '19 a 35 años', '19 to 35 years')}</option>
                    <option value="36_59">{tr('36 a 59 anos', '36 a 59 años', '36 to 59 years')}</option>
                    <option value="60_mais">{tr('60 anos ou mais', '60 años o más', '60 years or more')}</option>
                  </select>
                  <select value={filtroEstadoCivil} onChange={e => setFiltroEstadoCivil(e.target.value as FiltroEstadoCivil)}
                    className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Estado Civil: Todos', 'Estado Civil: Todos', 'Marital Status: All')}</option>
                    <option value="solteiro">{tr('Solteiro(a)', 'Soltero(a)', 'Single')}</option>
                    <option value="casado">{tr('Casado(a)', 'Casado(a)', 'Married')}</option>
                    <option value="uniao_estavel">{tr('União Estável', 'Unión Estable', 'Civil Union')}</option>
                    <option value="divorciado">{tr('Divorciado(a)', 'Divorciado(a)', 'Divorced')}</option>
                    <option value="viuvo">{tr('Viúvo(a)', 'Viudo(a)', 'Widowed')}</option>
                  </select>
                  <select value={filtroSexo} onChange={e => setFiltroSexo(e.target.value as FiltroSexo)}
                    className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Sexo: Todos', 'Sexo: Todos', 'Sex: All')}</option>
                    <option value="M">{tr('Masculino', 'Masculino', 'Male')}</option>
                    <option value="F">{tr('Feminino', 'Femenino', 'Female')}</option>
                  </select>
                  <select value={filtroCargo} onChange={e => setFiltroCargo(e.target.value)}
                    className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                    <option value="todos">{tr('Função: Todas', 'Función: Todas', 'Role: All')}</option>
                    {cargosUnicos.map(c => (
                      <option key={c} value={c}>{getCargoLabelLocalized(c as CargoTipo)}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            </div>
          </details>
        )}

        {/* Lista / Famílias */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="bg-gradient-to-r from-blue-600 to-blue-500 px-6 py-4 flex items-center justify-between">
            <h3 className="text-xl font-bold text-white flex items-center gap-2">
              <Users className="w-6 h-6" />
              {visao === 'familia'
                ? tr('Famílias', 'Familias', 'Families')
                : tr('Membros', 'Miembros', 'Members')}
              {visao !== 'familia' && (
                <span className="ml-2 text-sm font-normal bg-white/20 px-3 py-1 rounded-full">{membrosFiltrados.filter(m => !m.is_teste).length}</span>
              )}
            </h3>
            <div className="flex items-center bg-white/20 rounded-lg p-1 gap-1">
              <button onClick={() => setVisao('lista')}
                className={`px-3 py-1.5 rounded text-sm font-medium transition-colors flex items-center gap-1.5 ${visao === 'lista' ? 'bg-white text-blue-700' : 'text-white hover:bg-white/10'}`}>
                <LayoutList className="w-4 h-4" /> {tr('Lista', 'Lista', 'List')}
              </button>
              <button onClick={() => setVisao('tabela')}
                className={`px-3 py-1.5 rounded text-sm font-medium transition-colors flex items-center gap-1.5 ${visao === 'tabela' ? 'bg-white text-blue-700' : 'text-white hover:bg-white/10'}`}>
                <Table2 className="w-4 h-4" /> {tr('Tabela', 'Tabla', 'Table')}
              </button>
              <button onClick={() => setVisao('familia')}
                className={`px-3 py-1.5 rounded text-sm font-medium transition-colors flex items-center gap-1.5 ${visao === 'familia' ? 'bg-white text-blue-700' : 'text-white hover:bg-white/10'}`}>
                <Users className="w-4 h-4" /> {tr('Famílias', 'Familias', 'Families')}
              </button>
            </div>
          </div>

          <div className="p-6">
            {visao === 'familia' ? (
              <FamiliaView podeEditar={permissoes.podePastorearMembros} />
            ) : loading ? (
              <div className="text-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-700 mx-auto" />
                <p className="mt-2 text-slate-600">
                  {tr('Carregando membros...', 'Cargando miembros...', 'Loading members...')}
                </p>
              </div>
            ) : membrosFiltrados.length === 0 ? (
              <div className="text-center py-8 text-slate-500">
                <Search className="w-12 h-12 mx-auto mb-2 text-slate-400" />
                <p>{tr('Nenhum membro encontrado', 'No se encontraron miembros', 'No members found')}</p>
              </div>
            ) : visao === 'tabela' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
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
                          onClick={() => setMembroSelecionadoId(membro.id)}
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
                                <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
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
            ) : (
              <div className="space-y-4">
                {membrosFiltrados.map(membro => {
                  const idade = calcularIdade(membro.data_nascimento);
                  const ehMembroCargo = membro.cargo === 'membro';
                  const temAlerta = membro.situacao_saude || membro.observacoes || ehAniversarioProximos7Dias(membro.data_nascimento);
                  const ehDuplicata = duplicatasIds.has(membro.id);
                  const endereco = enderecoResumido(membro);
                  const faltando = camposIncompletos(membro);
                  const cadastroIncompleto = faltando.length > 0;

                  return (
                    <div key={membro.id}
                      onClick={() => setMembroSelecionadoId(membro.id)}
                      className={`border-2 rounded-lg p-4 transition-all hover:shadow-md cursor-pointer ${
                        !membro.ativo ? 'opacity-60' :
                        ehAniversarioHoje(membro.data_nascimento) ? 'border-pink-300 bg-pink-50' :
                        cadastroIncompleto ? 'border-orange-300 bg-orange-50/50' :
                        temAlerta ? 'border-amber-300 bg-amber-50/30' :
                        'border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          {/* Avatar */}
                          <MembroAvatar nome={membro.nome} fotoUrl={membro.foto_url} />

                          <div className="flex-1 min-w-0">
                            {/* Nome e badges */}
                            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                              <h4 className="text-lg font-bold text-slate-900">
                                {membro.nome}
                                {membro.apelido && <span className="ml-1.5 text-base font-normal text-slate-400">"{membro.apelido}"</span>}
                              </h4>
                              {membro.sexo && <span className="text-xs text-slate-500">{membro.sexo === 'M' ? '♂' : '♀'}</span>}
                              {ehAniversarioHoje(membro.data_nascimento) && (
                                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-pink-100 text-pink-800 border border-pink-300 flex items-center gap-1">
                                  <Cake className="w-3 h-3" /> {tr('Aniversário', 'Cumpleaños', 'Birthday')}
                                </span>
                              )}
                              {!ehMembroCargo && (
                                <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getCargoCor(membro.cargo as CargoTipo)}`}>
                                  {getCargoLabelLocalized(membro.cargo as CargoTipo)}
                                </span>
                              )}
                              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${getStatusCor(membro.status_membro)}`}>
                                {getStatusLabel(membro.status_membro)}
                              </span>
                              {membro.classificacao_membro && (() => {
                                const classBadge: Record<string, { label: string; cls: string }> = {
                                  comungante: { label: tr('Comungante', 'Comulgante', 'Communicant'), cls: 'bg-purple-100 text-purple-800' },
                                  nao_comungante: { label: tr('Não comungante', 'No comulgante', 'Non-communicant'), cls: 'bg-sky-100 text-sky-800' },
                                  aderente_comungante: { label: tr('Aderente comungante', 'Adherente comulgante', 'Adherent communicant'), cls: 'bg-teal-100 text-teal-800' },
                                  aderente_nao_comungante: { label: tr('Aderente', 'Adherente', 'Adherent'), cls: 'bg-slate-100 text-slate-600' },
                                };
                                const b = classBadge[membro.classificacao_membro];
                                return b ? <span className={`px-2 py-0.5 rounded text-xs font-semibold ${b.cls}`}>{b.label}</span> : null;
                              })()}
                              {membro.batizado && (
                                <span className="px-2 py-0.5 rounded text-xs font-semibold bg-indigo-100 text-indigo-800">
                                  {tr('Batizado', 'Bautizado', 'Baptized')}
                                </span>
                              )}
                              {cadastroIncompleto && (
                                <span
                                  className="px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-800 border border-orange-300 flex items-center gap-1"
                                  title={`${tr('Faltando:', 'Falta:', 'Missing:')} ${faltando.join(', ')}`}
                                >
                                  <AlertCircle className="w-3 h-3" />
                                  {tr('Cadastro incompleto', 'Registro incompleto', 'Incomplete data')}
                                </span>
                              )}
                              {membro.is_teste && (
                                <span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-200 text-slate-600 border border-slate-300">
                                  TESTE
                                </span>
                              )}
                              {ehDuplicata && permissoes.isSuperAdmin && (
                                <span
                                  className="px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-800 border border-yellow-300 flex items-center gap-1"
                                  title={tr('Nome, telefone ou e-mail semelhante a outro cadastro', 'Posible duplicado', 'Possible duplicate')}
                                >
                                  <AlertCircle className="w-3 h-3" />
                                  {tr('Possível duplicata', 'Posible duplicado', 'Possible duplicate')}
                                </span>
                              )}
                            </div>

                            {/* Alertas */}
                            {temAlerta && (
                              <div className="mb-2 space-y-1.5">
                                {ehAniversarioProximos7Dias(membro.data_nascimento) && !ehAniversarioHoje(membro.data_nascimento) && (
                                  <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-lg px-2 py-1.5">
                                    <Cake className="w-4 h-4 text-blue-600 flex-shrink-0" />
                                    <span className="text-xs text-blue-800">
                                      {tr('Aniversário próximo:', 'Próximo cumpleaños:', 'Upcoming birthday:')} {formatarData(membro.data_nascimento)}
                                    </span>
                                  </div>
                                )}
                                {membro.situacao_saude && (
                                  <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-2 py-1.5">
                                    <Heart className="w-4 h-4 text-red-600 mt-0.5 flex-shrink-0" />
                                    <p className="text-xs text-red-800 line-clamp-1"><strong>{tr('Saúde:', 'Salud:', 'Health:')}</strong> {membro.situacao_saude}</p>
                                  </div>
                                )}
                                {membro.observacoes && (
                                  <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5">
                                    <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                                    <p className="text-xs text-amber-800 line-clamp-1"><strong>{tr('Obs:', 'Obs.:', 'Notes:')}</strong> {membro.observacoes}</p>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Informações enriquecidas */}
                            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 text-sm text-slate-600">
                              {membro.data_nascimento && (
                                <div className="flex items-center gap-1.5">
                                  <Calendar className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                  <span>{formatarData(membro.data_nascimento)} ({idade} {tr('anos', 'años', 'years')})</span>
                                </div>
                              )}
                              {membro.telefone && (
                                <div className="flex items-center gap-1.5">
                                  <Phone className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                  <span>{formatPhoneNumber(membro.telefone)}</span>
                                </div>
                              )}
                              {membro.email && (
                                <div className="flex items-center gap-1.5">
                                  <Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                  <span className="truncate">{membro.email}</span>
                                </div>
                              )}
                              {membro.profissao && (
                                <div className="flex items-center gap-1.5">
                                  <Briefcase className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                  <span>{membro.profissao}</span>
                                </div>
                              )}
                              {membro.grupo_familiar_nome && (
                                <div className="flex items-center gap-1.5">
                                  <Home className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                  <span className="truncate">{tr('Grupo:', 'Grupo:', 'Group:')} {membro.grupo_familiar_nome}</span>
                                </div>
                              )}
                              {endereco && (
                                <div className="flex items-center gap-1.5 sm:col-span-2">
                                  <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                  <span className="truncate">{endereco}</span>
                                </div>
                              )}
                            </div>

                            {/* Cursos de discipulado */}
                            {membro.cursos_discipulado && membro.cursos_discipulado.length > 0 && (
                              <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                                <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                                {membro.cursos_discipulado.map(c => (
                                  <span key={c} className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-purple-50 text-purple-700 border border-purple-200">
                                    <svg className="w-2.5 h-2.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                                    {CURSOS_DISCIPULADO[c.toLowerCase()] ?? c}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                        </div>

                        {/* Ações */}
                        <div className="flex flex-col gap-2 flex-shrink-0">
                          <button onClick={e => { e.stopPropagation(); abrirWhatsApp(membro.telefone, membro.nome); }} disabled={!membro.telefone}
                            className="px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-medium flex items-center gap-1.5 justify-center">
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                            WhatsApp
                          </button>
                          <button onClick={e => { e.stopPropagation(); ligarPara(membro.telefone); }} disabled={!membro.telefone}
                            className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-medium flex items-center gap-1.5 justify-center">
                            <Phone className="w-3.5 h-3.5" /> {tr('Ligar', 'Llamar', 'Call')}
                          </button>
                          <button onClick={e => { e.stopPropagation(); setMembroSelecionadoId(membro.id); }}
                            className="px-3 py-2 bg-slate-600 text-white rounded-lg hover:bg-slate-700 text-xs font-medium">
                            {tr('Detalhes', 'Detalles', 'Details')}
                          </button>
                          <button onClick={e => { e.stopPropagation(); pedirCadastro(membro); }}
                            className="px-3 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-xs font-medium flex items-center gap-1.5 justify-center">
                            <Send className="w-3.5 h-3.5" /> {tr('Pedir cadastro', 'Pedir registro', 'Request data')}
                          </button>
                          <button onClick={e => { e.stopPropagation(); copiarLinkCadastro(membro); }}
                            className="px-3 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 text-xs font-medium flex items-center gap-1.5 justify-center">
                            <Copy className="w-3.5 h-3.5" /> {tr('Copiar link', 'Copiar enlace', 'Copy link')}
                          </button>
                          {permissoes.podeGerenciarUsuarios && (
                            <button onClick={e => { e.stopPropagation(); excluirMembro(membro); }}
                              className="px-3 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-xs font-medium">
                              {tr('Excluir', 'Eliminar', 'Delete')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        </>
        )}
      </main>
    </div>
  );
}
