'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getStoredChurchId } from '@/lib/church-utils';
import { buildAuthenticatedHeaders } from '@/lib/auth-headers';
import { buscarRelacionamentosDasPessoas } from '@/lib/relacionamentos';
import { useLocale } from '@/i18n/provider';
import { Users, ChevronDown, ChevronUp, Cake, Heart, Pencil, Check, X } from 'lucide-react';
import { linkWhatsApp } from '@/lib/phone-mask';
import { useIgrejaAtual } from '@/hooks/useNomeIgreja';

type TipoRelacionamento =
  | 'conjuge' | 'pai' | 'mae' | 'filho' | 'filha'
  | 'irmao' | 'irma' | 'avo_paterno' | 'avo_paterna'
  | 'avo_materno' | 'avo_materna' | 'neto' | 'neta'
  | 'cunhado' | 'cunhada' | 'sogro' | 'sogra'
  | 'genro' | 'nora' | 'tio' | 'tia'
  | 'sobrinho' | 'sobrinha' | 'primo' | 'prima';

interface MembroSimples {
  id: string;
  nome: string;
  telefone: string | null;
  data_nascimento: string | null;
  status_membro: string;
  situacao_saude: string | null;
  nome_familia_customizado?: string | null;
}

interface MembroComRelacao extends MembroSimples {
  tipo_relacao: TipoRelacionamento;
}

interface Familia {
  chefe: MembroSimples;
  membros: MembroComRelacao[];
}

interface FamiliaViewProps {
  podeEditar?: boolean;
}

