'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getStoredChurchId } from '@/lib/church-utils';

const VALIDADE_MS = 60 * 1000;
const consultas = new Map<string, { promessa: Promise<boolean | null>; em: number }>();

/** Uma consulta por usuário e igreja, dividida entre cabeçalho e painel. null = não deu para saber. */
function consultarAcesso(chave: string, igrejaId: string, token: string) {
  const anterior = consultas.get(chave);
  if (anterior && Date.now() - anterior.em < VALIDADE_MS) return anterior.promessa;

  const promessa = (async () => {
    try {
      const response = await fetch(`/api/financas/acesso?igreja_id=${encodeURIComponent(igrejaId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (response.ok && typeof data.podeVer === 'boolean') return data.podeVer as boolean;
    } catch {
      // Sem rede: cai no retorno abaixo.
    }
    consultas.delete(chave);
    return null;
  })();
  consultas.set(chave, { promessa, em: Date.now() });
  return promessa;
}

/**
 * Se o usuário vê a Tesouraria da igreja (equipe da tesouraria ou Conselho).
 * Serve só para mostrar o atalho; quem protege os dados é o servidor. Por isso
 * mostra logo a última resposta guardada e confere em seguida. Enquanto a tela
 * não informa a igreja, usa a selecionada, para não esperar a lista de igrejas.
 */
export function useAcessoFinancas(igrejaId?: string | null) {
  const [podeVer, setPodeVer] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const id =
        igrejaId || new URLSearchParams(window.location.search).get('igreja_id') || getStoredChurchId();
      const { data } = await supabase.auth.getSession();
      if (!ativo) return;
      if (!id || !data.session) {
        setPodeVer(false);
        return;
      }

      const chave = `oikos:ve-tesouraria:${data.session.user.id}:${id}`;
      let guardado = false;
      try {
        guardado = localStorage.getItem(chave) === '1';
      } catch {
        // Armazenamento bloqueado: segue sem a resposta guardada.
      }
      setPodeVer(guardado);

      const resposta = await consultarAcesso(chave, id, data.session.access_token);
      if (!ativo || resposta === null) return;
      setPodeVer(resposta);
      try {
        localStorage.setItem(chave, resposta ? '1' : '0');
      } catch {
        // Idem.
      }
    })();

    return () => {
      ativo = false;
    };
  }, [igrejaId]);

  return podeVer;
}
