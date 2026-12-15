'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { usePermissions } from '@/hooks/usePermissions';
import { useNomeIgreja } from '@/hooks/useNomeIgreja';
import { supabase } from '@/lib/supabase';
import { getStoredChurchId } from '@/lib/church-utils';
import { buildAuthenticatedHeaders } from '@/lib/auth-headers';
import { formatPhoneNumber } from '@/lib/phone-mask';
import { getIntlLocale } from '@/i18n/config';
import { useLocale } from '@/i18n/provider';
import {
  ArrowLeft,
  Calendar,
  Users,
  Plus,
  Save,
  X,
  Trash2,
  CheckCircle2,
  Clock3,
  Phone,
  Loader2,
  UserPlus,
  AlertCircle,
  Search,
  MessageCircle,
  XCircle,
} from 'lucide-react';
import { camposDaResposta, indisponiveisNaData, respostaDe, textoEscalaWhatsApp, type Indisponibilidade } from '@/lib/escalas';
import { abrirWhatsApp, anexarPessoas, carregarIndisponibilidades } from '@/lib/escalas-client';
import { dispararAviso } from '@/lib/web-push-client';

interface Tag {
  id: string;
  nome: string;
  categoria: string;
  ordem_categoria: number | null;
  ordem: number | null;
  cor: string | null;
  icone: string | null;
}

interface Usuario {
  id: string;
  nome: string;
  email?: string | null;
  telefone?: string | null;
}

// Pessoa da igreja como a rota /api/escalas/pessoas devolve: só o necessário
// para escolher quem escalar, com as funções (tags) que ela já tem.
interface PessoaEscala {
  id: string;
  nome: string;
  apelido: string | null;
  telefone: string | null;
  foto_url: string | null;
  tag_ids: string[];
}

// Funções que só a gestão da igreja atribui (igual à rota e ao banco).
const CATEGORIAS_SO_GESTAO = new Set(['louvor_lideranca', 'lideranca', 'lideranca_pastor', 'lideranca_presbitero', 'lideranca_diacono']);
const NOMES_SO_GESTAO = new Set(['Pastor', 'Presbítero', 'Pregação', 'Diácono']);
const ehTagSoGestao = (tag: Tag) => CATEGORIAS_SO_GESTAO.has(tag.categoria) || NOMES_SO_GESTAO.has(tag.nome);

const normalizarBusca = (texto: string) =>
  texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

interface EscalaFuncao {
  id: string;
  ordem: number | null;
  confirmado: boolean | null;
  status?: string | null;
  observacoes?: string | null;
  tags_funcoes: Tag;
  pessoas: Usuario;
}

interface Escala {
  id: string;
  titulo: string;
  data: string;
  hora_inicio: string;
  hora_fim?: string | null;
  tipo_culto: string | null;
  observacoes?: string | null;
  status: 'rascunho' | 'publicada' | 'concluida';
  culto_id?: number | null;
  escalas_funcoes: EscalaFuncao[];
  canticos?: Cantico[];
}

interface Cantico {
  id: string;
  nome: string;
  tags: string[] | null;
  youtube_url: string | null;
  spotify_url: string | null;
}

// 🎵 APENAS CATEGORIAS MUSICAIS E TÉCNICAS
const CATEGORIAS_MUSICAIS = {
  'louvor_lideranca': { ordem: 1 },
  'louvor_vocal': { ordem: 2 },
  'louvor_instrumento': { ordem: 3 },
  'tecnico_audio': { ordem: 4 },
  'tecnico_video': { ordem: 5 },
};

