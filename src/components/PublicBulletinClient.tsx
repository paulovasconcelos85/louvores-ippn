'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { jsPDF } from 'jspdf';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Library,
  LogIn,
  ImageIcon,
  LogOut,
  Mail,
  MessageCircle,
  Music,
  Phone,
  Podcast,
  Printer,
  ScrollText,
  Smartphone,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import type { Locale } from '@/i18n/config';
import { formatCountryByLocale, formatDateByLocale } from '@/i18n/format';
import { useLocale, useTranslations } from '@/i18n/provider';
import { buildAuthenticatedHeaders } from '@/lib/auth-headers';
import { resolveLocalizedText } from '@/lib/church-i18n';
import type { IgrejaSelecionavel } from '@/lib/church-utils';
import { formatIgrejaLocalizacao } from '@/lib/church-utils';
import TextoComPassagens from '@/components/TextoComPassagens';
import { encontrarReferenciasBiblicas } from '@/lib/biblia-referencias';
import { formatarPastoralParaWhatsApp, formatarTextoParaWhatsApp } from '@/lib/formatacao-whatsapp';
import VersiculoDoDia from '@/components/VersiculoDoDia';
import ConfissaoDoDia from '@/components/ConfissaoDoDia';
import { lembrarBoletim } from '@/components/VoltarBoletim';
import { porIdioma } from '@/i18n/por-idioma';
import AcessibilidadeBoletim from '@/components/AcessibilidadeBoletim';
import { AvisoDoBoletim } from '@/components/notificacoes/AvisoDoBoletim';
import { compartilharImagem, gerarImagemBoletim, textoCorrido } from '@/lib/boletim-imagem';
import { useLeitorVoz } from '@/hooks/useLeitorVoz';
import { TAMANHOS_LETRA, usePreferenciasLeitura } from '@/hooks/usePreferenciasLeitura';
import { leitura } from '@/lib/fonts';

interface BoletimItem {
  id: string;
  secao_id: string | null;
  conteudo: string;
  imagem_url?: string | null;
  destaque: boolean | null;
  ordem: number | null;
  criado_em: string | null;
  liturgia_nome?: string | null;
  liturgia_titulo?: string | null;
  liturgia_publico?: string | null;
  liturgia_interno?: string | null;
  liturgia_horario?: string | null;
}

interface BoletimSecao {
  id: string;
  igreja_id: string | null;
  culto_id: number | null;
  tipo: string;
  titulo: string;
  icone: string | null;
  ordem: number | null;
  visivel: boolean | null;
  criado_em: string | null;
  itens: BoletimItem[];
}

interface AgendaCulto {
  id: string;
  igreja_id: string;
  nome: string;
  dia_semana: string;
  horario: string;
  descricao: string | null;
  ativo: boolean;
  ordem: number | null;
}

// Calendário da IPB: datas da semana do culto, vindas da API.
interface DataComemorativa {
  titulo: string;
  inicio: string;
  fim: string;
  mes: boolean;
}

interface RedeSocial {
  id: string;
  igreja_id: string;
  tipo: string;
  url: string;
  ativo: boolean;
  ordem: number | null;
}

interface IgrejaDetalhes {
  id: string;
  nome: string;
  nome_abreviado: string | null;
  nome_completo: string | null;
  cidade: string | null;
  uf: string | null;
  pais: string | null;
  regiao: string | null;
  endereco_completo: string | null;
  logradouro: string | null;
  complemento: string | null;
  bairro: string | null;
  telefone: string | null;
  email: string | null;
  site: string | null;
  instagram: string | null;
  youtube: string | null;
  whatsapp: string | null;
  logo_url: string | null;
  horario_publicacao_boletim: string | null;
  dia_publicacao_boletim: number | null;
  timezone_boletim: string | null;
  apresentacao_titulo: string | null;
  apresentacao_texto: string | null;
  apresentacao_titulo_i18n?: Partial<Record<Locale, string>> | null;
  apresentacao_texto_i18n?: Partial<Record<Locale, string>> | null;
  apresentacao_imagem_url: string | null;
  apresentacao_youtube_url: string | null;
  apresentacao_galeria: string[] | null;
}

interface CanticoModalData {
  tipo: 'hinario' | 'cantico';
  numero: string | null;
  nome: string;
  letra: string | null;
  referencia: string | null;
  tags: string[] | null;
  autor_letra: string | null;
  compositor: string | null;
  youtube_url: string | null;
  spotify_url: string | null;
  audio_url: string | null;
}

interface CanticoAbertoRef {
  nome: string;
  numero: string | null;
  rotulo: string;
}

interface LiturgiaGrupo {
  id: string;
  titulo: string;
  horario: string | null;
  publicos: string[];
  internos: string[];
}

interface LiturgiaCard {
  id: string;
  nome: string | null;
  grupos: LiturgiaGrupo[];
}

const LITURGIA_META_TIPO = '__liturgia__:nome';
const LISTA_MARCADOR_REGEX = /^(?:\uF0D8|[\u2022\u2023\u2043\u2219\u25AA\u25CF\u25E6\u25B8\u25B6])\s*/;

interface PublicBulletinClientProps {
  igrejaSlug: string;
}

// Folha de papel com filete duplo, à maneira das páginas impressas em Genebra.
const folha =
  'relative rounded-md border border-[#1e1208]/15 bg-[#fffcf4] outline outline-1 outline-offset-[-7px] outline-[#1e1208]/10 shadow-[0_1px_2px_rgba(30,18,8,0.04),0_20px_44px_-22px_rgba(30,18,8,0.28)]';

// Capitular rubricada no primeiro parágrafo.
const capitular =
  'first-letter:float-left first-letter:mr-2 first-letter:mt-1 first-letter:font-fell first-letter:text-[4.81rem] first-letter:leading-[0.8] first-letter:text-[#8b2a1d]';

const linkCanal =
  'flex min-h-[52px] w-full items-center justify-between gap-3 px-1 py-2 text-left text-[22px] leading-snug text-[#2a1a0e] transition-colors hover:text-[#8b2a1d]';

const botaoDiscreto =
  'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-2 py-1 text-[1.219rem]/[1.44] italic text-[#7a5c40] transition-colors hover:bg-[#1e1208]/5 hover:text-[#8b2a1d]';

function paraRomano(numero: number) {
  const tabela: Array<[number, string]> = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let resto = numero;
  let resultado = '';
  for (const [valor, simbolo] of tabela) {
    while (resto >= valor) {
      resultado += simbolo;
      resto -= valor;
    }
  }
  return resultado;
}

// "Leitura: Salmo 100" ou "Sermão - Rev. Fulano": rótulo e valor, para a linha pontilhada.
function separarRotuloValor(linha: string) {
  const match = linha.match(/^([^:]{2,34}?)(?:\s+[-–—]\s+|:\s+)(.{1,60})$/);
  return match ? { rotulo: match[1].trim(), valor: match[2].trim() } : null;
}

// O cadastro guarda o dia sem acento e com caixa variada ("terca", "Domingo").
function formatarDiaSemana(dia: string) {
  const texto = dia.trim().toLowerCase();
  return texto.replace(/^terca/, 'terça').replace(/^sabado/, 'sábado');
}

// Quando é o culto, numa frase só. Se a descrição já diz o dia ("Último Sábado
// do mês"), ela entra no lugar do dia da semana; senão, fica como observação.
function quandoDoCulto(culto: AgendaCulto, as: string) {
  const semAcento = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const hora = `${as} ${culto.horario.slice(0, 5)}`;
  const descricao = culto.descricao?.trim() || '';
  const dia = semAcento(culto.dia_semana.trim()).split(/[\s-]/)[0];

  if (descricao && descricao.length <= 50 && dia && semAcento(descricao).includes(dia)) {
    return { quando: `${descricao.replace(/[.,;]+$/, '')}, ${hora}`, observacao: null };
  }
  return { quando: `${formatarDiaSemana(culto.dia_semana)}, ${hora}`, observacao: descricao || null };
}

// Número da página, no pé de cada uma.
function Folio({ numero }: { numero: number }) {
  return (
    <p aria-hidden="true" className="mt-auto pt-8 text-center font-fell text-[18px] text-[#7a5c40]">
      — {paraRomano(numero).toLowerCase()} —
    </p>
  );
}

function Ornamento({ className = '', pequeno = false }: { className?: string; pequeno?: boolean }) {
  const filete = pequeno ? 'w-8' : 'w-14 sm:w-24';
  return (
    <div className={`flex items-center justify-center gap-3 text-[#8b2a1d] ${className}`} aria-hidden>
      <span className={`h-px ${filete} bg-gradient-to-r from-transparent to-[#1e1208]/35`} />
      <span className={pequeno ? 'text-[1.219rem]/[1.44] leading-none' : 'text-[1.625rem]/[1.4] leading-none'}>❦</span>
      <span className={`h-px ${filete} bg-gradient-to-l from-transparent to-[#1e1208]/35`} />
    </div>
  );
}

// Florões nos cantos da folha.
function Cantoneiras() {
  const base = 'pointer-events-none absolute text-[17px] leading-none text-[#8b2a1d]/60';
  return (
    <>
      <span className={`${base} left-3 top-2.5`} aria-hidden>✥</span>
      <span className={`${base} right-3 top-2.5`} aria-hidden>✥</span>
      <span className={`${base} bottom-2.5 left-3`} aria-hidden>✥</span>
      <span className={`${base} bottom-2.5 right-3`} aria-hidden>✥</span>
    </>
  );
}

