'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import type { User } from '@supabase/supabase-js';
import type { Locale } from '@/i18n/config';

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // O Supabase avisa de novo a cada volta à aba e a cada renovação da sessão,
    // sempre com um objeto novo. Se é a mesma pessoa, sem mudança nos dados,
    // mantém o objeto: senão as telas recarregam tudo (e o editor perde o que
    // ainda não foi salvo) só por voltar ao app.
    const atualizar = (proximo: User | null) =>
      setUser((atual) =>
        atual &&
        proximo &&
        atual.id === proximo.id &&
        atual.email === proximo.email &&
        atual.updated_at === proximo.updated_at
          ? atual
          : proximo
      );

    // Verificar sessão atual
    supabase.auth.getSession().then(({ data: { session } }) => {
      atualizar(session?.user ?? null);
      setLoading(false);
    });

    // Escutar mudanças de autenticação
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      atualizar(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const getOAuthRedirectUrl = (locale?: Locale) => {
    const baseUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/auth/callback`
        : 'http://localhost:3000/auth/callback';

    if (!locale) return baseUrl;

    return `${baseUrl}?lang=${encodeURIComponent(locale)}`;
  };

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { data, error };
  };

  const signUp = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });
    return { data, error };
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    return { error };
  };

  const signInWithGoogle = async (locale?: Locale) => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getOAuthRedirectUrl(locale),
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    return { data, error };
  };


  const signInWithAzure = async (locale?: Locale) => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'azure',
      options: {
        redirectTo: getOAuthRedirectUrl(locale),
        scopes: 'email',
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    return { data, error };
  };

  return {
    user,
    loading,
    signIn,
    signUp,
    signOut,
    signInWithGoogle,
    signInWithAzure,
  };
}
