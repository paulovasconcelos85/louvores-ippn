import { Atkinson_Hyperlegible, EB_Garamond, IM_Fell_English_SC } from 'next/font/google';

// Tipos inspirados nas impressões genebrinas do século XVI (Estienne, Crespin).
export const garamond = EB_Garamond({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-garamond',
  display: 'swap',
});

export const fell = IM_Fell_English_SC({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-fell',
  display: 'swap',
});

// "Letra simples" do boletim: feita pelo Braille Institute para baixa visão e
// dificuldade de leitura (letras parecidas, como I, l e 1, ficam distintas).
export const leitura = Atkinson_Hyperlegible({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-leitura',
  display: 'swap',
  preload: false,
});