function formatarDataExtenso(valor: string, locale: Locale) {
  const match = valor.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const [, ano, mes, dia] = match;
  const data = new Date(Number(ano), Number(mes) - 1, Number(dia));

  return formatDateByLocale(data, locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatarPais(valor: string | null, locale: Locale) {
  if (!valor) return null;
  return formatCountryByLocale(valor, locale);
}

function extrairYoutubeId(url: string | null) {
  if (!url) return null;

  const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
  return url.match(regex)?.[1] || null;
}

// Aceita o canal como URL completa, "youtube.com/@canal" ou só "@canal".
function montarUrlCanalYoutube(valor: string | null | undefined) {
  const texto = valor?.trim();
  if (!texto) return null;
  if (/^https?:\/\//i.test(texto)) return texto;
  if (/^(www\.|m\.)?youtube\.com\//i.test(texto)) return `https://${texto}`;
  if (/^@[\w.-]+$/.test(texto)) return `https://www.youtube.com/${texto}`;
  return null;
}

function parseAgendaBoletimItem(conteudo: string) {
  const partes = conteudo.split('|');
  if (partes.length < 3) return null;

  const [data, hora, ...descricaoPartes] = partes;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;

  return {
    data,
    hora: /^\d{2}:\d{2}$/.test(hora) ? hora : '00:00',
    descricao: descricaoPartes.join('|').trim(),
    temHora: hora !== '00:00',
  };
}

function parseAvisoBoletimItem(conteudo: string) {
  const texto = conteudo.trim();
  if (!texto) return null;

  const separadorDuplo = texto.indexOf('\n\n');
  if (separadorDuplo >= 0) {
    const titulo = texto.slice(0, separadorDuplo).trim();
    const corpo = texto.slice(separadorDuplo + 2).trim();

    if (!titulo || !corpo) return null;

    return { titulo, corpo };
  }

  const [titulo, ...restante] = texto.split('\n');
  const corpo = restante.join('\n').trim();

  if (!titulo.trim() || !corpo) return null;

  return {
    titulo: titulo.trim(),
    corpo,
  };
}

function formatarDataAgenda(valor: string, locale: Locale) {
  const match = valor.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return valor;

  const [, ano, mes, dia] = match;
  const data = new Date(Number(ano), Number(mes) - 1, Number(dia));

  return formatDateByLocale(data, locale, {
    day: '2-digit',
    month: 'short',
  });
}

async function lerJsonSeguro(response: Response) {
  const texto = await response.text();
  const contentType = response.headers.get('content-type') || '';

  if (!contentType.includes('application/json')) {
    throw new Error('Resposta inválida do servidor.');
  }

  try {
    return JSON.parse(texto);
  } catch {
    throw new Error('Não foi possível ler a resposta do servidor.');
  }
}

function getMensagemErro(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function extrairTextoMarcadorLista(linha: string) {
  const texto = linha.trim();
  const semMarcador = texto.replace(LISTA_MARCADOR_REGEX, '').trim();

  if (!semMarcador || semMarcador === texto) return null;

  return semMarcador;
}

function extrairPartesLiturgicas(conteudo: string) {
  const [titulo, ...restante] = conteudo.split('\n');

  return {
    titulo: titulo.trim(),
    corpo: restante.join('\n').trim(),
  };
}

function extrairNomeCardLiturgia(conteudo: string) {
  const { titulo, corpo } = extrairPartesLiturgicas(conteudo);
  if (titulo !== LITURGIA_META_TIPO) return null;
  return corpo || null;
}

function getTituloCardLiturgia(nome: string | null, rotulo: string) {
  return nome ? `${rotulo} - ${nome}` : rotulo;
}

function agruparCardsLiturgia(itens: BoletimItem[]) {
  const cards: LiturgiaCard[] = [];
  let cardAtual: LiturgiaCard | null = null;

  for (const item of itens) {
    const nomeLiturgia = item.liturgia_nome ?? extrairNomeCardLiturgia(item.conteudo);

    if (nomeLiturgia !== null) {
      cardAtual = {
        id: `liturgia-${item.id}`,
        nome: nomeLiturgia,
        grupos: [],
      };
      cards.push(cardAtual);
      continue;
    }

    const possuiCamposLiturgicos =
      typeof item.liturgia_titulo === 'string' ||
      typeof item.liturgia_publico === 'string' ||
      typeof item.liturgia_interno === 'string' ||
      typeof item.liturgia_horario === 'string';
    const partes = extrairPartesLiturgicas(item.conteudo);
    const titulo = (item.liturgia_titulo || partes.titulo || 'Item liturgico').trim();
    const horario = item.liturgia_horario?.trim() || null;
    const publico = possuiCamposLiturgicos
      ? item.liturgia_publico?.trim() || ''
      : partes.corpo;
    const interno = possuiCamposLiturgicos ? item.liturgia_interno?.trim() || '' : '';

    if (!cardAtual) {
      cardAtual = {
        id: `liturgia-default-${item.id}`,
        nome: null,
        grupos: [],
      };
      cards.push(cardAtual);
    }

    const ultimoGrupo = cardAtual.grupos[cardAtual.grupos.length - 1];

    if (ultimoGrupo && ultimoGrupo.titulo === titulo && ultimoGrupo.horario === horario) {
      if (publico && !ultimoGrupo.publicos.includes(publico)) {
        ultimoGrupo.publicos.push(publico);
      }
      if (interno && !ultimoGrupo.internos.includes(interno)) {
        ultimoGrupo.internos.push(interno);
      }
      continue;
    }

    cardAtual.grupos.push({
      id: item.id,
      titulo,
      horario,
      publicos: publico ? [publico] : [],
      internos: interno ? [interno] : [],
    });
  }

  return cards.filter((card) => card.grupos.length > 0);
}

export default function PublicBulletinClient({ igrejaSlug }: PublicBulletinClientProps) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations();
  const tr = (pt: string, es: string, en: string) => porIdioma(locale, pt, es, en);
  const { user, loading: authLoading, signOut } = useAuth();

  const [igrejas, setIgrejas] = useState<IgrejaSelecionavel[]>([]);
  const [igrejaAtualId, setIgrejaAtualId] = useState<string | null>(null);
  const [igrejaDetalhes, setIgrejaDetalhes] = useState<IgrejaDetalhes | null>(null);
  const [boletimSecoes, setBoletimSecoes] = useState<BoletimSecao[]>([]);
  const [agendaCultos, setAgendaCultos] = useState<AgendaCulto[]>([]);
  const [redesSociais, setRedesSociais] = useState<RedeSocial[]>([]);
  const [datasComemorativas, setDatasComemorativas] = useState<DataComemorativa[]>([]);
  const [loadingIgreja, setLoadingIgreja] = useState(true);
  const [loadingBoletim, setLoadingBoletim] = useState(true);
  const [canticoAbertoRef, setCanticoAbertoRef] = useState<CanticoAbertoRef | null>(null);
  const [canticoAberto, setCanticoAberto] = useState<CanticoModalData | null>(null);
  const [loadingCantico, setLoadingCantico] = useState(false);
  const [sobreIgrejaAberto, setSobreIgrejaAberto] = useState(false);
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [imagemStatus, setImagemStatus] = useState<'gerando' | 'baixada' | 'erro' | null>(null);
  const [instalacao, setInstalacao] = useState<{ prompt: () => Promise<void> } | null>(null);
  const [ehIos, setEhIos] = useState(false);
  const [jaInstalado, setJaInstalado] = useState(false);
  const [dicaIosAberta, setDicaIosAberta] = useState(false);
  const [cadaDiaCopiado, setCadaDiaCopiado] = useState(false);
  // Versículo e Confissão avisam o texto deles pronto aqui, pra entrar junto no compartilhamento do bloco inteiro.
  const [versiculoCompartilhamento, setVersiculoCompartilhamento] = useState<string | null>(null);
  const [confissaoCompartilhamento, setConfissaoCompartilhamento] = useState<string | null>(null);
  const [itemCopiadoId, setItemCopiadoId] = useState<string | null>(null);
  const folhasRef = useRef<HTMLDivElement | null>(null);
  const { preferencias, alterar: alterarPreferencias } = usePreferenciasLeitura();
  const leitor = useLeitorVoz(folhasRef, locale, preferencias.velocidade);
  const sobreIgrejaRef = useRef<HTMLElement | null>(null);

  // App da igreja (PWA): service worker para abrir sem internet e convite para instalar.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((error) => {
        console.warn('Falha ao registrar o service worker:', error);
      });
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setJaInstalado(standalone);
    setEhIos(/iphone|ipad|ipod/i.test(navigator.userAgent));

    const aoOferecerInstalacao = (event: Event) => {
      event.preventDefault();
      setInstalacao(event as unknown as { prompt: () => Promise<void> });
    };
    const aoInstalar = () => {
      setJaInstalado(true);
      setInstalacao(null);
    };

    window.addEventListener('beforeinstallprompt', aoOferecerInstalacao);
    window.addEventListener('appinstalled', aoInstalar);
    return () => {
      window.removeEventListener('beforeinstallprompt', aoOferecerInstalacao);
      window.removeEventListener('appinstalled', aoInstalar);
    };
  }, []);

  const instalarApp = async () => {
    if (instalacao) {
      await instalacao.prompt();
      setInstalacao(null);
      return;
    }
    setDicaIosAberta((aberta) => !aberta);
  };

  const podeInstalar = !jaInstalado && (Boolean(instalacao) || ehIos);

  const igrejaSelecionada = useMemo(
    () => igrejas.find((igreja) => igreja.id === igrejaAtualId) || null,
    [igrejas, igrejaAtualId]
  );

  const localizacao = igrejaSelecionada
    ? formatIgrejaLocalizacao(igrejaSelecionada)
    : null;

  const enderecoFormatado = useMemo(() => {
    if (!igrejaDetalhes) return null;

    const enderecoBase =
      igrejaDetalhes.endereco_completo ||
      [igrejaDetalhes.logradouro, igrejaDetalhes.complemento, igrejaDetalhes.bairro]
        .filter(Boolean)
        .join(', ');

    const localizacaoDetalhada = [
      igrejaDetalhes.cidade,
      igrejaDetalhes.uf,
      formatarPais(igrejaDetalhes.pais, locale),
    ]
      .filter(Boolean)
      .join(', ');

    if (enderecoBase && localizacaoDetalhada && !enderecoBase.includes(localizacaoDetalhada)) {
      return `${enderecoBase}, ${localizacaoDetalhada}`;
    }

    return enderecoBase || localizacaoDetalhada || null;
  }, [igrejaDetalhes, locale]);

  const dataEdicao = useMemo(() => {
    for (const secao of boletimSecoes) {
      if (secao.tipo !== 'liturgia') continue;

      const match = secao.titulo.match(/(\d{4}-\d{2}-\d{2})/);
      if (!match) continue;

      return formatarDataExtenso(match[1], locale);
    }

    return null;
  }, [boletimSecoes, locale]);

  const apresentacaoTitulo = useMemo(
    () =>
      resolveLocalizedText(
        igrejaDetalhes?.apresentacao_titulo_i18n,
        locale,
        igrejaDetalhes?.apresentacao_titulo
      ),
    [igrejaDetalhes?.apresentacao_titulo_i18n, igrejaDetalhes?.apresentacao_titulo, locale]
  );
  const apresentacaoTexto = useMemo(
    () =>
      resolveLocalizedText(
        igrejaDetalhes?.apresentacao_texto_i18n,
        locale,
        igrejaDetalhes?.apresentacao_texto
      ),
    [igrejaDetalhes?.apresentacao_texto_i18n, igrejaDetalhes?.apresentacao_texto, locale]
  );
  const temApresentacaoIgreja = Boolean(apresentacaoTitulo || apresentacaoTexto);

  const galeriaApresentacao = useMemo(() => {
    const itens = [
      igrejaDetalhes?.apresentacao_imagem_url?.trim() || null,
      ...((igrejaDetalhes?.apresentacao_galeria || []).map((item) => item?.trim() || null)),
    ].filter(Boolean) as string[];

    return Array.from(new Set(itens));
  }, [igrejaDetalhes]);

  const youtubeApresentacaoId = useMemo(
    () => extrairYoutubeId(igrejaDetalhes?.apresentacao_youtube_url || null),
    [igrejaDetalhes]
  );

  // Canal da igreja em destaque no boletim: campo próprio ou, na falta dele, a rede social "youtube".
  const canalYoutubeUrl = useMemo(
    () =>
      montarUrlCanalYoutube(igrejaDetalhes?.youtube) ||
      montarUrlCanalYoutube(redesSociais.find((rede) => rede.tipo === 'youtube' && rede.ativo !== false)?.url),
    [igrejaDetalhes?.youtube, redesSociais]
  );

  // Podcast vem da rede social "spotify" cadastrada no admin.
  const podcastSpotifyUrl = useMemo(() => {
    const url = redesSociais.find((rede) => rede.tipo === 'spotify' && rede.ativo !== false)?.url?.trim();
    return url && /^https?:\/\//i.test(url) ? url : null;
  }, [redesSociais]);

  const paragrafosApresentacao = useMemo(
    () => apresentacaoTexto.split(/\n\s*\n/).map((item) => item.trim()).filter(Boolean),
    [apresentacaoTexto]
  );

  useEffect(() => {
    if (!temApresentacaoIgreja) {
      setSobreIgrejaAberto(false);
    }
  }, [temApresentacaoIgreja]);

  useEffect(() => {
    setSobreIgrejaAberto(false);
  }, [igrejaAtualId]);

  useEffect(() => {
    if (!sobreIgrejaAberto) return;

    requestAnimationFrame(() => {
      sobreIgrejaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [sobreIgrejaAberto]);

  const linkBoletim = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/${igrejaSlug}`;
  }, [igrejaSlug]);

  const mensagemCompartilhamento = useMemo(() => {
    const nomeIgreja =
      igrejaDetalhes?.nome_completo ||
      igrejaSelecionada?.nome ||
      porIdioma(locale, 'nossa igreja', 'nuestra iglesia', 'our church');

    if (locale === 'en') {
      return (
        `📖 *Grace and peace!* 🙏\n\n` +
        `Sharing this week's bulletin from *${nomeIgreja}* with you.\n\n` +
        `_"How beautiful are the feet of those who bring good news!"_ (Romans 10:15)\n\n` +
        `May God's Word strengthen your heart this week. Come and worship with us! 🕊️✨\n\n` +
        `👉 ${linkBoletim}`
      );
    }

    if (locale === 'es') {
      return (
        `📖 *¡Paz del Señor!* 🙏\n\n` +
        `Comparto contigo el boletín de *${nomeIgreja}*.\n\n` +
        `_"¡Qué hermoso es recibir al mensajero que trae buenas nuevas!"_ (Romanos 10:15)\n\n` +
        `Que la Palabra de Dios edifique tu corazón esta semana. ¡Ven a celebrar con nosotros la comunión de los santos! 🕊️✨\n\n` +
        `👉 ${linkBoletim}`
      );
    }

    return (
      `📖 *Paz do Senhor!* 🙏\n\n` +
      `Compartilho com você o boletim da *${nomeIgreja}*.\n\n` +
      `_"Como são formosos os pés dos que anunciam coisas boas!"_ (Romanos 10.15)\n\n` +
      `Que a Palavra de Deus edifique o seu coração nesta semana. Venha celebrar conosco a comunhão dos santos! 🕊️✨\n\n` +
      `👉 ${linkBoletim}`
    );
  }, [igrejaDetalhes?.nome_completo, igrejaSelecionada?.nome, linkBoletim, locale]);

  const copiarParaAreaTransferencia = async (texto: string) => {
    // Clipboard API moderna (requer contexto seguro: HTTPS ou localhost).
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(texto);
        return true;
      } catch (error) {
        console.error('Falha na Clipboard API, tentando fallback:', error);
      }
    }

    // Fallback para contextos não seguros (ex.: acesso via HTTP em celular).
    try {
      const textarea = document.createElement('textarea');
      textarea.value = texto;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.top = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copiado = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copiado;
    } catch (error) {
      console.error('Erro ao copiar para a área de transferência:', error);
      return false;
    }
  };

  const copiarLinkBoletim = async () => {
    if (!igrejaSelecionada) return;

    const copiado = await copiarParaAreaTransferencia(mensagemCompartilhamento);

    if (copiado) {
      setLinkCopiado(true);
      window.setTimeout(() => setLinkCopiado(false), 2500);
    }
  };

  const copiarCadaDia = async (texto: string) => {
    const copiado = await copiarParaAreaTransferencia(texto);

    if (copiado) {
      setCadaDiaCopiado(true);
      window.setTimeout(() => setCadaDiaCopiado(false), 2500);
    }
  };

  const copiarItemCompartilhamento = async (itemId: string, texto: string) => {
    const copiado = await copiarParaAreaTransferencia(texto);

    if (copiado) {
      setItemCopiadoId(itemId);
      window.setTimeout(() => setItemCopiadoId((atual) => (atual === itemId ? null : atual)), 2500);
    }
  };

  const compartilharBoletimWhatsApp = () => {
    if (!igrejaSelecionada) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(mensagemCompartilhamento)}`, '_blank');
  };

  // Imagem-resumo do boletim para o WhatsApp: pastoral, louvores e o link.
  const compartilharImagemBoletim = async () => {
    if (!igrejaSelecionada || imagemStatus === 'gerando') return;
    setImagemStatus('gerando');
    try {
      const estilo = getComputedStyle(document.documentElement);
      const fonte = (variavel: string, reserva: string) => estilo.getPropertyValue(variavel).trim() || reserva;

      const pastoralBruta = (secaoPastoral?.itens ?? []).map((item) => item.conteudo.trim()).filter(Boolean).join('\n\n');
      const blocos = pastoralBruta.split('\n\n');
      const ultimo = blocos[blocos.length - 1]?.trim() ?? '';
      // Mesma regra da página: última linha curta e solta é a assinatura.
      const temAutor = blocos.length > 1 && ultimo.length <= 80 && !ultimo.includes('\n') &&!/^[#>]/.test(ultimo) && !/\*\*/.test(ultimo);

      const louvores = secaoLiturgia
        ? [
            ...new Set(
              agruparCardsLiturgia(secaoLiturgia.itens)
                .flatMap((card) => card.grupos)
                .flatMap((grupo) => grupo.publicos.flatMap((publico) => publico.split('\n')))
                .map((linha) => extrairCanticoLinha(linha.trim()))
                .filter((cantico): cantico is NonNullable<typeof cantico> => Boolean(cantico))
                .map((cantico) => (cantico.numero ? `${cantico.rotulo} ${cantico.numero} · ${cantico.nome}` : cantico.nome))
            ),
          ]
        : [];

      const blob = await gerarImagemBoletim({
        igreja: nomeExibicaoIgreja,
        data: dataEdicao || tr('Boletim', 'Boletín', 'Bulletin'),
        pastoral: pastoralBruta
          ? {
              titulo: getTituloSecao(secaoPastoral!),
              texto: textoCorrido(temAutor ? blocos.slice(0, -1).join('\n\n') : pastoralBruta),
              autor: temAutor ? textoCorrido(ultimo) : '',
            }
          : null,
        louvores: louvores.length > 0 ? { titulo: tr('Louvores', 'Alabanzas', 'Songs'), itens: louvores } : null,
        datas: datasComemorativas.map((item) => {
          const dia = new Date(`${item.inicio}T12:00:00`);
          const quando = item.mes
            ? formatDateByLocale(dia, locale, { month: 'long' })
            : formatDateByLocale(dia, locale, { weekday: 'short', day: '2-digit', month: 'short' });
          return `${quando.charAt(0).toUpperCase()}${quando.slice(1)} · ${item.titulo}`;
        }),
        link: linkBoletim.replace(/^https?:\/\//, ''),
        chamada: tr('Leia o boletim completo', 'Lee el boletín completo', 'Read the full bulletin'),
        logoUrl: logoIgrejaUrl,
        fonteTitulo: fonte('--font-fell', 'Georgia, serif'),
        fonteTexto: fonte('--font-garamond', 'Georgia, serif'),
      });

      const resultado = await compartilharImagem(blob, `boletim-${igrejaSlug || 'igreja'}.png`, `👉 ${linkBoletim}`);
      setImagemStatus(resultado === 'baixado' ? 'baixada' : null);
    } catch (erro) {
      console.error('Erro ao gerar imagem do boletim:', erro);
      setImagemStatus('erro');
    }
  };

  const imprimirLiturgiaPdf = (card: LiturgiaCard) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const marginX = 12;
    const headerBottom = 30;
    const bottomY = ph - 10;
    const contentWidth = pw - marginX * 2;

    const drawHeader = () => {
      doc.setFillColor(16, 60, 48);
      doc.rect(0, 0, pw, headerBottom - 4, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text(getTituloCardLiturgia(card.nome, tr('Liturgia', 'Liturgia', 'Liturgy')).toUpperCase(), pw / 2, 11, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(
        [nomeExibicaoIgreja, dataEdicao].filter(Boolean).join(' · '),
        pw / 2,
        18,
        { align: 'center' }
      );
      doc.setTextColor(0, 0, 0);
      doc.setDrawColor(16, 60, 48);
      doc.line(marginX, headerBottom, pw - marginX, headerBottom);
    };

    let y = headerBottom + 6;
    drawHeader();

    const garantirEspaco = (altura: number) => {
      if (y + altura > bottomY) {
        doc.addPage();
        y = headerBottom + 6;
        drawHeader();
      }
    };

    card.grupos.forEach((grupo, index) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      const titulo = `${index + 1}. ${grupo.titulo.toUpperCase()}${grupo.horario ? ' / ' + grupo.horario : ''}`;
      const tituloLinhas = doc.splitTextToSize(titulo, contentWidth);
      garantirEspaco(tituloLinhas.length * 6);
      doc.setTextColor(0, 0, 0);
      doc.text(tituloLinhas, marginX, y);
      y += tituloLinhas.length * 6 + 1.5;

      grupo.publicos.forEach((publico) => {
        if (!publico.trim()) return;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(55, 55, 55);
        const linhas = doc.splitTextToSize(publico.trim(), contentWidth - 4);
        garantirEspaco(linhas.length * 5);
        doc.text(linhas, marginX + 3, y);
        y += linhas.length * 5;
      });

      y += 4.2;
    });

    const blobUrl = doc.output('bloburl');
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    let active = true;

    const carregarIgreja = async () => {
      try {
        setLoadingIgreja(true);
        const response = await fetch(`/api/igrejas/slug/${encodeURIComponent(igrejaSlug)}`);
        const data = await lerJsonSeguro(response);

        if (!response.ok) {
          throw new Error(data.error || 'Erro ao carregar igreja.');
        }

        if (!active) return;

        const igreja = data.igreja as IgrejaSelecionavel | null;
        setIgrejas(igreja ? [igreja] : []);
        setIgrejaAtualId(igreja?.id || null);
        if (igreja) lembrarBoletim(igrejaSlug, igreja.sigla || igreja.nome);
      } catch (error: unknown) {
        console.error('Erro ao carregar igreja:', getMensagemErro(error, 'Erro ao carregar igreja.'));
        if (!active) return;
        setIgrejas([]);
        setIgrejaAtualId(null);
      } finally {
        if (active) {
          setLoadingIgreja(false);
        }
      }
    };

    carregarIgreja();

    return () => {
      active = false;
    };
  }, [igrejaSlug]);

  useEffect(() => {
    if (authLoading || !igrejaAtualId) return;

    let active = true;

    const carregarBoletim = async () => {
      try {
        setLoadingBoletim(true);

        const params = new URLSearchParams({ igreja_id: igrejaAtualId, locale });
        // Chave de cache separada: a CDN guarda só a versão pública do boletim.
        if (user?.id) params.set('sessao', '1');
        const response = await fetch(`/api/boletins-home?${params.toString()}`, {
          headers: await buildAuthenticatedHeaders(),
        });
        const data = await lerJsonSeguro(response);

        if (!response.ok) {
          throw new Error(data.error || 'Erro ao carregar boletim.');
        }

        if (!active) return;

        setIgrejaDetalhes((data.igrejaDetalhes || null) as IgrejaDetalhes | null);
        setBoletimSecoes((data.boletimSecoes || []) as BoletimSecao[]);
        setAgendaCultos((data.agendaCultos || []) as AgendaCulto[]);
        setRedesSociais((data.redesSociais || []) as RedeSocial[]);
        setDatasComemorativas((data.datasComemorativas || []) as DataComemorativa[]);
      } catch (error: unknown) {
        if (!active) return;
        console.error('Erro ao carregar boletim:', getMensagemErro(error, 'Erro ao carregar boletim.'));
        setIgrejaDetalhes(null);
        setBoletimSecoes([]);
        setAgendaCultos([]);
        setRedesSociais([]);
        setDatasComemorativas([]);
      } finally {
        if (active) {
          setLoadingBoletim(false);
        }
      }
    };

    carregarBoletim();

    return () => {
      active = false;
    };
  }, [igrejaAtualId, authLoading, locale, user?.id]);

  useEffect(() => {
    if (loadingIgreja || igrejaAtualId) return;
    setLoadingBoletim(false);
    setIgrejaDetalhes(null);
    setBoletimSecoes([]);
    setAgendaCultos([]);
    setRedesSociais([]);
    setDatasComemorativas([]);
  }, [igrejaAtualId, loadingIgreja]);

  useEffect(() => {
    if (!canticoAbertoRef) {
      setCanticoAberto(null);
      return;
    }

    let active = true;

    const carregarCantico = async () => {
      try {
        setLoadingCantico(true);

        const params = new URLSearchParams({ nome: canticoAbertoRef.nome });
        if (canticoAbertoRef.numero) {
          params.set('numero', canticoAbertoRef.numero);
        }
        if (igrejaAtualId) {
          params.set('igreja_id', igrejaAtualId);
        }
        const response = await fetch(`/api/canticos-publicos?${params.toString()}`);
        const data = await lerJsonSeguro(response);

        if (!response.ok) {
          throw new Error(data.error || 'Erro ao carregar cântico.');
        }

        if (!active) return;
        setCanticoAberto((data.cantico || null) as CanticoModalData | null);
      } catch (error: unknown) {
        console.error('Erro ao carregar cântico:', getMensagemErro(error, 'Erro ao carregar cântico.'));
        if (!active) return;
        setCanticoAberto(null);
      } finally {
        if (active) {
          setLoadingCantico(false);
        }
      }
    };

    carregarCantico();

    return () => {
      active = false;
    };
  }, [canticoAbertoRef, igrejaAtualId]);

  const loading = loadingIgreja || loadingBoletim;

  const isImageSection = (secao: BoletimSecao) => secao.tipo === 'imagem_tema';
  const isLiturgiaSection = (secao: BoletimSecao) => secao.tipo === 'liturgia';
  const isPastoralSection = (secao: BoletimSecao) => secao.tipo === 'palavra_pastoral';
  const isAgendaSection = (secao: BoletimSecao) => secao.tipo === 'agenda';
  const isAvisosSection = (secao: BoletimSecao) => secao.tipo === 'avisos';
  const isInformativoSection = (secao: BoletimSecao) => secao.tipo === 'informativo';
  // Próximos eventos (tela Eventos) usam o mesmo formato das notícias do mês.
  const isNoticiasMesSection = (secao: BoletimSecao) =>
    secao.tipo === 'noticias_mes' || secao.tipo === 'proximos_eventos';
  const isPedidosOracaoSection = (secao: BoletimSecao) =>
    secao.tipo === 'oracao' || /pedido[s]?\s*de\s*ora|prayer\s*request/i.test(secao.titulo);
  const isCadaDiaSection = (secao: BoletimSecao) =>
    secao.tipo === 'cada_dia' ||
    secao.id === 'cada-dia-devocional' ||
    ['cada dia', 'meditação do dia'].includes(secao.titulo.trim().toLowerCase());
  const nomeExibicaoIgreja =
    igrejaDetalhes?.nome_completo || igrejaSelecionada?.nome || tr('Boletim', 'Boletín', 'Bulletin');
  const logoIgrejaUrl = igrejaDetalhes?.logo_url?.trim() || null;

  const boletinsAnterioresHref = igrejaAtualId
    ? `/boletins-anteriores?igreja_id=${igrejaAtualId}`
    : '/boletins-anteriores';
  const recursosHref = igrejaAtualId
    ? `/recursos?igreja_id=${igrejaAtualId}`
    : '/recursos';
  const pedidosPastoraisHref = igrejaSelecionada?.slug
    ? `/pedidos/${igrejaSelecionada.slug}`
    : igrejaAtualId
      ? `/pedidos-pastorais?igreja_id=${igrejaAtualId}`
      : '/pedidos-pastorais';

  const extrairCanticoLinha = (linha: string) => {
    // Prefixos gravados pelo editor (getCanticoInlineReference) nos três idiomas.
    const match = linha.match(/^(C[âáa]ntico|Hino|Himno|Hymn|Song)(?:\s*[:\-]\s*|\s+)(.+)$/i);
    if (!match) return null;

    const nomeCompleto = match[2].trim();
    const sufixoMatch = nomeCompleto.match(/\(([^)]+)\)\s*$/);
    const nome = nomeCompleto.replace(/\s+\(([^)]+)\)\s*$/, '').trim();
    const sufixo = sufixoMatch ? sufixoMatch[1].trim() : null;
    const ehHino = /^(hino|himno|hymn)$/i.test(match[1]);
    const numero = ehHino && sufixo && /^\d{1,3}$/.test(sufixo) ? sufixo.padStart(3, '0') : null;
    const tom = numero ? null : sufixo;

    return {
      rotulo: ehHino ? tr('Hino', 'Himno', 'Hymn') : tr('Cântico', 'Cántico', 'Song'),
      nome,
      numero,
      tom,
    };
  };

  const parseInlineLinks = (text: string): React.ReactNode => {
    const urlRegex = /(https?:\/\/[^\s,;]+)/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = urlRegex.exec(text)) !== null) {
      if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
      parts.push(
        <a
          key={match.index}
          href={match[1]}
          target="_blank"
          rel="noreferrer"
          className="text-[#365c4d] underline decoration-[#365c4d]/40 underline-offset-2 break-all hover:text-[#8b2a1d]"
        >
          {match[1]}
        </a>
      );
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < text.length) parts.push(text.slice(lastIndex));
    if (parts.length === 0) return text;
    if (parts.length === 1 && typeof parts[0] === 'string') return parts[0];
    return <>{parts}</>;
  };

  const parseInlinePastoral = (text: string): React.ReactNode => {
    // Order matters: ** before *, __ before _
    const regex = /(\*\*(.+?)\*\*)|(__(.+?)__)|(\*(.+?)\*)|(_(.+?)_)/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) parts.push(parseInlineLinks(text.slice(lastIndex, match.index)));
      if (match[1])      parts.push(<strong key={match.index} className="font-bold">{match[2]}</strong>);
      else if (match[3]) parts.push(<u key={match.index} className="underline underline-offset-2">{match[4]}</u>);
      else if (match[5]) parts.push(<em key={match.index} className="italic">{match[6]}</em>);
      else if (match[7]) parts.push(<em key={match.index} className="italic">{match[8]}</em>);
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < text.length) parts.push(parseInlineLinks(text.slice(lastIndex)));
    if (parts.length === 0) return parseInlineLinks(text);
    if (parts.length === 1) return parts[0];
    return <>{parts}</>;
  };

  const renderPastoralContent = (texto: string): React.ReactNode => {
    const blocos = texto.split('\n\n');
    const last = blocos[blocos.length - 1]?.trim() ?? '';
    const isAutor =
      blocos.length > 1 &&
      last.length <= 80 &&
      !last.includes('\n') &&
      !last.startsWith('#') &&
      !last.startsWith('>') &&
      !/\*\*/.test(last);

    const mainText = isAutor ? blocos.slice(0, -1).join('\n\n') : texto;
    const autor = isAutor ? last : '';

    const serifBase = 'font-garamond';
    const linhasPrincipais = mainText.split('\n');
    const indicePrimeiroParagrafo = linhasPrincipais.findIndex((linha) => {
      const v = linha.trim();
      return /^\p{L}/u.test(v);
    });

    return (
      <div className="space-y-3">
        {linhasPrincipais.map((linha, i) => {
          const v = linha.trim();

          if (!v) return <div key={i} className="h-2" />;

          if (v.startsWith('# ')) return (
            <h2 key={i} className="font-fell text-[31px] sm:text-[36px] leading-snug text-center text-[#1e1208]">
              {parseInlinePastoral(v.slice(2))}
            </h2>
          );
          if (v.startsWith('## ')) return (
            <h3 key={i} className="font-fell text-[26px] sm:text-[30px] leading-snug text-[#2a1a0e]">
              {parseInlinePastoral(v.slice(3))}
            </h3>
          );
          if (v.startsWith('### ')) return (
            <h4 key={i} className={`${serifBase} font-semibold text-[21px] sm:text-[23px] leading-snug text-[#3a2a1e]`}>
              {parseInlinePastoral(v.slice(4))}
            </h4>
          );
          if (v.startsWith('> ')) return (
            <blockquote key={i} className="border-l-2 border-[#8b2a1d]/50 pl-5 py-0.5 my-2">
              <p className={`${serifBase} italic text-[23px] sm:text-[26px] leading-[2.6rem] text-[#4a3020]`}>
                {parseInlinePastoral(v.slice(2))}
              </p>
            </blockquote>
          );

          return (
            <p key={i} className={`${serifBase} text-[23px] sm:text-[26px] leading-[1.85] text-[#2a1a0e] whitespace-pre-line ${i === indicePrimeiroParagrafo ? capitular : ''}`}>
              {parseInlinePastoral(v)}
            </p>
          );
        })}

        {autor && (
          <div className="mt-4 pt-4 border-t border-dotted border-[#1e1208]/25 flex items-center justify-end gap-2">
            <p className={`${serifBase} italic text-[21px] sm:text-[23px] text-[#7a5c40]`}>
              — {autor}
            </p>
          </div>
        )}
      </div>
    );
  };

  const renderBlocoTexto = (
    texto: string,
    tone: 'default' | 'emphasis' | 'muted' = 'default',
    // Liturgia: referências bíblicas viram botões que abrem o texto (YouVersion).
    comPassagens = false
  ) => {
    const linhas = texto.split('\n');
    const textoClassName =
      tone === 'emphasis'
        ? 'text-[#1e1208]'
        : tone === 'muted'
          ? 'text-[#7a5c40]'
          : 'text-[#2a1a0e]';
    // Anotação interna: letra miúda e linhas juntas, para não competir com a liturgia.
    const discreto = tone === 'muted';
    const tamanhoTexto = discreto ? 'text-[16px] leading-snug' : 'text-[22px] leading-[1.75] sm:text-[23px]';

    return (
      <div className={discreto ? 'space-y-0.5' : 'space-y-2'}>
        {linhas.map((linha, index) => {
          const valor = linha.trim();

          if (!valor) {
            return <div key={`vazia-${index}`} className="h-2" />;
          }

          const cantico = extrairCanticoLinha(valor);
          if (cantico) {
            return (
              <button
                key={`${cantico.nome}-${index}`}
                type="button"
                onClick={() =>
                  setCanticoAbertoRef({
                    nome: cantico.nome,
                    numero: cantico.numero,
                    rotulo: cantico.rotulo,
                  })
                }
                className={`inline-flex max-w-full flex-wrap items-baseline gap-x-2 gap-y-1 rounded-full bg-[#365c4d]/[0.07] text-left text-[#365c4d] transition-colors hover:bg-[#365c4d]/[0.13] ${
                  discreto ? 'px-3 py-0.5 text-[16px]' : 'px-4 py-1 text-[21px] sm:text-[22px]'
                }`}
              >
                <span className="font-fell">{cantico.rotulo}:</span>
                <span className="italic underline decoration-[#365c4d]/40 underline-offset-2 break-words">{cantico.nome}</span>
                {cantico.numero ? <span className="text-[#7a5c40]">({cantico.numero})</span> : null}
                {cantico.tom ? <span className="text-[#7a5c40]">({cantico.tom})</span> : null}
              </button>
            );
          }

          const itemLista = extrairTextoMarcadorLista(valor);
          if (itemLista) {
            const itemClassName = `${textoClassName} flex items-start gap-2.5 ${tamanhoTexto} break-words`;

            // Com passagens o painel do texto bíblico é um <div>: o item vira <div>.
            if (comPassagens) {
              return (
                <div key={`${itemLista}-${index}`} className={itemClassName}>
                  <span className="text-[#8b2a1d]" aria-hidden>❧</span>
                  <div className="flex-1 min-w-0 break-words">
                    <TextoComPassagens texto={itemLista} locale={locale} renderTexto={parseInlinePastoral} />
                  </div>
                </div>
              );
            }

            return (
              <p key={`${itemLista}-${index}`} className={itemClassName}>
                <span className="text-[#8b2a1d]" aria-hidden>❧</span>
                <span className="flex-1 min-w-0 break-words">{parseInlinePastoral(itemLista)}</span>
              </p>
            );
          }

          const paragrafoClassName = `${textoClassName} ${tamanhoTexto} whitespace-pre-line break-words`;

          if (comPassagens) {
            return (
              <TextoComPassagens
                key={`${valor}-${index}`}
                texto={valor}
                locale={locale}
                className={paragrafoClassName}
                renderTexto={parseInlinePastoral}
              />
            );
          }

          return (
            <p key={`${valor}-${index}`} className={paragrafoClassName}>
              {parseInlinePastoral(valor)}
            </p>
          );
        })}
      </div>
    );
  };

  const renderCadaDiaConteudo = (conteudo: string) => {
    const fonteMatch = conteudo.match(/\n\nFonte:\s*(https?:\/\/\S+)/);
    const creditoMatch = conteudo.match(/\n\nCr(?:e|\u00e9|Ã©)dito:\s*([\s\S]+)$/i);
    const fonteUrl = fonteMatch?.[1] || 'https://www.lpc.org.br/cadadia/site/';
    const credito = creditoMatch?.[1]?.trim() || '';
    const texto = conteudo
      .replace(/\n\nFonte:\s*https?:\/\/\S+[\s\S]*$/i, '')
      .trim();
    const [titulo, ...corpoPartes] = texto.split('\n\n');
    const corpo = corpoPartes.join('\n\n').trim();
    const textoCadaDia = `*${titulo}*\n\n${formatarTextoParaWhatsApp(corpo)}\n\n${tr('Fonte', 'Fuente', 'Source')}: ${fonteUrl}`;
    // Bloco inteiro: Versículo + Confissão (quando carregados) + Devocional Cada Dia.
    const textoCompartilhamento = [versiculoCompartilhamento, confissaoCompartilhamento, textoCadaDia]
      .filter(Boolean)
      .join('\n\n— — —\n\n');

    return (
      <div className="space-y-5">
        <VersiculoDoDia locale={locale} variante="boletim" onTextoPronto={setVersiculoCompartilhamento} />
        <ConfissaoDoDia locale={locale} onTextoPronto={setConfissaoCompartilhamento} />
        <p className="text-center font-fell text-[1.15rem] tracking-[0.3em] text-[#8b2a1d]">DEVOCIONAL CADA DIA</p>
        {renderBlocoTexto(texto)}
        <div className="border-t border-dotted border-[#1e1208]/25 pt-3">
          <div className="flex items-start justify-between gap-2">
            <a
              href={fonteUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex flex-wrap items-center gap-2 italic text-[20px] text-[#365c4d] underline decoration-[#365c4d]/40 underline-offset-4 break-all"
            >
              <span className="break-all">{tr('Fonte', 'Fuente', 'Source')}: {fonteUrl}</span>
              <ExternalLink className="h-4 w-4 flex-shrink-0" />
            </a>
            <div className="flex flex-shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  window.open(
                    `https://wa.me/?text=${encodeURIComponent(textoCompartilhamento)}`,
                    '_blank'
                  )
                }
                title={tr('Compartilhar o bloco inteiro (versículo, confissão e devocional) no WhatsApp', 'Compartir el bloque completo (versículo, confesión y devocional) por WhatsApp', 'Share the whole block (verse, confession and devotional) on WhatsApp')}
                className={botaoDiscreto}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => copiarCadaDia(textoCompartilhamento)}
                title={tr('Copiar o bloco inteiro (versículo, confissão e devocional) para o WhatsApp', 'Copiar el bloque completo (versículo, confesión y devocional) para WhatsApp', 'Copy the whole block (verse, confession and devotional) to WhatsApp')}
                className={botaoDiscreto}
              >
                {cadaDiaCopiado ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">{cadaDiaCopiado ? tr('Copiado', 'Copiado', 'Copied') : tr('Copiar', 'Copiar', 'Copy')}</span>
              </button>
            </div>
          </div>
          {credito ? (
            <p className="mt-2 italic text-[20px] leading-[1.95rem] text-[#7a5c40] break-words">{credito}</p>
          ) : null}
        </div>
      </div>
    );
  };

  const renderPedidosOracaoConteudo = (conteudo: string) => {
    const linhas = conteudo.split('\n');
    return (
      <div>
        {linhas.map((linha, index) => {
          const valor = extrairTextoMarcadorLista(linha) ?? linha.trim();
          if (!valor) return null;
          return (
            <div key={index} className="flex break-inside-avoid items-start gap-3 py-1.5">
              <span className="flex-shrink-0 text-[#8b2a1d]" aria-hidden>✠</span>
              <p className="min-w-0 flex-1 text-[22px] leading-[1.5] text-[#2a1a0e] break-words">
                {parseInlineLinks(valor)}
              </p>
            </div>
          );
        })}
      </div>
    );
  };

  const renderImagemItem = (url: string | null | undefined, alt: string) => {
    const imagem = url?.trim();
    if (!imagem) return null;

    // Toque abre a imagem inteira: cartaz costuma ter letra pequena.
    return (
      <a
        href={imagem}
        target="_blank"
        rel="noreferrer"
        title={tr('Ver a imagem ampliada', 'Ver la imagen ampliada', 'View larger image')}
        className="block"
      >
        <Image
          src={imagem}
          alt={alt}
          width={1200}
          height={900}
          unoptimized
          className="max-h-[36rem] w-full rounded-sm bg-white object-contain"
        />
      </a>
    );
  };

  // Qualquer seção aceita imagem; avisos e notícias já a mostram dentro do item.
  const renderItemComImagem = (secao: BoletimSecao, item: BoletimItem) => {
    const mostraSozinho =
      (isAvisosSection(secao) || isInformativoSection(secao) || isNoticiasMesSection(secao)) &&
      Boolean(parseAvisoBoletimItem(item.conteudo));

    return (
      <>
        {renderItemConteudo(secao, item.conteudo, item.imagem_url, item.id)}
        {!mostraSozinho && item.imagem_url ? (
          <div className="mt-4">{renderImagemItem(item.imagem_url, getTituloSecao(secao))}</div>
        ) : null}
      </>
    );
  };

  const renderItemConteudo = (
    secao: BoletimSecao,
    conteudo: string,
    imagemUrl?: string | null,
    itemId?: string
  ) => {
    if (isCadaDiaSection(secao)) {
      return renderCadaDiaConteudo(conteudo);
    }

    if (isAgendaSection(secao)) {
      const agenda = parseAgendaBoletimItem(conteudo);

      if (agenda) {
        return (
          <div>
            <p className="font-fell text-[20px] sm:text-[1.381rem]/[1.553] tracking-[0.12em] text-[#8b2a1d]">
              {formatarDataAgenda(agenda.data, locale)}
              {agenda.temHora ? ` · ${agenda.hora}` : ''}
            </p>
            <p className="mt-1 text-[22px] leading-[1.75] text-[#2a1a0e] sm:text-[23px]">{agenda.descricao}</p>
          </div>
        );
      }
    }

    if (isAvisosSection(secao) || isInformativoSection(secao) || isNoticiasMesSection(secao)) {
      const item = parseAvisoBoletimItem(conteudo);

      if (item) {
        const chaveCopia = `${secao.id}-${itemId || item.titulo}`;
        const textoCompartilhamentoItem = `*${item.titulo}*\n\n${item.corpo}`;
        const conteudoItem = (
          <div className="space-y-4 pb-2 pl-0 pt-3 sm:pl-8">
            {renderImagemItem(imagemUrl, item.titulo)}
            {renderBlocoTexto(item.corpo)}
            <div data-nao-ler className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(textoCompartilhamentoItem)}`, '_blank')}
                className={botaoDiscreto}
              >
                <MessageCircle className="h-4 w-4" aria-hidden />
                {tr('Enviar no WhatsApp', 'Enviar por WhatsApp', 'Share on WhatsApp')}
              </button>
              <button
                type="button"
                onClick={() => copiarItemCompartilhamento(chaveCopia, textoCompartilhamentoItem)}
                className={botaoDiscreto}
              >
                {itemCopiadoId === chaveCopia ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                {itemCopiadoId === chaveCopia ? tr('Copiado', 'Copiado', 'Copied') : tr('Copiar', 'Copiar', 'Copy')}
              </button>
            </div>
          </div>
        );

        // Avisos e informativos ficam abertos; notícias e eventos, que são mais
        // longos, continuam recolhidos.
        if (!isNoticiasMesSection(secao)) {
          return (
            <div className="py-1">
              <h4 className="flex items-start gap-3 text-[24px] font-semibold leading-snug text-[#1e1208]">
                <span className="text-[22px] font-normal text-[#8b2a1d]" aria-hidden="true">❧</span>
                <span className="min-w-0 flex-1 break-words">{item.titulo}</span>
              </h4>
              {conteudoItem}
            </div>
          );
        }

        return (
          <details className="group">
            <summary className="flex cursor-pointer list-none items-start gap-3 py-1 text-[#1e1208] transition-colors hover:text-[#8b2a1d] [&::-webkit-details-marker]:hidden">
              <span className="text-[22px] leading-snug text-[#8b2a1d]" aria-hidden="true">❧</span>
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-[24px] font-semibold leading-snug">{item.titulo}</span>
                <span aria-hidden="true" className="text-[21px] leading-[1.5] text-[#5a4030] line-clamp-2 group-open:hidden">
                  {item.corpo.replace(/\*\*|__/g, '')}
                </span>
              </span>
              <ChevronDown aria-hidden="true" className="mt-1.5 h-6 w-6 flex-shrink-0 text-[#8b2a1d] transition-transform group-open:rotate-180" />
            </summary>
            {conteudoItem}
          </details>
        );
      }
    }

    if (isPastoralSection(secao)) {
      return renderPastoralContent(conteudo);
    }

    if (isPedidosOracaoSection(secao)) {
      return renderPedidosOracaoConteudo(conteudo);
    }

    if (!isLiturgiaSection(secao)) {
      return renderBlocoTexto(conteudo);
    }

    const [titulo, ...restante] = conteudo.split('\n');
    const corpo = restante.join('\n').trim();

    return (
      <div className="space-y-1.5">
        <p className="text-[22px] font-semibold text-[#1e1208] leading-snug sm:text-[1.544rem]/[1.474]">{titulo}</p>
        {corpo ? renderBlocoTexto(corpo) : null}
      </div>
    );
  };

  const getTituloSecao = (secao: BoletimSecao) => {
    if (!isLiturgiaSection(secao)) return secao.titulo;

    return secao.titulo.match(/(\d{4}-\d{2}-\d{2})/) ? tr('Liturgia', 'Liturgia', 'Liturgy') : secao.titulo;
  };

  const secaoImagem = boletimSecoes.find(isImageSection);
  const secaoLiturgia = boletimSecoes.find(isLiturgiaSection);
  const secaoPastoral = boletimSecoes.find(isPastoralSection);
  const secaoMeditacao = boletimSecoes.find(isCadaDiaSection);
  const secoesVida = boletimSecoes.filter(
    (secao) =>
      ![secaoImagem, secaoLiturgia, secaoPastoral, secaoMeditacao].includes(secao) && secao.itens.length > 0
  );
  const temVida = secoesVida.length > 0 || datasComemorativas.length > 0;

  // Pastoral longa ao lado da liturgia deixaria meia página em branco: vai para
  // uma folha só dela, em colunas, como num jornal.
  const pastoralLonga =
    (secaoPastoral?.itens ?? []).reduce((total, item) => total + item.conteudo.length, 0) > 1500;

  // Numeração das páginas: a capa é a primeira e não leva número.
  const paginas = [
    secaoPastoral ? 'pastoral' : null,
    secaoLiturgia ? 'liturgia' : null,
    temVida ? 'vida' : null,
    secaoMeditacao ? 'meditacao' : null,
    'contracapa',
  ].filter(Boolean);
  const numeroPagina = (pagina: string) => paginas.indexOf(pagina) + 2;

  const botaoOuvir = (titulo: string) =>
    leitor.suportado ? (
      <button
        type="button"
        data-nao-ler
        onClick={(event) => leitor.ouvir(event.currentTarget.closest<HTMLElement>('[data-pagina]'))}
        aria-label={`${tr('Ouvir', 'Escuchar', 'Listen to')}: ${titulo}`}
        className={`${botaoDiscreto} print:hidden`}
      >
        <Volume2 className="h-5 w-5" aria-hidden />
        {tr('Ouvir', 'Escuchar', 'Listen')}
      </button>
    ) : null;

  const renderTituloPagina = (titulo: string) => (
    <header className="mb-7 text-center">
      <h2 className="font-fell text-[calc(1.1rem+1rem/var(--boletim-zoom,1))] leading-tight text-[#1e1208] break-words sm:text-[2.5rem]">{titulo}</h2>
      <Ornamento className="mt-2" />
      {botaoOuvir(titulo)}
    </header>
  );

  const renderTituloParte = (titulo: string) => (
    <h3 className="text-center font-fell text-[1.75rem] leading-tight text-[#8b2a1d] break-words">{titulo}</h3>
  );

  // Linha dentro de um item da liturgia: marcador na margem e o texto corrido.
  const renderLinhaLiturgia = (linha: string, chave: string) => {
    const cantico = extrairCanticoLinha(linha);
    const texto = extrairTextoMarcadorLista(linha) ?? linha;
    const partes = cantico || texto !== linha ? null : separarRotuloValor(linha);

    return (
      <div key={chave} className="flex items-baseline gap-2.5 py-1 pl-1 text-[22px] leading-snug text-[#2a1a0e] sm:pl-2">
        <span aria-hidden="true" className="text-[#8b2a1d]">•</span>
        <div className="min-w-0 flex-1 break-words">
          {cantico ? (
            <div data-ler>
              {cantico.rotulo}:{' '}
              <button
                type="button"
                onClick={() => setCanticoAbertoRef({ nome: cantico.nome, numero: cantico.numero, rotulo: cantico.rotulo })}
                className="inline text-left italic text-[#8b2a1d] underline decoration-[#8b2a1d]/40 underline-offset-4 hover:decoration-[#8b2a1d]"
              >
                {cantico.nome}
                {cantico.numero ? ` (${cantico.numero})` : ''}
                {cantico.tom ? ` (${cantico.tom})` : ''}
              </button>
            </div>
          ) : (
            <TextoComPassagens
              texto={partes ? partes.valor : texto}
              locale={locale}
              className={partes ? '[&>span:last-child]:italic' : undefined}
              renderTexto={parseInlinePastoral}
              prefixo={partes ? <span>{parseInlinePastoral(partes.rotulo)}: </span> : undefined}
            />
          )}
        </div>
      </div>
    );
  };

  const paginaBase = 'flex min-w-0 flex-col bg-[#fffcf4] px-[calc(1.35rem/var(--boletim-zoom,1))] pb-7 pt-12 sm:px-[calc(3rem/var(--boletim-zoom,1))] sm:pt-14';
  // Seções corridas em duas colunas, como num jornal: uma começa logo abaixo da
  // outra e quebra de coluna se preciso. Em tela estreita vira uma coluna só.
  const colunasPartes =
    'lg:[column-gap:4rem] lg:[column-rule:1px_solid_rgb(30_18_8/0.15)] lg:[columns:2_24rem] lg:[&_:is(p,li,img,h4)]:break-inside-avoid lg:[&_h4]:break-after-avoid lg:[&_img]:max-h-[24rem]';

  // Notícias abrem e fecham: dentro das colunas, cada clique redistribuiria a
  // folha inteira e deixaria vãos. Ficam embaixo, na largura da página.
  const secoesVidaColunas = secoesVida.filter((secao) => !isNoticiasMesSection(secao));
  const secoesVidaNoticias = secoesVida.filter(isNoticiasMesSection);

  // Calendário da IPB: seção própria na vida da igreja, no formato da Agenda
  // (data em vermelho, o que se comemora embaixo).
  const renderSecaoCalendarioIpb = () => {
    if (datasComemorativas.length === 0) return null;
    const data = (dia: string) => new Date(`${dia}T12:00:00`);
    const quando = (item: DataComemorativa) => {
      if (item.mes) {
        const mes = formatDateByLocale(data(item.inicio), locale, { month: 'long' });
        return mes.charAt(0).toUpperCase() + mes.slice(1);
      }
      if (item.fim !== item.inicio) {
        const fim = formatDateByLocale(data(item.fim), locale, { day: '2-digit', month: 'short' });
        return tr(
          `${item.inicio.slice(8, 10)} a ${fim}`,
          `${item.inicio.slice(8, 10)} al ${fim}`,
          `${item.inicio.slice(8, 10)}–${fim}`
        );
      }
      return formatDateByLocale(data(item.inicio), locale, { weekday: 'long', day: '2-digit', month: 'short' });
    };

    return (
      <div className="mb-12 min-w-0 last:mb-0">
        <div className="break-inside-avoid break-after-avoid">
          {renderTituloParte(tr('Calendário da IPB', 'Calendario de la IPB', 'IPB calendar'))}
          <Ornamento pequeno className="mb-3 mt-1" />
        </div>
        <div className="divide-y divide-dotted divide-[#1e1208]/25">
          {datasComemorativas.map((item) => (
            <div key={`${item.inicio}-${item.titulo}`} className="py-4 first:pt-1">
              <p className="font-fell text-[20px] sm:text-[1.381rem]/[1.553] tracking-[0.12em] text-[#8b2a1d]">
                {quando(item)}
              </p>
              <p className="mt-1 text-[22px] leading-[1.75] text-[#2a1a0e] sm:text-[23px]">{item.titulo}</p>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderSecaoVida = (secao: BoletimSecao) => (
    <div key={secao.id} className="mb-12 min-w-0 last:mb-0">
      <div className="break-inside-avoid break-after-avoid">
        {renderTituloParte(getTituloSecao(secao))}
        <Ornamento pequeno className="mb-3 mt-1" />
      </div>
      <div className="divide-y divide-dotted divide-[#1e1208]/25">
        {secao.itens.map((item) => (
          <div key={item.id} className="py-4 first:pt-1">
            {renderItemComImagem(secao, item)}
          </div>
        ))}
      </div>
    </div>
  );

  const renderCompartilharPastoral = (secao: BoletimSecao) => {
    const texto = secao.itens.map((item) => item.conteudo.trim()).filter(Boolean).join('\n\n');
    if (!texto) return null;

    const textoCompartilhamento = `*${getTituloSecao(secao)}*\n\n${formatarPastoralParaWhatsApp(texto)}`;
    const chaveCopia = `pastoral-${secao.id}`;
    const copiado = itemCopiadoId === chaveCopia;

    return (
      <div data-nao-ler className="mt-3 flex flex-wrap justify-center gap-2 print:hidden">
        <button
          type="button"
          onClick={() => copiarItemCompartilhamento(chaveCopia, textoCompartilhamento)}
          className={botaoDiscreto}
        >
          {copiado ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copiado ? tr('Copiado', 'Copiado', 'Copied') : tr('Copiar', 'Copiar', 'Copy')}
        </button>
        <button
          type="button"
          onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(textoCompartilhamento)}`, '_blank')}
          className={botaoDiscreto}
        >
          <MessageCircle className="h-4 w-4" aria-hidden />
          {tr('Enviar no WhatsApp', 'Enviar por WhatsApp', 'Share on WhatsApp')}
        </button>
      </div>
    );
  };

  return (
    <div
      className={`boletim ${leitura.variable} min-h-screen overflow-x-clip bg-[#ddd7cd] font-garamond text-[#2a1a0e]`}
      data-letra={preferencias.letraSimples ? 'simples' : undefined}
      data-espaco={preferencias.espacoAmplo ? 'amplo' : undefined}
      data-contraste={preferencias.altoContraste ? 'alto' : undefined}
      style={{ '--boletim-zoom': TAMANHOS_LETRA[preferencias.tamanho] } as React.CSSProperties}
    >
      <AcessibilidadeBoletim locale={locale} preferencias={preferencias} onAlterar={alterarPreferencias} leitor={leitor} />

      <main className="px-2.5 pb-28 pt-3 sm:px-6 sm:pt-10">
        <div ref={folhasRef} className="boletim-folhas mx-auto flex max-w-[1120px] flex-col gap-4 sm:gap-9">
          {/* Capa */}
          <section data-pagina className={`fade-up flex flex-col items-center px-[calc(1.35rem/var(--boletim-zoom,1))] py-12 text-center sm:px-14 sm:py-14 ${folha}`}>
            <Cantoneiras />
            <p lang="la" className="font-fell text-[18px] tracking-[0.28em] text-[#8b2a1d] sm:text-[20px]">
              Post Tenebras Lux
            </p>

            {logoIgrejaUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={logoIgrejaUrl}
                alt={`Logo ${nomeExibicaoIgreja}`}
                className="mt-6 h-24 w-24 rounded-full bg-white object-cover ring-1 ring-[#1e1208]/20 ring-offset-4 ring-offset-[#fffcf4] sm:h-28 sm:w-28"
              />
            )}

            <h1 className="mt-6 max-w-[760px] text-balance font-fell text-[calc(2.5rem/var(--boletim-zoom,1))] leading-[1.1] text-[#1e1208] break-words sm:text-[3.6rem]">
              {nomeExibicaoIgreja}
            </h1>
            <Ornamento className="my-5" />
            <p className="text-[24px] italic leading-snug text-[#5a4030] sm:text-[26px]">
              {dataEdicao || t('home.publicBulletin')}
            </p>

            {secaoImagem?.itens[0] ? (
              <Image
                src={secaoImagem.itens[0].conteudo}
                alt={tr('Tema do boletim', 'Tema del boletín', 'Bulletin theme')}
                width={1600}
                height={1200}
                unoptimized
                loading="eager"
                className="mt-8 h-auto max-h-[34rem] w-full max-w-3xl rounded-sm object-contain"
              />
            ) : null}
          </section>

          {loading ? (
            <div role="status" className="flex flex-col items-center gap-3 py-20">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#8b2a1d] border-t-transparent" />
              <p className="text-[20px] italic text-[#5a4030]">{tr('Carregando boletim...', 'Cargando boletín...', 'Loading bulletin...')}</p>
            </div>
          ) : (
            <>
              {boletimSecoes.length === 0 ? (
                <div className={`flex flex-col items-center gap-3 px-4 py-16 text-center ${folha}`}>
                  <Music className="h-10 w-10 text-[#1e1208]/25" aria-hidden />
                  <p className="text-[22px] italic text-[#5a4030]">
                    {tr(
                      'O boletim desta igreja ainda não foi publicado.',
                      'El boletín de esta iglesia aún no fue publicado.',
                      "This church's bulletin has not been published yet."
                    )}
                  </p>
                </div>
              ) : null}

              {secaoPastoral && pastoralLonga ? (
                <section data-pagina className={`fade-up overflow-hidden ${folha}`}>
                  <Cantoneiras />
                  <div className={paginaBase}>
                    {renderTituloPagina(getTituloSecao(secaoPastoral))}
                    <div className="[column-gap:5rem] [column-rule:1px_solid_rgb(30_18_8/0.15)] [columns:2_24rem] [&_:is(h2,h3,h4)]:break-after-avoid">
                      {secaoPastoral.itens.map((item) => (
                        <div key={item.id}>{renderItemComImagem(secaoPastoral, item)}</div>
                      ))}
                    </div>
                    {renderCompartilharPastoral(secaoPastoral)}
                    <Folio numero={numeroPagina('pastoral')} />
                  </div>
                </section>
              ) : null}

              {/* Miolo: palavra pastoral e liturgia, lado a lado com a dobra no meio.
                  A largura mínima em rem faz as páginas empilharem quando a letra aumenta. */}
              {secaoLiturgia || (secaoPastoral && !pastoralLonga) ? (
                <div className={`fade-up overflow-hidden ${folha}`}>
                  <Cantoneiras />
                  <div className="grid gap-px bg-[#1e1208]/15 [grid-template-columns:repeat(auto-fit,minmax(min(100%,27rem),1fr))]">
                    {secaoPastoral && !pastoralLonga ? (
                      <section data-pagina className={paginaBase}>
                        {renderTituloPagina(getTituloSecao(secaoPastoral))}
                        {secaoPastoral.itens.map((item) => (
                          <div key={item.id}>{renderItemComImagem(secaoPastoral, item)}</div>
                        ))}
                        {renderCompartilharPastoral(secaoPastoral)}
                        <Folio numero={numeroPagina('pastoral')} />
                      </section>
                    ) : null}
                    {secaoLiturgia ? (
                      <section data-pagina className={paginaBase}>
                        {renderTituloPagina(tr('Ordem do culto', 'Orden del culto', 'Order of service'))}
                        <div className="mx-auto w-full max-w-2xl space-y-10">
                          {agruparCardsLiturgia(secaoLiturgia.itens).map((card, _indice, cards) => (
                            <div key={card.id}>
                              {card.nome || cards.length > 1 ? (
                                <p className="mb-4 text-center text-[22px] italic text-[#5a4030]">
                                  {card.nome || tr('Liturgia', 'Liturgia', 'Liturgy')}
                                </p>
                              ) : null}

                              {card.grupos.map((grupo) => {
                                const linhas = grupo.publicos.flatMap((publico) =>
                                  publico.split('\n').map((linha) => linha.trim()).filter(Boolean)
                                );
                                const internos = grupo.internos.filter(Boolean);

                                return (
                                  <div key={grupo.id} className={linhas.length > 0 ? 'pb-4 pt-2' : 'py-2'}>
                                    {/* Todo item da liturgia é título, mesmo sem texto público abaixo.
                                        Só o que cita passagem bíblica usa outro elemento, por abrir o texto embaixo. */}
                                    {encontrarReferenciasBiblicas(grupo.titulo).length === 0 ? (
                                      <h3 className="mb-1 flex items-baseline gap-2 font-fell text-[22px] leading-snug text-[#8b2a1d]">
                                        <span aria-hidden="true">¶</span>
                                        <span className="min-w-0 break-words">{grupo.titulo}</span>
                                      </h3>
                                    ) : (
                                      <TextoComPassagens
                                        texto={grupo.titulo}
                                        locale={locale}
                                        className="mb-1 flex items-baseline gap-2 font-fell text-[22px] leading-snug text-[#8b2a1d] [&>span:last-child]:min-w-0 [&>span:last-child]:break-words"
                                        prefixo={<span aria-hidden="true">¶</span>}
                                      />
                                    )}

                                    {linhas.map((linha, indice) => renderLinhaLiturgia(linha, `${grupo.id}-${indice}`))}

                                    {/* O servidor só manda o interno para a equipe (pastor, presbítero, seminarista, músicos, louvor, admin). */}
                                    {user && (internos.length > 0 || grupo.horario) ? (
                                      <div data-nao-ler className="mt-1 border-l border-[#1e1208]/20 py-0.5 pl-3 text-[14px] leading-snug text-[#7a5c40]">
                                        <p className="italic">
                                          {tr('Interno, só para a equipe', 'Interno, solo para el equipo', 'Internal, team only')}
                                          {grupo.horario ? ` · ${grupo.horario}` : ''}
                                        </p>
                                        {internos.map((corpo, indice) => (
                                          <div key={`${grupo.id}-interno-${indice}`}>{renderBlocoTexto(corpo, 'muted')}</div>
                                        ))}
                                      </div>
                                    ) : null}
                                  </div>
                                );
                              })}

                              <div data-nao-ler className="mt-3 text-center print:hidden">
                                <button type="button" onClick={() => imprimirLiturgiaPdf(card)} className={botaoDiscreto}>
                                  <Printer className="h-4 w-4" aria-hidden />
                                  {tr('Imprimir liturgia', 'Imprimir liturgia', 'Print order of service')}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                        <Folio numero={numeroPagina('liturgia')} />
                      </section>
                    ) : null}

                  </div>
                </div>
              ) : null}

              {temVida ? (
                <section data-pagina className={`fade-up overflow-hidden ${folha}`}>
                  <Cantoneiras />
                  <div className={paginaBase}>
                    {renderTituloPagina(tr('Vida da igreja', 'Vida de la iglesia', 'Church life'))}
                    {secoesVidaColunas.length > 0 || datasComemorativas.length > 0 ? (
                      <div className={colunasPartes}>
                        {secoesVidaColunas.map(renderSecaoVida)}
                        {renderSecaoCalendarioIpb()}
                      </div>
                    ) : null}
                    {secoesVidaNoticias.length > 0 ? (
                      <div className={`mx-auto w-full max-w-3xl ${secoesVidaColunas.length > 0 || datasComemorativas.length > 0 ? 'mt-12' : ''}`}>
                        {secoesVidaNoticias.map(renderSecaoVida)}
                      </div>
                    ) : null}
                    <Folio numero={numeroPagina('vida')} />
                  </div>
                </section>
              ) : null}

              {secaoMeditacao ? (
                <section data-pagina className={`fade-up overflow-hidden ${folha}`}>
                  <Cantoneiras />
                  <div className={paginaBase}>
                    {renderTituloPagina(getTituloSecao(secaoMeditacao))}
                    <div className="mx-auto w-full max-w-3xl">
                      {secaoMeditacao.itens.map((item) => (
                        <div key={item.id}>{renderItemComImagem(secaoMeditacao, item)}</div>
                      ))}
                    </div>
                    <Folio numero={numeroPagina('meditacao')} />
                  </div>
                </section>
              ) : null}
            </>
          )}

          {/* Contracapa: horários, contato e todos os links. Fora do carregamento,
              para "Entrar" funcionar mesmo se o boletim falhar. */}
          <section data-pagina className={`fade-up overflow-hidden ${folha}`}>
            <Cantoneiras />
            <div className={paginaBase}>
              <div className="grid items-start gap-x-14 gap-y-12 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
                {agendaCultos.length > 0 || enderecoFormatado || localizacao ? (
                  <div className="min-w-0">
                    {renderTituloParte(tr('Nossos cultos', 'Nuestros cultos', 'Our services'))}
                    <Ornamento pequeno className="mb-3 mt-1" />
                    <div className="divide-y divide-dotted divide-[#1e1208]/25">
                      {agendaCultos.map((culto) => {
                        const { quando, observacao } = quandoDoCulto(culto, tr('às', 'a las', 'at'));
                        return (
                          <div key={culto.id} data-ler className="py-3 leading-snug first:pt-1">
                            <span className="block text-[22px] font-semibold text-[#1e1208]">{culto.nome}</span>
                            <span className="mt-0.5 block text-[22px] italic text-[#8b2a1d] first-letter:uppercase">{quando}</span>
                            {observacao ? <span className="mt-0.5 block text-[20px] text-[#5a4030]">{observacao}</span> : null}
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-5 text-center text-[21px] italic leading-snug text-[#5a4030]">
                      {enderecoFormatado || localizacao}
                    </p>
                  </div>
                ) : null}

                <nav className="min-w-0" aria-label={tr('Links da igreja', 'Enlaces de la iglesia', 'Church links')}>
                  {renderTituloParte(tr('Fale conosco', 'Contáctanos', 'Get in touch'))}
                  <Ornamento pequeno className="mb-3 mt-1" />
                  <div className="divide-y divide-dotted divide-[#1e1208]/25">
                    <Link href={pedidosPastoraisHref} className={linkCanal}>
                      {tr('Pedir oração ou visita', 'Pedir oración o visita', 'Ask for prayer or a visit')}
                      <ArrowRight className="h-5 w-5 flex-shrink-0" aria-hidden />
                    </Link>
                    {igrejaDetalhes?.telefone ? (
                      <a href={`tel:${igrejaDetalhes.telefone}`} className={linkCanal}>
                        <span className="min-w-0 break-words">{igrejaDetalhes.telefone}</span>
                        <Phone className="h-5 w-5 flex-shrink-0" aria-hidden />
                      </a>
                    ) : null}
                    {igrejaDetalhes?.email ? (
                      <a href={`mailto:${igrejaDetalhes.email}`} className={linkCanal}>
                        <span className="min-w-0 break-all">{igrejaDetalhes.email}</span>
                        <Mail className="h-5 w-5 flex-shrink-0" aria-hidden />
                      </a>
                    ) : null}
                    {igrejaDetalhes?.site ? (
                      <a href={igrejaDetalhes.site} target="_blank" rel="noreferrer" className={linkCanal}>
                        {tr('Site oficial', 'Sitio oficial', 'Website')}
                        <ExternalLink className="h-5 w-5 flex-shrink-0" aria-hidden />
                      </a>
                    ) : null}
                    {canalYoutubeUrl ? (
                      <a href={canalYoutubeUrl} target="_blank" rel="noreferrer" className={linkCanal}>
                        {tr('Cultos no YouTube', 'Cultos en YouTube', 'Services on YouTube')}
                        <Youtube className="h-5 w-5 flex-shrink-0" aria-hidden />
                      </a>
                    ) : null}
                    {podcastSpotifyUrl ? (
                      <a href={podcastSpotifyUrl} target="_blank" rel="noreferrer" className={linkCanal}>
                        {tr('Podcast no Spotify', 'Pódcast en Spotify', 'Podcast on Spotify')}
                        <Podcast className="h-5 w-5 flex-shrink-0" aria-hidden />
                      </a>
                    ) : null}
                    {redesSociais
                      .filter(
                        (rede) =>
                          !(rede.tipo === 'youtube' && canalYoutubeUrl) && !(rede.tipo === 'spotify' && podcastSpotifyUrl)
                      )
                      .map((rede) => (
                        <a key={rede.id} href={rede.url} target="_blank" rel="noreferrer" className={linkCanal}>
                          <span className="capitalize">{rede.tipo}</span>
                          <ExternalLink className="h-5 w-5 flex-shrink-0" aria-hidden />
                        </a>
                      ))}
                  </div>
                </nav>

                <nav className="min-w-0" aria-label={tr('Mais do boletim', 'Más del boletín', 'More from the bulletin')}>
                  {renderTituloParte(tr('Mais', 'Más', 'More'))}
                  <Ornamento pequeno className="mb-3 mt-1" />
                  <div className="divide-y divide-dotted divide-[#1e1208]/25">
                    {temApresentacaoIgreja ? (
                      <button
                        type="button"
                        aria-expanded={sobreIgrejaAberto}
                        onClick={() => setSobreIgrejaAberto((valorAtual) => !valorAtual)}
                        className={linkCanal}
                      >
                        {tr('Sobre a igreja', 'Sobre la iglesia', 'About the church')}
                        <ChevronDown className={`h-5 w-5 flex-shrink-0 transition-transform ${sobreIgrejaAberto ? 'rotate-180' : ''}`} aria-hidden />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void compartilharImagemBoletim()}
                      disabled={!igrejaSelecionada || imagemStatus === 'gerando'}
                      className={`${linkCanal} disabled:opacity-40`}
                    >
                      <span aria-live="polite">
                        {imagemStatus === 'gerando'
                          ? tr('Preparando a imagem...', 'Preparando la imagen...', 'Preparing image...')
                          : imagemStatus === 'baixada'
                            ? tr('Imagem baixada: envie pelo WhatsApp', 'Imagen descargada: envíala por WhatsApp', 'Image downloaded: send it on WhatsApp')
                            : imagemStatus === 'erro'
                              ? tr('Não deu para gerar a imagem', 'No se pudo generar la imagen', 'Could not create the image')
                              : tr('Enviar imagem do boletim', 'Enviar imagen del boletín', 'Send bulletin image')}
                      </span>
                      <ImageIcon className="h-5 w-5 flex-shrink-0" aria-hidden />
                    </button>
                    <button type="button" onClick={compartilharBoletimWhatsApp} disabled={!igrejaSelecionada} className={`${linkCanal} disabled:opacity-40`}>
                      {t('home.shareWhatsApp')}
                      <MessageCircle className="h-5 w-5 flex-shrink-0" aria-hidden />
                    </button>
                    <button type="button" onClick={copiarLinkBoletim} disabled={!igrejaSelecionada} className={`${linkCanal} disabled:opacity-40`}>
                      <span aria-live="polite">{linkCopiado ? t('home.linkCopied') : t('home.copyLink')}</span>
                      {linkCopiado ? <Check className="h-5 w-5 flex-shrink-0" aria-hidden /> : <Copy className="h-5 w-5 flex-shrink-0" aria-hidden />}
                    </button>
                    <Link href={boletinsAnterioresHref} className={linkCanal}>
                      {t('home.pastBulletins')}
                      <ArrowRight className="h-5 w-5 flex-shrink-0" aria-hidden />
                    </Link>
                    <Link href={recursosHref} className={linkCanal}>
                      {t('home.resources')}
                      <Library className="h-5 w-5 flex-shrink-0" aria-hidden />
                    </Link>
                    {/* A biblioteca só tem os textos em português. */}
                    {locale === 'pt' ? (
                      <Link href="/confissoes" className={linkCanal}>
                        Confissões e Catecismos
                        <ScrollText className="h-5 w-5 flex-shrink-0" aria-hidden />
                      </Link>
                    ) : null}
                    <AvisoDoBoletim igrejaId={igrejaSelecionada?.id || null} className={`${linkCanal} disabled:opacity-60`} classeDica="py-3 text-[20px] italic text-[#5a4030]" />
                    {podeInstalar ? (
                      <button type="button" onClick={instalarApp} className={linkCanal}>
                        {tr('Instalar app', 'Instalar app', 'Install app')}
                        <Smartphone className="h-5 w-5 flex-shrink-0" aria-hidden />
                      </button>
                    ) : null}
                    {dicaIosAberta ? (
                      <p className="py-3 text-[20px] italic text-[#5a4030]">
                        {tr(
                          'No iPhone, toque em Compartilhar (o quadrado com a seta) e depois em Adicionar à Tela de Início.',
                          'En el iPhone, toca Compartir (el cuadrado con la flecha) y luego Agregar a pantalla de inicio.',
                          'On iPhone, tap Share (the square with the arrow), then Add to Home Screen.'
                        )}
                      </p>
                    ) : null}
                    {user ? (
                      <>
                        <button type="button" onClick={() => router.push('/admin')} className={linkCanal}>
                          {t('home.panel')}
                          <ArrowRight className="h-5 w-5 flex-shrink-0" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await signOut();
                            window.location.reload();
                          }}
                          className={linkCanal}
                        >
                          {t('home.signOut')}
                          <LogOut className="h-5 w-5 flex-shrink-0" aria-hidden />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => router.push(`/login?igreja=${encodeURIComponent(igrejaSlug)}`)}
                        className={linkCanal}
                      >
                        {t('home.signIn')}
                        <LogIn className="h-5 w-5 flex-shrink-0" aria-hidden />
                      </button>
                    )}
                  </div>
                </nav>
              </div>

              {!loading && temApresentacaoIgreja && sobreIgrejaAberto ? (
                <section ref={sobreIgrejaRef} id="sobre-igreja" className="mx-auto mt-12 w-full max-w-3xl scroll-mt-6 space-y-6">
                  {renderTituloParte(apresentacaoTitulo || nomeExibicaoIgreja)}
                  <div className="space-y-4 text-[22px] leading-[1.75] break-words sm:text-[23px]">
                    {paragrafosApresentacao.map((paragrafo, index) => (
                      <p key={`apresentacao-${index}`} className={index === 0 ? capitular : undefined}>{paragrafo}</p>
                    ))}
                  </div>
                  {youtubeApresentacaoId ? (
                    <div className="aspect-video overflow-hidden rounded-sm bg-black">
                      <iframe
                        title={`${tr('Apresentação de', 'Presentación de', 'Introducing')} ${nomeExibicaoIgreja}`}
                        src={`https://www.youtube.com/embed/${youtubeApresentacaoId}`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        className="h-full w-full border-0"
                      />
                    </div>
                  ) : null}
                  {galeriaApresentacao.map((foto, index) => (
                    <Image
                      key={`${foto}-${index}`}
                      src={foto}
                      alt={`${nomeExibicaoIgreja} ${index + 1}`}
                      width={1600}
                      height={1100}
                      unoptimized
                      className="h-auto w-full rounded-sm"
                    />
                  ))}
                </section>
              ) : null}

              <footer className="mt-12 text-center">
                <Ornamento />
                <p lang="la" className="mt-3 font-fell text-[1.6rem] text-[#1e1208]">Soli Deo Gloria</p>
                <p aria-hidden="true" className="mt-1 text-[18px] italic text-[#7a5c40]">OIKOS Hub</p>
              </footer>
              <Folio numero={numeroPagina('contracapa')} />
            </div>
          </section>
        </div>
      </main>

      {canticoAbertoRef && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e1208]/45 p-2 sm:p-4 backdrop-blur-sm">
          <div className={`flex max-h-[95vh] sm:max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden ${folha}`}>
            <div className="flex flex-shrink-0 items-start justify-between gap-3 border-b border-[#1e1208]/15 px-5 py-4 sm:px-8 sm:py-5">
              <div className="space-y-1 min-w-0 flex-1">
                <p className="font-fell text-[1.056rem]/[1.415] sm:text-[1.219rem]/[1.44] tracking-[0.3em] text-[#8b2a1d]">
                  {canticoAberto?.tipo === 'hinario' ? tr('Hino', 'Himno', 'Hymn') : tr('Cântico', 'Cántico', 'Song')}
                </p>
                <h2 className="font-fell text-[1.95rem]/[1.333] sm:text-[2.438rem]/[1.2] text-[#1e1208] break-words">
                  {canticoAberto?.nome || canticoAbertoRef.nome}
                </h2>
                {canticoAberto?.referencia ? (
                  <p className="italic text-[20px] text-[#7a5c40] break-words">{canticoAberto.referencia}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setCanticoAbertoRef(null)}
                className="rounded-full p-2 text-[#7a5c40] transition-colors hover:bg-[#1e1208]/5 hover:text-[#1e1208] flex-shrink-0"
                aria-label={tr('Fechar letra', 'Cerrar letra', 'Close lyrics')}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-5 sm:px-8 sm:py-7">
              <div className="boletim-folhas">
              {loadingCantico ? (
                <p className="italic text-[#7a5c40]">{tr('Carregando letra...', 'Cargando letra...', 'Loading lyrics...')}</p>
              ) : !canticoAberto?.letra ? (
                <p className="italic text-[#7a5c40]">
                  {tr(
                    'A letra deste cântico não está disponível no momento.',
                    'La letra de este cántico no está disponible en este momento.',
                    'Lyrics for this song are not available right now.'
                  )}
                </p>
              ) : (
                <div className="space-y-5 sm:space-y-6">
                  {(canticoAberto.autor_letra || canticoAberto.compositor) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 italic text-[20px] text-[#7a5c40]">
                      {canticoAberto.autor_letra ? <p>{tr('Letra', 'Letra', 'Words')}: {canticoAberto.autor_letra}</p> : null}
                      {canticoAberto.compositor ? <p>{tr('Música', 'Música', 'Music')}: {canticoAberto.compositor}</p> : null}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap break-words text-[1.544rem]/[1.474] leading-[2.6rem] text-[#1e1208] sm:text-[1.625rem]/[1.4] sm:leading-[2.925rem] lg:text-[1.82rem]">
                    {canticoAberto.letra}
                  </div>
                </div>
              )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
