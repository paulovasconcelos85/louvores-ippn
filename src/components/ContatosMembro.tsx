'use client';

import { useCallback } from 'react';
import { ArrowUp, Mail, MapPin, Phone, Plus, Trash2 } from 'lucide-react';
import EnderecoAutocomplete, { EnderecoGoogle } from '@/components/EnderecoAutocomplete';
import { getIntlLocale } from '@/i18n/config';
import { useLocale } from '@/i18n/provider';
import { formatPhoneNumber, linkWhatsApp } from '@/lib/phone-mask';

// Telefones, e-mails e endereços adicionais da ficha do membro (o principal
// fica nos campos da própria ficha).

const ROTULOS = {
  telefone: ['celular', 'residencial', 'trabalho', 'recado', 'emergencia', 'outro'],
  email: ['pessoal', 'trabalho', 'outro'],
  endereco: ['residencial', 'trabalho', 'correspondencia', 'temporario', 'outro'],
} as const;

export interface ContatoForm {
  id: string | null;
  /** Identidade na tela: os itens novos ainda não têm id do banco. */
  chave: string;
  tipo: 'telefone' | 'email';
  rotulo: string;
  valor: string;
  observacao: string;
}

export interface EnderecoForm {
  id: string | null;
  chave: string;
  rotulo: string;
  logradouro: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
  codigo_postal: string;
  pais: string;
  latitude: number | null;
  longitude: number | null;
  google_place_id: string | null;
  observacao: string;
}

export function novoContato(tipo: ContatoForm['tipo']): ContatoForm {
  return { id: null, chave: crypto.randomUUID(), tipo, rotulo: ROTULOS[tipo][0], valor: '', observacao: '' };
}

export function novoEndereco(): EnderecoForm {
  return {
    id: null, chave: crypto.randomUUID(), rotulo: 'trabalho', logradouro: '', complemento: '', bairro: '',
    cidade: '', estado: '', codigo_postal: '', pais: 'BR', latitude: null, longitude: null,
    google_place_id: null, observacao: '',
  };
}

export function contatosDaApi(lista: any[] | undefined): ContatoForm[] {
  return (lista || []).map((c) => ({
    ...c,
    chave: c.id,
    valor: c.tipo === 'telefone' ? formatPhoneNumber(c.valor) : c.valor,
    observacao: c.observacao || '',
  }));
}

export function enderecosDaApi(lista: any[] | undefined): EnderecoForm[] {
  return (lista || []).map((e) => ({
    ...novoEndereco(),
    ...Object.fromEntries(Object.entries(e).map(([campo, v]) => [campo, v ?? (campo === 'latitude' || campo === 'longitude' || campo === 'google_place_id' ? null : '')])),
    chave: e.id,
  }));
}

function useTextos() {
  const locale = useLocale();
  const tr = useCallback(
    (pt: string, es: string, en: string) => (locale === 'es' ? es : locale === 'en' ? en : pt),
    [locale]
  );
  const rotulos: Record<string, string> = {
    celular: tr('Celular', 'Celular', 'Mobile'),
    residencial: tr('Residencial', 'Residencial', 'Home'),
    trabalho: tr('Trabalho', 'Trabajo', 'Work'),
    recado: tr('Recado', 'Recados', 'Messages'),
    emergencia: tr('Emergência', 'Emergencia', 'Emergency'),
    pessoal: tr('Pessoal', 'Personal', 'Personal'),
    correspondencia: tr('Correspondência', 'Correspondencia', 'Mailing'),
    temporario: tr('Temporário', 'Temporal', 'Temporary'),
    outro: tr('Outro', 'Otro', 'Other'),
  };
  const nomePais = (codigo: string) => {
    if (!/^[A-Za-z]{2}$/.test(codigo)) return codigo;
    try {
      return new Intl.DisplayNames([getIntlLocale(locale)], { type: 'region' }).of(codigo.toUpperCase()) || codigo;
    } catch {
      return codigo;
    }
  };
  return { tr, rotulo: (r: string) => rotulos[r] || r, nomePais };
}

const inputCls =
  'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent';

function BotaoRemover({ onClick }: { onClick: () => void }) {
  const { tr } = useTextos();
  const texto = tr('Remover', 'Eliminar', 'Remove');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={texto}
      title={texto}
      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
    >
      <Trash2 className="w-4 h-4" />
    </button>
  );
}

function BotaoPrincipal({ onClick }: { onClick: () => void }) {
  const { tr } = useTextos();
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap"
    >
      <ArrowUp className="w-3.5 h-3.5" /> {tr('Tornar principal', 'Hacer principal', 'Make primary')}
    </button>
  );
}