export default function GerenciarEscalaPage() {
  const router = useRouter();
  const params = useParams();
  const escalaId = params?.id as string;
  const locale = useLocale();
  const intlLocale = getIntlLocale(locale);
  const tr = useCallback(
    (pt: string, es: string, en: string) =>
      locale === 'es' ? es : locale === 'en' ? en : pt,
    [locale]
  );
  
  const { user, loading: authLoading } = useAuth();
  const { loading: permLoading, permissoes } = usePermissions();
  const nomeIgreja = useNomeIgreja();
  
  const [escala, setEscala] = useState<Escala | null>(null);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState('');
  const [mensagemTipo, setMensagemTipo] = useState<'success' | 'warning' | 'error' | null>(null);
  
  const [titulo, setTitulo] = useState('');
  const [data, setData] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFim, setHoraFim] = useState('');
  const [tipoCulto, setTipoCulto] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [status, setStatus] = useState<'rascunho' | 'publicada' | 'concluida'>('rascunho');
  
  const [modalAberto, setModalAberto] = useState(false);
  const [categoriaParaAdicionar, setCategoriaParaAdicionar] = useState('');
  const [buscaPessoa, setBuscaPessoa] = useState('');
  // Pessoa que vai ganhar uma função antes de entrar na escala, e qual função.
  const [pessoaGanhandoTag, setPessoaGanhandoTag] = useState<string | null>(null);
  const [tagParaDar, setTagParaDar] = useState<string | null>(null);
  const [atribuindoTag, setAtribuindoTag] = useState(false);
  const [avisoModal, setAvisoModal] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const [todosUsuarios, setTodosUsuarios] = useState<PessoaEscala[]>([]);
  // Quem avisou, de antemão, que não pode na data desta escala.
  const [foraNaData, setForaNaData] = useState<Map<string, Indisponibilidade>>(new Map());
  const [podeAtribuirLideranca, setPodeAtribuirLideranca] = useState(false);
  const [todasTags, setTodasTags] = useState<Tag[]>([]);

  const totalLoading = authLoading || permLoading;
  const tipoCultoLabels = useMemo(
    () => ({
      dominical_manha: tr('Dominical - Manhã', 'Dominical - Mañana', 'Sunday - Morning'),
      dominical_noite: tr('Dominical - Noite', 'Dominical - Noche', 'Sunday - Evening'),
      quarta: tr('Quarta-feira', 'Miércoles', 'Wednesday'),
      especial: tr('Culto Especial', 'Culto Especial', 'Special Service'),
    }),
    [tr]
  );
  const statusLabels = useMemo(
    () => ({
      rascunho: tr('Rascunho', 'Borrador', 'Draft'),
      publicada: tr('Publicada', 'Publicada', 'Published'),
      concluida: tr('Concluída', 'Concluida', 'Completed'),
    }),
    [tr]
  );
  const formatarDataCompleta = useCallback(
    (value: string) => new Date(value + 'T00:00:00').toLocaleDateString(intlLocale),
    [intlLocale]
  );

  useEffect(() => {
    if (!totalLoading && !user) {
      router.push('/login');
      return;
    }

    if (!totalLoading && user && !permissoes.podeGerenciarEscalas) {
      router.push('/admin');
    }
  }, [user, totalLoading, permissoes.podeGerenciarEscalas, router]);

  useEffect(() => {
    if (escala) {
      setTitulo(escala.titulo);
      setData(escala.data);
      setHoraInicio(escala.hora_inicio);
      setHoraFim(escala.hora_fim || '');
      setTipoCulto(escala.tipo_culto || '');
      setObservacoes(escala.observacoes || '');
      setStatus(escala.status);
    }
  }, [escala]);

  const carregarDados = useCallback(async () => {
    try {
      setLoading(true);
      const igrejaId = getStoredChurchId();

      if (!igrejaId) {
        setEscala(null);
        setMensagem(tr('Selecione uma igreja para visualizar a escala', 'Selecciona una iglesia para ver la escala', 'Select a church to view the schedule'));
        setMensagemTipo('warning');
        return;
      }
      
      const { data: escalaData, error: escalaError } = await supabase
        .from('escalas')
        .select(`
          *,
          escalas_funcoes (
            id,
            ordem,
            confirmado,
            status,
            observacoes,
            pessoa_id,
            tags_funcoes (
              id,
              nome,
              categoria,
              ordem_categoria,
              ordem,
              cor,
              icone
            )
          )
        `)
        .eq('id', escalaId)
        .eq('igreja_id', igrejaId)
        .single();

      if (escalaError) throw escalaError;
      
      // Nome e telefone vêm pela função que só devolve o necessário (o telefone,
      // só para quem monta escala); sem pessoa, nada a exibir.
      const funcoes = (await anexarPessoas(escalaData.escalas_funcoes || []))
        .sort((a: EscalaFuncao, b: EscalaFuncao) => {
          const catA = a.tags_funcoes.ordem_categoria || 999;
          const catB = b.tags_funcoes.ordem_categoria || 999;
          if (catA !== catB) return catA - catB;
          return (a.tags_funcoes.ordem || 999) - (b.tags_funcoes.ordem || 999);
        });

      setEscala({ ...escalaData, status: escalaData.status as Escala['status'], escalas_funcoes: funcoes });

      // Sem isso a escala ainda funciona: só não mostra quem avisou ausência.
      carregarIndisponibilidades(igrejaId, escalaData.data, escalaData.data)
        .then((lista) => setForaNaData(indisponiveisNaData(lista, escalaData.data)))
        .catch((e) => console.error('Erro ao carregar ausências:', e));
      
      const usuariosResponse = await fetch(`/api/escalas/pessoas?igreja_id=${encodeURIComponent(igrejaId)}`, {
        headers: await buildAuthenticatedHeaders(),
      });
      const usuariosPayload = await usuariosResponse.json();

      if (!usuariosResponse.ok) {
        throw new Error(
          usuariosPayload.error ||
            tr('Erro ao carregar usuários', 'Error al cargar usuarios', 'Error loading users')
        );
      }

      setTodosUsuarios(usuariosPayload.data || []);
      setPodeAtribuirLideranca(Boolean(usuariosPayload.podeAtribuirLideranca));
      
      const { data: tags } = await supabase
        .from('tags_funcoes')
        .select('*')
        .eq('ativo', true)
        .or(`igreja_id.eq.${igrejaId},igreja_id.is.null`)
        .order('ordem_categoria, ordem');
      
      setTodasTags(tags || []);
      
    } catch (error: any) {
      console.error('Erro ao carregar:', error);
      setMensagem(tr('Erro ao carregar escala', 'Error al cargar la escala', 'Error loading schedule'));
      setMensagemTipo('error');
    } finally {
      setLoading(false);
    }
  }, [escalaId, tr]);

  useEffect(() => {
    if (user && permissoes.podeGerenciarEscalas && escalaId) {
      carregarDados();
    }
  }, [carregarDados, user, permissoes.podeGerenciarEscalas, escalaId]);

  const salvarCampos = async () => {
    if (!escala) return;
    
    setSalvando(true);
    setMensagem('');
    setMensagemTipo(null);
    
    try {
      const igrejaId = getStoredChurchId();
      if (!igrejaId) {
        throw new Error(tr('Nenhuma igreja selecionada', 'Ninguna iglesia seleccionada', 'No church selected'));
      }
      const { error } = await supabase
        .from('escalas')
        .update({
          titulo,
          data,
          hora_inicio: horaInicio,
          hora_fim: horaFim || null,
          tipo_culto: tipoCulto,
          observacoes: observacoes || null,
          status,
          atualizado_em: new Date().toISOString()
        })
        .eq('id', escalaId)
        .eq('igreja_id', igrejaId);

      if (error) throw error;
      // Publicada: quem ainda não foi avisado desta escala recebe a notificação agora.
      if (status === 'publicada') dispararAviso('/api/push/escala', { escala_id: escalaId });
      
      setMensagem(tr('Alterações salvas!', '¡Cambios guardados!', 'Changes saved!'));
      setMensagemTipo('success');
      setTimeout(() => {
        setMensagem('');
        setMensagemTipo(null);
      }, 2000);
      carregarDados();
    } catch (error: any) {
      setMensagem(`${tr('Erro', 'Error', 'Error')}: ${error.message}`);
      setMensagemTipo('error');
    } finally {
      setSalvando(false);
    }
  };

  const abrirModalAdicionar = (categoria: string) => {
    setCategoriaParaAdicionar(categoria);
    setBuscaPessoa('');
    setPessoaGanhandoTag(null);
    setTagParaDar(null);
    setAvisoModal(null);
    setModalAberto(true);
  };

  const jaEstaNaEscala = (pessoaId: string, tagId: string) =>
    Boolean(escala?.escalas_funcoes.some(f => f.pessoas.id === pessoaId && f.tags_funcoes.id === tagId));

  // Só entra na escala quem tem a função (tag) correspondente.
  const escalarPessoa = (pessoa: PessoaEscala, tag: Tag) => {
    if (!escala) return;
    if (!pessoa.tag_ids.includes(tag.id)) {
      setAvisoModal({ tipo: 'erro', texto: tr(
        `${pessoa.nome} ainda não tem a função ${tag.nome}.`,
        `${pessoa.nome} aún no tiene la función ${tag.nome}.`,
        `${pessoa.nome} doesn't have the ${tag.nome} role yet.`
      ) });
      return;
    }
    if (jaEstaNaEscala(pessoa.id, tag.id)) return;

    const novaFuncao: EscalaFuncao = {
      id: crypto.randomUUID(),
      ordem: 0,
      confirmado: false,
      status: 'pendente',
      tags_funcoes: tag,
      pessoas: { id: pessoa.id, nome: pessoa.nome, telefone: pessoa.telefone },
    };
    setEscala(prev => ({ ...prev!, escalas_funcoes: [...prev!.escalas_funcoes, novaFuncao] }));
    setAvisoModal({ tipo: 'ok', texto: tr(
      `${pessoa.nome} entrou como ${tag.nome}. Salve a escala ao terminar.`,
      `${pessoa.nome} entró como ${tag.nome}. Guarda la escala al terminar.`,
      `${pessoa.nome} added as ${tag.nome}. Save the schedule when done.`
    ) });
  };

  // Dá a função à pessoa (fica no cadastro dela) e já a coloca na escala.
  const darTagEEscalar = async (pessoa: PessoaEscala, tag: Tag) => {
    setAtribuindoTag(true);
    setAvisoModal(null);
    try {
      const response = await fetch('/api/escalas/pessoas', {
        method: 'POST',
        headers: await buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ pessoa_id: pessoa.id, tag_id: tag.id, igreja_id: getStoredChurchId() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || tr('Não foi possível dar a função.', 'No se pudo asignar la función.', 'Could not assign the role.'));

      const atualizada = { ...pessoa, tag_ids: [...pessoa.tag_ids, tag.id] };
      setTodosUsuarios(prev => prev.map(p => (p.id === pessoa.id ? atualizada : p)));
      setPessoaGanhandoTag(null);
      setTagParaDar(null);
      escalarPessoa(atualizada, tag);
    } catch (error) {
      setAvisoModal({ tipo: 'erro', texto: error instanceof Error ? error.message : String(error) });
    } finally {
      setAtribuindoTag(false);
    }
  };

  const removerPessoa = async (funcaoId: string, nome: string) => {
    if (
      !confirm(
        tr(
          `Remover ${nome} da escala?`,
          `¿Quitar a ${nome} de la escala?`,
          `Remove ${nome} from the schedule?`
        )
      ) ||
      !escala
    ) return;

    setEscala(prev => ({
      ...prev!,
      escalas_funcoes: prev!.escalas_funcoes.filter(f => f.id !== funcaoId)
    }));

    setMensagem(tr('Pessoa removida (pendente de salvar)', 'Persona eliminada (pendiente de guardar)', 'Person removed (pending save)'));
    setMensagemTipo('warning');
  };

  // A liderança também pode marcar a presença (quem confirmou de boca).
  // Confirmado volta a "aguardando"; aguardando ou "não pode" vira confirmado.
  const toggleConfirmacao = (funcaoId: string) => {
    if (!escala) return;
    setEscala(prev => ({
      ...prev!,
      escalas_funcoes: prev!.escalas_funcoes.map(f =>
        f.id === funcaoId
          ? { ...f, ...camposDaResposta(respostaDe(f) === 'confirmado' ? 'pendente' : 'confirmado') }
          : f
      )
    }));
  };

  const getTipoCultoLabel = (tipo: string) => {
    return tipoCultoLabels[tipo as keyof typeof tipoCultoLabels] || tipo;
  };

  const getCategoriaNome = (categoria: string) =>
    ({
      louvor_lideranca: tr('🎤 Ministração', '🎤 Ministración', '🎤 Leading'),
      louvor_vocal: tr('🎵 Vocais', '🎵 Vocales', '🎵 Vocals'),
      louvor_instrumento: tr('🎸 Instrumentos', '🎸 Instrumentos', '🎸 Instruments'),
      tecnico_audio: tr('🎛️ Mesa/Áudio', '🎛️ Mesa/Audio', '🎛️ Audio Desk'),
      tecnico_video: tr('📽️ Mídia/Slideshow', '📽️ Medios/Presentación', '📽️ Media/Slideshow'),
    }[categoria] || categoria);

  // 🎯 Agrupar APENAS por categorias musicais
  const agruparPorCategoria = () => {
    if (!escala?.escalas_funcoes) return {};
    
    const grupos: Record<string, EscalaFuncao[]> = {};
    
    escala.escalas_funcoes.forEach(func => {
      const cat = func.tags_funcoes.categoria;
      // Filtrar apenas categorias musicais
      if (CATEGORIAS_MUSICAIS[cat as keyof typeof CATEGORIAS_MUSICAIS]) {
        if (!grupos[cat]) grupos[cat] = [];
        grupos[cat].push(func);
      }
    });
    
    return grupos;
  };

  const getTagsDaCategoria = (categoria: string) => {
    return todasTags.filter(tag => tag.categoria === categoria);
  };

  // Compartilhar no WhatsApp: o mesmo texto da central de escalas.
  const compartilharEscala = () => {
    if (!escala) return;
    abrirWhatsApp(
      textoEscalaWhatsApp(escala, escala.escalas_funcoes, {
        tr,
        intlLocale,
        nomeIgreja,
        link: `${window.location.origin}/escalas`,
      })
    );
  };

  // Apagar a escala (a equipe vai junto). Só pela confirmação.
  const apagarEscala = async () => {
    if (!escala) return;
    if (!confirm(tr(
      `Apagar a escala "${escala.titulo}"? Isso não pode ser desfeito.`,
      `¿Borrar la escala "${escala.titulo}"? No se puede deshacer.`,
      `Delete the schedule "${escala.titulo}"? This cannot be undone.`
    ))) return;
    setSalvando(true);
    try {
      const { data: apagada, error } = await supabase
        .from('escalas')
        .delete()
        .eq('id', escalaId)
        .eq('igreja_id', getStoredChurchId() || '')
        .select('id');
      if (error) throw error;
      if (!apagada || apagada.length === 0) throw new Error('SEM_PERMISSAO');
      router.push('/escalas');
    } catch (erro) {
      console.error('Erro ao apagar escala:', erro);
      setMensagem(tr('Não foi possível apagar a escala.', 'No se pudo borrar la escala.', 'Could not delete the schedule.'));
      setMensagemTipo('error');
      setSalvando(false);
    }
  };

  const salvarEscalaCompleta = async () => {
    if (!escala) return;
    setSalvando(true);
    setMensagem('');
    setMensagemTipo(null);

    try {
      const igrejaId = getStoredChurchId();
      if (!igrejaId) {
        throw new Error(tr('Nenhuma igreja selecionada', 'Ninguna iglesia seleccionada', 'No church selected'));
      }
      const { data: anteriores, error: anterioresError } = await supabase
        .from('escalas_funcoes')
        .select('escala_id, igreja_id, pessoa_id, tag_id, ordem, confirmado, observacoes, status')
        .eq('escala_id', escalaId);
      if (anterioresError) throw anterioresError;

      // O banco não aceita duas pessoas na mesma função com a mesma posição
      // (escala, função, ordem): numera 1, 2, 3... dentro de cada função.
      const posicaoNaFuncao = new Map<string, number>();
      const payload = escala.escalas_funcoes.map(f => {
        const ordem = (posicaoNaFuncao.get(f.tags_funcoes.id) || 0) + 1;
        posicaoNaFuncao.set(f.tags_funcoes.id, ordem);
        return {
        escala_id: escalaId,
        igreja_id: igrejaId,
        pessoa_id: f.pessoas.id,
        tag_id: f.tags_funcoes.id,
        ordem,
        confirmado: respostaDe(f) === 'confirmado',
        status: respostaDe(f),
        observacoes: f.observacoes ?? null,
        };
      });

      const { data: apagadas, error: deleteError } = await supabase
        .from('escalas_funcoes')
        .delete()
        .eq('escala_id', escalaId)
        .select('id');
      if (deleteError) throw deleteError;
      // Sem permissão o banco não apaga nada e também não dá erro: avisa claramente.
      if ((anteriores?.length || 0) > 0 && (apagadas?.length || 0) === 0) {
        throw new Error('SEM_PERMISSAO_EQUIPE');
      }

      const { error } = await supabase.from('escalas_funcoes').insert(payload);
      if (error) {
        // Devolve as funções anteriores para a escala não ficar vazia.
        if (anteriores?.length) await supabase.from('escalas_funcoes').insert(anteriores);
        throw error;
      }

      if (escala.status === 'publicada') dispararAviso('/api/push/escala', { escala_id: escalaId });
      setMensagem(tr('Escala salva com sucesso!', '¡Escala guardada con éxito!', 'Schedule saved successfully!'));
      setMensagemTipo('success');
      carregarDados();
    } catch (erro) {
      console.error('Erro ao salvar escala:', erro);
      setMensagem(
        erro instanceof Error && erro.message === 'SEM_PERMISSAO_EQUIPE'
          ? tr('Você não tem permissão para alterar a equipe desta escala.', 'No tienes permiso para cambiar el equipo de esta escala.', "You don't have permission to change this schedule's team.")
          : tr('Erro ao salvar escala', 'Error al guardar la escala', 'Error saving schedule')
      );
      setMensagemTipo('error');
    } finally {
      setSalvando(false);
    }
  };

  if (totalLoading || loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="animate-spin h-12 w-12 text-emerald-700 mx-auto" />
          <p className="mt-4 text-slate-600">{tr('Carregando...', 'Cargando...', 'Loading...')}</p>
        </div>
      </div>
    );
  }

  if (!escala) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="h-16 w-16 text-red-500 mx-auto mb-4" />
          <p className="text-slate-600 text-lg mb-4">
            {tr('Escala não encontrada', 'Escala no encontrada', 'Schedule not found')}
          </p>
          <button
            onClick={() => router.push('/escalas')}
            className="text-emerald-700 hover:text-emerald-800 font-medium flex items-center gap-2 mx-auto"
          >
            <ArrowLeft size={18} />
            {tr('Voltar', 'Volver', 'Back')}
          </button>
        </div>
      </div>
    );
  }

  const grupos = agruparPorCategoria();
  // Filtrar apenas categorias musicais
  const categoriasOrdenadas = Object.keys(CATEGORIAS_MUSICAIS).sort((a, b) => {
    const ordemA = CATEGORIAS_MUSICAIS[a as keyof typeof CATEGORIAS_MUSICAIS]?.ordem || 999;
    const ordemB = CATEGORIAS_MUSICAIS[b as keyof typeof CATEGORIAS_MUSICAIS]?.ordem || 999;
    return ordemA - ordemB;
  });

  // Contar apenas pessoas nas categorias musicais
  const totalPessoasMusicais = Object.values(grupos).flat().length;

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <button
              onClick={() => router.push('/escalas')}
              className="text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-2"
            >
              <ArrowLeft size={20} />
              <span>{tr('Voltar', 'Volver', 'Back')}</span>
            </button>
            
            <button
              onClick={compartilharEscala}
              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
            >
              <MessageCircle size={18} />
              <span>{tr('Compartilhar', 'Compartir', 'Share')}</span>
            </button>
          </div>

          {mensagem && (
            <div className={`p-4 rounded-lg ${
              mensagemTipo === 'success'
                ? 'bg-green-50 text-green-800 border border-green-200' 
                : mensagemTipo === 'warning'
                ? 'bg-yellow-50 text-yellow-800 border border-yellow-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}>
              <div className="flex items-center justify-between">
                <span>{mensagem}</span>
                <button
                  onClick={() => {
                    setMensagem('');
                    setMensagemTipo(null);
                  }}
                  className="text-current opacity-50 hover:opacity-100"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
            <h2 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Calendar className="text-emerald-700" size={24} />
              {tr('Informações do Culto', 'Información del Culto', 'Service Information')}
            </h2>
            <p className="mb-4 text-sm text-slate-500">
              {getTipoCultoLabel(tipoCulto)}{data ? ` • ${formatarDataCompleta(data)}` : ''}
            </p>
            
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  {tr('Título', 'Título', 'Title')}
                </label>
                <input
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-700 focus:border-transparent outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  {tr('Data', 'Fecha', 'Date')}
                </label>
                <input
                  type="date"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-700 focus:border-transparent outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  {tr('Hora Início', 'Hora de Inicio', 'Start Time')}
                </label>
                <input
                  type="time"
                  value={horaInicio}
                  onChange={(e) => setHoraInicio(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-700 focus:border-transparent outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  {tr('Hora Fim', 'Hora de Fin', 'End Time')}
                </label>
                <input
                  type="time"
                  value={horaFim}
                  onChange={(e) => setHoraFim(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-700 focus:border-transparent outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  {tr('Tipo de Culto', 'Tipo de Culto', 'Service Type')}
                </label>
                <select
                  value={tipoCulto}
                  onChange={(e) => setTipoCulto(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-700 focus:border-transparent outline-none"
                >
                  <option value="dominical_manha">{tipoCultoLabels.dominical_manha}</option>
                  <option value="dominical_noite">{tipoCultoLabels.dominical_noite}</option>
                  <option value="quarta">{tipoCultoLabels.quarta}</option>
                  <option value="especial">{tipoCultoLabels.especial}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  {tr('Status', 'Estado', 'Status')}
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-700 focus:border-transparent outline-none"
                >
                  <option value="rascunho">📝 {statusLabels.rascunho}</option>
                  <option value="publicada">✅ {statusLabels.publicada}</option>
                  <option value="concluida">🎉 {statusLabels.concluida}</option>
                </select>
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-sm font-medium text-slate-700 mb-2">
                {tr('Observações', 'Observaciones', 'Notes')}
              </label>
              <textarea
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                rows={3}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-700 focus:border-transparent outline-none resize-none"
                placeholder={tr('Anotações, instruções especiais...', 'Anotaciones, instrucciones especiales...', 'Notes, special instructions...')}
              />
            </div>

            <div className="mt-4 flex justify-end">
              <button
                onClick={salvarCampos}
                disabled={salvando}
                className="px-6 py-2 bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-all disabled:opacity-50 font-medium flex items-center gap-2"
              >
                <Save size={18} />
                {salvando
                  ? tr('Salvando...', 'Guardando...', 'Saving...')
                  : tr('Salvar Alterações', 'Guardar Cambios', 'Save Changes')}
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Users className="text-emerald-700" size={24} />
              {tr('Equipe Musical', 'Equipo Musical', 'Music Team')} ({totalPessoasMusicais})
            </h2>

            {categoriasOrdenadas.map(categoria => {
              const funcoes = grupos[categoria] || [];
              
              return (
                <div key={categoria} className="bg-white rounded-xl border-2 border-slate-200 overflow-hidden">
                  <div className="bg-slate-100 px-4 py-3 border-b-2 border-slate-200 flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 text-base">
                      {getCategoriaNome(categoria)} ({funcoes.length})
                    </h3>
                    <button
                      onClick={() => abrirModalAdicionar(categoria)}
                      className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-medium flex items-center gap-1"
                    >
                      <UserPlus size={16} />
                      <span>{tr('Adicionar', 'Agregar', 'Add')}</span>
                    </button>
                  </div>
                  
                  <div className="divide-y divide-slate-100">
                    {funcoes.length === 0 ? (
                      <div className="px-4 py-6 text-center text-slate-400">
                        <Users size={32} className="mx-auto mb-2 opacity-30" />
                        <p className="text-sm">
                          {tr('Nenhuma pessoa escalada', 'Ninguna persona asignada', 'No assigned people')}
                        </p>
                        <p className="text-xs mt-1">
                          {tr('Clique em "Adicionar" para escalar alguém', 'Haz clic en "Agregar" para asignar a alguien', 'Click "Add" to assign someone')}
                        </p>
                      </div>
                    ) : (
                      funcoes.map(func => (
                        <div
                          key={func.id}
                          className="px-4 py-3 hover:bg-slate-50 transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="w-3 h-3 rounded-full flex-shrink-0"
                              style={{ backgroundColor: func.tags_funcoes.cor ?? undefined }}
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-slate-900">
                                  {func.pessoas.nome}
                                </span>
                                <span className="text-sm text-slate-600">
                                  {func.tags_funcoes.icone} {func.tags_funcoes.nome}
                                </span>
                              </div>
                              {respostaDe(func) !== 'recusado' && foraNaData.has(func.pessoas.id) && (
                                <p className="mt-0.5 text-xs font-medium text-red-700">
                                  {tr('Tinha avisado que não pode neste dia', 'Había avisado que no puede este día', "Had said they can't make this day")}
                                  {foraNaData.get(func.pessoas.id)?.motivo ? ` · ${foraNaData.get(func.pessoas.id)?.motivo}` : ''}
                                </p>
                              )}
                              {respostaDe(func) === 'recusado' && (
                                <p className="mt-0.5 text-xs font-medium text-red-700">
                                  {tr('Avisou que não pode', 'Avisó que no puede', "Said they can't")}
                                  {func.observacoes ? `: “${func.observacoes}”` : ''}
                                </p>
                              )}
                              {func.pessoas.telefone && (
                                <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                                  <Phone size={12} />
                                  {formatPhoneNumber(func.pessoas.telefone)}
                                </div>
                              )}
                            </div>
                            
                            <div className="flex items-center gap-2">
                              {(() => {
                                const resposta = respostaDe(func);
                                const estilo = {
                                  confirmado: 'bg-green-100 text-green-800 border-green-300 hover:bg-green-200',
                                  pendente: 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200',
                                  recusado: 'bg-red-100 text-red-800 border-red-300 hover:bg-red-200',
                                }[resposta];
                                return (
                                  <button
                                    onClick={() => toggleConfirmacao(func.id)}
                                    title={tr('Tocar para mudar', 'Toca para cambiar', 'Tap to change')}
                                    className={`min-h-9 px-3 py-1 rounded-full text-xs font-bold border-2 transition-colors flex items-center gap-1 ${estilo}`}
                                  >
                                    {resposta === 'confirmado' ? <CheckCircle2 size={12} /> : resposta === 'recusado' ? <XCircle size={12} /> : <Clock3 size={12} />}
                                    {resposta === 'confirmado'
                                      ? tr('Confirmado', 'Confirmado', 'Confirmed')
                                      : resposta === 'recusado'
                                        ? tr('Não pode', 'No puede', "Can't")
                                        : tr('Aguardando', 'Pendiente', 'Pending')}
                                  </button>
                                );
                              })()}
                              
                              <button
                                onClick={() => removerPessoa(func.id, func.pessoas.nome)}
                                className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                title={tr('Remover', 'Quitar', 'Remove')}
                              >
                                <Trash2 size={18} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        
        <div className="flex flex-col-reverse items-stretch gap-3 pt-8 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => void apagarEscala()}
            disabled={salvando}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 size={16} />
            {tr('Apagar escala', 'Borrar escala', 'Delete schedule')}
          </button>
          <button
            onClick={salvarEscalaCompleta}
            disabled={salvando}
            className="px-8 py-3 bg-emerald-700 text-white rounded-xl hover:bg-emerald-800 transition-colors font-semibold shadow flex items-center gap-2 disabled:opacity-50"
          >
            <Save size={20} />
            {salvando
              ? tr('Salvando Escala...', 'Guardando Escala...', 'Saving Schedule...')
              : tr('Salvar Escala', 'Guardar Escala', 'Save Schedule')}
          </button>
        </div>
      </main>

      {modalAberto && (() => {
        const tagsCategoria = getTagsDaCategoria(categoriaParaAdicionar);
        const idsCategoria = new Set(tagsCategoria.map(t => t.id));
        const termo = normalizarBusca(buscaPessoa);
        const casaBusca = (p: PessoaEscala) =>
          !termo || normalizarBusca(`${p.nome} ${p.apelido || ''}`).includes(termo);
        // Quem avisou que não pode nesta data vai para o fim, marcado; o líder ainda pode chamar.
        const disponivelPrimeiro = (a: PessoaEscala, b: PessoaEscala) =>
          Number(foraNaData.has(a.id)) - Number(foraNaData.has(b.id));
        const comFuncao = todosUsuarios
          .filter(p => p.tag_ids.some(id => idsCategoria.has(id)) && casaBusca(p))
          .sort(disponivelPrimeiro);
        const avisoFora = (p: PessoaEscala) => {
          const periodo = foraNaData.get(p.id);
          if (!periodo) return null;
          return (
            <span className="block text-xs font-medium text-red-700">
              {tr('Avisou que não pode neste dia', 'Avisó que no puede este día', "Said they can't make this day")}
              {periodo.motivo ? ` · ${periodo.motivo}` : ''}
            </span>
          );
        };
        // Quem não tem função nesta categoria só aparece ao buscar pelo nome,
        // para a lista não virar o rol inteiro da igreja.
        const semFuncao = termo.length >= 2
          ? todosUsuarios.filter(p => !p.tag_ids.some(id => idsCategoria.has(id)) && casaBusca(p))
          : [];

        const iniciais = (nome: string) =>
          nome.split(' ').filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase();

        const avatar = (p: PessoaEscala) =>
          p.foto_url ? (
            <img src={p.foto_url} alt="" className="h-10 w-10 shrink-0 rounded-full border border-slate-200 object-cover" />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-sm font-bold text-emerald-700">
              {iniciais(p.nome)}
            </span>
          );

        // Escolher uma função que a pessoa ainda não tem, e confirmar.
        const painelDarFuncao = (p: PessoaEscala) => {
          const faltando = tagsCategoria.filter(t => !p.tag_ids.includes(t.id));
          const tagEscolhida = faltando.find(t => t.id === tagParaDar) || null;
          return (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-sm text-amber-900">
                {tr(
                  `Para entrar na escala, ${p.nome} precisa ter a função. Escolha qual:`,
                  `Para entrar en la escala, ${p.nome} necesita tener la función. Elige cuál:`,
                  `To join the schedule, ${p.nome} needs the role. Pick one:`
                )}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {faltando.map(t => {
                  const bloqueada = ehTagSoGestao(t) && !podeAtribuirLideranca;
                  const escolhida = tagParaDar === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={bloqueada || atribuindoTag}
                      onClick={() => setTagParaDar(t.id)}
                      title={bloqueada ? tr('Só pastor ou presbítero dá esta função', 'Solo pastor o presbítero asigna esta función', 'Only a pastor or elder can assign this role') : undefined}
                      className={`min-h-11 rounded-full border px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
                        escolhida ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      {t.icone} {t.nome}
                    </button>
                  );
                })}
              </div>
              {faltando.some(t => ehTagSoGestao(t)) && !podeAtribuirLideranca && (
                <p className="mt-2 text-xs text-amber-800">
                  {tr('Funções de liderança só o pastor ou presbítero atribui.', 'Las funciones de liderazgo solo las asigna el pastor o presbítero.', 'Leadership roles can only be assigned by a pastor or elder.')}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!tagEscolhida || atribuindoTag}
                  onClick={() => tagEscolhida && void darTagEEscalar(p, tagEscolhida)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {atribuindoTag ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  {tagEscolhida
                    ? tr(`Confirmar ${tagEscolhida.nome} e escalar`, `Confirmar ${tagEscolhida.nome} y asignar`, `Confirm ${tagEscolhida.nome} and add`)
                    : tr('Escolha a função', 'Elige la función', 'Pick a role')}
                </button>
                <button
                  type="button"
                  disabled={atribuindoTag}
                  onClick={() => { setPessoaGanhandoTag(null); setTagParaDar(null); }}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {tr('Cancelar', 'Cancelar', 'Cancel')}
                </button>
              </div>
            </div>
          );
        };

        const abrirDarFuncao = (p: PessoaEscala) => {
          setPessoaGanhandoTag(p.id);
          setTagParaDar(null);
          setAvisoModal(null);
        };

        return (
          <div className="fixed inset-0 z-[80] flex items-stretch justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4">
            <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:rounded-2xl">
              <div className="flex shrink-0 items-center justify-between bg-emerald-600 px-4 py-3 sm:rounded-t-2xl sm:px-6 sm:py-4">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 text-lg font-bold text-white sm:text-xl">
                    <UserPlus size={22} />
                    {tr('Escalar pessoas', 'Asignar personas', 'Add people')}
                  </h3>
                  <p className="mt-0.5 truncate text-sm text-emerald-100">{getCategoriaNome(categoriaParaAdicionar)}</p>
                </div>
                <button
                  onClick={() => setModalAberto(false)}
                  aria-label={tr('Fechar', 'Cerrar', 'Close')}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-white hover:bg-emerald-700"
                >
                  <X size={22} />
                </button>
              </div>

              <div className="shrink-0 border-b border-slate-200 px-4 py-3 sm:px-6">
                <div className="relative">
                  <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={buscaPessoa}
                    onChange={(e) => setBuscaPessoa(e.target.value)}
                    placeholder={tr('Buscar por nome...', 'Buscar por nombre...', 'Search by name...')}
                    aria-label={tr('Buscar pessoa', 'Buscar persona', 'Search person')}
                    className="min-h-11 w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-base outline-none focus:border-transparent focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                {avisoModal && (
                  <p
                    role="status"
                    className={`mt-2 rounded-lg px-3 py-2 text-sm ${
                      avisoModal.tipo === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'
                    }`}
                  >
                    {avisoModal.texto}
                  </p>
                )}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  {tr('Com função nesta área', 'Con función en esta área', 'With a role in this area')} ({comFuncao.length})
                </p>
                {comFuncao.length === 0 ? (
                  <p className="mb-4 rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-500">
                    {termo
                      ? tr('Ninguém com função aqui tem esse nome.', 'Nadie con función aquí tiene ese nombre.', 'No one with a role here matches that name.')
                      : tr('Ninguém tem função nesta área ainda. Busque pelo nome para dar a função a alguém.', 'Nadie tiene función en esta área aún. Busca por nombre para asignarla a alguien.', 'No one has a role here yet. Search by name to assign one.')}
                  </p>
                ) : (
                  <ul className="mb-4 divide-y divide-slate-100">
                    {comFuncao.map(p => {
                      const funcoesDaPessoa = tagsCategoria.filter(t => p.tag_ids.includes(t.id));
                      const temOutras = tagsCategoria.length > funcoesDaPessoa.length;
                      return (
                        <li key={p.id} className="py-3">
                          <div className="flex items-center gap-3">
                            {avatar(p)}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium text-slate-900">{p.nome}</span>
                              {avisoFora(p)}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-2 pl-[3.25rem]">
                            {funcoesDaPessoa.map(t => {
                              const escalado = jaEstaNaEscala(p.id, t.id);
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  disabled={escalado}
                                  onClick={() => escalarPessoa(p, t)}
                                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium ${
                                    escalado
                                      ? 'border-green-300 bg-green-50 text-green-800'
                                      : 'border-emerald-600 bg-white text-emerald-800 hover:bg-emerald-50'
                                  }`}
                                >
                                  {escalado ? <CheckCircle2 size={14} /> : <Plus size={14} />}
                                  {t.icone} {t.nome}
                                </button>
                              );
                            })}
                            {temOutras && pessoaGanhandoTag !== p.id && (
                              <button
                                type="button"
                                onClick={() => abrirDarFuncao(p)}
                                className="min-h-11 rounded-full px-3 text-sm text-slate-500 hover:bg-slate-100"
                              >
                                {tr('+ outra função', '+ otra función', '+ another role')}
                              </button>
                            )}
                          </div>
                          {pessoaGanhandoTag === p.id && painelDarFuncao(p)}
                        </li>
                      );
                    })}
                  </ul>
                )}

                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  {tr('Outros membros', 'Otros miembros', 'Other members')}
                  {termo.length >= 2 ? ` (${semFuncao.length})` : ''}
                </p>
                {termo.length < 2 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-500">
                    {tr('Digite o nome acima para escalar alguém que ainda não tem função nesta área.', 'Escribe el nombre arriba para asignar a alguien que aún no tiene función en esta área.', 'Type a name above to add someone who has no role in this area yet.')}
                  </p>
                ) : semFuncao.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-500">
                    {tr('Nenhum outro membro com esse nome.', 'Ningún otro miembro con ese nombre.', 'No other member with that name.')}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {semFuncao.map(p => (
                      <li key={p.id} className="py-3">
                        <div className="flex items-center gap-3">
                          {avatar(p)}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-slate-900">{p.nome}</span>
                            <span className="block text-xs text-slate-500">{tr('Sem função nesta área', 'Sin función en esta área', 'No role in this area')}</span>
                            {avisoFora(p)}
                          </span>
                          {pessoaGanhandoTag !== p.id && (
                            <button
                              type="button"
                              onClick={() => abrirDarFuncao(p)}
                              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-emerald-600 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
                            >
                              <Plus size={14} /> {tr('Dar função', 'Dar función', 'Assign role')}
                            </button>
                          )}
                        </div>
                        {pessoaGanhandoTag === p.id && painelDarFuncao(p)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="shrink-0 border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
                <button
                  onClick={() => setModalAberto(false)}
                  className="min-h-11 w-full rounded-lg bg-emerald-700 px-6 font-semibold text-white hover:bg-emerald-800"
                >
                  {tr('Pronto', 'Listo', 'Done')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