export default function FamiliaView({ podeEditar = false }: FamiliaViewProps) {
  const router = useRouter();
  const locale = useLocale();
  const { pais: paisIgreja } = useIgrejaAtual();
  const tr = useCallback(
    (pt: string, es: string, en: string) =>
      locale === 'es' ? es : locale === 'en' ? en : pt,
    [locale]
  );
  const tipoLabels: Record<TipoRelacionamento, string> = {
    conjuge: tr('Cônjuge', 'Cónyuge', 'Spouse'),
    pai: tr('Pai', 'Padre', 'Father'),
    mae: tr('Mãe', 'Madre', 'Mother'),
    filho: tr('Filho', 'Hijo', 'Son'),
    filha: tr('Filha', 'Hija', 'Daughter'),
    irmao: tr('Irmão', 'Hermano', 'Brother'),
    irma: tr('Irmã', 'Hermana', 'Sister'),
    avo_paterno: tr('Avô Paterno', 'Abuelo Paterno', 'Paternal Grandfather'),
    avo_paterna: tr('Avó Paterna', 'Abuela Paterna', 'Paternal Grandmother'),
    avo_materno: tr('Avô Materno', 'Abuelo Materno', 'Maternal Grandfather'),
    avo_materna: tr('Avó Materna', 'Abuela Materna', 'Maternal Grandmother'),
    neto: tr('Neto', 'Nieto', 'Grandson'),
    neta: tr('Neta', 'Nieta', 'Granddaughter'),
    cunhado: tr('Cunhado', 'Cuñado', 'Brother-in-law'),
    cunhada: tr('Cunhada', 'Cuñada', 'Sister-in-law'),
    sogro: tr('Sogro', 'Suegro', 'Father-in-law'),
    sogra: tr('Sogra', 'Suegra', 'Mother-in-law'),
    genro: tr('Genro', 'Yerno', 'Son-in-law'),
    nora: tr('Nora', 'Nuera', 'Daughter-in-law'),
    tio: tr('Tio', 'Tío', 'Uncle'),
    tia: tr('Tia', 'Tía', 'Aunt'),
    sobrinho: tr('Sobrinho', 'Sobrino', 'Nephew'),
    sobrinha: tr('Sobrinha', 'Sobrina', 'Niece'),
    primo: tr('Primo', 'Primo', 'Cousin'),
    prima: tr('Prima', 'Prima', 'Cousin'),
  };
  const [familias, setFamilias] = useState<Familia[]>([]);
  const [semFamilia, setSemFamilia] = useState<MembroSimples[]>([]);
  const [loading, setLoading] = useState(true);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [editandoChefeId, setEditandoChefeId] = useState<string | null>(null);
  const [nomeFamiliaEdit, setNomeFamiliaEdit] = useState('');
  const [salvandoNomeFamilia, setSalvandoNomeFamilia] = useState(false);

  const carregarFamilias = useCallback(async () => {
    try {
      setLoading(true);

      const params = new URLSearchParams();
      const igrejaId = getStoredChurchId();
      if (igrejaId) params.set('igreja_id', igrejaId);
      params.set('ativo', 'true');

      const pessoasResponse = await fetch(`/api/pessoas?${params.toString()}`, {
        headers: await buildAuthenticatedHeaders(),
      });
      const pessoasPayload = await pessoasResponse.json();

      if (!pessoasResponse.ok) {
        throw new Error(
          pessoasPayload.error ||
            tr(
              'Erro ao carregar pessoas',
              'Error al cargar personas',
              'Error loading people'
            )
        );
      }

      const todasPessoas = (pessoasPayload.data || []) as MembroSimples[];
      const pessoasMap = new Map(todasPessoas.map((pessoa) => [pessoa.id, pessoa]));

      // Relacionamentos só das pessoas desta igreja
      // e entre elas: um vínculo com quem não está na lista (cadastro de teste
      // oculto, inativo) não forma família nem torna ninguém dependente.
      const relacionamentos = (
        await buscarRelacionamentosDasPessoas(todasPessoas.map((pessoa) => pessoa.id))
      ).filter((r) => pessoasMap.has(r.pessoa_relacionada_id));

      // Monta mapa de relacionamentos: pessoa_id → lista de relacionados
      const mapaRel = new Map<string, MembroComRelacao[]>();
      (relacionamentos || []).forEach((r: any) => {
        const relacionada = pessoasMap.get(r.pessoa_relacionada_id);
        if (!relacionada) return;
        if (!mapaRel.has(r.pessoa_id)) mapaRel.set(r.pessoa_id, []);
        mapaRel.get(r.pessoa_id)!.push({
          ...relacionada,
          tipo_relacao: r.tipo as TipoRelacionamento,
        });
      });

      // Descobre quem tem relacionamentos
      const pessoasComRelacao = new Set<string>();
      (relacionamentos || []).forEach((r: any) => {
        pessoasComRelacao.add(r.pessoa_id);
        pessoasComRelacao.add(r.pessoa_relacionada_id);
      });

      // Identifica chefes de família: têm relacionamentos mas não são filho/neto/cônjuge de ninguém
      // Simplificado: quem não aparece como pessoa_relacionada_id com tipo pai/mae/conjuge
      const ehDependente = new Set<string>();
      (relacionamentos || []).forEach((r: any) => {
        if (['filho', 'filha', 'neto', 'neta'].includes(r.tipo)) {
          ehDependente.add(r.pessoa_relacionada_id);
        }
      });

// Para cônjuges, mantém apenas quem tem o ID "menor" como chefe (determinístico)
      const conjugesLadoB = new Set<string>();
      (relacionamentos || []).forEach((r: any) => {
        if (r.tipo === 'conjuge') {
          if (r.pessoa_id > r.pessoa_relacionada_id) {
            conjugesLadoB.add(r.pessoa_id);
          }
        }
      });

      // Chefes: têm relações, não são dependentes, e não são o "lado B" do cônjuge
      const chefesVistos = new Set<string>();
      const familiasMap = new Map<string, Familia>();

      todasPessoas.forEach((p: MembroSimples) => {
        const temRelacao = pessoasComRelacao.has(p.id);
        const eDependente = ehDependente.has(p.id);
        const eLadoB = conjugesLadoB.has(p.id);

        if (temRelacao && !eDependente && !eLadoB && !chefesVistos.has(p.id)) {
          chefesVistos.add(p.id);
          familiasMap.set(p.id, {
            chefe: p,
            membros: mapaRel.get(p.id) || [],
          });
        }
      });

      // Pessoas sem nenhuma relação
      const semRel = todasPessoas.filter(
        (p: MembroSimples) => !pessoasComRelacao.has(p.id)
      );

      setFamilias(Array.from(familiasMap.values()));
      setSemFamilia(semRel);

      // Abre todos por padrão
      const todosIds = new Set(Array.from(familiasMap.keys()));
      setAbertos(todosIds);
    } catch (err) {
      console.error('Erro ao carregar famílias:', err);
    } finally {
      setLoading(false);
    }
  }, [tr]);

  useEffect(() => {
    void carregarFamilias();
  }, [carregarFamilias]);

  const toggleFamilia = (id: string) => {
    setAbertos(prev => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  };

  const getNomeFamilia = (chefe: MembroSimples): string => {
    if (chefe.nome_familia_customizado?.trim()) return chefe.nome_familia_customizado.trim();
    const sobrenome = chefe.nome.trim().split(' ').slice(-1)[0];
    return `${tr('Família', 'Familia', 'Family')} ${sobrenome}`;
  };

  const iniciarEdicaoNomeFamilia = (e: React.MouseEvent, chefe: MembroSimples) => {
    e.stopPropagation();
    setEditandoChefeId(chefe.id);
    setNomeFamiliaEdit(getNomeFamilia(chefe));
  };

  const cancelarEdicaoNomeFamilia = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditandoChefeId(null);
    setNomeFamiliaEdit('');
  };

  const salvarNomeFamilia = async (e: React.MouseEvent, chefeId: string) => {
    e.stopPropagation();
    const novoNome = nomeFamiliaEdit.trim();
    setSalvandoNomeFamilia(true);
    try {
      const params = new URLSearchParams();
      const igrejaId = getStoredChurchId();
      if (igrejaId) params.set('igreja_id', igrejaId);

      const response = await fetch(`/api/pessoas/${chefeId}?${params.toString()}`, {
        method: 'PATCH',
        headers: await buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ nome_familia_customizado: novoNome || null }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || tr('Erro ao renomear família', 'Error al renombrar familia', 'Error renaming family'));
      }

      setFamilias((prev) =>
        prev.map((familia) =>
          familia.chefe.id === chefeId
            ? { ...familia, chefe: { ...familia.chefe, nome_familia_customizado: novoNome || null } }
            : familia
        )
      );
      setEditandoChefeId(null);
      setNomeFamiliaEdit('');
    } catch (err) {
      console.error('Erro ao renomear família:', err);
    } finally {
      setSalvandoNomeFamilia(false);
    }
  };

  const getStatusCor = (status: string) => {
    const cores: Record<string, string> = {
      ativo: 'bg-green-100 text-green-800',
      afastado: 'bg-yellow-100 text-yellow-800',
      mudou_se: 'bg-orange-100 text-orange-800',
      falecido: 'bg-gray-100 text-gray-600',
      visitante: 'bg-blue-100 text-blue-800',
      congregado: 'bg-purple-100 text-purple-800',
    };
    return cores[status] || 'bg-slate-100 text-slate-700';
  };

  const ehAniversarioHoje = (data: string | null) => {
    if (!data) return false;
    const hoje = new Date();
    const nasc = new Date(data);
    return hoje.getMonth() === nasc.getMonth() && hoje.getDate() === nasc.getDate();
  };

  const calcularIdade = (data: string | null) => {
    if (!data) return null;
    const hoje = new Date();
    const nasc = new Date(data);
    let idade = hoje.getFullYear() - nasc.getFullYear();
    if (hoje.getMonth() < nasc.getMonth() ||
      (hoje.getMonth() === nasc.getMonth() && hoje.getDate() < nasc.getDate())) {
      idade--;
    }
    return idade;
  };

  const abrirWhatsApp = (e: React.MouseEvent, telefone: string | null, nome: string) => {
    e.stopPropagation();
    if (!telefone) return;
    const msg = tr(
      `Olá ${nome}! Que a paz do Senhor esteja contigo!`,
      `Hola ${nome}. Que la paz del Senor esté contigo.`,
      `Hello ${nome}. May the Lord's peace be with you.`
    );
    window.open(linkWhatsApp(telefone, paisIgreja, msg), '_blank');
  };

  const MembroRow = ({ membro, tipoRelacao }: { membro: MembroSimples; tipoRelacao?: TipoRelacionamento }) => (
    <div
      onClick={() => router.push(`/admin/membros/${membro.id}`)}
      className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg cursor-pointer transition-all hover:shadow-sm ${
        ehAniversarioHoje(membro.data_nascimento)
          ? 'bg-pink-50 border border-pink-200 hover:border-pink-400'
          : membro.situacao_saude
          ? 'bg-red-50/40 border border-red-100 hover:border-red-300'
          : 'bg-slate-50 border border-slate-100 hover:border-blue-200 hover:bg-blue-50/30'
      }`}
    >
      <div className="flex items-center gap-3 flex-1 min-w-0">
        {/* Avatar */}
        <div className="w-9 h-9 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 font-bold text-sm flex-shrink-0">
          {membro.nome.charAt(0).toUpperCase()}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-slate-900 text-sm">{membro.nome}</span>
            {ehAniversarioHoje(membro.data_nascimento) && (
              <Cake className="w-4 h-4 text-pink-500 flex-shrink-0" />
            )}
            {membro.situacao_saude && (
              <Heart className="w-4 h-4 text-red-500 flex-shrink-0" />
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            {tipoRelacao && (
              <span className="text-xs text-slate-500 font-medium">
                {tipoLabels[tipoRelacao]}
              </span>
            )}
            {membro.data_nascimento && (
              <span className="text-xs text-slate-400">
                {calcularIdade(membro.data_nascimento)} {tr('anos', 'años', 'years')}
              </span>
            )}
            <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${getStatusCor(membro.status_membro)}`}>
              {{
                ativo: tr('Ativo', 'Activo', 'Active'),
                afastado: tr('Afastado', 'Alejado', 'Away'),
                mudou_se: tr('Mudou-se', 'Se mudó', 'Moved away'),
                falecido: tr('Falecido', 'Fallecido', 'Deceased'),
                visitante: tr('Visitante', 'Visitante', 'Visitor'),
                congregado: tr('Congregado', 'Congregante', 'Congregant'),
              }[membro.status_membro] || membro.status_membro}
            </span>
          </div>
        </div>
      </div>

      {membro.telefone && (
        <button
          onClick={(e) => abrirWhatsApp(e, membro.telefone, membro.nome)}
          className="p-2 bg-green-100 text-green-700 rounded-lg hover:bg-green-200 transition-colors flex-shrink-0"
          title={tr('Abrir WhatsApp', 'Abrir WhatsApp', 'Open WhatsApp')}
        >
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
          </svg>
        </button>
      )}
    </div>
  );

  if (loading) {
    return (
      <div className="text-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto" />
        <p className="mt-3 text-slate-500 text-sm">
          {tr('Carregando famílias...', 'Cargando familias...', 'Loading families...')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Famílias */}
      {familias.map((familia) => (
        <div
          key={familia.chefe.id}
          className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
        >
          {/* Header da família */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => toggleFamilia(familia.chefe.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') toggleFamilia(familia.chefe.id);
            }}
            className="w-full flex items-center justify-between px-6 py-4 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                <Users className="w-5 h-5 text-blue-600" />
              </div>
              <div className="text-left min-w-0 flex-1">
                {editandoChefeId === familia.chefe.id ? (
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <input
                      autoFocus
                      type="text"
                      value={nomeFamiliaEdit}
                      onChange={(e) => setNomeFamiliaEdit(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') salvarNomeFamilia(e as any, familia.chefe.id);
                        if (e.key === 'Escape') cancelarEdicaoNomeFamilia(e as any);
                      }}
                      className="min-w-0 flex-1 px-2 py-1 text-sm font-bold text-slate-900 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                    <button
                      onClick={(e) => salvarNomeFamilia(e, familia.chefe.id)}
                      disabled={salvandoNomeFamilia}
                      className="p-1.5 rounded-lg bg-green-100 text-green-700 hover:bg-green-200 disabled:opacity-50 flex-shrink-0"
                      title={tr('Salvar', 'Guardar', 'Save')}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      onClick={cancelarEdicaoNomeFamilia}
                      disabled={salvandoNomeFamilia}
                      className="p-1.5 rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 disabled:opacity-50 flex-shrink-0"
                      title={tr('Cancelar', 'Cancelar', 'Cancel')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 group">
                    <p className="font-bold text-slate-900 truncate">{getNomeFamilia(familia.chefe)}</p>
                    {podeEditar && (
                      <button
                        onClick={(e) => iniciarEdicaoNomeFamilia(e, familia.chefe)}
                        className="p-1 rounded text-slate-300 hover:text-blue-600 hover:bg-blue-50 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                        title={tr('Renomear família', 'Renombrar familia', 'Rename family')}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
                <p className="text-xs text-slate-500">
                  {familia.membros.length + 1}{' '}
                  {familia.membros.length + 1 !== 1
                    ? tr('pessoas', 'personas', 'people')
                    : tr('pessoa', 'persona', 'person')}
                </p>
              </div>
            </div>
            {abertos.has(familia.chefe.id)
              ? <ChevronUp className="w-5 h-5 text-slate-400 flex-shrink-0" />
              : <ChevronDown className="w-5 h-5 text-slate-400 flex-shrink-0" />
            }
          </div>

          {/* Membros da família */}
          {abertos.has(familia.chefe.id) && (
            <div className="px-4 pb-4 space-y-2">
              {/* Chefe */}
              <MembroRow membro={familia.chefe} />
              {/* Relacionados */}
              {familia.membros.map((m) => (
                <MembroRow key={m.id} membro={m} tipoRelacao={m.tipo_relacao} />
              ))}
            </div>
          )}
        </div>
      ))}

      {/* Sem família */}
      {semFamilia.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <button
            onClick={() => toggleFamilia('__sem_familia__')}
            className="w-full flex items-center justify-between px-6 py-4 hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">
                <Users className="w-5 h-5 text-slate-400" />
              </div>
              <div className="text-left">
                <p className="font-bold text-slate-700">
                  {tr(
                    'Sem relacionamentos cadastrados',
                    'Sin relaciones registradas',
                    'No relationships registered'
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {semFamilia.length}{' '}
                  {semFamilia.length !== 1
                    ? tr('pessoas', 'personas', 'people')
                    : tr('pessoa', 'persona', 'person')}
                </p>
              </div>
            </div>
            {abertos.has('__sem_familia__')
              ? <ChevronUp className="w-5 h-5 text-slate-400" />
              : <ChevronDown className="w-5 h-5 text-slate-400" />
            }
          </button>

          {abertos.has('__sem_familia__') && (
            <div className="px-4 pb-4 space-y-2">
              {semFamilia.map((m) => (
                <MembroRow key={m.id} membro={m} />
              ))}
            </div>
          )}
        </div>
      )}

      {familias.length === 0 && semFamilia.length === 0 && (
        <div className="text-center py-12 text-slate-500">
          <Users className="w-12 h-12 mx-auto mb-3 text-slate-300" />
          <p>{tr('Nenhum membro encontrado', 'No se encontraron miembros', 'No members found')}</p>
        </div>
      )}
    </div>
  );
}