function BotaoAdicionar({ texto, onClick }: { texto: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-800"
    >
      <Plus className="w-4 h-4" /> {texto}
    </button>
  );
}

export function EditorContatos({
  tipo, contatos, onChange, onTornarPrincipal,
}: {
  tipo: ContatoForm['tipo'];
  contatos: ContatoForm[];
  onChange: (contatos: ContatoForm[]) => void;
  onTornarPrincipal?: (contato: ContatoForm) => void;
}) {
  const { tr, rotulo } = useTextos();
  const ehTelefone = tipo === 'telefone';
  const alterar = (chave: string, dados: Partial<ContatoForm>) =>
    onChange(contatos.map((c) => (c.chave === chave ? { ...c, ...dados } : c)));

  return (
    <div className="space-y-2">
      {contatos.filter((c) => c.tipo === tipo).map((c) => (
        <div key={c.chave} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <select
            value={c.rotulo}
            onChange={(e) => alterar(c.chave, { rotulo: e.target.value })}
            aria-label={tr('Tipo', 'Tipo', 'Type')}
            className={`${inputCls} sm:w-36`}
          >
            {ROTULOS[tipo].map((r) => <option key={r} value={r}>{rotulo(r)}</option>)}
          </select>
          <input
            type={ehTelefone ? 'tel' : 'email'}
            value={c.valor}
            onChange={(e) => alterar(c.chave, { valor: ehTelefone ? formatPhoneNumber(e.target.value) : e.target.value })}
            placeholder={ehTelefone ? tr('Outro país: comece com +', 'Otro país: empiece con +', 'Other country: start with +') : 'nome@email.com'}
            aria-label={ehTelefone ? tr('Telefone', 'Teléfono', 'Phone') : 'Email'}
            className={inputCls}
          />
          <input
            type="text"
            value={c.observacao}
            onChange={(e) => alterar(c.chave, { observacao: e.target.value })}
            placeholder={tr('Observação', 'Observación', 'Note')}
            aria-label={tr('Observação', 'Observación', 'Note')}
            className={inputCls}
          />
          {onTornarPrincipal && c.valor.trim() && <BotaoPrincipal onClick={() => onTornarPrincipal(c)} />}
          <BotaoRemover onClick={() => onChange(contatos.filter((x) => x.chave !== c.chave))} />
        </div>
      ))}
      <BotaoAdicionar
        texto={ehTelefone ? tr('Adicionar telefone', 'Agregar teléfono', 'Add phone') : tr('Adicionar e-mail', 'Agregar correo', 'Add email')}
        onClick={() => onChange([...contatos, novoContato(tipo)])}
      />
    </div>
  );
}

