'use client';

import { useCallback, useEffect, useState } from 'react';

export const TAMANHOS_LETRA = [1, 1.15, 1.3, 1.5, 1.75, 2] as const;

export interface PreferenciasLeitura {
  tamanho: number; // posição em TAMANHOS_LETRA
  letraSimples: boolean;
  espacoAmplo: boolean;
  altoContraste: boolean;
  regua: boolean;
  velocidade: number;
}

export const PREFERENCIAS_PADRAO: PreferenciasLeitura = {
  tamanho: 0,
  letraSimples: false,
  espacoAmplo: false,
  altoContraste: false,
  regua: false,
  velocidade: 1,
};

const CHAVE = 'boletim-leitura';

function validar(dados: Partial<PreferenciasLeitura>): PreferenciasLeitura {
  const tamanho = Number.isInteger(dados.tamanho) ? (dados.tamanho as number) : 0;
  return {
    tamanho: Math.min(TAMANHOS_LETRA.length - 1, Math.max(0, tamanho)),
    letraSimples: dados.letraSimples === true,
    espacoAmplo: dados.espacoAmplo === true,
    altoContraste: dados.altoContraste === true,
    regua: dados.regua === true,
    velocidade: [0.75, 1, 1.25].includes(dados.velocidade as number) ? (dados.velocidade as number) : 1,
  };
}

// Ajustes de leitura do boletim, guardados só no aparelho da pessoa.
export function usePreferenciasLeitura() {
  const [preferencias, setPreferencias] = useState(PREFERENCIAS_PADRAO);

  useEffect(() => {
    try {
      const salvo = localStorage.getItem(CHAVE);
      if (salvo) setPreferencias(validar(JSON.parse(salvo) ?? {}));
    } catch {
      // Armazenamento bloqueado ou inválido: fica no padrão.
    }
  }, []);

  const alterar = useCallback((mudanca: Partial<PreferenciasLeitura>) => {
    setPreferencias((atuais) => {
      const novas = validar({ ...atuais, ...mudanca });
      try {
        localStorage.setItem(CHAVE, JSON.stringify(novas));
      } catch {
        // Sem armazenamento, vale só até fechar a página.
      }
      return novas;
    });
  }, []);

  return { preferencias, alterar };
}