export function EditorEnderecos({
  enderecos, onChange, onTornarPrincipal,
}: {
  enderecos: EnderecoForm[];
  onChange: (enderecos: EnderecoForm[]) => void;
  onTornarPrincipal: (endereco: EnderecoForm) => void;
}) {
  const { tr, rotulo } = useTextos();
  const alterar = (chave: string, dados: Partial<EnderecoForm>) =>
    onChange(enderecos.map((e) => (e.chave === chave ? { ...e, ...dados } : e)));
  // Editar à mão o que define o lugar invalida o ponto do mapa.
  const semMapa = { latitude: null, longitude: null, google_place_id: null };

  const campo = (e: EnderecoForm, nome: keyof EnderecoForm, texto: string, extra: Partial<EnderecoForm> = {}, maxLength?: number) => (
    <label className="block text-xs text-slate-500">
      {texto}
      <input
        type="text"
        value={String(e[nome] ?? '')}
        maxLength={maxLength}
        onChange={(ev) => alterar(e.chave, {
          [nome]: nome === 'pais' ? ev.target.value.toUpperCase() : ev.target.value,
          ...extra,
        })}
        className={`${inputCls} mt-0.5 text-slate-900`}
      />
    </label>
  );

  return (
    <div className="space-y-4">
      {enderecos.map((e) => (
        <div key={e.chave} className="border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center gap-2">
            <select
              value={e.rotulo}
              onChange={(ev) => alterar(e.chave, { rotulo: ev.target.value })}
              aria-label={tr('Tipo', 'Tipo', 'Type')}
              className={`${inputCls} sm:w-44`}
            >
              {ROTULOS.endereco.map((r) => <option key={r} value={r}>{rotulo(r)}</option>)}
            </select>
            <span className="flex-1" />
            {(e.logradouro.trim() || e.cidade.trim()) && <BotaoPrincipal onClick={() => onTornarPrincipal(e)} />}
            <BotaoRemover onClick={() => onChange(enderecos.filter((x) => x.chave !== e.chave))} />
          </div>
          <EnderecoAutocomplete
            todosPaises
            onSelect={(g: EnderecoGoogle) => alterar(e.chave, {
              logradouro: g.logradouro, bairro: g.bairro, cidade: g.cidade, estado: g.uf, codigo_postal: g.cep,
              pais: g.pais || 'BR', latitude: g.latitude, longitude: g.longitude, google_place_id: g.google_place_id,
            })}
          />
          <div className="grid sm:grid-cols-2 gap-3">
            {campo(e, 'logradouro', tr('Rua e número', 'Calle y número', 'Street and number'), semMapa)}
            {campo(e, 'complemento', tr('Complemento', 'Complemento', 'Additional info'))}
            {campo(e, 'bairro', tr('Bairro', 'Barrio', 'Neighborhood'), semMapa)}
            {campo(e, 'cidade', tr('Cidade', 'Ciudad', 'City'), semMapa)}
            {campo(e, 'estado', tr('Estado / província', 'Estado / provincia', 'State / province'), semMapa)}
            {campo(e, 'codigo_postal', tr('CEP / código postal', 'Código postal', 'Postal code'))}
            {campo(e, 'pais', tr('País (sigla: BR, PT, US...)', 'País (sigla: BR, PT, US...)', 'Country (code: BR, PT, US...)'), semMapa, 2)}
            {campo(e, 'observacao', tr('Observação', 'Observación', 'Note'))}
          </div>
        </div>
      ))}
      <BotaoAdicionar
        texto={tr('Adicionar endereço', 'Agregar dirección', 'Add address')}
        onClick={() => onChange([...enderecos, novoEndereco()])}
      />
    </div>
  );
}

/** Lista de leitura dos contatos e endereços adicionais. */
export function ContatosAdicionais({
  contatos, enderecos, paisIgreja,
}: {
  contatos: ContatoForm[];
  enderecos: EnderecoForm[];
  paisIgreja?: string | null;
}) {
  const { tr, rotulo, nomePais } = useTextos();
  if (contatos.length === 0 && enderecos.length === 0) return null;

  return (
    <div className="mt-5 pt-4 border-t border-slate-100">
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">
        {tr('Outros contatos e endereços', 'Otros contactos y direcciones', 'Other contacts and addresses')}
      </p>
      <div className="grid sm:grid-cols-2 gap-4">
        {contatos.map((c) => (
          <div key={c.chave} className="flex items-start gap-3 min-w-0">
            <span className="text-slate-400 mt-0.5">
              {c.tipo === 'telefone' ? <Phone className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
            </span>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 mb-0.5">
                {rotulo(c.rotulo)}{c.observacao && ` · ${c.observacao}`}
              </p>
              <p className="text-sm text-slate-900 font-medium break-words">
                <a href={c.tipo === 'telefone' ? `tel:${c.valor.replace(/[^\d+]/g, '')}` : `mailto:${c.valor}`} className="hover:underline">
                  {c.valor}
                </a>
                {c.tipo === 'telefone' && (
                  <a
                    href={linkWhatsApp(c.valor, paisIgreja)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-2 text-xs text-green-700 hover:underline"
                  >
                    WhatsApp
                  </a>
                )}
              </p>
            </div>
          </div>
        ))}
        {enderecos.map((e) => {
          const linhas = [
            [e.logradouro, e.complemento, e.bairro].filter(Boolean).join(', '),
            [e.cidade, e.estado, e.codigo_postal, e.pais && nomePais(e.pais)].filter(Boolean).join(' · '),
          ].filter(Boolean);
          const destino = e.latitude != null && e.longitude != null ? `${e.latitude},${e.longitude}` : linhas.join(', ');
          return (
            <div key={e.chave} className="flex items-start gap-3 min-w-0">
              <MapPin className="w-5 h-5 text-slate-400 mt-0.5 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-slate-500 mb-0.5">
                  {rotulo(e.rotulo)}{e.observacao && ` · ${e.observacao}`}
                </p>
                {linhas.map((linha) => <p key={linha} className="text-sm text-slate-900 font-medium">{linha}</p>)}
                <a
                  href={`https://maps.google.com/?q=${encodeURIComponent(destino)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-600 hover:underline"
                >
                  {tr('Abrir no Maps', 'Abrir en Maps', 'Open in Maps')} ↗
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
